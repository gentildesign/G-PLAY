// SPDX-License-Identifier: AGPL-3.0-only
package cd.gplay.controller;

import android.os.Process;
import android.util.Base64;
import android.util.Log;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.Locale;

/**
 * Porte l'image et le son jusqu'au décodeur de la page, sans passer par le fil d'affichage ni par les commandes.
 * Une liaison WebSocket sur 127.0.0.1, avec une clé tirée à chaque lancement : aucune autre application ne peut la prendre.
 * Si la page ne peut pas l'ouvrir, elle vient chercher les paquets elle-même (pull).
 */
final class MediaLink {
    private static final int MOST = 1500;   // paquets gardés pour pull : environ une seconde d'image
    private final String origin, key;
    private ServerSocket server;
    private volatile OutputStream out;
    private final ArrayDeque<byte[]> waiting = new ArrayDeque<>();
    private final ThreadLocal<Boolean> fast = new ThreadLocal<>();
    private volatile boolean pulled;

    MediaLink(String origin) {
        this.origin = origin; byte[] k = new byte[18]; new SecureRandom().nextBytes(k); StringBuilder s = new StringBuilder(); for (byte b : k) s.append(String.format(Locale.ROOT, "%02x", b)); key = s.toString();
        try { server = new ServerSocket(0, 4, InetAddress.getByAddress(new byte[] {127, 0, 0, 1})); Thread t = new Thread(this::accept, "Image"); t.setDaemon(true); t.start(); } catch (IOException e) { Log.w("GPLAY", "image", e); }
    }

    /** L'adresse donnée à la page, ou null : elle viendra alors chercher les paquets. */
    String url() { return server == null ? null : "ws://127.0.0.1:" + server.getLocalPort() + "/image?k=" + key; }

    private void accept() {
        while (!server.isClosed()) {
            try { Socket s = server.accept(); Thread t = new Thread(() -> { try { serve(s); } catch (IOException | GeneralSecurityException e) { Log.v("GPLAY", "image", e); } finally { try { s.close(); } catch (IOException e) { Log.v("GPLAY", "image", e); } } }, "Image liaison"); t.setDaemon(true); t.start(); }
            catch (IOException e) { if (server.isClosed()) return; Log.v("GPLAY", "image", e); }
        }
    }

    private void serve(Socket s) throws IOException, GeneralSecurityException {
        s.setTcpNoDelay(true); s.setSendBufferSize(1 << 20); s.setSoTimeout(5000); InputStream in = s.getInputStream(); StringBuilder head = new StringBuilder();
        for (int c; head.indexOf("\r\n\r\n") < 0; head.append((char) c)) if ((c = in.read()) < 0 || head.length() > 8192) return;
        String[] lines = head.toString().split("\r\n"); String from = "", challenge = ""; for (String l : lines) { String low = l.toLowerCase(Locale.ROOT); if (low.startsWith("origin:")) from = l.substring(7).trim(); if (low.startsWith("sec-websocket-key:")) challenge = l.substring(18).trim(); }
        String[] ask = lines[0].split(" "); OutputStream o = s.getOutputStream();
        if (ask.length < 2 || !MessageDigest.isEqual(ask[1].getBytes(StandardCharsets.US_ASCII), ("/image?k=" + key).getBytes(StandardCharsets.US_ASCII)) || !from.equals(origin) || challenge.isEmpty()) { o.write("HTTP/1.1 403 Non\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII)); return; }
        String accept = Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest((challenge + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(StandardCharsets.US_ASCII)), Base64.NO_WRAP);
        o.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII)); s.setSoTimeout(0); out = o; Log.v("GPLAY", "image : décodeur relié");
        // La page n'envoie rien ici : lire sert seulement à savoir quand elle part
        byte[] b = new byte[256]; try { while (in.read(b) >= 0) { } } finally { if (out == o) out = null; }
    }

    /** Appelée par le fil qui reçoit les paquets de la console : ils repartent aussitôt. */
    void push(byte[] b, int n) {
        if (fast.get() == null) { fast.set(true); Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_DISPLAY); } OutputStream o = out;
        if (o != null) {
            byte[] f; if (n < 126) { f = new byte[n + 2]; f[1] = (byte) n; System.arraycopy(b, 0, f, 2, n); } else { f = new byte[n + 4]; f[1] = 126; f[2] = (byte) (n >> 8); f[3] = (byte) n; System.arraycopy(b, 0, f, 4, n); } f[0] = (byte) 0x82;
            try { o.write(f); return; } catch (IOException e) { Log.v("GPLAY", "image", e); if (out == o) out = null; }
        }
        byte[] copy = new byte[n + 2]; copy[0] = (byte) (n >> 8); copy[1] = (byte) n; System.arraycopy(b, 0, copy, 2, n); synchronized (waiting) { waiting.add(copy); while (waiting.size() > (pulled ? MOST : 200)) waiting.poll(); }
    }

    /** Rend les paquets en attente, chacun précédé de sa longueur sur deux caractères. */
    String pull() { pulled = true; StringBuilder s = new StringBuilder(); synchronized (waiting) { for (byte[] b; (b = waiting.poll()) != null; ) s.append(new String(b, StandardCharsets.ISO_8859_1)); } return s.toString(); }

    void close() { try { if (server != null) server.close(); } catch (IOException e) { Log.v("GPLAY", "image", e); } }
}
