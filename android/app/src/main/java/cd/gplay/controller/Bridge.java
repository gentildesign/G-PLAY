package cd.gplay.controller;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/** Ce que la page peut demander au téléphone. Ces appels arrivent hors du fil d'affichage : ils partent sans attendre l'écran. */
final class Bridge {
    private static final String LOOKUP = "psn.flipscreen.games";
    private final MainActivity activity;
    final Udp udp;
    final BluetoothLink bluetooth;
    final Haptics haptics;
    final Sockets sockets;
    private final WifiManager.WifiLock lock;

    @SuppressWarnings("deprecation")
    Bridge(MainActivity a) {
        activity = a; udp = new Udp(a); bluetooth = new BluetoothLink(a); haptics = new Haptics(a); sockets = new Sockets(a, udp);
        WifiManager w = (WifiManager) a.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        // Sans ce verrou, le Wi-Fi s'endort entre deux messages et ajoute jusqu'à 100 ms
        lock = w == null ? null : w.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "gplay:jeu");
        if (lock != null) lock.setReferenceCounted(false);
    }

    private static byte[] bytes(String s) { return s.getBytes(StandardCharsets.ISO_8859_1); }

    @JavascriptInterface public void udpSend(String address, int port, String data) { udp.send(address, port, bytes(data)); }
    @JavascriptInterface public void udpScan(int port, String data) { udp.scan(port, bytes(data)); }
    @JavascriptInterface public void networks() { activity.event("net", udp.networks()); }
    @JavascriptInterface public void bluetoothList() { activity.event("bt-list", bluetooth.list(), bluetooth.state()); }
    @JavascriptInterface public void bluetoothAsk() { activity.runOnUiThread(bluetooth::ask); }
    @JavascriptInterface public void streamOpen(String kind, String address) { if (kind.equals("bt")) bluetooth.open(address); }
    @JavascriptInterface public void streamSend(String kind, String data) { if (kind.equals("bt")) bluetooth.send(bytes(data)); }
    @JavascriptInterface public void streamClose(String kind) { if (kind.equals("bt")) bluetooth.close(); }
    @JavascriptInterface public void netOpen(int id, String kind, String address, int port, boolean quiet) { if (kind.equals("tcp")) sockets.tcp(id, address, port); else sockets.udp(id, address, port, quiet); }
    @JavascriptInterface public void netSend(int id, String data) { sockets.send(id, bytes(data)); }
    @JavascriptInterface public void netClose(int id) { sockets.close(id); }
    @JavascriptInterface public void tick(int force) { haptics.tick(force); }
    @JavascriptInterface public void rumble(int large, int small) { haptics.rumble(large, small); }
    @JavascriptInterface public void quit() { activity.runOnUiThread(activity::finishAndRemoveTask); }

    @JavascriptInterface public void keepAwake(boolean on) {
        activity.runOnUiThread(() -> { if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        if (lock != null) { if (on) lock.acquire(); else if (lock.isHeld()) lock.release(); }
    }

    /** Demande le numéro public d'un compte PlayStation, depuis son pseudo. Rien d'autre n'est envoyé. */
    @JavascriptInterface public void account(String name) {
        Thread t = new Thread(() -> {
            String answer = ""; HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("https://" + LOOKUP + "/search.php?username=" + URLEncoder.encode(name, "UTF-8")).openConnection(); c.setConnectTimeout(8000); c.setReadTimeout(12000); c.setRequestProperty("User-Agent", "G-PLAY");
                if (c.getResponseCode() == 200) try (InputStream i = c.getInputStream()) { byte[] b = new byte[8192]; int n = 0; for (int k; n < b.length && (k = i.read(b, n, b.length - n)) > 0; ) n += k; answer = new String(b, 0, n, StandardCharsets.UTF_8); }
            } catch (IOException e) { Log.v("GPLAY", "compte", e); } finally { if (c != null) c.disconnect(); }
            activity.event("account", answer);
        }, "Compte"); t.setDaemon(true); t.start();
    }

    /** Ouvre un site de recherche de compte dans le navigateur du téléphone. Aucune autre adresse n'est acceptée. */
    @JavascriptInterface public void browse(String host) {
        if (!host.equals(LOOKUP) && !host.equals("psnaccountid.com")) return;
        start(new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + host + "/")));
    }

    @JavascriptInterface public void share(String text) { start(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)); }
    private void start(Intent i) { activity.runOnUiThread(() -> { try { activity.startActivity(i); } catch (ActivityNotFoundException e) { Log.w("GPLAY", "ouvrir", e); } }); }

    /** Rend le texte copié, seulement quand le joueur touche « Coller ». */
    @JavascriptInterface public void paste() {
        activity.runOnUiThread(() -> { ClipboardManager m = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE); ClipData d = m == null ? null : m.getPrimaryClip(); CharSequence t = d == null || d.getItemCount() == 0 ? null : d.getItemAt(0).getText(); activity.event("paste", t == null ? "" : t.subSequence(0, Math.min(400, t.length())).toString()); });
    }

    @JavascriptInterface public void openSettings(String page) {
        Intent tether = new Intent().setClassName("com.android.settings", "com.android.settings.TetherSettings");
        Intent wanted = switch (page) { case "partage" -> tether; case "bluetooth" -> new Intent(Settings.ACTION_BLUETOOTH_SETTINGS); default -> new Intent(Settings.ACTION_WIFI_SETTINGS); };
        activity.runOnUiThread(() -> {
            // La page du partage de connexion n'a pas le même nom chez tous les fabricants
            try { activity.startActivity(wanted); } catch (ActivityNotFoundException | SecurityException e) { try { activity.startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS)); } catch (ActivityNotFoundException f) { activity.startActivity(new Intent(Settings.ACTION_SETTINGS)); } }
        });
    }

    /** Application cachée : plus rien ne vibre et le Wi-Fi peut se reposer. */
    void quiet() { haptics.rumble(0, 0); if (lock != null && lock.isHeld()) lock.release(); }
    void close() { quiet(); sockets.closeAll(); udp.close(); bluetooth.close(); }
}
