package cd.gplay.controller;

import android.net.Network;
import android.util.Log;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.net.ConnectException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Prises réseau prêtées à la page pour parler à une console. Chacune porte un numéro choisi par la page.
 * Évènements rendus : net-open (numéro), net-data (numéro, octets), net-close (numéro, raison : refus, attente, reseau, fin).
 */
final class Sockets {
    private final MainActivity activity;
    private final Udp routes;
    private final Map<Integer, Closeable> open = new ConcurrentHashMap<>();

    Sockets(MainActivity a, Udp u) { activity = a; routes = u; }

    void tcp(int id, String address, int port) {
        Socket first = new Socket(); open.put(id, first);
        run("Console TCP", () -> {
            String why = "fin"; Socket s = first;
            try {
                InetAddress to = InetAddress.getByName(address); Network n = routes.route(to);
                try { join(s, n, to, port, 2000); }
                catch (IOException e) {
                    // Rien n'est encore parti : on retente aussitôt, par l'autre chemin s'il existe. Une console qui refuse, elle, a bien répondu
                    if (refused(e)) throw e; Socket again = new Socket(); if (!open.replace(id, s, again)) { shut(again); throw e; }
                    note("nouvel essai après " + e); shut(s); s = again; join(s, routes.other(n), to, port, 2700);
                }
                activity.event("net-open", id);
                InputStream in = s.getInputStream(); byte[] b = new byte[4096]; for (int k; (k = in.read(b)) >= 0; ) activity.event("net-data", id, Arrays.copyOf(b, k));
            } catch (SocketTimeoutException e) { why = "attente"; }
            catch (ConnectException e) { why = refused(e) ? "refus" : "attente"; note(String.valueOf(e)); }
            catch (IOException e) { why = "reseau"; if (open.containsKey(id)) note(String.valueOf(e)); }
            end(id, s, why);
        });
    }

    /** Va aussi dans le journal que l'on peut partager : sur une vraie console, c'est la seule trace. */
    private void note(String t) { Log.v("GPLAY", t); activity.event("net-note", t); }
    private static void join(Socket s, Network n, InetAddress to, int port, int patience) throws IOException { if (n != null) n.bindSocket(s); s.setTcpNoDelay(true); s.connect(new InetSocketAddress(to, port), patience); }
    private static boolean refused(IOException e) { return String.valueOf(e.getMessage()).toLowerCase(Locale.ROOT).contains("refused"); }

    /** @param quiet met de côté l'image et le son du jeu : la page de la manette n'a pas à les traiter */
    void udp(int id, String address, int port, boolean quiet) {
        DatagramSocket s; InetAddress to;
        try {
            to = InetAddress.getByName(address); s = new DatagramSocket(); s.setTrafficClass(0xB8); s.setReceiveBufferSize(1 << 19);
            Network n = routes.route(to); if (n != null) n.bindSocket(s); s.connect(to, port); Log.v("GPLAY", "prise " + id + " udp " + address + ":" + port + (n != null ? " par le Wi-Fi" : " par défaut"));
        } catch (IOException e) { Log.v("GPLAY", "console", e); activity.event("net-close", id, "reseau"); return; }
        open.put(id, s); activity.event("net-open", id);
        run("Console UDP", () -> {
            byte[] b = new byte[2048]; DatagramPacket p = new DatagramPacket(b, b.length);
            boolean first = true;
            while (!s.isClosed()) {
                try { p.setLength(b.length); s.receive(p); if (first) { first = false; Log.v("GPLAY", "prise " + id + " : premier message reçu, " + p.getLength()); } int kind = b[0] & 15; if (p.getLength() == 0) continue; if (quiet && (kind == 2 || kind == 3)) activity.media(b, p.getLength()); else activity.event("net-data", id, Arrays.copyOf(b, p.getLength())); }
                // Un port encore fermé en face se signale ici : ce n'est pas une panne, on continue d'écouter
                catch (IOException e) { if (s.isClosed()) return; Log.v("GPLAY", "prise " + id + " : " + e); try { Thread.sleep(20); } catch (InterruptedException i) { return; } }
            }
        });
    }

    /** Appelée par la page, toujours sur le même fil : l'ordre des messages est gardé. */
    void send(int id, byte[] b) {
        Closeable c = open.get(id);
        try { if (c instanceof DatagramSocket u) u.send(new DatagramPacket(b, b.length)); else if (c instanceof Socket t) t.getOutputStream().write(b); }
        catch (IOException e) { Log.v("GPLAY", "console", e); }
    }

    void close(int id) { Closeable c = open.remove(id); if (c != null) shut(c); }
    void closeAll() { for (Integer id : open.keySet()) close(id); }

    private void end(int id, Closeable c, String why) { shut(c); if (open.remove(id) != null) activity.event("net-close", id, why); }
    private static void shut(Closeable c) { try { c.close(); } catch (IOException e) { Log.v("GPLAY", "console", e); } }
    private static void run(String name, Runnable r) { Thread t = new Thread(r, name); t.setDaemon(true); t.start(); }
}
