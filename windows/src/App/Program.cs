// Démarrage du récepteur. Sans argument : la fenêtre. Avec --console : sans fenêtre, pour les essais et le diagnostic.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using GPlay.Core;
using GPlay.Net;

namespace GPlay.App
{
    /// <summary>Le moteur et tous ses chemins de connexion.</summary>
    public sealed class Receiver : IDisposable
    {
        public readonly Engine Engine; public string UdpError, WebError, BluetoothError; public bool BluetoothOn { get { return bluetooth != null; } }
        UdpServer udp; WebServer web; BluetoothServer bluetooth; ProgramWatcher watcher;
        /// <summary>L'iPhone branché par câble.</summary>
        public readonly IphoneCable Cable;

        public Receiver(Settings settings, IPAddress bind, int udpPort, int webPort, string webFolder, InputSender input, bool watch, int appleService)
        {
            Engine = new Engine(settings, input); Engine.UdpPort = udpPort; Engine.WebPort = webPort;
            try { udp = new UdpServer(Engine, bind, udpPort); } catch (SocketException e) { UdpError = "Le port UDP " + udpPort + " est déjà pris (" + e.SocketErrorCode + ")"; }
            try { web = new WebServer(Engine, bind, webPort, webFolder); } catch (SocketException e) { WebError = "Le port TCP " + webPort + " est déjà pris (" + e.SocketErrorCode + ")"; }
            if (settings.Bluetooth) StartBluetooth();
            if (appleService > 0) Cable = new IphoneCable(Engine, appleService);
            if (watch) watcher = new ProgramWatcher(Engine);
            Engine.ChooseProfile();
        }

        public void StartBluetooth()
        {
            if (bluetooth != null) return;
            try { bluetooth = new BluetoothServer(Engine); BluetoothError = null; }
            catch (SocketException e) { BluetoothError = e.SocketErrorCode == SocketError.AddressFamilyNotSupported || e.SocketErrorCode == SocketError.NetworkDown ? "Aucun Bluetooth actif sur ce PC" : "Bluetooth indisponible (" + e.SocketErrorCode + ")"; }
        }
        public void StopBluetooth() { if (bluetooth != null) { bluetooth.Dispose(); bluetooth = null; } BluetoothError = null; }

        public void Dispose()
        {
            if (watcher != null) watcher.Dispose();
            if (Cable != null) Cable.Dispose();
            if (udp != null) udp.Dispose(); if (web != null) web.Dispose(); if (bluetooth != null) bluetooth.Dispose();
            Engine.Dispose();
        }
    }

    static class Program
    {
        static string Option(string[] args, string name, string fallback) { int i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : fallback; }

        [STAThread]
        static int Main(string[] args)
        {
            if (Array.IndexOf(args, "--pare-feu") >= 0) return Firewall.Apply(true);
            if (Array.IndexOf(args, "--retirer-pare-feu") >= 0) return Firewall.Apply(false);
            string folder = Option(args, "--reglages", Settings.DefaultFolder);
            IPAddress bind = IPAddress.Parse(Option(args, "--adresse", "0.0.0.0"));
            int udp = int.Parse(Option(args, "--udp", Wire.UdpPort.ToString())), web = int.Parse(Option(args, "--web", Wire.WebPort.ToString()));
            string pages = Option(args, "--pages", null);
            bool console = Array.IndexOf(args, "--console") >= 0;

            bool first; using (Mutex one = new Mutex(true, "GPlay." + udp, out first))
            {
                if (!first && !console) { return MainWindow.ShowRunning(); }
                try { Directory.CreateDirectory(folder); string log = Path.Combine(folder, "journal.txt"); if (File.Exists(log) && new FileInfo(log).Length > 500000) File.Delete(log); Trace.Listeners.Add(new TextWriterTraceListener(log)); Trace.AutoFlush = true; } catch (IOException) { }
                Settings settings = Settings.Load(folder);
                if (Array.IndexOf(args, "--sans-bluetooth") >= 0) settings.Bluetooth = false;
                if (Array.IndexOf(args, "--sans-bouton-central") >= 0) settings.GuideButton = false;
                if (Array.IndexOf(args, "--accepter-tout") >= 0) settings.AcceptAll = true;
                using (Receiver r = new Receiver(settings, bind, udp, web, pages, Array.IndexOf(args, "--sans-souris") >= 0 ? null : Array.IndexOf(args, "--frappes-ecrites") >= 0 ? new InputPrinter() : new InputSender(), !console || Array.IndexOf(args, "--suivre") >= 0, int.Parse(Option(args, "--service-apple", "27015"))))
                {
                    if (!console) return MainWindow.Run(r, args);
                    Console.WriteLine("PRET code=" + r.Engine.PairCode + " pilote=" + r.Engine.DriverReady + " udp=" + (r.UdpError ?? "ok") + " web=" + (r.WebError ?? "ok") + " bluetooth=" + (r.BluetoothOn ? "ok" : r.BluetoothError ?? "coupe"));
                    if (Array.IndexOf(args, "--etat-cable") >= 0) { Thread.Sleep(1500); Console.WriteLine("CABLE service=" + r.Cable.Available + " iphones=" + r.Cable.Phones); }
                    string line;
                    while ((line = Console.ReadLine()) != null && line != "fin")
                    {
                        // Pour les essais : « programme chrome|Titre de la page »
                        if (line.StartsWith("programme ")) { string[] p = line.Substring(10).Split('|'); r.Engine.SetProgram(p[0], p.Length > 1 ? p[1] : "", new IntPtr(p.Length > 2 ? int.Parse(p[2]) : 1)); }
                        if (line == "autoriser") foreach (WaitingPhone w in r.Engine.Waiting()) r.Engine.Allow(w.Key);
                        if (line == "refuser") foreach (WaitingPhone w in r.Engine.Waiting()) r.Engine.Refuse(w.Key);
                    }
                    return 0;
                }
            }
        }
    }
}
