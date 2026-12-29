// L'iPhone par câble, sans partage de connexion ni données mobiles.
// Le service d'Apple (installé avec iTunes ou « Appareils Apple ») ouvre un tunnel vers l'application, qui attend sur un port.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using GPlay.Core;

namespace GPlay.Net
{
    public sealed class IphoneCable : IDisposable
    {
        /// <summary>Port sur lequel l'application iOS attend le PC.</summary>
        public const int PhonePort = 47802;
        readonly Engine engine; readonly int service; readonly HashSet<int> busy = new HashSet<int>(); readonly ManualResetEvent stop = new ManualResetEvent(false);
        volatile bool available; volatile int phones;

        /// <summary>Le service d'Apple répond sur ce PC.</summary>
        public bool Available { get { return available; } }
        /// <summary>iPhone et iPad branchés par câble.</summary>
        public int Phones { get { return phones; } }

        public IphoneCable(Engine engine, int servicePort)
        {
            this.engine = engine; service = servicePort;
            Thread t = new Thread(Run); t.IsBackground = true; t.Name = "Câble iPhone"; t.Start();
        }

        void Run()
        {
            do
            {
                try
                {
                    List<int> list = Devices(); available = true; phones = list.Count;
                    foreach (int id in list)
                    {
                        lock (busy) if (!busy.Add(id)) continue;
                        TcpClient tunnel = Connect(id);
                        if (tunnel == null) { lock (busy) busy.Remove(id); continue; }
                        int device = id;
                        Thread t = new Thread(delegate() { try { new FramedLink(tunnel.GetStream(), "USB", "iPhone " + device).Talk(engine); } finally { lock (busy) busy.Remove(device); } });
                        t.IsBackground = true; t.Name = "Câble iPhone " + id; t.Priority = ThreadPriority.AboveNormal; t.Start();
                    }
                }
                catch (SocketException) { available = false; phones = 0; }
                catch (IOException) { }
            }
            while (!stop.WaitOne(available ? 1500 : 6000));
        }

        TcpClient Open()
        {
            TcpClient c = new TcpClient(); c.NoDelay = true; c.ReceiveTimeout = 3000; c.SendTimeout = 3000;
            try { c.Connect(IPAddress.Loopback, service); return c; } catch { c.Close(); throw; }
        }

        List<int> Devices()
        {
            using (TcpClient c = Open())
            {
                string r = Ask(c.GetStream(), "<key>MessageType</key><string>ListDevices</string>");
                List<int> ids = new List<int>();
                // Un iPhone peut apparaître deux fois (câble et Wi-Fi) : seul le câble nous intéresse
                foreach (Match m in Regex.Matches(r, "<key>DeviceID</key>\\s*<integer>(\\d+)</integer>\\s*<key>MessageType</key>\\s*<string>Attached</string>\\s*<key>Properties</key>\\s*<dict>(.*?)</dict>", RegexOptions.Singleline))
                    if (Regex.IsMatch(m.Groups[2].Value, "<key>ConnectionType</key>\\s*<string>USB</string>")) ids.Add(int.Parse(m.Groups[1].Value));
                return ids;
            }
        }

        // Rend null si l'application n'est pas ouverte sur l'iPhone
        TcpClient Connect(int device)
        {
            TcpClient c = Open();
            int network = (PhonePort >> 8 | PhonePort << 8) & 0xFFFF;
            try
            {
                string r = Ask(c.GetStream(), "<key>DeviceID</key><integer>" + device + "</integer><key>MessageType</key><string>Connect</string><key>PortNumber</key><integer>" + network + "</integer>");
                if (Regex.IsMatch(r, "<key>Number</key>\\s*<integer>0</integer>")) { c.ReceiveTimeout = 0; return c; }
            }
            catch (IOException) { }
            c.Close(); return null;
        }

        static string Ask(NetworkStream s, string body)
        {
            byte[] xml = Encoding.UTF8.GetBytes("<?xml version=\"1.0\" encoding=\"UTF-8\"?><!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\"><plist version=\"1.0\"><dict>"
                + "<key>ClientVersionString</key><string>GPlay</string><key>ProgName</key><string>GPlay</string><key>kLibUSBMuxVersion</key><integer>3</integer>" + body + "</dict></plist>");
            byte[] f = new byte[16 + xml.Length];
            BitConverter.GetBytes(f.Length).CopyTo(f, 0); BitConverter.GetBytes(1).CopyTo(f, 4); BitConverter.GetBytes(8).CopyTo(f, 8); BitConverter.GetBytes(1).CopyTo(f, 12); xml.CopyTo(f, 16);
            s.Write(f, 0, f.Length);
            byte[] h = new byte[16]; if (!FramedLink.Fill(s, h, 16)) throw new IOException("réponse vide");
            int n = BitConverter.ToInt32(h, 0) - 16; if (n < 0 || n > 1 << 20) throw new IOException("réponse illisible");
            byte[] r = new byte[n]; if (!FramedLink.Fill(s, r, n)) throw new IOException("réponse coupée");
            return Encoding.UTF8.GetString(r);
        }

        public void Dispose() { stop.Set(); }
    }
}
