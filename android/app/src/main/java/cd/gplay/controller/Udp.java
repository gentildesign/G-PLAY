package cd.gplay.controller;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.util.Log;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Messages rapides. Deux prises : une liée au Wi-Fi, une libre.
 * Quand un Wi-Fi n'a pas Internet, Android envoie tout par les données mobiles : la prise liée l'évite.
 * La prise libre sert au partage de connexion (USB, Bluetooth, point d'accès), qu'Android ne présente pas comme un réseau.
 */
final class Udp {
    private record Net(String kind, Inet4Address address, InetAddress broadcast, int prefix) {
        boolean holds(int ip) { int mask = prefix == 0 ? 0 : -1 << (32 - prefix); return (number(address) & mask) == (ip & mask); }
    }

    private final MainActivity activity;
    private final ConnectivityManager manager;
    private volatile DatagramSocket free, wifi;
    private volatile List<LinkAddress> wifiAddresses = List.of();
    private volatile String lastText; private volatile InetAddress lastAddress; private volatile boolean lastOnWifi;
    private int scans;

    private final ConnectivityManager.NetworkCallback watch = new ConnectivityManager.NetworkCallback() {
        private Network now;
        @Override public void onLinkPropertiesChanged(Network n, LinkProperties p) {
            wifiAddresses = p.getLinkAddresses(); lastText = null;
            if (!n.equals(now) || wifi == null) { now = n; DatagramSocket s = socket(); if (s != null) { try { n.bindSocket(s); } catch (IOException e) { Log.w("GPLAY", "Wi-Fi", e); } DatagramSocket old = wifi; wifi = s; listen(s); if (old != null) old.close(); } }
            activity.event("net", networks());
        }
        @Override public void onLost(Network n) { if (!n.equals(now)) return; now = null; wifiAddresses = List.of(); lastText = null; DatagramSocket old = wifi; wifi = null; if (old != null) old.close(); activity.event("net", networks()); }
    };

    Udp(MainActivity a) {
        activity = a; manager = (ConnectivityManager) a.getSystemService(Context.CONNECTIVITY_SERVICE);
        manager.registerNetworkCallback(new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), watch);
    }

    void start() { if (free == null || free.isClosed()) { free = socket(); listen(free); } }

    private static DatagramSocket socket() {
        try { DatagramSocket s = new DatagramSocket(); s.setBroadcast(true); s.setTrafficClass(0xB8); return s; }   // 0xB8 : prioritaire dans la file du Wi-Fi
        catch (SocketException e) { Log.w("GPLAY", "UDP", e); return null; }
    }

    private void listen(DatagramSocket s) {
        if (s == null) return;
        Thread t = new Thread(() -> {
            byte[] b = new byte[1500]; DatagramPacket p = new DatagramPacket(b, b.length);
            while (!s.isClosed()) {
                try { p.setLength(b.length); s.receive(p); if (p.getLength() < 4 || b[0] != 'G' || b[1] != 'P') continue; activity.event("udp", p.getAddress().getHostAddress(), p.getPort(), java.util.Arrays.copyOf(b, p.getLength())); }
                catch (IOException e) { if (s.isClosed()) return; try { Thread.sleep(50); } catch (InterruptedException i) { return; } }
            }
        }, "UDP"); t.setDaemon(true); t.start();
    }

    void send(String text, int port, byte[] b) {
        try {
            if (!text.equals(lastText)) { InetAddress a = InetAddress.getByName(text); int ip = number(a); boolean on = false; for (LinkAddress l : wifiAddresses) if (l.getAddress() instanceof Inet4Address x && new Net("", x, null, l.getPrefixLength()).holds(ip)) on = true; lastAddress = a; lastOnWifi = on; lastText = text; }
            push(lastOnWifi, lastAddress, port, b);
        } catch (IOException e) { Log.v("GPLAY", "envoi", e); }
    }

    private void push(boolean onWifi, InetAddress to, int port, byte[] b) throws IOException {
        DatagramSocket s = onWifi && wifi != null ? wifi : free; if (s != null) s.send(new DatagramPacket(b, b.length, to, port));
    }

    /** Appelle tout le monde ; une fois sur trois, chaque adresse une à une, car certaines box filtrent les appels à tous. */
    void scan(int port, byte[] b) {
        boolean each = ++scans % 3 == 2;
        for (Net n : nets()) {
            boolean onWifi = n.kind.equals("wifi");
            try { if (n.broadcast != null) push(onWifi, n.broadcast, port, b); } catch (IOException e) { Log.v("GPLAY", "appel", e); }
            if (!each || n.prefix < 24 || n.prefix > 30) continue;
            int mask = -1 << (32 - n.prefix), base = number(n.address) & mask, me = number(n.address);
            for (int ip = base + 1; ip < (base | ~mask); ip++) if (ip != me) try { push(onWifi, address(ip), port, b); } catch (IOException e) { break; }
        }
    }

    String networks() {
        JSONArray a = new JSONArray();
        try { for (Net n : nets()) a.put(new JSONObject().put("kind", n.kind).put("address", n.address.getHostAddress()).put("prefix", n.prefix)); } catch (JSONException e) { Log.w("GPLAY", e); }
        return a.toString();
    }

    private List<Net> nets() {
        List<Net> all = new ArrayList<>(); List<InetAddress> wifiNow = new ArrayList<>(); for (LinkAddress l : wifiAddresses) wifiNow.add(l.getAddress());
        try {
            for (NetworkInterface i : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!i.isUp() || i.isLoopback()) continue; String n = i.getName().toLowerCase(Locale.ROOT);
                for (InterfaceAddress x : i.getInterfaceAddresses()) if (x.getAddress() instanceof Inet4Address a) {
                    String kind = wifiNow.contains(a) ? "wifi" : n.startsWith("rndis") || n.startsWith("usb") || n.startsWith("ncm") ? "usb" : n.startsWith("bt") || n.startsWith("bnep") ? "bluetooth" : n.startsWith("wlan") || n.startsWith("ap") || n.startsWith("swlan") || n.startsWith("softap") ? "partage" : n.startsWith("eth") ? "ethernet" : null;
                    if (kind != null) all.add(new Net(kind, a, x.getBroadcast(), x.getNetworkPrefixLength()));
                }
            }
        } catch (SocketException e) { Log.w("GPLAY", e); }
        return all;
    }

    private static int number(InetAddress a) { byte[] b = a.getAddress(); return (b[0] & 255) << 24 | (b[1] & 255) << 16 | (b[2] & 255) << 8 | b[3] & 255; }
    private static InetAddress address(int ip) throws IOException { return InetAddress.getByAddress(new byte[] {(byte) (ip >> 24), (byte) (ip >> 16), (byte) (ip >> 8), (byte) ip}); }

    void close() { manager.unregisterNetworkCallback(watch); if (free != null) free.close(); if (wifi != null) wifi.close(); }
}
