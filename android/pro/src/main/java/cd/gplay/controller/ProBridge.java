// SPDX-License-Identifier: AGPL-3.0-only
package cd.gplay.controller;

import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;

/** Ce que la page de G PLAY PRO demande en plus de la manette. */
final class ProBridge extends Bridge {
    private final ProActivity pro;
    ProBridge(ProActivity a) { super(a); pro = a; }

    @JavascriptInterface public void keep(String text) { pro.vault.write(text); }
    @JavascriptInterface public String mediaPull() { return pro.media.pull(); }
    @JavascriptInterface public void padHello() { pro.runOnUiThread(pro.pads::hello); }
    @JavascriptInterface public void padRumble(int large, int small) { pro.pads.rumble(large, small); }
    @Override @JavascriptInterface public void browse(String site) { if (site.equals("github.com/gentildesign/G-PLAY")) start(new Intent(Intent.ACTION_VIEW, Uri.parse("https://" + site))); else super.browse(site); }
}
