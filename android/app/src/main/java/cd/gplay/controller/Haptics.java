package cd.gplay.controller;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

/** Vibrations du jeu et petit coup sous le doigt. */
final class Haptics {
    private final Vibrator v;
    private volatile boolean busy;

    @SuppressWarnings("deprecation")
    Haptics(Context c) { v = Build.VERSION.SDK_INT >= 31 ? ((VibratorManager) c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator() : (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE); }

    boolean present() { return v != null && v.hasVibrator(); }
    boolean graded() { return present() && Build.VERSION.SDK_INT >= 26 && v.hasAmplitudeControl(); }

    /** force : 1 léger, 2 net, 3 fort. Pendant une vibration du jeu, elle passe avant. */
    @SuppressWarnings("deprecation")
    void tick(int force) {
        if (busy || !present()) return;
        if (Build.VERSION.SDK_INT >= 29) v.vibrate(VibrationEffect.createPredefined(force >= 3 ? VibrationEffect.EFFECT_HEAVY_CLICK : force == 2 ? VibrationEffect.EFFECT_CLICK : VibrationEffect.EFFECT_TICK));
        else { int ms = force >= 3 ? 22 : force == 2 ? 15 : 9; if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(ms); }
    }

    /** Reste actif jusqu'au prochain appel. Le gros moteur pèse plus que le petit, comme dans une vraie manette. */
    @SuppressWarnings("deprecation")
    synchronized void rumble(int large, int small) {
        if (!present()) return; int p = Math.min(255, large + small * 6 / 10);
        if (p < 8) { if (busy) { busy = false; v.cancel(); } return; }
        busy = true; long on = 10 + 30L * p / 255, off = Math.max(0, 40 - on);
        if (graded()) v.vibrate(VibrationEffect.createWaveform(new long[] {0, 1000}, new int[] {0, p}, 0));
        // Sans réglage de force : des impulsions plus ou moins serrées
        else if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(new long[] {0, on, off}, 1));
        else v.vibrate(new long[] {0, on, off}, 0);
    }
}
