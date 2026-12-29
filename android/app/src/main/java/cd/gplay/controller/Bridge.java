package cd.gplay.controller;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import java.nio.charset.StandardCharsets;

/** Ce que la page peut demander au téléphone. Ces appels arrivent hors du fil d'affichage : ils partent sans attendre l'écran. */
final class Bridge {
    private final MainActivity activity;
    final Udp udp;
    final BluetoothLink bluetooth;
    final Haptics haptics;
    private final WifiManager.WifiLock lock;

    @SuppressWarnings("deprecation")
    Bridge(MainActivity a) {
        activity = a; udp = new Udp(a); bluetooth = new BluetoothLink(a); haptics = new Haptics(a);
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
    @JavascriptInterface public void tick(int force) { haptics.tick(force); }
    @JavascriptInterface public void rumble(int large, int small) { haptics.rumble(large, small); }
    @JavascriptInterface public void quit() { activity.runOnUiThread(activity::finishAndRemoveTask); }

    @JavascriptInterface public void keepAwake(boolean on) {
        activity.runOnUiThread(() -> { if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
        if (lock != null) { if (on) lock.acquire(); else if (lock.isHeld()) lock.release(); }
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
    void close() { quiet(); udp.close(); bluetooth.close(); }
}
