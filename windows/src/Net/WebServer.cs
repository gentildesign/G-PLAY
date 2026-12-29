// Sert la manette à un navigateur (iPhone sans installation) et reçoit ses commandes par WebSocket.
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
using System.Web.Script.Serialization;
using GPlay.Core;

namespace GPlay.Net
{
    public sealed class WebServer : IDisposable
    {
        sealed class Link : ILink
        {
            public readonly NetworkStream Stream; readonly IPEndPoint from; string medium; readonly object gate = new object();
            public Link(NetworkStream s, IPEndPoint e) { Stream = s; from = e; }
            public string Medium { get { return medium ?? (medium = NetworkMap.MediumOf(from.Address)); } }
            public string Address { get { return from.ToString(); } }
            public void Send(byte[] m) { Frame(2, m, m.Length); }
            public void Frame(byte opcode, byte[] m, int length)
            {
                // Les messages font moins de 300 octets
                int head = length < 126 ? 2 : 4; byte[] f = new byte[head + length];
                f[0] = (byte)(0x80 | opcode);
                if (head == 2) f[1] = (byte)length; else { f[1] = 126; f[2] = (byte)(length >> 8); f[3] = (byte)length; }
                Buffer.BlockCopy(m, 0, f, head, length);
                try { lock (gate) Stream.Write(f, 0, f.Length); } catch (IOException) { } catch (ObjectDisposedException) { }
            }
        }

        readonly TcpListener listener; readonly Engine engine; readonly string folder;
        readonly Dictionary<string, byte[]> cache = new Dictionary<string, byte[]>();
        int open; volatile bool stop;

        /// <param name="folder">Dossier des pages, ou null pour celles incluses dans le programme.</param>
        public WebServer(Engine engine, IPAddress bind, int port, string folder)
        {
            this.engine = engine; this.folder = folder;
            listener = new TcpListener(bind, port);
            listener.Start(16);
            Thread t = new Thread(Run); t.IsBackground = true; t.Name = "Web"; t.Start();
        }

        void Run()
        {
            while (!stop)
            {
                TcpClient c;
                try { c = listener.AcceptTcpClient(); } catch (SocketException) { if (stop) return; Thread.Sleep(20); continue; } catch (ObjectDisposedException) { return; } catch (InvalidOperationException) { return; }
                if (Interlocked.Increment(ref open) > 48) { Interlocked.Decrement(ref open); c.Close(); continue; }
                Thread t = new Thread(delegate()
                {
                    try { Serve(c); } catch (IOException) { } catch (SocketException) { } catch (ObjectDisposedException) { } catch (Exception e) { Trace.WriteLine("Web : " + e); }
                    finally { c.Close(); Interlocked.Decrement(ref open); }
                });
                t.IsBackground = true; t.Name = "Web client"; t.Priority = ThreadPriority.AboveNormal; t.Start();
            }
        }

        void Serve(TcpClient c)
        {
            c.NoDelay = true; c.ReceiveTimeout = 8000; c.SendTimeout = 4000;
            NetworkStream s = c.GetStream(); IPEndPoint from = (IPEndPoint)c.Client.RemoteEndPoint;
            for (int request = 0; request < 100; request++)
            {
                string line; Dictionary<string, string> head;
                if (!ReadHead(s, out line, out head)) return;
                string[] parts = line.Split(' ');
                if (parts.Length < 2 || parts[0] != "GET") { Answer(s, 405, "text/plain", Encoding.UTF8.GetBytes("GET seulement"), false); return; }
                string path = parts[1]; int q = path.IndexOf('?'); if (q >= 0) path = path.Substring(0, q);
                string host; head.TryGetValue("host", out host);
                // Un site web ouvert sur ce PC ne doit pas pouvoir se faire passer pour un téléphone
                if (!HostIsPlain(host)) { Answer(s, 403, "text/plain", Encoding.UTF8.GetBytes("Adresse refusee"), false); return; }
                string upgrade;
                if (path == "/ws" && head.TryGetValue("upgrade", out upgrade) && upgrade.ToLowerInvariant() == "websocket")
                {
                    string origin, key;
                    if (head.TryGetValue("origin", out origin) && origin != "http://" + host) { Answer(s, 403, "text/plain", new byte[0], false); return; }
                    if (!head.TryGetValue("sec-websocket-key", out key)) return;
                    string accept; using (SHA1 sha = SHA1.Create()) accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                    byte[] r = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
                    s.Write(r, 0, r.Length);
                    c.ReceiveTimeout = 15000;
                    Link link = new Link(s, from);
                    try { Talk(link); } finally { engine.LinkClosed(link); }
                    return;
                }
                if (path == "/etat.json")
                {
                    // Diagnostic, lisible seulement depuis ce PC
                    if (!IPAddress.IsLoopback(from.Address)) { Answer(s, 403, "text/plain", new byte[0], false); return; }
                    Answer(s, 200, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(engine.Snapshot())), true); continue;
                }
                // L'application Android, si elle est posée à côté du programme : le téléphone la prend ici, sans Internet
                string apk = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "G-PLAY.apk");
                if (path == "/application.json") { Answer(s, 200, "application/json; charset=utf-8", Encoding.UTF8.GetBytes("{\"apk\":" + (File.Exists(apk) ? "true" : "false") + "}"), true); continue; }
                if (path == "/G-PLAY.apk" && File.Exists(apk)) { Answer(s, 200, "application/vnd.android.package-archive", File.ReadAllBytes(apk), false); return; }
                // La page qui montre ce qu'un jeu web reçoit
                if (path == "/essai-web") { using (Stream r = Assembly.GetExecutingAssembly().GetManifestResourceStream("essai-web.html")) { byte[] p = new byte[r.Length]; r.Read(p, 0, p.Length); Answer(s, 200, "text/html; charset=utf-8", p, true); } continue; }
                if (path == "/") path = "/index.html";
                byte[] body = Find(path);
                if (body == null) Answer(s, 404, "text/plain", Encoding.UTF8.GetBytes("Introuvable"), true); else Answer(s, 200, TypeOf(path), body, true);
            }
        }

        static bool HostIsPlain(string host)
        {
            if (string.IsNullOrEmpty(host)) return false;
            int colon = host.LastIndexOf(':'); string h = colon > 0 ? host.Substring(0, colon) : host;
            IPAddress ip;
            return h == "localhost" || IPAddress.TryParse(h, out ip) || string.Equals(h, Environment.MachineName, StringComparison.OrdinalIgnoreCase) || string.Equals(h, Environment.MachineName + ".local", StringComparison.OrdinalIgnoreCase);
        }

        static bool ReadHead(NetworkStream s, out string line, out Dictionary<string, string> head)
        {
            line = null; head = new Dictionary<string, string>();
            byte[] b = new byte[8192]; int n = 0;
            while (true)
            {
                int got = s.Read(b, n, 1);
                if (got <= 0 || ++n >= b.Length) return false;
                if (n >= 4 && b[n - 1] == 10 && b[n - 2] == 13 && b[n - 3] == 10 && b[n - 4] == 13) break;
            }
            string[] lines = Encoding.ASCII.GetString(b, 0, n).Split(new string[] { "\r\n" }, StringSplitOptions.None);
            line = lines[0];
            for (int i = 1; i < lines.Length; i++) { int k = lines[i].IndexOf(':'); if (k > 0) head[lines[i].Substring(0, k).Trim().ToLowerInvariant()] = lines[i].Substring(k + 1).Trim(); }
            return true;
        }

        static bool Fill(NetworkStream s, byte[] b, int n)
        {
            for (int at = 0; at < n; ) { int got = s.Read(b, at, n - at); if (got <= 0) return false; at += got; }
            return true;
        }

        void Talk(Link link)
        {
            byte[] h = new byte[4], b = new byte[1024]; NetworkStream s = link.Stream;
            while (!stop)
            {
                if (!Fill(s, h, 2)) return;
                int op = h[0] & 15, n = h[1] & 127; bool masked = (h[1] & 128) != 0;
                if (n == 126) { byte[] x = new byte[2]; if (!Fill(s, x, 2)) return; n = x[0] << 8 | x[1]; }
                // Un message GPP est court et toujours masqué par le navigateur : le reste n'est pas pour nous
                if (n > b.Length || !masked) return;
                if (!Fill(s, h, 4) || !Fill(s, b, n)) return;
                for (int i = 0; i < n; i++) b[i] ^= h[i & 3];
                if (op == 2) engine.Receive(link, b, n);
                else if (op == 9) link.Frame(10, b, n);
                else if (op == 8) { link.Frame(8, b, Math.Min(n, 2)); return; }
            }
        }

        static void Answer(NetworkStream s, int code, string type, byte[] body, bool keep)
        {
            string h = "HTTP/1.1 " + code + (code == 200 ? " OK" : " Non") + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length
                + "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nReferrer-Policy: no-referrer\r\nConnection: " + (keep ? "keep-alive" : "close") + "\r\n\r\n";
            byte[] b = Encoding.ASCII.GetBytes(h);
            byte[] all = new byte[b.Length + body.Length]; Buffer.BlockCopy(b, 0, all, 0, b.Length); Buffer.BlockCopy(body, 0, all, b.Length, body.Length);
            s.Write(all, 0, all.Length);
        }

        byte[] Find(string path)
        {
            if (path.Contains("..") || path.Contains("\\") || path.Contains(":") || path.Contains("%")) return null;
            if (folder != null) { string f = Path.Combine(folder, path.TrimStart('/')); return File.Exists(f) ? File.ReadAllBytes(f) : null; }
            lock (cache)
            {
                byte[] r; if (cache.TryGetValue(path, out r)) return r;
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("web" + path))
                {
                    if (s != null) { r = new byte[s.Length]; int at = 0, got; while ((got = s.Read(r, at, r.Length - at)) > 0) at += got; }
                }
                // Une adresse inconnue n'est pas gardée : la mémoire ne grossit pas
                if (r != null) cache[path] = r;
                return r;
            }
        }

        static string TypeOf(string p)
        {
            switch (Path.GetExtension(p))
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "text/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".webmanifest": case ".json": return "application/json; charset=utf-8";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".webp": return "image/webp";
                case ".mp4": return "video/mp4";
                default: return "application/octet-stream";
            }
        }

        public void Dispose() { stop = true; listener.Stop(); }
    }
}
