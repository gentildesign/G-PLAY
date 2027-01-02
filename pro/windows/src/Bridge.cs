// Ce que la page peut demander à l'ordinateur : des prises réseau, ses réglages, le presse-papiers. Les mêmes gestes que sur Android.
// Messages : ["nom", valeurs…] dans les deux sens ; les octets y voyagent en texte, un caractère par octet.
// SPDX-License-Identifier: AGPL-3.0-only
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace GPlayPro
{
    public sealed class Bridge : IDisposable
    {
        const string Lookup = "psn.flipscreen.games";
        static readonly Encoding Latin = Encoding.GetEncoding(28591);
        readonly string folder; readonly Dictionary<int, IDisposable> open = new Dictionary<int, IDisposable>(); readonly Socket finder; volatile Link page, media; readonly JavaScriptSerializer json = new JavaScriptSerializer();
        /// <summary>La page demande à fermer le programme.</summary>
        public Action Quit = delegate { }; public volatile int Pages; public long MediaPackets;

        public Bridge(string folder)
        {
            this.folder = folder; finder = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp); finder.EnableBroadcast = true; Deaf(finder); finder.Bind(new IPEndPoint(IPAddress.Any, 0)); Start("Recherche", Hear);
        }

        static void Start(string name, ThreadStart f) { Thread t = new Thread(f); t.IsBackground = true; t.Name = name; t.Start(); }
        /// <summary>Sans cela, Windows coupe une prise UDP dès qu'un port fermé répond.</summary>
        static void Deaf(Socket s) { try { s.IOControl(unchecked((int)0x9800000C), new byte[4], null); } catch (SocketException) { } }

        // ------------------------------------------------------------ page

        public void Opened(Link l) { CloseAll(); page = l; Pages++; }
        public void Closed(Link l) { if (page == l) { page = null; CloseAll(); Awake(false); } Pages--; }
        public void Media(Link l, bool on) { if (on) media = l; else if (media == l) media = null; }
        void Event(params object[] a) { Link l = page; if (l == null) return; string s; lock (json) s = json.Serialize(a); l.Text(s); }

        public void Talk(Link l, string text)
        {
            if (l != page) return; object[] m; lock (json) m = (json.DeserializeObject(text) as object[]) ?? new object[] { "" };
            string what = m[0] as string;
            try
            {
                switch (what)
                {
                    case "netSend": Send((int)m[1], Latin.GetBytes((string)m[2])); break;
                    case "netOpen": { int id = (int)m[1]; string to = (string)m[3]; int port = (int)m[4]; if ((string)m[2] == "tcp") Tcp(id, to, port); else Udp(id, to, port, m.Length > 5 && m[5] is bool && (bool)m[5]); break; }
                    case "netClose": Close((int)m[1]); break;
                    case "udpSend": finder.SendTo(Latin.GetBytes((string)m[3]), new IPEndPoint(IPAddress.Parse((string)m[1]), (int)m[2])); break;
                    case "udpScan": Scan((int)m[1], Latin.GetBytes((string)m[2])); break;
                    case "networks": Event("net", Networks()); break;
                    case "account": { string name = (string)m[1]; Start("Compte", delegate { Event("account", Account(name)); }); break; }
                    case "browse": { string site = (string)m[1]; if (site == Lookup || site == "psnaccountid.com" || site == "github.com/gentildesign/G-PLAY") Process.Start("https://" + site); break; }
                    case "share": Clip((string)m[1]); break;
                    case "paste": Event("paste", Clip(null)); break;
                    case "keep": Vault.Write(folder, (string)m[1]); break;
                    case "keepAwake": Awake((bool)m[1]); break;
                    case "quit": Quit(); break;
                }
            }
            catch (SocketException e) { Trace.WriteLine(what + " : " + e.SocketErrorCode); } catch (InvalidCastException) { Trace.WriteLine(what + " : demande illisible"); } catch (IndexOutOfRangeException) { Trace.WriteLine(what + " : demande incomplète"); } catch (FormatException) { Trace.WriteLine(what + " : adresse illisible"); } catch (ObjectDisposedException) { }
        }

        // ------------------------------------------------------------ recherche de consoles

        void Hear()
        {
            byte[] b = new byte[2048]; EndPoint from = new IPEndPoint(IPAddress.Any, 0);
            while (true) { int n; try { n = finder.ReceiveFrom(b, ref from); } catch (SocketException) { Thread.Sleep(5); continue; } catch (ObjectDisposedException) { return; } if (n >= 4 && b[0] == 'H' && b[1] == 'T' && b[2] == 'T' && b[3] == 'P') Event("udp", ((IPEndPoint)from).Address.ToString(), ((IPEndPoint)from).Port, Latin.GetString(b, 0, n)); }
        }

        sealed class Net { public string Kind; public byte[] Address, Mask; }
        static List<Net> Cards()
        {
            List<Net> list = new List<Net>();
            foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                string d = (n.Description + " " + n.Name).ToLowerInvariant(); string kind = d.Contains("bluetooth") ? "bluetooth" : n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? "wifi" : d.Contains("ndis") || d.Contains("apple mobile") ? "usb" : "ethernet";
                foreach (UnicastIPAddressInformation u in n.GetIPProperties().UnicastAddresses) { if (u.Address.AddressFamily != AddressFamily.InterNetwork || u.IPv4Mask == null) continue; Net x = new Net(); x.Kind = kind; x.Address = u.Address.GetAddressBytes(); x.Mask = u.IPv4Mask.GetAddressBytes(); list.Add(x); }
            }
            return list;
        }
        static string Networks()
        {
            List<string> l = new List<string>(); foreach (Net n in Cards()) { int bits = 0; foreach (byte m in n.Mask) for (int i = 0; i < 8; i++) bits += m >> i & 1; l.Add("{\"kind\":\"" + n.Kind + "\",\"address\":\"" + new IPAddress(n.Address) + "\",\"prefix\":" + bits + "}"); } return "[" + string.Join(",", l.ToArray()) + "]";
        }
        void Scan(int port, byte[] b)
        {
            foreach (Net n in Cards()) { byte[] a = new byte[4]; for (int i = 0; i < 4; i++) a[i] = (byte)(n.Address[i] | ~n.Mask[i]); try { finder.SendTo(b, new IPEndPoint(new IPAddress(a), port)); } catch (SocketException) { } }
            try { finder.SendTo(b, new IPEndPoint(IPAddress.Broadcast, port)); } catch (SocketException) { }
        }

        // ------------------------------------------------------------ prises réseau

        void Keep(int id, IDisposable s) { lock (open) open[id] = s; }
        bool Forget(int id) { lock (open) return open.Remove(id); }
        void Close(int id) { IDisposable s; lock (open) { if (!open.TryGetValue(id, out s)) return; open.Remove(id); } s.Dispose(); }
        void CloseAll() { List<IDisposable> l; lock (open) { l = new List<IDisposable>(open.Values); open.Clear(); } foreach (IDisposable s in l) s.Dispose(); }
        void Send(int id, byte[] b) { IDisposable s; lock (open) open.TryGetValue(id, out s); Socket k = s as Socket; if (k != null) k.Send(b); }

        void Tcp(int id, string address, int port)
        {
            Socket s = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp); s.NoDelay = true; Keep(id, s);
            Start("Console TCP", delegate
            {
                string why = "fin";
                try
                {
                    IAsyncResult r = s.BeginConnect(new IPEndPoint(IPAddress.Parse(address), port), null, null); if (!r.AsyncWaitHandle.WaitOne(5000)) { why = "attente"; s.Dispose(); } else { s.EndConnect(r); Event("net-open", id); byte[] b = new byte[8192]; for (int n; (n = s.Receive(b)) > 0; ) Event("net-data", id, Latin.GetString(b, 0, n)); }
                }
                catch (SocketException e) { why = e.SocketErrorCode == SocketError.ConnectionRefused ? "refus" : e.SocketErrorCode == SocketError.TimedOut || e.SocketErrorCode == SocketError.HostUnreachable || e.SocketErrorCode == SocketError.NetworkUnreachable ? "attente" : "reseau"; Event("net-note", "TCP " + e.SocketErrorCode); }
                catch (ObjectDisposedException) { } catch (FormatException) { why = "reseau"; }
                s.Dispose(); if (Forget(id)) Event("net-close", id, why);
            });
        }

        /// <param name="stream">vrai pour la séance elle-même : ses paquets d'image et de son sont détournés vers le décodeur</param>
        void Udp(int id, string address, int port, bool stream)
        {
            Socket s = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp); s.ReceiveBufferSize = 1 << 22; Deaf(s);
            try { s.Connect(new IPEndPoint(IPAddress.Parse(address), port)); } catch (SocketException) { s.Dispose(); Event("net-close", id, "reseau"); return; }
            Keep(id, s); Event("net-open", id);
            Thread t = new Thread(delegate()
            {
                byte[] b = new byte[4096];
                while (true)
                {
                    int n; try { n = s.Receive(b); } catch (SocketException) { if (!Known(id, s)) return; Thread.Sleep(2); continue; } catch (ObjectDisposedException) { return; } if (n <= 0) continue;
                    // L'image (2) et le son (3) vont droit au décodeur, sans passer par les commandes
                    int kind = b[0] & 15; if (stream && (kind == 2 || kind == 3)) { Link m = media; if (m != null) { m.Frame(2, b, n); Interlocked.Increment(ref MediaPackets); } } else Event("net-data", id, Latin.GetString(b, 0, n));
                }
            });
            t.IsBackground = true; t.Name = "Console UDP"; t.Priority = ThreadPriority.Highest; t.Start();
        }
        bool Known(int id, IDisposable s) { IDisposable x; lock (open) return open.TryGetValue(id, out x) && x == s; }

        // ------------------------------------------------------------ autres services

        /// <summary>Demande le numéro public d'un compte PlayStation, depuis son pseudo. Rien d'autre n'est envoyé.</summary>
        static string Account(string name)
        {
            try { ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072; HttpWebRequest r = (HttpWebRequest)WebRequest.Create("https://" + Lookup + "/search.php?username=" + Uri.EscapeDataString(name)); r.UserAgent = "G-PLAY"; r.Timeout = 12000; using (WebResponse a = r.GetResponse()) using (StreamReader s = new StreamReader(a.GetResponseStream(), Encoding.UTF8)) { char[] c = new char[8192]; int n = s.ReadBlock(c, 0, c.Length); return new string(c, 0, n); } }
            catch (WebException e) { Trace.WriteLine("compte : " + e.Status); return ""; } catch (IOException) { return ""; }
        }

        static string Clip(string text)
        {
            string got = ""; Thread t = new Thread(delegate() { try { if (text != null) System.Windows.Forms.Clipboard.SetText(text); else got = System.Windows.Forms.Clipboard.GetText(); } catch (ExternalException) { } catch (ArgumentException) { } }); t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join(1500); return got.Length > 400 ? got.Substring(0, 400) : got;
        }

        [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
        readonly BlockingCollection<bool> wishes = new BlockingCollection<bool>(); Thread keeper;
        /// <summary>Garde l'écran allumé pendant le jeu. Windows attache cette demande au fil qui la fait : un seul fil s'en charge.</summary>
        void Awake(bool on) { if (keeper == null) { keeper = new Thread(delegate() { foreach (bool w in wishes.GetConsumingEnumerable()) SetThreadExecutionState(w ? 0x80000003 : 0x80000000); }); keeper.IsBackground = true; keeper.Name = "Écran allumé"; keeper.Start(); } wishes.Add(on); }

        public void Dispose() { CloseAll(); finder.Dispose(); }
    }

    /// <summary>Réglages et clés des consoles, chiffrés par Windows pour ce seul compte.</summary>
    public static class Vault
    {
        static readonly byte[] Salt = Encoding.ASCII.GetBytes("G PLAY PRO"); static readonly object gate = new object();
        static string Place(string folder) { return Path.Combine(folder, "reglages.dat"); }
        public static void Write(string folder, string text)
        {
            lock (gate) try { byte[] b = ProtectedData.Protect(Encoding.UTF8.GetBytes(text), Salt, DataProtectionScope.CurrentUser); string f = Place(folder), t = f + ".neuf"; File.WriteAllBytes(t, b); if (File.Exists(f)) File.Replace(t, f, null); else File.Move(t, f); } catch (IOException e) { Trace.WriteLine("réglages : " + e.Message); } catch (CryptographicException e) { Trace.WriteLine("réglages : " + e.Message); }
        }
        public static string Read(string folder)
        {
            lock (gate) try { string f = Place(folder); return File.Exists(f) ? Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(f), Salt, DataProtectionScope.CurrentUser)) : null; } catch (IOException) { return null; } catch (CryptographicException) { return null; }
        }
    }
}
