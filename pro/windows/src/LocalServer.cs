// Sert les pages de G PLAY PRO à la fenêtre du programme, et rien qu'à elle : adresse 127.0.0.1 et clé tirée à chaque lancement.
// SPDX-License-Identifier: AGPL-3.0-only
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace GPlayPro
{
    /// <summary>Une liaison WebSocket avec la page.</summary>
    public sealed class Link
    {
        readonly NetworkStream stream; readonly object gate = new object();
        public Link(NetworkStream s) { stream = s; }
        public void Text(string s) { byte[] b = Encoding.UTF8.GetBytes(s); Frame(1, b, b.Length); }
        public bool Frame(byte op, byte[] m, int n)
        {
            int head = n < 126 ? 2 : n < 65536 ? 4 : 10; byte[] f = new byte[head + n]; f[0] = (byte)(0x80 | op);
            if (head == 2) f[1] = (byte)n; else if (head == 4) { f[1] = 126; f[2] = (byte)(n >> 8); f[3] = (byte)n; } else { f[1] = 127; f[6] = (byte)(n >> 24); f[7] = (byte)(n >> 16); f[8] = (byte)(n >> 8); f[9] = (byte)n; }
            Buffer.BlockCopy(m, 0, f, head, n);
            try { lock (gate) stream.Write(f, 0, f.Length); return true; } catch (IOException) { return false; } catch (ObjectDisposedException) { return false; }
        }
    }

    public sealed class LocalServer : IDisposable
    {
        readonly TcpListener listener; readonly string folder; volatile bool stop; readonly string host;
        public readonly string Key; public readonly int Port;
        /// <summary>Description de l'appareil, placée dans la page d'accueil.</summary>
        public Func<string> Info;
        /// <summary>La page a parlé, s'est branchée ou est partie (texte null).</summary>
        public Action<Link, string> Talk; public Action<Link> Opened, Closed; public Action<Link, bool> Media;
        public string Url { get { return "http://" + host + "/?k=" + Key; } }

        public LocalServer(int port, string folder)
        {
            this.folder = folder; byte[] k = new byte[18]; using (RandomNumberGenerator r = RandomNumberGenerator.Create()) r.GetBytes(k); Key = BitConverter.ToString(k).Replace("-", "").ToLowerInvariant();
            try { listener = new TcpListener(IPAddress.Loopback, port); listener.Start(16); } catch (SocketException) { listener = new TcpListener(IPAddress.Loopback, 0); listener.Start(16); }
            Port = ((IPEndPoint)listener.LocalEndpoint).Port; host = "127.0.0.1:" + Port; Thread t = new Thread(Run); t.IsBackground = true; t.Name = "Pages"; t.Start();
        }

        void Run()
        {
            while (!stop)
            {
                TcpClient c; try { c = listener.AcceptTcpClient(); } catch (SocketException) { if (stop) return; continue; } catch (ObjectDisposedException) { return; } catch (InvalidOperationException) { return; }
                Thread t = new Thread(delegate() { try { Serve(c); } catch (IOException) { } catch (SocketException) { } catch (ObjectDisposedException) { } catch (Exception e) { Trace.WriteLine("Pages : " + e); } finally { c.Close(); } });
                t.IsBackground = true; t.Name = "Page"; t.Priority = ThreadPriority.AboveNormal; t.Start();
            }
        }

        static bool Same(string a, string b) { if (a == null || a.Length != b.Length) return false; int d = 0; for (int i = 0; i < a.Length; i++) d |= a[i] ^ b[i]; return d == 0; }

        void Serve(TcpClient c)
        {
            c.NoDelay = true; c.ReceiveTimeout = 15000; c.SendTimeout = 4000; c.SendBufferSize = 1 << 20; NetworkStream s = c.GetStream();
            for (int request = 0; request < 200; request++)
            {
                string line; Dictionary<string, string> head; if (!ReadHead(s, out line, out head)) return;
                string[] parts = line.Split(' '); if (parts.Length < 2 || parts[0] != "GET") { Answer(s, 405, "text/plain", new byte[0]); return; }
                string path = parts[1], query = ""; int q = path.IndexOf('?'); if (q >= 0) { query = path.Substring(q + 1); path = path.Substring(0, q); }
                // Un site ouvert dans un navigateur ne doit ni lire ces pages, ni parler au programme
                string h; head.TryGetValue("host", out h); if (h != host) { Answer(s, 403, "text/plain", new byte[0]); return; }
                bool allowed = query.StartsWith("k=") && Same(query.Substring(2).Split('&')[0], Key);
                if (path == "/pont" || path == "/image")
                {
                    string origin, key; head.TryGetValue("origin", out origin); if (!allowed || origin != "http://" + host || !head.TryGetValue("sec-websocket-key", out key)) { Answer(s, 403, "text/plain", new byte[0]); return; }
                    string accept; using (SHA1 sha = SHA1.Create()) accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                    byte[] r = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n"); s.Write(r, 0, r.Length);
                    c.ReceiveTimeout = 0; Link link = new Link(s); bool media = path == "/image"; if (media) Media(link, true); else Opened(link);
                    try { Listen(s, link, media); } finally { if (media) Media(link, false); else Closed(link); } return;
                }
                if (path == "/") path = "/pro/index.html"; byte[] body = Find(path); if (body == null) { Answer(s, 404, "text/plain", new byte[0]); continue; }
                if (path == "/pro/index.html") { if (!allowed) { Answer(s, 403, "text/plain", new byte[0]); return; } body = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(body).Replace("<head>", "<head><script>window.GPLAY_INFO=" + Info().Replace("<", "\\u003c") + "</script>")); }
                Answer(s, 200, TypeOf(path), body);
            }
        }

        static bool Fill(NetworkStream s, byte[] b, int n) { for (int at = 0; at < n; ) { int got = s.Read(b, at, n - at); if (got <= 0) return false; at += got; } return true; }

        void Listen(NetworkStream s, Link link, bool media)
        {
            byte[] h = new byte[8];
            while (!stop)
            {
                if (!Fill(s, h, 2)) return; int op = h[0] & 15, n = h[1] & 127; if ((h[1] & 128) == 0) return;
                if (n == 126) { if (!Fill(s, h, 2)) return; n = h[0] << 8 | h[1]; } else if (n == 127) { if (!Fill(s, h, 8)) return; n = h[4] << 24 | h[5] << 16 | h[6] << 8 | h[7]; if (n < 0 || n > 1 << 20) return; }
                if (!Fill(s, h, 4)) return; byte[] b = new byte[n]; if (!Fill(s, b, n)) return; for (int i = 0; i < n; i++) b[i] ^= h[i & 3];
                if (op == 1 && !media) Talk(link, Encoding.UTF8.GetString(b)); else if (op == 9) link.Frame(10, b, n); else if (op == 8) { link.Frame(8, b, Math.Min(n, 2)); return; }
            }
        }

        static bool ReadHead(NetworkStream s, out string line, out Dictionary<string, string> head)
        {
            line = null; head = new Dictionary<string, string>(); byte[] b = new byte[16384]; int n = 0;
            while (true) { int got = s.Read(b, n, 1); if (got <= 0 || ++n >= b.Length) return false; if (n >= 4 && b[n - 1] == 10 && b[n - 2] == 13 && b[n - 3] == 10 && b[n - 4] == 13) break; }
            string[] lines = Encoding.ASCII.GetString(b, 0, n).Split(new string[] { "\r\n" }, StringSplitOptions.None); line = lines[0];
            for (int i = 1; i < lines.Length; i++) { int k = lines[i].IndexOf(':'); if (k > 0) head[lines[i].Substring(0, k).Trim().ToLowerInvariant()] = lines[i].Substring(k + 1).Trim(); } return true;
        }

        static void Answer(NetworkStream s, int code, string type, byte[] body)
        {
            byte[] b = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + (code == 200 ? " OK" : " Non") + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length + (code == 403 || code == 405 ? "\r\nConnection: close" : "") + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self'; img-src 'self' data: blob:; connect-src 'self' ws://127.0.0.1:*; worker-src 'self' blob:\r\n\r\n");
            byte[] all = new byte[b.Length + body.Length]; Buffer.BlockCopy(b, 0, all, 0, b.Length); Buffer.BlockCopy(body, 0, all, b.Length, body.Length); s.Write(all, 0, all.Length);
        }

        /// <summary>Les pages propres à PRO sont sous /pro ; le reste vient de la manette G PLAY.</summary>
        byte[] Find(string path)
        {
            if (path.Contains("..") || path.Contains("\\") || path.Contains(":") || path.Contains("%")) return null;
            if (folder != null) { string f = Path.Combine(folder, path.StartsWith("/pro/") ? "pro/app" + path.Substring(4) : "mobile/app" + path); return File.Exists(f) ? File.ReadAllBytes(f) : null; }
            using (Stream r = Assembly.GetExecutingAssembly().GetManifestResourceStream("web" + path)) { if (r == null) return null; byte[] b = new byte[r.Length]; int at = 0, got; while ((got = r.Read(b, at, b.Length - at)) > 0) at += got; return b; }
        }

        static string TypeOf(string p)
        {
            switch (Path.GetExtension(p)) { case ".html": return "text/html; charset=utf-8"; case ".js": return "text/javascript; charset=utf-8"; case ".css": return "text/css; charset=utf-8"; case ".json": case ".webmanifest": return "application/json; charset=utf-8"; case ".svg": return "image/svg+xml"; case ".png": return "image/png"; case ".webp": return "image/webp"; case ".woff2": return "font/woff2"; case ".txt": return "text/plain; charset=utf-8"; default: return "application/octet-stream"; }
        }
        public void Dispose() { stop = true; listener.Stop(); }
    }
}
