// SPDX-License-Identifier: AGPL-3.0-only
package cd.gplay.controller;

import android.os.Build;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.PointerIcon;
import android.webkit.WebView;
import org.json.JSONException;
import org.json.JSONObject;

/** G PLAY PRO : la manette G PLAY, plus l'image et le son de la console, et les manettes branchées au téléphone. */
public final class ProActivity extends MainActivity {
    Vault vault;
    MediaLink media;
    PadReader pads;

    @Override protected void onCreate(Bundle state) { vault = new Vault(this); media = new MediaLink("https://" + HOST); pads = new PadReader(this); super.onCreate(state); }
    /** Un appel, un message, l'accueil : la page rend la console pendant qu'elle le peut encore. */
    @Override protected void onStop() { event("hide"); super.onStop(); }
    @Override protected void onDestroy() { pads.close(); media.close(); super.onDestroy(); }

    @Override Bridge make() { return new ProBridge(this); }
    @Override String page() { return "https://" + HOST + "/pro/index.html"; }
    @Override void prepare(WebView v) { v.getSettings().setMediaPlaybackRequiresUserGesture(false); v.setBackgroundColor(0xFF0C0E13); v.setPointerIcon(PointerIcon.getSystemIcon(this, PointerIcon.TYPE_NULL)); if (Build.VERSION.SDK_INT >= 30) v.requestUnbufferedDispatch(InputDevice.SOURCE_CLASS_JOYSTICK); }
    /** « --ez detour true » au lancement fait passer l'image par le pont : sert à essayer ce second chemin. */
    @Override void more(JSONObject o) throws JSONException { o.put("vault", true).put("saved", vault.read()); String u = media.url(); if (u != null && !getIntent().getBooleanExtra("detour", false)) o.put("image", u); }
    @Override void media(byte[] b, int length) { media.push(b, length); }

    @Override public boolean dispatchKeyEvent(KeyEvent e) { return pads.key(e) || super.dispatchKeyEvent(e); }
    @Override public boolean dispatchGenericMotionEvent(MotionEvent e) { return pads.motion(e) || super.dispatchGenericMotionEvent(e); }
    @Override public boolean dispatchTouchEvent(MotionEvent e) { return pads.mouse(e) || super.dispatchTouchEvent(e); }
}
