package cd.gplay.controller;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.SystemClock;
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
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Messages rapides. Deux prises : une liée au Wi-Fi, une libre.
 * Quand un Wi-Fi n'a pas Internet, Android envoie tout par les données mobiles : la prise liée l'évite.
 * La prise libre sert au partage de connexion (USB, Bluetooth, point d'accès), qu'Android ne présente pas comme un réseau.
 * Tant que le PC n'a pas répondu, les deux sont essayées ; ensuite, seule celle qui l'entend sert.
 */
final class Udp {
    private record Net(String kind, Inet4Address address, InetAddress broadcast, int prefix) {}

    private final MainActivity activity;
    private final ConnectivityManager manager;
    private volatile DatagramSocket free, wifi;
    private volatile List<LinkAddress> wifiAddresses = List.of();
    private volatile Network wifiNetwork;
    private static final long FRESH = 1000;   // ms : le PC répond quatre fois par seconde
    private String lastText; private InetAddress lastAddress;
    private DatagramSocket good; private String goodFor = ""; private long heard = -FRESH;
    private final Map<Integer, Integer> scans = new HashMap<>();
    private final Map<String, Long> byWifi = new ConcurrentHashMap<>(), byDefault = new ConcurrentHashMap<>();   // dernière réponse de chaque console, selon le chemin

    private final ConnectivityManager.NetworkCallback watch = new ConnectivityManager.NetworkCallback() {
        private Network now;
        @Override public void onLinkPropertiesChanged(Network n, LinkProperties p) {
            wifiAddresses = p.getLinkAddresses(); wifiNetwork = n;
            if (!n.equals(now) || wifi == null) { now = n; DatagramSocket s = socket(); if (s != null) { try { n.bindSocket(s); } catch (IOException e) { Log.w("GPLAY", "Wi-Fi", e); } DatagramSocket old = wifi; wifi = s; listen(s); if (old != null) old.close(); } }
            activity.event("net", networks());
        }
        @Override public void onLost(Network n) { if (!n.equals(now)) return; now = null; wifiNetwork = null; wifiAddresses = List.of(); DatagramSocket old = wifi; wifi = null; if (old != null) old.close(); activity.event("net", networks()); }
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
                try { p.setLength(b.length); s.receive(p); if (p.getLength() < 4) continue; boolean pc = b[0] == 'G' && b[1] == 'P', console = b[0] == 'H' && b[1] == 'T' && b[2] == 'T' && b[3] == 'P'; if (!pc && !console) continue; String from = p.getAddress().getHostAddress(); if (pc) hear(s, from); else (s == wifi ? byWifi : byDefault).put(from, SystemClock.elapsedRealtime()); activity.event("udp", from, p.getPort(), java.util.Arrays.copyOf(b, p.getLength())); }
                catch (IOException e) { if (s.isClosed()) return; try { Thread.sleep(50); } catch (InterruptedException i) { return; } }
            }
        }, "UDP"); t.setDaemon(true); t.start();
    }

    private synchronized void hear(DatagramSocket s, String from) {
        long now = SystemClock.elapsedRealtime(); boolean same = s == good && from.equals(goodFor);
        if (same || now - heard > FRESH) { good = s; goodFor = from; heard = now; }
    }

    private synchronized DatagramSocket known(String to) { return good != null && !good.isClosed() && to.equals(goodFor) && SystemClock.elapsedRealtime() - heard < FRESH ? good : null; }

    /** Appelée par la page, toujours sur le même fil. */
    void send(String text, int port, byte[] b) {
        try { if (!text.equals(lastText)) { lastAddress = InetAddress.getByName(text); lastText = text; } } catch (IOException e) { Log.v("GPLAY", "adresse", e); return; }
        DatagramSocket s = known(text), w = wifi, f = free;
        if (s != null) { give(s, lastAddress, port, b); return; }
        give(w, lastAddress, port, b); if (f != w) give(f, lastAddress, port, b);
    }

    private static void give(DatagramSocket s, InetAddress to, int port, byte[] b) {
        if (s != null) try { s.send(new DatagramPacket(b, b.length, to, port)); } catch (IOException e) { Log.v("GPLAY", "envoi vers le port " + port + " : " + e.getMessage()); }
    }

    private void push(boolean onWifi, InetAddress to, int port, byte[] b) throws IOException {
        DatagramSocket s = onWifi && wifi != null ? wifi : free; if (s != null) s.send(new DatagramPacket(b, b.length, to, port));
    }

    /** Appelle tout le monde ; une fois sur trois, chaque adresse une à une, car certaines box filtrent les appels à tous. */
    void scan(int port, byte[] b) {
        boolean each = scans.merge(port, 1, Integer::sum) % 3 == 2;
        for (Net n : nets()) {
            boolean onWifi = n.kind.equals("wifi");
            try { if (n.broadcast != null) push(onWifi, n.broadcast, port, b); } catch (IOException e) { Log.v("GPLAY", "appel", e); }
            if (!each || n.prefix < 24 || n.prefix > 30) continue;
            int mask = -1 << (32 - n.prefix), base = number(n.address) & mask, me = number(n.address);
            for (int ip = base + 1; ip < (base | ~mask); ip++) if (ip != me) try { push(onWifi, address(ip), port, b); } catch (IOException e) { break; }
        }
    }

    /** Le chemin par lequel cette console vient de répondre. Sans réponse récente, le Wi-Fi si l'adresse s'y trouve ; null laisse Android choisir, vers un câble ou un point d'accès. */
    Network route(InetAddress to) {
        long w = byWifi.getOrDefault(to.getHostAddress(), 0L), d = byDefault.getOrDefault(to.getHostAddress(), 0L), last = Math.max(w, d);
        if (last > 0 && SystemClock.elapsedRealtime() - last < 60000) return d - w > 7000 ? null : wifiNetwork;
        if (to instanceof Inet4Address) for (LinkAddress l : wifiAddresses) if (l.getAddress() instanceof Inet4Address a && l.getPrefixLength() > 0 && (number(a) ^ number(to)) >>> (32 - l.getPrefixLength()) == 0) return wifiNetwork;
        return null;
    }

    /** L'autre chemin, quand le premier ne mène nulle part. */
    Network other(Network tried) { return tried == null ? wifiNetwork : null; }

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
