// Installe, met à jour et retire G PLAY Controller, pour l'utilisateur seul : aucun droit d'administrateur, sauf pour le pare-feu.
// Options : --silencieux, --desinstaller, --essai dossier (tout se passe dans ce dossier), --captures dossier
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;

[assembly: AssemblyTitle("Installation de G PLAY Controller")]
[assembly: AssemblyProduct("G PLAY Controller")]
[assembly: AssemblyVersion("1.1.1.0")]
[assembly: AssemblyFileVersion("1.1.1.0")]

static class Installer
{
    const string Name = "G PLAY Controller", DriverPage = "https://github.com/nefarius/ViGEmBus/releases/latest";
    static string trial;
    static string Special(Environment.SpecialFolder f, string name) { return trial == null ? Environment.GetFolderPath(f) : Path.Combine(trial, name); }
    static string Folder { get { return Path.Combine(Special(Environment.SpecialFolder.LocalApplicationData, "local"), "Programs", Name); } }
    static string Exe { get { return Path.Combine(Folder, Name + ".exe"); } }
    static string Remover { get { return Path.Combine(Folder, "Desinstaller.exe"); } }
    static string MenuLink { get { return Path.Combine(Special(Environment.SpecialFolder.Programs, "menu"), Name + ".lnk"); } }
    static string DeskLink { get { return Path.Combine(Special(Environment.SpecialFolder.DesktopDirectory, "bureau"), Name + ".lnk"); } }
    static string Key { get { return @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + Name + (trial == null ? "" : " (essai)"); } }
    static string Data { get { return Path.Combine(Special(Environment.SpecialFolder.ApplicationData, "donnees"), Name); } }

    [STAThread]
    static int Main(string[] args)
    {
        int t = Array.IndexOf(args, "--essai"); if (t >= 0) trial = Path.GetFullPath(args[t + 1]);
        bool remove = Array.IndexOf(args, "--desinstaller") >= 0; int shots = Array.IndexOf(args, "--captures");
        try
        {
            if (Array.IndexOf(args, "--silencieux") >= 0) { if (remove) Remove(false); else Install(Array.IndexOf(args, "--bureau") >= 0); return 0; }
            return Show(remove, shots >= 0 ? args[shots + 1] : null);
        }
        catch (Exception e) { if (Array.IndexOf(args, "--silencieux") >= 0) { Console.Error.WriteLine(e.Message); return 1; } MessageBox.Show(e.Message, Name); return 1; }
    }

    // ---------------------------------------------------------------- travail

    static void Install(bool desktop)
    {
        StopRunning(); Directory.CreateDirectory(Folder);
        foreach (string r in Assembly.GetExecutingAssembly().GetManifestResourceNames())
        {
            if (!r.StartsWith("fichier/")) continue; string to = Path.Combine(Folder, r.Substring(8));
            // Écriture à côté, puis remplacement : une coupure ne laisse pas un programme à moitié copié
            using (Stream i = Assembly.GetExecutingAssembly().GetManifestResourceStream(r)) using (FileStream o = File.Create(to + ".neuf")) i.CopyTo(o);
            if (File.Exists(to)) File.Delete(to); File.Move(to + ".neuf", to);
        }
        string me = Process.GetCurrentProcess().MainModule.FileName; if (!string.Equals(me, Remover, StringComparison.OrdinalIgnoreCase)) File.Copy(me, Remover, true);
        Link(MenuLink); if (desktop) Link(DeskLink);
        using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
        {
            k.SetValue("DisplayName", Name); k.SetValue("DisplayVersion", "1.1.1"); k.SetValue("Publisher", "G PLAY"); k.SetValue("DisplayIcon", Exe); k.SetValue("InstallLocation", Folder);
            k.SetValue("UninstallString", "\"" + Remover + "\" --desinstaller"); k.SetValue("QuietUninstallString", "\"" + Remover + "\" --desinstaller --silencieux"); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
            long size = 0; foreach (string f in Directory.GetFiles(Folder)) size += new FileInfo(f).Length; k.SetValue("EstimatedSize", (int)(size / 1024));
        }
    }

    static void Remove(bool settings)
    {
        StopRunning(); if (File.Exists(MenuLink)) File.Delete(MenuLink); if (File.Exists(DeskLink)) File.Delete(DeskLink);
        if (trial == null) using (RegistryKey k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) if (k != null) k.DeleteValue(Name, false);
        Registry.CurrentUser.DeleteSubKeyTree(Key, false);
        foreach (string r in Assembly.GetExecutingAssembly().GetManifestResourceNames()) if (r.StartsWith("fichier/")) { string f = Path.Combine(Folder, r.Substring(8)); if (File.Exists(f)) File.Delete(f); }
        if (settings) foreach (string f in new[] { "reglages.json", "reglages.json.abime", "journal.txt" }) { string p = Path.Combine(Data, f); if (File.Exists(p)) File.Delete(p); }
        if (settings && Directory.Exists(Data) && Directory.GetFileSystemEntries(Data).Length == 0) Directory.Delete(Data);
        // Un programme ne peut pas s'effacer lui-même : l'invite de commandes le fait juste après, puis retire le dossier s'il est vide
        ProcessStartInfo i = new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 > nul & del /q \"" + Remover + "\" & rmdir \"" + Folder + "\""); i.CreateNoWindow = true; i.UseShellExecute = false; i.WorkingDirectory = Path.GetTempPath(); Process.Start(i);
    }

    /// <summary>Ferme G PLAY s'il tourne depuis le dossier d'installation, et lui seul.</summary>
    static void StopRunning()
    {
        foreach (Process p in Process.GetProcessesByName(Name)) using (p)
        {
            try { if (!string.Equals(p.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase)) continue; p.Kill(); p.WaitForExit(4000); }
            catch (Win32Exception) { } catch (InvalidOperationException) { }
        }
    }

    static void Link(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)); dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic l = shell.CreateShortcut(path); l.TargetPath = Exe; l.WorkingDirectory = Folder; l.IconLocation = Exe + ",0"; l.Description = "Le téléphone devient une manette"; l.Save(); Marshal.FinalReleaseComObject(shell);
    }

    static bool Elevated(string option) { try { ProcessStartInfo i = new ProcessStartInfo(Exe, option); i.Verb = "runas"; i.UseShellExecute = true; using (Process p = Process.Start(i)) { p.WaitForExit(); return p.ExitCode == 0; } } catch (Win32Exception) { return false; } }
    static bool Driver { get { using (RegistryKey k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\ViGEmBus")) return k != null; } }

    // ---------------------------------------------------------------- fenêtre

    static Window window; static StackPanel choices, buttons; static TextBlock title, text;
    static T Find<T>(string n) { return (T)window.FindName(n); }
    static Button Add(string label, bool main, Action act) { Button b = new Button(); b.Content = label; if (main) { b.Background = new SolidColorBrush(Color.FromRgb(255, 176, 32)); b.Foreground = new SolidColorBrush(Color.FromRgb(20, 22, 26)); b.FontWeight = FontWeights.SemiBold; b.IsDefault = true; } b.Click += delegate { act(); }; buttons.Children.Add(b); return b; }
    static CheckBox Option(string label, bool on) { CheckBox c = new CheckBox(); c.Content = label; c.IsChecked = on; choices.Children.Add(c); return c; }
    static void Page(string t, string s) { title.Text = t; text.Text = s; choices.Children.Clear(); buttons.Children.Clear(); }

    /// <summary>Fait le travail sans figer la fenêtre, puis passe à la suite.</summary>
    static void Work(Action work, Action<string> next)
    {
        foreach (UIElement b in buttons.Children) b.IsEnabled = false; choices.IsEnabled = false;
        ThreadPool.QueueUserWorkItem(delegate { string error = null; try { work(); } catch (Exception e) { error = e.Message; } window.Dispatcher.BeginInvoke(new Action(delegate { choices.IsEnabled = true; next(error); })); });
    }

    static int Show(bool remove, string shots)
    {
        Application app = new Application(); using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("Installation.xaml")) window = (Window)XamlReader.Load(s);
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("icone.ico")) window.Icon = BitmapFrame.Create(s, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        title = Find<TextBlock>("Titre"); text = Find<TextBlock>("Texte"); choices = Find<StackPanel>("Choix"); buttons = Find<StackPanel>("Boutons");
        if (shots != null)
        {
            Directory.CreateDirectory(shots); window.WindowStartupLocation = WindowStartupLocation.Manual; window.Left = -4000; window.ShowActivated = false; window.ShowInTaskbar = false; Welcome(); window.Show(); Photo(shots, "installer"); Done(null, true); Photo(shots, "installe"); Goodbye(); Photo(shots, "desinstaller"); return 0;
        }
        if (remove) Goodbye(); else Welcome(); app.Run(window); return 0;
    }

    static void Welcome()
    {
        bool update = File.Exists(Exe); Page(Name, update ? "Une version est déjà installée. Elle sera remplacée, vos réglages sont gardés." : "Votre téléphone devient une vraie manette pour les jeux de ce PC.");
        CheckBox wall = Option("Ouvrir le pare-feu à mon réseau (Windows demandera votre accord)", true), desk = Option("Raccourci sur le Bureau", true);
        Add("Annuler", false, delegate { window.Close(); });
        Add(update ? "Mettre à jour" : "Installer", true, delegate { bool d = desk.IsChecked == true, w = wall.IsChecked == true, opened = true; Work(delegate { Install(d); if (w && trial == null) opened = Elevated("--pare-feu"); }, delegate(string e) { Done(e, opened); }); });
    }

    static void Done(string error, bool opened)
    {
        if (error != null) { Page("Installation interrompue", error); Add("Fermer", true, delegate { window.Close(); }); return; }
        bool driver = Driver; Page("G PLAY est installé", (driver ? "Ouvrez-le, puis scannez le code affiché avec votre téléphone." : "Il manque une pièce : ViGEmBus, le pilote libre qui crée la manette dans Windows. Installez-le depuis sa page officielle, puis ouvrez G PLAY.") + (opened ? "" : " Le pare-feu n’a pas été ouvert ; G PLAY vous le reproposera."));
        Add("Fermer", false, delegate { window.Close(); }); if (!driver) Add("Page du pilote", false, delegate { Process.Start(new ProcessStartInfo(DriverPage) { UseShellExecute = true }); });
        Add("Ouvrir G PLAY", true, delegate { Process.Start(new ProcessStartInfo(Exe) { UseShellExecute = true, WorkingDirectory = Folder }); window.Close(); });
    }

    static void Goodbye()
    {
        Page("Retirer G PLAY", "Le programme et ses raccourcis seront supprimés. Le pilote ViGEmBus reste, car d’autres programmes peuvent s’en servir.");
        CheckBox all = Option("Effacer aussi mes réglages et mes profils", false), wall = Option("Retirer la règle du pare-feu (Windows demandera votre accord)", true);
        Add("Annuler", false, delegate { window.Close(); });
        Add("Retirer", true, delegate { bool a = all.IsChecked == true, w = wall.IsChecked == true; Work(delegate { StopRunning(); if (w && trial == null && File.Exists(Exe)) Elevated("--retirer-pare-feu"); Remove(a); }, delegate(string e) { Page(e == null ? "G PLAY est retiré" : "Suppression interrompue", e ?? "Merci de l’avoir utilisé."); Add("Fermer", true, delegate { window.Close(); }); }); });
    }

    static void Photo(string folder, string name)
    {
        window.UpdateLayout(); window.Dispatcher.Invoke(new Action(delegate { }), System.Windows.Threading.DispatcherPriority.ApplicationIdle); FrameworkElement r = (FrameworkElement)window.Content;
        DrawingVisual v = new DrawingVisual(); Size s = new Size(r.ActualWidth + r.Margin.Left + r.Margin.Right, r.ActualHeight + r.Margin.Top + r.Margin.Bottom); using (DrawingContext c = v.RenderOpen()) { c.DrawRectangle(window.Background, null, new Rect(s)); c.DrawRectangle(new VisualBrush(r), null, new Rect(r.Margin.Left, r.Margin.Top, r.ActualWidth, r.ActualHeight)); }
        RenderTargetBitmap b = new RenderTargetBitmap((int)(s.Width * 1.5), (int)(s.Height * 1.5), 144, 144, PixelFormats.Pbgra32); b.Render(v); PngBitmapEncoder e = new PngBitmapEncoder(); e.Frames.Add(BitmapFrame.Create(b)); using (FileStream f = File.Create(Path.Combine(folder, name + ".png"))) e.Save(f);
    }
}
