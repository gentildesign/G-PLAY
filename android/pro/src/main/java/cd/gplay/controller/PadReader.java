// SPDX-License-Identifier: AGPL-3.0-only
package cd.gplay.controller;

import android.content.Context;
import android.hardware.input.InputManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;

/** Lit la manette branchée au téléphone (USB ou Bluetooth) dès que ses boutons arrivent, et donne son état complet à la page. */
@SuppressWarnings("deprecation")
final class PadReader implements InputManager.InputDeviceListener {
    // Les mêmes numéros que BIT dans mobile/app/js/protocol.js
    private static final int UP = 1, DOWN = 1 << 1, LEFT = 1 << 2, RIGHT = 1 << 3, START = 1 << 4, BACK = 1 << 5, L3 = 1 << 6, R3 = 1 << 7, L1 = 1 << 8, R1 = 1 << 9, GUIDE = 1 << 10, TOUCH = 1 << 11, SOUTH = 1 << 12, EAST = 1 << 13, WEST = 1 << 14, NORTH = 1 << 15;
    private final MainActivity activity;
    private final InputManager manager;
    private static final int NONE = Integer.MIN_VALUE;
    private int id = NONE, keys, hat;
    private String name = "";
    private float lx, ly, rx, ry, lt, rt;
    private boolean leftKey, rightKey;

    PadReader(MainActivity a) { activity = a; manager = (InputManager) a.getSystemService(Context.INPUT_SERVICE); manager.registerInputDeviceListener(this, null); }
    void close() { manager.unregisterInputDeviceListener(this); }

    /** Des touches ou un capteur du téléphone se disent parfois « manette » : on veut de vrais boutons et un vrai joystick. */
    private static boolean isPad(InputDevice d) { return d != null && !d.isVirtual() && d.getMotionRange(MotionEvent.AXIS_X, InputDevice.SOURCE_JOYSTICK) != null && d.hasKeys(KeyEvent.KEYCODE_BUTTON_A)[0]; }
    /** Une manette déjà branchée à l'ouverture : la page sait qu'elle est là sans attendre un bouton. */
    void hello() { if (id == NONE || !isPad(manager.getInputDevice(id))) for (int i : manager.getInputDeviceIds()) { InputDevice d = manager.getInputDevice(i); if (isPad(d)) { take(d); break; } } if (id != NONE) tell(); }

    private void take(InputDevice d) { if (d.getId() == id) return; id = d.getId(); name = label(d); keys = hat = 0; lx = ly = rx = ry = lt = rt = 0; leftKey = rightKey = false; }
    private static String label(InputDevice d) {
        if (d.getVendorId() == 0x054c) switch (d.getProductId()) { case 0x0ce6: return "DualSense"; case 0x0df2: return "DualSense Edge"; case 0x05c4: case 0x09cc: return "DualShock 4"; default: }
        if (d.isVirtual()) return "Manette";
        return d.getVendorId() == 0x045e ? "Manette Xbox" : d.getName() == null ? "Manette" : d.getName();
    }

    private static int bit(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_BUTTON_A: return SOUTH; case KeyEvent.KEYCODE_BUTTON_B: return EAST; case KeyEvent.KEYCODE_BUTTON_X: return WEST; case KeyEvent.KEYCODE_BUTTON_Y: return NORTH;
            case KeyEvent.KEYCODE_BUTTON_L1: return L1; case KeyEvent.KEYCODE_BUTTON_R1: return R1; case KeyEvent.KEYCODE_BUTTON_THUMBL: return L3; case KeyEvent.KEYCODE_BUTTON_THUMBR: return R3;
            case KeyEvent.KEYCODE_BUTTON_START: return START; case KeyEvent.KEYCODE_BUTTON_SELECT: return BACK; case KeyEvent.KEYCODE_BUTTON_MODE: return GUIDE; case KeyEvent.KEYCODE_BUTTON_1: return TOUCH;
            case KeyEvent.KEYCODE_DPAD_UP: return UP; case KeyEvent.KEYCODE_DPAD_DOWN: return DOWN; case KeyEvent.KEYCODE_DPAD_LEFT: return LEFT; case KeyEvent.KEYCODE_DPAD_RIGHT: return RIGHT; default: return 0;
        }
    }

    /** Rend vrai si l'évènement vient d'une manette : Android n'a alors plus à s'en servir (le bouton rond fermerait l'application). */
    boolean key(KeyEvent e) {
        InputDevice d = e.getDevice(); boolean named = KeyEvent.isGamepadButton(e.getKeyCode()); if (!named && !(isPad(d) && bit(e.getKeyCode()) != 0)) return false; if (d == null) return true;
        take(d); boolean on = e.getAction() == KeyEvent.ACTION_DOWN; if (on && e.getRepeatCount() > 0) return true; int b = bit(e.getKeyCode()), code = e.getKeyCode();
        if (code == KeyEvent.KEYCODE_BUTTON_L2) leftKey = on; else if (code == KeyEvent.KEYCODE_BUTTON_R2) rightKey = on; else if (on) keys |= b; else keys &= ~b; tell(); return true;
    }

    private static float axis(MotionEvent e, int a, int other) { float v = e.getAxisValue(a); return Math.abs(v) > 0.001f || other < 0 ? v : e.getAxisValue(other); }
    boolean motion(MotionEvent e) {
        if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.getAction() != MotionEvent.ACTION_MOVE || e.getDevice() == null) return false;
        take(e.getDevice()); lx = e.getAxisValue(MotionEvent.AXIS_X); ly = e.getAxisValue(MotionEvent.AXIS_Y); rx = e.getAxisValue(MotionEvent.AXIS_Z); ry = e.getAxisValue(MotionEvent.AXIS_RZ);
        lt = axis(e, MotionEvent.AXIS_LTRIGGER, MotionEvent.AXIS_BRAKE); rt = axis(e, MotionEvent.AXIS_RTRIGGER, MotionEvent.AXIS_GAS); float hx = e.getAxisValue(MotionEvent.AXIS_HAT_X), hy = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
        hat = (hx < -0.5f ? LEFT : hx > 0.5f ? RIGHT : 0) | (hy < -0.5f ? UP : hy > 0.5f ? DOWN : 0); tell(); return true;
    }

    /** Le pavé tactile d'une DualSense arrive comme une souris : son clic devient le clic du pavé. */
    boolean mouse(MotionEvent e) {
        if (id == NONE || !e.isFromSource(InputDevice.SOURCE_MOUSE)) return false; int a = e.getActionMasked(); if (a == MotionEvent.ACTION_DOWN) keys |= TOUCH; else if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) keys &= ~TOUCH; else return true; tell(); return true;
    }

    private void tell() { activity.event("pad", name, keys | hat, lx, ly, rx, ry, Math.max(lt, leftKey ? 1 : 0), Math.max(rt, rightKey ? 1 : 0)); }

    /** @param large, small de 0 à 255. Sans nouvel appel, la vibration s'arrête d'elle-même après une seconde. */
    void rumble(int large, int small) {
        InputDevice d = id == NONE ? null : manager.getInputDevice(id); Vibrator v = d == null ? null : d.getVibrator(); if (v == null || !v.hasVibrator()) return; int force = Math.min(255, Math.max(large, small * 2 / 3));
        if (force < 8) v.cancel(); else if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(1000, v.hasAmplitudeControl() ? force : VibrationEffect.DEFAULT_AMPLITUDE)); else v.vibrate(1000);
    }

    @Override public void onInputDeviceAdded(int i) { if (isPad(manager.getInputDevice(i))) hello(); }
    @Override public void onInputDeviceChanged(int i) { }
    @Override public void onInputDeviceRemoved(int i) { if (i == id) { id = NONE; keys = hat = 0; activity.event("pad-gone"); hello(); } }
}
