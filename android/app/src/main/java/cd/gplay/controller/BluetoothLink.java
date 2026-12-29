package cd.gplay.controller;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Liaison Bluetooth directe avec le PC, sans aucun réseau. Chaque message est précédé de sa longueur sur 2 octets. */
@SuppressLint("MissingPermission")   // vérifiée par allowed()
final class BluetoothLink {
    private static final UUID SERVICE = UUID.fromString("7b1f6d0e-5a0c-4a53-9f1e-2f6b1c9d4e10");
    private final MainActivity activity;
    private final BluetoothAdapter adapter;
    private volatile Line line;

    private static final class Line { BluetoothSocket socket; final BlockingQueue<byte[]> queue = new ArrayBlockingQueue<>(16); volatile boolean closed; }

    BluetoothLink(MainActivity a) { activity = a; BluetoothManager m = (BluetoothManager) a.getSystemService(Context.BLUETOOTH_SERVICE); adapter = m == null ? null : m.getAdapter(); }

    boolean present() { return adapter != null; }
    private boolean allowed() { return Build.VERSION.SDK_INT < 31 || activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED; }
    String state() { return adapter == null ? "absent" : !allowed() ? "permission" : adapter.isEnabled() ? "ok" : "coupe"; }
    void ask() { if (Build.VERSION.SDK_INT >= 31 && !allowed()) activity.requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, MainActivity.ASK_BLUETOOTH); }

    /** Les ordinateurs déjà associés. */
    String list() {
        JSONArray a = new JSONArray(); if (!state().equals("ok")) return a.toString();
        try {
            for (BluetoothDevice d : adapter.getBondedDevices()) {
                BluetoothClass c = d.getBluetoothClass(); int major = c == null ? BluetoothClass.Device.Major.UNCATEGORIZED : c.getMajorDeviceClass();
                if (major == BluetoothClass.Device.Major.COMPUTER || major == BluetoothClass.Device.Major.UNCATEGORIZED) a.put(new JSONObject().put("name", d.getName() == null ? "Ordinateur" : d.getName()).put("address", d.getAddress()));
            }
        } catch (JSONException e) { Log.w("GPLAY", e); }
        return a.toString();
    }

    synchronized void open(String address) {
        // La page redemande tant que ce n'est pas ouvert : une tentative en cours continue
        if (line != null && !line.closed) return;
        if (!state().equals("ok") || !BluetoothAdapter.checkBluetoothAddress(address)) { activity.event("bt-close"); return; }
        Line l = line = new Line(); BluetoothDevice d = adapter.getRemoteDevice(address);
        Thread t = new Thread(() -> run(l, d), "Bluetooth"); t.setDaemon(true); t.start();
    }

    private void run(Line l, BluetoothDevice d) {
        try {
            l.socket = d.createRfcommSocketToServiceRecord(SERVICE); if (l.closed) return;
            l.socket.connect(); InputStream in = l.socket.getInputStream(); OutputStream out = l.socket.getOutputStream();
            Thread w = new Thread(() -> { try { while (!l.closed) { byte[] b = l.queue.take(), f = new byte[b.length + 2]; f[0] = (byte) b.length; f[1] = (byte) (b.length >> 8); System.arraycopy(b, 0, f, 2, b.length); out.write(f); } } catch (IOException e) { end(l); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }, "Bluetooth envoi"); w.setDaemon(true); w.start();
            if (line == l) activity.event("bt-open");
            byte[] h = new byte[2];
            while (fill(in, h, 2)) { int n = h[0] & 255 | (h[1] & 255) << 8; if (n > 2048) break; byte[] b = new byte[n]; if (!fill(in, b, n)) break; if (line == l) activity.event("bt-data", (Object) b); }
            w.interrupt();
        } catch (IOException e) { Log.i("GPLAY", "Bluetooth : " + e.getMessage()); } finally { end(l); }
    }

    private static boolean fill(InputStream in, byte[] b, int n) throws IOException { for (int at = 0; at < n; ) { int got = in.read(b, at, n - at); if (got < 0) return false; at += got; } return true; }

    void send(byte[] b) {
        Line l = line; if (l == null || l.closed) return;
        // Liaison engorgée : la plus vieille commande cède sa place, l'état complet suit de toute façon
        while (!l.queue.offer(b)) l.queue.poll();
    }

    private void end(Line l) { boolean first; synchronized (this) { first = !l.closed; l.closed = true; if (line == l) line = null; } try { if (l.socket != null) l.socket.close(); } catch (IOException e) { Log.v("GPLAY", "fermeture", e); } if (first) activity.event("bt-close"); }

    void close() {
        Line l; synchronized (this) { l = line; line = null; if (l == null) return; }
        // Le temps que l'adieu parte
        Thread t = new Thread(() -> { try { Thread.sleep(120); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } l.closed = true; try { if (l.socket != null) l.socket.close(); } catch (IOException e) { Log.v("GPLAY", "fermeture", e); } }); t.setDaemon(true); t.start();
    }
}
