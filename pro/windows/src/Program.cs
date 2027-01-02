// G PLAY PRO pour Windows : le programme prête le réseau, la fenêtre montre le jeu. Il s'arrête quand on la ferme.
// SPDX-License-Identifier: AGPL-3.0-only
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("G PLAY PRO")]
[assembly: AssemblyProduct("G PLAY PRO")]
[assembly: AssemblyDescription("Affiche votre PS5 et la commande depuis ce PC")]
[assembly: AssemblyCompany("Gentil Design")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

namespace GPlayPro
{
    static class Program
    {
        static string Option(string[] a, string name, string fallback) { int i = Array.IndexOf(a, name); return i >= 0 && i + 1 < a.Length ? a[i + 1] : fallback; }
        static string Version { get { return Assembly.GetExecutingAssembly().GetName().Version.ToString(3); } }

        [STAThread]
        static int Main(string[] args)
        {
            bool test = Array.IndexOf(args, "--essai") >= 0; string folder = Option(args, "--reglages", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "G PLAY PRO"));
            bool first = true, made; using (Mutex one = new Mutex(true, "GPlayPro" + (test ? folder.GetHashCode().ToString() : ""), out first)) using (EventWaitHandle again = new EventWaitHandle(false, EventResetMode.AutoReset, "GPlayPro.ouvrir" + (test ? folder.GetHashCode().ToString() : ""), out made))
            {
                // Déjà ouvert : on rend la main à la fenêtre en place
                if (!first) { again.Set(); return 0; }
                Directory.CreateDirectory(folder); try { string log = Path.Combine(folder, "journal.txt"); if (File.Exists(log) && new FileInfo(log).Length > 300000) File.Delete(log); Trace.Listeners.Add(new TextWriterTraceListener(log)); Trace.AutoFlush = true; } catch (IOException) { }
                using (Bridge bridge = new Bridge(folder)) using (LocalServer server = new LocalServer(int.Parse(Option(args, "--port", "47830")), Option(args, "--pages", null))) using (ManualResetEvent over = new ManualResetEvent(false))
                {
                    server.Opened = bridge.Opened; server.Closed = bridge.Closed; server.Talk = bridge.Talk; server.Media = bridge.Media; bridge.Quit = delegate { over.Set(); };
                    server.Info = delegate { return new JavaScriptSerializer().Serialize(new { platform = "windows", system = "windows", name = Environment.MachineName, version = Version, haptics = false, bluetooth = "non", cable = "non", vault = true, saved = Vault.Read(folder), key = server.Key }); };
                    if (test) { Console.WriteLine(server.Url); while (true) { string l = Console.ReadLine(); if (l == null || l == "fin") return 0; if (l == "compte") Console.WriteLine(bridge.MediaPackets); } }
                    if (!Window.Open(server.Url, folder)) { MessageBox.Show("G PLAY PRO a besoin de Microsoft Edge ou de Google Chrome pour afficher l’image.\n\nInstallez l’un des deux, puis relancez G PLAY PRO.", "G PLAY PRO", MessageBoxButtons.OK, MessageBoxIcon.Information); return 1; }
                    // La fenêtre est partie depuis trois secondes : fin. Une page rechargée revient bien avant
                    int away = 0; bool seen = false; DateTime start = DateTime.UtcNow;
                    while (!over.WaitOne(0)) { if (again.WaitOne(500)) Window.Open(server.Url, folder); if (bridge.Pages > 0) { seen = true; away = 0; } else if (seen ? ++away >= 6 : (DateTime.UtcNow - start).TotalSeconds > 60) break; }
                    return 0;
                }
            }
        }
    }

    static class Window
    {
        static string Find(string exe, params string[] places)
        {
            foreach (RegistryKey root in new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser }) using (RegistryKey k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe)) { string p = k == null ? null : k.GetValue(null) as string; if (p != null && File.Exists(p.Trim('"'))) return p.Trim('"'); }
            foreach (string p in places) if (File.Exists(p)) return p; return null;
        }
        /// <summary>Une fenêtre sans barre d'adresse, avec ses propres données : elle ne touche ni à l'historique ni aux comptes du navigateur.</summary>
        public static bool Open(string url, string folder)
        {
            string x86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), x64 = Environment.GetEnvironmentVariable("ProgramW6432") ?? x86;
            string browser = Find("msedge.exe", x86 + @"\Microsoft\Edge\Application\msedge.exe", x64 + @"\Microsoft\Edge\Application\msedge.exe") ?? Find("chrome.exe", x64 + @"\Google\Chrome\Application\chrome.exe", x86 + @"\Google\Chrome\Application\chrome.exe"); if (browser == null) return false;
            ProcessStartInfo i = new ProcessStartInfo(browser, "--app=\"" + url + "\" --user-data-dir=\"" + Path.Combine(folder, "fenetre") + "\" --window-size=1280,760 --no-first-run --no-default-browser-check --disable-sync --disable-extensions --disable-background-mode --autoplay-policy=no-user-gesture-required --disable-features=Translate,msHubApps,msEdgeSidebarV2,msUndersideButton,HardwareMediaKeyHandling"); i.UseShellExecute = false;
            try { Process.Start(i); return true; } catch (System.ComponentModel.Win32Exception) { return false; }
        }
    }
}
