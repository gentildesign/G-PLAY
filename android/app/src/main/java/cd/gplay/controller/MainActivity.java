package cd.gplay.controller;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.Display;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** Affiche la manette (la même page que dans un navigateur) et lui prête les moyens du téléphone. */
public class MainActivity extends Activity {
    static final String HOST = "gplay.local", HOME = "https://" + HOST + "/";
    static final int ASK_BLUETOOTH = 7;
    private WebView web;
    private Bridge bridge;
    private int battery = 255;
    private boolean charging;

    private final BroadcastReceiver power = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { readBattery(i); event("battery", battery, charging); }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowManager.LayoutParams p = getWindow().getAttributes();
        if (Build.VERSION.SDK_INT >= 28) p.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        p.preferredRefreshRate = fastest(); getWindow().setAttributes(p);
        readBattery(registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)));
        bridge = make(); open(getIntent());
    }

    // Ce que G PLAY PRO (android/pro) change : sa page, son pont, ses informations, et l'image de la console
    Bridge make() { return new Bridge(this); }
    String page() { return HOME; }
    void prepare(WebView v) { }
    void more(JSONObject info) throws JSONException { }
    /** Un paquet d'image ou de son de la console. La manette n'en fait rien : la télévision les montre déjà. */
    void media(byte[] b, int length) { }
    final WebView view() { return web; }

    /** L'écran le plus rapide raccourcit le temps entre le doigt et la commande. */
    @SuppressWarnings("deprecation")
    private float fastest() { float best = 0; Display d = getWindowManager().getDefaultDisplay(); for (float r : d.getSupportedRefreshRates()) best = Math.max(best, r); return best; }

    private void open(Intent from) {
        bridge.sockets.closeAll(); if (web != null) web.destroy();
        web = new WebView(this); web.setBackgroundColor(Color.rgb(13, 15, 18)); web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setHapticFeedbackEnabled(false); web.setLongClickable(false); web.setOnLongClickListener(v -> true);
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setSupportZoom(false);
        web.addJavascriptInterface(bridge, "GPlayNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return answer(r.getUrl(), from); }
            // Rien d'extérieur ne s'ouvre ici : la page a accès au pont
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            // Android a repris la mémoire de la page : on la rouvre au lieu de fermer l'application
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { if (v == web) { web = null; bridge.quiet(); open(null); } v.destroy(); return true; }
        });
        web.addOnLayoutChangeListener((v, l, t, r, b, a, c, d, e) -> {
            // Les bords servent à jouer : le geste « retour » n'y est pas pris
            if (Build.VERSION.SDK_INT >= 29) v.setSystemGestureExclusionRects(List.of(new Rect(0, 0, r - l, b - t)));
        });
        prepare(web); setContentView(web); immersive(); web.loadUrl(page());
    }

    private WebResourceResponse answer(Uri u, Intent from) {
        String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
        try {
            if (!HOST.equals(u.getHost()) || path.contains("..")) throw new IOException("adresse refusée");
            byte[] b; try (InputStream i = getAssets().open("www" + path)) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] k = new byte[16384]; for (int n; (n = i.read(k)) > 0; ) o.write(k, 0, n); b = o.toByteArray(); }
            if (path.endsWith("/index.html")) b = new String(b, StandardCharsets.UTF_8).replace("<head>", "<head><script>window.GPLAY_INFO=" + info(from) + "</script>").getBytes(StandardCharsets.UTF_8);
            return new WebResourceResponse(type(path), "utf-8", 200, "OK", Map.of("Cache-Control", "no-cache"), new ByteArrayInputStream(b));
        } catch (IOException | JSONException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Absent", Map.of(), new ByteArrayInputStream(new byte[0])); }
    }

    private static String type(String p) {
        return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".webp") ? "image/webp" : p.endsWith(".png") ? "image/png" : p.endsWith(".svg") ? "image/svg+xml" : "application/json";
    }

    private String info(Intent from) throws JSONException {
        String name = Build.VERSION.SDK_INT >= 25 ? Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME) : null, version = "1.0";
        try { version = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (PackageManager.NameNotFoundException e) { Log.w("GPLAY", e); }
        JSONObject o = new JSONObject().put("platform", "android").put("system", "android").put("name", name == null || name.isEmpty() ? Build.MODEL : name).put("version", version)
            .put("haptics", bridge.haptics.present()).put("amplitude", bridge.haptics.graded()).put("bluetooth", bridge.bluetooth.present() ? "direct" : "non").put("cable", "partage").put("battery", battery).put("charging", charging);
        String pc = from == null ? null : target(from.getData()); if (pc != null) o.put("open", pc); more(o);
        return o.toString();
    }

    /** Rend « adresse/code » si le lien vient de la page d'un PC. */
    private static String target(Uri u) { return u != null && "gplay".equals(u.getScheme()) && u.getPath() != null && u.getPath().matches("/\\d{1,3}(\\.\\d{1,3}){3}/\\d{1,10}") ? u.getPath().substring(1) : null; }

    private void readBattery(Intent i) {
        if (i == null) return; int level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        battery = level < 0 || scale <= 0 ? 255 : level * 100 / scale; charging = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
    }

    /** Envoie un évènement à la page. Les octets voyagent en texte, un caractère par octet. */
    void event(String name, Object... args) {
        StringBuilder s = new StringBuilder("window.GPLAY&&GPLAY.event(").append(JSONObject.quote(name));
        for (Object a : args) { s.append(','); if (a instanceof byte[] b) literal(s, b); else if (a instanceof String t) s.append(JSONObject.quote(t)); else s.append(a); }
        String js = s.append(')').toString(); runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    private static void literal(StringBuilder s, byte[] b) {
        s.append('"'); for (byte x : b) { int v = x & 255; if (v >= 48 && v < 58 || v >= 65 && v < 91 || v >= 97 && v < 123) s.append((char) v); else s.append("\\x").append(Character.forDigit(v >> 4, 16)).append(Character.forDigit(v & 15, 16)); } s.append('"');
    }

    @SuppressWarnings("deprecation")
    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false); WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if (focus) immersive(); }
    @Override protected void onStart() { super.onStart(); registerReceiver(power, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)); bridge.udp.start(); if (web != null) web.onResume(); }
    @Override protected void onStop() { super.onStop(); unregisterReceiver(power); bridge.quiet(); if (web != null) web.onPause(); }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); String pc = target(i.getData()); if (pc != null) event("open", pc); }
    @Override protected void onDestroy() { super.onDestroy(); bridge.close(); if (web != null) { web.destroy(); web = null; } }
    @SuppressWarnings("deprecation") @Override public void onBackPressed() { event("back"); }
    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) { super.onRequestPermissionsResult(code, names, results); if (code == ASK_BLUETOOTH) bridge.bluetoothList(); }
}
