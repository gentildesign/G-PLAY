// La fenêtre du récepteur : connexion, test, profils par jeu, réglages et diagnostic.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;
using GPlay.Core;
using GPlay.Diagnostics;
using GPlay.Emulation;
using GPlay.Net;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace GPlay.App
{
    public sealed class MainWindow
    {
        const string ShowSignal = "GPlay.Montrer", DriverPage = "https://github.com/nefarius/ViGEmBus/releases/latest";

        /// <summary>Un second lancement montre la fenêtre déjà ouverte.</summary>
        public static int ShowRunning() { try { using (EventWaitHandle e = EventWaitHandle.OpenExisting(ShowSignal)) e.Set(); } catch (WaitHandleCannotBeOpenedException) { } return 0; }

        public static int Run(Receiver r, string[] args)
        {
            Application app = new Application(); app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
            app.DispatcherUnhandledException += delegate(object o, DispatcherUnhandledExceptionEventArgs e) { Trace.WriteLine("Fenêtre : " + e.Exception); e.Handled = true; };
            MainWindow m = new MainWindow(r); int shots = Array.IndexOf(args, "--captures");
            if (shots >= 0) { m.Capture(args[shots + 1]); return 0; }
            using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, ShowSignal))
            {
                RegisteredWaitHandle wait = ThreadPool.RegisterWaitForSingleObject(show, delegate { app.Dispatcher.BeginInvoke(new Action(m.Show)); }, null, -1, false);
                m.StartTray(); if (Array.IndexOf(args, "--cache") < 0) m.Show(); app.Run(); wait.Unregister(null); m.tray.Dispose();
            }
            return 0;
        }

        readonly Receiver receiver; readonly Engine engine; readonly Settings settings; readonly Window window; readonly StackPanel page, nav, status; readonly DispatcherTimer timer = new DispatcherTimer();
        Forms.NotifyIcon tray; string tab = "connexion", medium = "wifi", drawn; bool? firewall; bool quitting, told; GameProfile edited; uint shown; PadView view; readonly List<Action> live = new List<Action>(); readonly HashSet<string> announced = new HashSet<string>();
        static readonly string[,] Tabs = { { "connexion", "Connexion", "\uE8EA" }, { "test", "Test", "\uE7FC" }, { "web", "Jeux web", "\uE774" }, { "profils", "Profils de jeu", "\uE8FD" }, { "reglages", "Réglages", "\uE713" }, { "diagnostic", "Diagnostic", "\uE9D9" } };
        static string Version { get { Version v = Assembly.GetExecutingAssembly().GetName().Version; return v.Major + "." + v.Minor + "." + v.Build; } }

        MainWindow(Receiver r)
        {
            receiver = r; engine = r.Engine; settings = engine.Settings;
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("Fenetre.xaml")) window = (Window)XamlReader.Load(s);
            Ui.Window = window; page = (StackPanel)window.FindName("Page"); nav = (StackPanel)window.FindName("Nav"); status = (StackPanel)window.FindName("Status");
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("icone.ico")) window.Icon = BitmapFrame.Create(s, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
            for (int i = 0; i < Tabs.GetLength(0); i++) { string k = Tabs[i, 0]; RadioButton b = new RadioButton(); b.Content = Tabs[i, 1]; b.Tag = Tabs[i, 2]; b.Style = (Style)window.FindResource("Nav"); b.Margin = new Thickness(0, 0, 0, 3); b.IsChecked = k == tab; b.Checked += delegate { Go(k); }; nav.Children.Add(b); }
            ((Button)window.FindName("Min")).Click += delegate { window.WindowState = WindowState.Minimized; };
            ((Button)window.FindName("Max")).Click += delegate { window.WindowState = window.WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized; };
            ((Button)window.FindName("Shut")).Click += delegate { window.Close(); };
            window.StateChanged += delegate { ((Grid)window.FindName("Root")).Margin = new Thickness(window.WindowState == WindowState.Maximized ? 7 : 0); };
            window.Closing += delegate(object o, System.ComponentModel.CancelEventArgs e)
            {
                if (quitting) return; e.Cancel = true; if (!settings.MinimizeToTray) { Quit(); return; }
                window.Hide(); if (!told && tray != null) { told = true; tray.ShowBalloonTip(4000, "G PLAY reste prêt", "Vos manettes continuent de marcher. Clic droit sur l’icône pour quitter.", Forms.ToolTipIcon.None); }
            };
            engine.Changed += delegate { window.Dispatcher.BeginInvoke(new Action(delegate { Announce(); Refresh(); })); };
            timer.Interval = TimeSpan.FromMilliseconds(400); timer.Tick += delegate { if (window.IsVisible) Refresh(); }; timer.Start();
            CompositionTarget.Rendering += delegate { if (window.IsVisible && view != null && window.WindowState != WindowState.Minimized) ShowPad(); };
            NetworkChange.NetworkAddressChanged += delegate { LookFirewall(); }; LookFirewall(); Draw();
        }

        void LookFirewall() { ThreadPool.QueueUserWorkItem(delegate { bool? now = Firewall.Open(); window.Dispatcher.BeginInvoke(new Action(delegate { firewall = now; drawn = null; Refresh(); })); }); }
        void Show() { window.Show(); if (window.WindowState == WindowState.Minimized) window.WindowState = WindowState.Normal; window.Activate(); Refresh(); }
        void Quit() { quitting = true; window.Close(); Application.Current.Shutdown(); }

        void StartTray()
        {
            tray = new Forms.NotifyIcon(); using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("icone.ico")) tray.Icon = new System.Drawing.Icon(s, Forms.SystemInformation.SmallIconSize);
            tray.Text = "G PLAY Controller"; tray.Visible = true; tray.DoubleClick += delegate { Show(); }; tray.BalloonTipClicked += delegate { Show(); };
            Forms.ContextMenuStrip m = new Forms.ContextMenuStrip(); m.Items.Add("Ouvrir", null, delegate { Show(); }); m.Items.Add("Quitter", null, delegate { Quit(); }); tray.ContextMenuStrip = m;
        }

        /// <summary>Prévient d'une demande quand la fenêtre n'est pas sous les yeux.</summary>
        void Announce()
        {
            List<WaitingPhone> all = engine.Waiting(); announced.RemoveWhere(delegate(string k) { return !all.Exists(delegate(WaitingPhone w) { return w.Key == k; }); });
            foreach (WaitingPhone w in all) if (announced.Add(w.Key) && tray != null && !window.IsActive) tray.ShowBalloonTip(8000, w.Name + " veut servir de manette", "Cliquez ici pour l’autoriser.", Forms.ToolTipIcon.None);
        }

        void Go(string k) { tab = k; drawn = null; ((ScrollViewer)window.FindName("Scroll")).ScrollToTop(); Refresh(); }

        // ---------------------------------------------------------------- dessin

        /// <summary>Ne reconstruit la page que si son contenu a changé ; sinon met à jour les chiffres.</summary>
        void Refresh()
        {
            StringBuilder k = new StringBuilder(tab + medium + firewall + engine.DriverReady + receiver.BluetoothOn + receiver.UdpError + receiver.WebError + (receiver.Cable != null ? receiver.Cable.Available + "" + receiver.Cable.Phones : "") + (engine.Profile != null ? engine.Profile.Name : "") + (tab == "web" ? settings.WebLetters + engine.Page : ""));
            foreach (SessionInfo s in engine.Snapshot()) k.Append('|').Append(s.Id).Append(s.Player).Append(s.Lost).Append(s.Hidden).Append(s.Kind).Append(s.Name).Append(s.Medium).Append(s.Layout);
            foreach (WaitingPhone w in engine.Waiting()) k.Append('?').Append(w.Key);
            if (tab == "connexion" || tab == "diagnostic") foreach (LocalAddress a in NetworkMap.Addresses()) k.Append('@').Append(a.Address).Append(a.Medium);
            bool writing = System.Windows.Input.Keyboard.FocusedElement is TextBox && window.IsActive;
            if (k.ToString() != drawn && !(writing && (tab == "profils" || tab == "web"))) { drawn = k.ToString(); Draw(); } else foreach (Action a in live) a();
        }

        void Draw()
        {
            live.Clear(); view = null; page.Children.Clear();
            switch (tab) { case "test": Test(); break; case "web": WebGames(); break; case "profils": Profiles(); break; case "reglages": Options(); break; case "diagnostic": Diagnostic(); break; default: Connect(); break; }
            status.Children.Clear(); bool ok = engine.DriverReady && receiver.UdpError == null; Ellipse dot = new Ellipse(); dot.Width = dot.Height = 9; dot.Fill = ok ? Ui.Good : Ui.Bad; int n = engine.Snapshot().Count;
            status.Children.Add(Ui.Line2(dot, Ui.Space(Ui.Say(!ok ? "À vérifier" : n == 0 ? "Prêt" : n + (n > 1 ? " manettes" : " manette"), 13, Ui.Soft), 9, 0)));
            if (engine.Profile != null) status.Children.Add(Ui.Space(Ui.Say(engine.Profile.Name, 12.5, Ui.Soft), 18, 3));
            foreach (Action a in live) a();
        }

        void Add(params UIElement[] items) { foreach (UIElement e in items) page.Children.Add(e); }
        void Title(string text, string about = null) { Add(Ui.Space(Ui.Say(text, 25, null, true), 0, page.Children.Count > 0 ? 16 : 0, 0, about == null ? 16 : 4)); if (about != null) Add(Ui.Space(Ui.Say(about, 14, Ui.Soft), 0, 0, 0, 16)); }
        void Head(string text) { Add(Ui.Space(Ui.Say(text, 16, null, true), 0, 22, 0, 8)); }
        void Alert(string title, string about, Brush color, params UIElement[] actions) { foreach (UIElement b in actions) ((FrameworkElement)b).Margin = new Thickness(8, 0, 0, 0); Add(Ui.Card(Ui.Split(Ui.Stack(Ui.Say(title, 15, null, true), Ui.Space(Ui.Say(about, 13, Ui.Soft), 0, 2)), Ui.Line2(actions)), color)); }
        static void Open(string what) { try { Process.Start(new ProcessStartInfo(what) { UseShellExecute = true }); } catch (System.ComponentModel.Win32Exception) { } }

        // ---------------------------------------------------------------- connexion

        void Connect()
        {
            foreach (WaitingPhone w in engine.Waiting()) { string key = w.Key; Alert(w.Name + " veut servir de manette", w.Medium + ", " + w.Address.Split(':')[0] + ". Autorisez seulement un téléphone que vous reconnaissez.", Ui.Amber, Ui.Press("Refuser", delegate { engine.Refuse(key); }), Ui.Press("Autoriser", delegate { engine.Allow(key); }, "Primary")); }
            DriverAlert(); PortAlert();
            if (firewall == false) Alert("Windows bloque encore les téléphones", "Une règle du pare-feu est nécessaire pour le Wi-Fi et l’USB. Seuls les appareils de votre réseau pourront entrer.", Ui.Amber, Ui.Press("Autoriser", AskFirewall, "Primary"));

            List<SessionInfo> pads = engine.Snapshot();
            if (pads.Count > 0) { Title(pads.Count > 1 ? "Manettes" : "Manette"); foreach (SessionInfo s in pads) Pad(s); Head("Ajouter un téléphone"); } else Title("Connecter un téléphone");

            List<LocalAddress> all = NetworkMap.Addresses(); LocalAddress wifi = Find(all, "Wi-Fi") ?? Find(all, "Réseau"), usb = Find(all, "USB"), blue = Find(all, "Bluetooth"); int phones = receiver.Cable != null ? receiver.Cable.Phones : 0;
            Grid tiles = new Grid(); string[,] media = { { "usb", "Câble USB", "\uE88E", phones > 0 ? "iPhone branché" : usb != null ? "Partage actif" : "Branchez un téléphone" }, { "wifi", "Wi-Fi", "\uE701", wifi != null ? wifi.Address.ToString() : "Aucun réseau" }, { "bluetooth", "Bluetooth", "\uE702", receiver.BluetoothOn || blue != null ? "Prêt" : settings.Bluetooth ? "Indisponible" : "Désactivé" } };
            for (int i = 0; i < 3; i++)
            {
                string k = media[i, 0]; bool ready = i == 0 ? phones > 0 || usb != null : i == 1 ? wifi != null : receiver.BluetoothOn || blue != null; tiles.ColumnDefinitions.Add(new ColumnDefinition()); RadioButton t = new RadioButton(); t.Style = (Style)window.FindResource("Tile"); t.IsChecked = k == medium; t.GroupName = "media";
                TextBlock g = Ui.Glyph(media[i, 2], 24), n = Ui.Say(media[i, 1], 15); g.ClearValue(TextBlock.ForegroundProperty); n.ClearValue(TextBlock.ForegroundProperty); t.Content = Ui.Line2(g, Ui.Space(Ui.Stack(n, Ui.Say(media[i, 3], 12.5, ready ? Ui.Good : Ui.Soft)), 13, 0)); t.Checked += delegate { medium = k; drawn = null; Refresh(); }; Grid.SetColumn(t, i); tiles.Children.Add(t);
            }
            Border under = new Border(); under.Child = tiles; under.BorderBrush = Ui.Line; under.BorderThickness = new Thickness(0, 0, 0, 1); Add(under);

            LocalAddress target = medium == "usb" ? usb : medium == "bluetooth" ? blue : wifi; StackPanel steps = Ui.Stack();
            if (medium == "wifi")
            {
                Step(steps, "Android", "Mettez le téléphone sur le même Wi-Fi que ce PC, puis ouvrez G PLAY : ce PC apparaît tout seul.");
                Step(steps, "iPhone, ou sans rien installer", wifi != null ? "Scannez ce code avec l’appareil photo : la manette s’ouvre dans le navigateur, déjà autorisée." : "Reliez d’abord ce PC à un réseau. Le point d’accès du téléphone convient aussi.");
            }
            else if (medium == "usb")
            {
                Step(steps, "Android", usb != null ? "Le partage USB est actif : ouvrez G PLAY sur le téléphone, ou scannez ce code." : "Branchez le câble, puis activez le partage de connexion par USB dans les réglages du téléphone.");
                Step(steps, "iPhone avec l’application", receiver.Cable != null && receiver.Cable.Available ? "Branchez-le, touchez « Se fier », puis ouvrez G PLAY. Aucune donnée mobile n’est utilisée." : "Installez « Appareils Apple » depuis le Microsoft Store, puis branchez l’iPhone et ouvrez G PLAY.");
            }
            else
            {
                Step(steps, "Android", receiver.BluetoothOn ? "Associez le téléphone à ce PC, ouvrez G PLAY et choisissez Bluetooth." : (receiver.BluetoothError ?? "Le Bluetooth est coupé dans les réglages de G PLAY") + ".");
                Step(steps, "iPhone", "Activez son partage de connexion, puis rejoignez-le en Bluetooth depuis ce PC. Apple n’autorise pas d’autre chemin."); steps.Children.Add(Ui.Space(Left(Ui.Press("Paramètres Bluetooth de Windows", delegate { Open("ms-settings:bluetooth"); })), 0, 6));
            }
            FrameworkElement body = steps;
            if (target != null && receiver.WebError == null)
            {
                string url = "http://" + target.Address + ":" + engine.WebPort + "/"; body = Ui.Split(steps, Ui.Space(Ui.Stack(Qr(url + "#c=" + engine.PairCode, 208), Ui.Space(Middle(Ui.Say(url.Substring(7).TrimEnd('/'), 13, Ui.Soft)), 0, 9)), 34, 0));
            }
            Add(Ui.Space(body, 0, 22));
        }

        static T Left<T>(T e) where T : FrameworkElement { e.HorizontalAlignment = HorizontalAlignment.Left; return e; }
        static T Middle<T>(T e) where T : FrameworkElement { e.HorizontalAlignment = HorizontalAlignment.Center; return e; }
        static LocalAddress Find(List<LocalAddress> all, string medium) { return all.Find(delegate(LocalAddress a) { return a.Medium == medium && a.HasGateway; }) ?? all.Find(delegate(LocalAddress a) { return a.Medium == medium; }); }
        static void Step(StackPanel s, string who, string what) { s.Children.Add(Ui.Space(Ui.Say(who, 15, null, true), 0, 0, 0, 3)); s.Children.Add(Ui.Space(Ui.Say(what, 14, Ui.Color("#B9C1CC")), 0, 0, 0, 18)); }

        static Border Qr(string text, double size)
        {
            bool[,] g = QrCode.Make(text); int n = g.GetLength(0); StreamGeometry s = new StreamGeometry();
            using (StreamGeometryContext c = s.Open()) for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) if (g[y, x]) { int e = x; while (e + 1 < n && g[y, e + 1]) e++; c.BeginFigure(new Point(x, y), true, true); c.LineTo(new Point(e + 1, y), false, false); c.LineTo(new Point(e + 1, y + 1), false, false); c.LineTo(new Point(x, y + 1), false, false); x = e; }
            s.Freeze(); System.Windows.Shapes.Path p = new System.Windows.Shapes.Path(); p.Data = s; p.Fill = Ui.Color("#101215"); p.Width = p.Height = size - 32; p.Stretch = Stretch.Fill; RenderOptions.SetEdgeMode(p, EdgeMode.Aliased);
            Border b = new Border(); b.Background = Brushes.White; b.CornerRadius = new CornerRadius(12); b.Padding = new Thickness(16); b.Child = p; b.Width = b.Height = size; System.Windows.Automation.AutomationProperties.SetName(b, "QR code de connexion"); return b;
        }

        void Pad(SessionInfo s)
        {
            uint id = s.Id; Brush tint = s.Lost ? Ui.Soft : Ui.Amber; TextBlock about = Ui.Say("", 13, Ui.Soft), number = s.Player >= 0 ? Ui.Say((s.Player + 1).ToString(), 26, tint, true) : Ui.Glyph("\uE7FC", 22, tint); number.Width = 38; number.ToolTip = s.Player >= 0 ? "Numéro de joueur dans Windows" : "Le jeu attribue lui-même le numéro de cette manette";
            Add(Ui.Card(Ui.Split(Ui.Line2(number, Ui.Stack(Ui.Say(s.Name, 15, null, true), Ui.Space(about, 0, 2))), Ui.Line2(Ui.Press("Faire vibrer", delegate { engine.Identify(id); }, "Plain"), Ui.Press("Tester", delegate { shown = id; ((RadioButton)nav.Children[1]).IsChecked = true; }, "Plain"), Ui.Press("Déconnecter", delegate { engine.Disconnect(id); })))));
            if (s.Hidden) Add(Ui.Space(Ui.Say("Windows ne montre pas encore cette manette aux jeux. Fermez la Game Bar si elle est ouverte (Win + G), ou débranchez une autre manette : quatre au plus.", 13, Ui.Amber), 4, 0, 0, 10));
            live.Add(delegate
            {
                SessionInfo n = engine.Snapshot().Find(delegate(SessionInfo x) { return x.Id == id; }); if (n == null) return;
                about.Text = n.Lost ? "Connexion coupée, la manette attend son retour" : n.Medium + "   " + (n.Rtt > 0 ? n.Rtt.ToString("0.0") + " ms" : "mesure") + "   " + (n.LossPermille > 0 ? (n.LossPermille / 10.0).ToString("0.#") + " % de pertes" : "aucune perte") + (n.Battery <= 100 ? "   batterie " + n.Battery + " %" : "") + (n.Kind == PadKind.DualShock4 ? "   DualShock 4" : "   Xbox 360");
            });
        }

        void DriverAlert() { if (!engine.DriverReady) Alert("Le pilote de manette manque", VigemBus.IsInstalled ? "ViGEmBus est installé mais ne répond pas : " + engine.DriverError + ". Redémarrez le PC." : "G PLAY a besoin de ViGEmBus, un pilote libre et signé. Installez la dernière version depuis sa page officielle, puis revenez ici.", Ui.Bad, Ui.Press("Réessayer", delegate { engine.RetryDriver(); }), Ui.Press("Page officielle", delegate { Open(DriverPage); }, "Primary")); }
        void PortAlert() { string e = receiver.UdpError ?? receiver.WebError; if (e != null) Alert("Un autre programme occupe la place", e + ". Fermez-le, puis relancez G PLAY.", Ui.Bad); }
        void AskFirewall() { ThreadPool.QueueUserWorkItem(delegate { Firewall.Ask(); LookFirewall(); }); }

        // ---------------------------------------------------------------- test

        void Test()
        {
            List<SessionInfo> pads = engine.Snapshot(); SessionInfo s = pads.Find(delegate(SessionInfo x) { return x.Id == shown; }) ?? (pads.Count > 0 ? pads[0] : null);
            Title("Test", s == null ? "Connectez un téléphone : chaque commande s’allumera ici, telle que les jeux la reçoivent." : null); view = new PadView(s != null && s.Layout == 1); shown = s != null ? s.Id : 0;
            if (pads.Count > 1) { string[] k = new string[pads.Count], n = new string[pads.Count]; for (int i = 0; i < k.Length; i++) { k[i] = pads[i].Id.ToString(); n[i] = pads[i].Name; } Border c = Left(Ui.Chips(k, n, shown.ToString(), delegate(string v) { shown = uint.Parse(v); drawn = null; Refresh(); })); c.Margin = new Thickness(0, 0, 0, 12); Add(c); }
            Add(view.Root); if (s == null) return; uint id = s.Id; TextBlock numbers = Middle(Ui.Say("", 13, Ui.Soft));
            StackPanel b = Middle(Ui.Line2(Ui.Press("Vibration faible", delegate { Shake(id, 0, 160); }), Ui.Space(Ui.Press("Vibration forte", delegate { Shake(id, 230, 120); }), 8, 0))); b.Margin = new Thickness(0, 18, 0, 14); Add(b, numbers);
            live.Add(delegate { SessionInfo n = engine.Snapshot().Find(delegate(SessionInfo x) { return x.Id == id; }); if (n != null) numbers.Text = (n.Player >= 0 ? "Joueur " + (n.Player + 1) + "   " : "") + n.Rtt.ToString("0.0") + " ms aller-retour   " + n.Rate + " messages par seconde   " + (n.LossPermille / 10.0).ToString("0.#") + " % de pertes"; });
        }

        /// <summary>Passe par XInput comme un jeu, pour vérifier toute la chaîne.</summary>
        void Shake(uint id, byte large, byte small)
        {
            SessionInfo s = engine.Snapshot().Find(delegate(SessionInfo x) { return x.Id == id; }); if (s == null) return; if (s.Player < 0) { engine.Identify(id); return; }
            int player = s.Player; XInputReader.Vibrate(player, large, small); DispatcherTimer t = new DispatcherTimer(); t.Interval = TimeSpan.FromMilliseconds(500); t.Tick += delegate { t.Stop(); XInputReader.Vibrate(player, 0, 0); }; t.Start();
        }

        void ShowPad()
        {
            SessionInfo s = shown == 0 ? null : engine.Snapshot().Find(delegate(SessionInfo x) { return x.Id == shown; }); if (s == null) { view.Show(new PadState(), ""); return; }
            PadState p = s.State; XInputState x1; string source = "envoyé au jeu";
            // XInput dit ce que Windows a vraiment reçu ; le pavé tactile n'y figure pas
            if (s.Player >= 0 && XInputReader.Read(s.Player, out x1)) { source = "lu dans Windows"; Buttons kept = p.Buttons & (Buttons.Touchpad | (settings.GuideButton ? 0 : Buttons.Guide)); p.Buttons = (Buttons)x1.Buttons | kept; p.LX = x1.LX; p.LY = x1.LY; p.RX = x1.RX; p.RY = x1.RY; p.LT = x1.LT; p.RT = x1.RT; }
            view.Show(p, source);
        }

        // ---------------------------------------------------------------- jeux web

        static readonly string[,] ControlNames = { { "stickUp", "Joystick, en haut" }, { "stickDown", "Joystick, en bas" }, { "stickLeft", "Joystick, à gauche" }, { "stickRight", "Joystick, à droite" }, { "up", "Croix, en haut" }, { "down", "Croix, en bas" }, { "left", "Croix, à gauche" }, { "right", "Croix, à droite" }, { "a", "A / Croix" }, { "b", "B / Rond" }, { "x", "X / Carré" }, { "y", "Y / Triangle" }, { "lb", "LB / L1" }, { "rb", "RB / R1" }, { "lt", "LT / L2" }, { "rt", "RT / R2" }, { "l3", "L3" }, { "r3", "R3" }, { "view", "View / Create" }, { "menu", "Menu / Options" } };

        void WebKeep() { Keep(); drawn = null; Refresh(); }
        void WebGames()
        {
            Title("Jeux web", "La plupart des jeux dans Chrome ne lisent que le clavier et la souris. Le téléphone joue alors à leur place, seulement quand le navigateur est devant.");
            Add(Ui.Field("Jouer dans le navigateur avec", null, Ui.Chips(new[] { "clavier", "manette" }, new[] { "Clavier et souris", "Manette" }, settings.WebKeyboard ? "clavier" : "manette", delegate(string v) { settings.WebKeyboard = v == "clavier"; WebKeep(); })));
            if (settings.WebKeyboard)
            {
                Add(Ui.Field("Type de jeu", settings.WebStyle == "voiture" ? "RT accélère, LT freine, le joystick tourne." : "RT clique, LT fait un clic droit.", Ui.Chips(new[] { "tous", "voiture" }, new[] { "Tous les jeux", "Voiture" }, settings.WebStyle, delegate(string v) { settings.WebStyle = v; WebKeep(); })));
                Add(Ui.Field("Joystick gauche", "Si rien ne bouge dans le jeu, changez ici, ou appuyez sur L3 en jouant.", Ui.Chips(new[] { "fleches", "lettres" }, new[] { "Flèches", "Lettres Z Q S D" }, settings.WebLetters ? "lettres" : "fleches", delegate(string v) { settings.WebLetters = v == "lettres"; WebKeep(); })));
                Add(Ui.Field("Vitesse de la souris", "Le joystick droit déplace la souris.", Ui.Slide(20, 300, 10, settings.MouseSpeed, delegate(double v) { return v + " %"; }, delegate(double v) { settings.MouseSpeed = (int)v; settings.Save(); }, "Vitesse de la souris")));
                string seen = engine.Page; TextBox words = Box(settings.WebPadPages, 300, delegate(string v) { settings.WebPadPages = v; WebKeep(); });
                Add(Ui.Field("Jeux web qui lisent la manette", "Un mot du titre de la page suffit. Ceux-là reçoivent la vraie manette.", words));
                string page = CleanPage(seen); if (page.Length > 0 && !Browsers.TitleHas(seen, settings.WebPadPages)) Add(Ui.Field("Dernière page : " + page, null, Ui.Press("Ajouter à cette liste", delegate { string now = settings.WebPadPages.Trim(' ', ','); settings.WebPadPages = (now.Length > 0 ? now + ", " : "") + page.Replace(',', ' ').Replace(';', ' '); WebKeep(); }, "Plain")));
            }
            Add(Ui.Space(Left(Ui.Press("Essayer dans le navigateur", delegate { Open("http://127.0.0.1:" + engine.WebPort + "/essai-web"); }, "Primary")), 0, 14, 0, 6));
            if (!settings.WebKeyboard) return;
            Head("Touches"); Grid grid = new Grid(); grid.ColumnDefinitions.Add(new ColumnDefinition()); ColumnDefinition gap = new ColumnDefinition(); gap.Width = new GridLength(36); grid.ColumnDefinitions.Add(gap); grid.ColumnDefinitions.Add(new ColumnDefinition());
            for (int i = 0; i < ControlNames.GetLength(0); i++) { FrameworkElement f = WebKey(ControlNames[i, 0], ControlNames[i, 1]); if (i % 2 == 0) { RowDefinition r = new RowDefinition(); r.Height = GridLength.Auto; grid.RowDefinitions.Add(r); } Grid.SetColumn(f, i % 2 * 2); Grid.SetRow(f, i / 2); grid.Children.Add(f); }
            Add(grid); if (settings.WebKeys.Count > 0) Add(Ui.Space(Left(Ui.Press("Revenir aux touches d’origine", delegate { settings.WebKeys = new Dictionary<string, string>(); WebKeep(); }, "Plain")), -14, 18));
        }

        /// <summary>« Jeu - Google Chrome » devient « Jeu ».</summary>
        static string CleanPage(string title)
        {
            if (string.IsNullOrEmpty(title)) return ""; int at = Math.Max(title.LastIndexOf(" - "), title.LastIndexOf(" — ")); string t = (at > 0 ? title.Substring(0, at) : title).Trim();
            return t.Length > 40 ? t.Substring(0, 40).Trim() : t;
        }

        FrameworkElement WebKey(string control, string name)
        {
            string id = KeyboardMouse.KeyFor(settings, control, settings.WebLetters); bool own = settings.WebKeys.ContainsKey(control); int k = KeyDef.Find(id);
            Button b = Ui.Menu(id == KeyboardMouse.Swap ? "Flèches ou lettres" : k < 0 ? "Aucune" : KeyDef.All[k].Name, delegate
            {
                List<KeyValuePair<string, Action>> l = new List<KeyValuePair<string, Action>>();
                Action<string, string> add = delegate(string n, string v) { l.Add(new KeyValuePair<string, Action>(n, delegate { Dictionary<string, string> d = new Dictionary<string, string>(settings.WebKeys); if (v == null) d.Remove(control); else d[control] = v; settings.WebKeys = d; WebKeep(); })); };
                add("D’origine", null); add("Aucune", ""); add("Flèches ou lettres", KeyboardMouse.Swap); foreach (KeyDef d in KeyDef.All) add(d.Name, d.Id); return l;
            });
            if (own) b.Foreground = Ui.Amber; FrameworkElement f = Ui.Field(name, null, b); f.Margin = new Thickness(0, 4, 0, 4); return f;
        }

        // ---------------------------------------------------------------- profils

        static readonly string[] Names = { "Haut", "Bas", "Gauche", "Droite", "Menu / Options", "View / Create", "L3", "R3", "LB / L1", "RB / R1", "Bouton central", "Pavé tactile", "A / Croix", "B / Rond", "X / Carré", "Y / Triangle" };

        void Keep() { settings.Save(); engine.ChooseProfile(); }
        void Profiles()
        {
            Title("Profils de jeu", "Un profil s’active tout seul quand son jeu passe au premier plan. S’il existe un profil du même nom sur le téléphone, il le suit.");
            if (edited != null && !settings.Profiles.Contains(edited)) edited = null; if (edited == null && settings.Profiles.Count > 0) edited = settings.Profiles[0];
            WrapPanel list = new WrapPanel();
            foreach (GameProfile p in settings.Profiles) { GameProfile q = p; Button b = Ui.Press(p.Name, delegate { edited = q; drawn = null; Refresh(); }, p == edited ? "Primary" : null); b.Margin = new Thickness(0, 0, 8, 8); list.Children.Add(b); }
            Button add = Ui.Press("+  Nouveau", delegate { edited = new GameProfile(); int n = 2; while (settings.Profiles.Exists(delegate(GameProfile x) { return x.Name == edited.Name; })) edited.Name = "Nouveau profil " + n++; settings.Profiles.Add(edited); Keep(); drawn = null; Refresh(); }, settings.Profiles.Count == 0 ? "Primary" : "Plain"); add.Margin = new Thickness(0, 0, 0, 8); list.Children.Add(add); Add(list);
            if (edited == null) return; GameProfile g = edited;
            TextBox name = Box(g.Name, 240, delegate(string v) { if (v.Trim().Length > 0) { g.Name = v.Trim(); Keep(); drawn = null; } }), programs = Box(g.Programs, 240, delegate(string v) { g.Programs = v; Keep(); });
            Add(Ui.Field("Nom", null, name)); StackPanel pick = Ui.Line2(programs, Ui.Space(Ui.Menu("Ouverts", delegate { return OpenPrograms(g); }), 8, 0)); Add(Ui.Field("Programmes du jeu", "Par exemple FC26.exe. Séparez-les par des virgules.", pick));
            Add(Ui.Field("Manette vue par le jeu", null, Ui.Chips(new[] { "auto", "xbox", "ds4", "clavier" }, new[] { "Choix du téléphone", "Xbox 360", "DualShock 4", "Clavier et souris" }, g.Output, delegate(string v) { g.Output = v; Keep(); })));
            Add(Ui.Field("Vibrations", null, Ui.Slide(0, 200, 10, g.Vibration, delegate(double v) { return v + " %"; }, delegate(double v) { g.Vibration = (int)v; Keep(); }, "Vibrations")));
            Add(Ui.Field("Inverser haut et bas, joystick gauche", null, Ui.Switch(g.InvertLeftY, delegate(bool v) { g.InvertLeftY = v; Keep(); }, "Inverser le joystick gauche"))); Add(Ui.Field("Inverser haut et bas, joystick droit", null, Ui.Switch(g.InvertRightY, delegate(bool v) { g.InvertRightY = v; Keep(); }, "Inverser le joystick droit"))); Add(Ui.Field("Échanger les deux joysticks", null, Ui.Switch(g.SwapSticks, delegate(bool v) { g.SwapSticks = v; Keep(); }, "Échanger les joysticks")));
            Head("Boutons"); Grid grid = new Grid(); grid.ColumnDefinitions.Add(new ColumnDefinition()); ColumnDefinition gap = new ColumnDefinition(); gap.Width = new GridLength(36); grid.ColumnDefinitions.Add(gap); grid.ColumnDefinitions.Add(new ColumnDefinition()); int at = 0;
            foreach (int bit in new[] { 12, 13, 14, 15, 8, 9, 6, 7, 5, 4, 0, 1, 2, 3, 10, 11 }) { FrameworkElement f = Remap(g, bit); if (at % 2 == 0) { RowDefinition r = new RowDefinition(); r.Height = GridLength.Auto; grid.RowDefinitions.Add(r); } Grid.SetColumn(f, at % 2 * 2); Grid.SetRow(f, at / 2); at++; grid.Children.Add(f); }
            Add(grid, Ui.Space(Left(Ui.Press("Supprimer ce profil", delegate { if (MessageBox.Show(window, "Supprimer le profil « " + g.Name + " » ?", "G PLAY Controller", MessageBoxButton.OKCancel) != MessageBoxResult.OK) return; settings.Profiles.Remove(g); Keep(); drawn = null; Refresh(); }, "Plain")), -14, 18));
        }

        FrameworkElement Remap(GameProfile g, int bit)
        {
            string key = bit.ToString(); int to; if (!g.Remap.TryGetValue(key, out to)) to = bit;
            Button b = Ui.Menu(to < 0 ? "Aucun" : to == bit ? "Normal" : Names[to], delegate
            {
                List<KeyValuePair<string, Action>> l = new List<KeyValuePair<string, Action>>(); Action<string, int> add = delegate(string n, int v) { l.Add(new KeyValuePair<string, Action>(n, delegate { if (v == bit) g.Remap.Remove(key); else g.Remap[key] = v; Keep(); drawn = null; Refresh(); })); };
                add("Normal", bit); foreach (int o in new[] { 12, 13, 14, 15, 8, 9, 6, 7, 5, 4, 0, 1, 2, 3, 10, 11 }) if (o != bit) add(Names[o], o); add("Aucun", -1); return l;
            });
            if (to != bit) b.Foreground = Ui.Amber; FrameworkElement f = Ui.Field(Names[bit], null, b); f.Margin = new Thickness(0, 4, 0, 4); return f;
        }

        IEnumerable<KeyValuePair<string, Action>> OpenPrograms(GameProfile g)
        {
            SortedDictionary<string, Action> all = new SortedDictionary<string, Action>(StringComparer.OrdinalIgnoreCase); int me = Process.GetCurrentProcess().Id;
            foreach (Process p in Process.GetProcesses()) using (p) { try { if (p.MainWindowHandle == IntPtr.Zero || p.Id == me) continue; string n = p.ProcessName + ".exe"; all[n] = delegate { g.Programs = g.Programs.Trim().Length == 0 ? n : g.Programs + ", " + n; Keep(); drawn = null; Refresh(); }; } catch (InvalidOperationException) { } }
            return all;
        }

        TextBox Box(string text, double width, Action<string> done) { TextBox t = new TextBox(); t.Text = text; t.Width = width; t.LostKeyboardFocus += delegate { if (t.Text != text) { text = t.Text; done(text); } }; t.KeyDown += delegate(object o, System.Windows.Input.KeyEventArgs e) { if (e.Key == System.Windows.Input.Key.Enter) System.Windows.Input.Keyboard.ClearFocus(); }; return t; }

        // ---------------------------------------------------------------- réglages

        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        static bool AtStart { get { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue("G PLAY Controller") != null; } set { using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RunKey)) if (value) k.SetValue("G PLAY Controller", "\"" + Process.GetCurrentProcess().MainModule.FileName + "\" --cache"); else k.DeleteValue("G PLAY Controller", false); } }

        void Options()
        {
            Title("Réglages");
            Add(Ui.Field("Ouvrir avec Windows", "Démarre discrètement, près de l’horloge.", Ui.Switch(AtStart, delegate(bool v) { AtStart = v; }, "Ouvrir avec Windows")));
            Add(Ui.Field("Rester actif quand on ferme la fenêtre", null, Ui.Switch(settings.MinimizeToTray, delegate(bool v) { settings.MinimizeToTray = v; settings.Save(); }, "Rester actif")));
            Add(Ui.Field("Pavé tactile en souris", "Quand le jeu voit une manette Xbox 360, qui n’a pas de pavé.", Ui.Switch(settings.TouchpadMouse, delegate(bool v) { settings.TouchpadMouse = v; settings.Save(); }, "Pavé tactile en souris")));
            Add(Ui.Field("Le bouton central ouvre la Game Bar", "Tant qu’elle est ouverte, Windows lui réserve les manettes. Coupez ce réglage si vous l’ouvrez par erreur.", Ui.Switch(settings.GuideButton, delegate(bool v) { settings.GuideButton = v; settings.Save(); }, "Bouton central")));
            Add(Ui.Field("Bluetooth", receiver.BluetoothError, Ui.Switch(settings.Bluetooth, delegate(bool v) { settings.Bluetooth = v; settings.Save(); if (v) receiver.StartBluetooth(); else receiver.StopBluetooth(); drawn = null; Refresh(); }, "Bluetooth")));
            Add(Ui.Field("Garder la manette branchée après une coupure", "Le jeu ne voit pas la manette disparaître pendant ce temps.", Ui.Slide(5, 300, 5, settings.KeepSeconds, delegate(double v) { return v + " s"; }, delegate(double v) { settings.KeepSeconds = (int)v; settings.Save(); }, "Durée")));
            Add(Ui.Field("Accepter tous les téléphones", "Toute personne sur votre réseau pourrait alors commander vos jeux. À réserver à un réseau privé.", Ui.Switch(settings.AcceptAll, delegate(bool v) { settings.AcceptAll = v; settings.Save(); }, "Accepter tous les téléphones")));
            Head("Téléphones connus"); List<KnownPhone> phones; lock (settings.Phones) phones = new List<KnownPhone>(settings.Phones);
            if (phones.Count == 0) Add(Ui.Say("Aucun pour l’instant.", 14, Ui.Soft));
            foreach (KnownPhone p in phones) { KnownPhone q = p; Add(Ui.Field(p.Name, p.Blocked ? "Bloqué" : "Autorisé", Ui.Line2(Ui.Press(p.Blocked ? "Débloquer" : "Bloquer", delegate { if (q.Blocked) settings.Forget(q.Key); else { settings.Remember(q.Key, q.Name, false, true); foreach (SessionInfo s in engine.Snapshot()) if (s.Key == q.Key) engine.Disconnect(s.Id); } drawn = null; Refresh(); }, "Plain"), Ui.Press("Oublier", delegate { settings.Forget(q.Key); drawn = null; Refresh(); }, "Plain")))); }
        }

        // ---------------------------------------------------------------- diagnostic

        void Diagnostic()
        {
            Title("Diagnostic"); StringBuilder report = new StringBuilder("G PLAY Controller " + Version + "\r\n" + Environment.OSVersion.VersionString + (Environment.Is64BitOperatingSystem ? " 64 bits" : "") + "\r\n");
            Action<string, bool?, string, UIElement> row = delegate(string name, bool? ok, string about, UIElement act) { report.AppendLine((ok == null ? "[?] " : ok.Value ? "[ok] " : "[!!] ") + name + " : " + about); Add(Ui.Card(Ui.Split(Ui.Line2(Ui.Space(Ui.Glyph(ok == null ? "\uE946" : ok.Value ? "\uE73E" : "\uE7BA", 18, ok == null ? Ui.Soft : ok.Value ? Ui.Good : Ui.Bad), 0, 0, 16), Ui.Stack(Ui.Say(name, 14, null, true), Limit(Ui.Say(about, 13, Ui.Soft)))), act))); };
            row("Pilote de manette", engine.DriverReady, engine.DriverReady ? "ViGEmBus répond" : engine.DriverError ?? "ViGEmBus absent", engine.DriverReady ? null : Ui.Press("Page officielle", delegate { Open(DriverPage); }));
            row("Liaison rapide (UDP " + engine.UdpPort + ")", receiver.UdpError == null, receiver.UdpError ?? "À l’écoute", null); row("Page de la manette (TCP " + engine.WebPort + ")", receiver.WebError == null, receiver.WebError ?? "À l’écoute", null);
            row("Pare-feu", firewall, firewall == null ? "État inconnu" : firewall.Value ? "Les téléphones de votre réseau peuvent entrer" : "Aucune règle ne laisse entrer les téléphones", firewall == false ? Ui.Press("Autoriser", AskFirewall, "Primary") : null);
            List<LocalAddress> all = NetworkMap.Addresses(); StringBuilder nets = new StringBuilder(); foreach (LocalAddress a in all) nets.Append(nets.Length > 0 ? ", " : "").Append(a.Medium).Append(' ').Append(a.Address); row("Réseau", all.Count > 0, all.Count > 0 ? nets.ToString() : "Aucune adresse : reliez ce PC à un réseau", null);
            row("Bluetooth", receiver.BluetoothOn ? true : settings.Bluetooth ? (bool?)false : null, receiver.BluetoothOn ? "Annoncé aux téléphones associés" : receiver.BluetoothError ?? "Coupé dans les réglages", null);
            bool apple = receiver.Cable != null && receiver.Cable.Available; row("iPhone par câble", apple ? (bool?)true : null, apple ? receiver.Cable.Phones == 0 ? "Service Apple prêt, aucun iPhone branché" : receiver.Cable.Phones + " iPhone branché" : "Service Apple absent ; utile seulement pour un iPhone par câble", null);
            foreach (SessionInfo s in engine.Snapshot()) report.AppendLine("Manette " + (s.Player + 1) + " : " + s.Medium + ", " + s.Kind + ", " + s.Rtt.ToString("0.0") + " ms, " + s.Rate + "/s, pertes " + s.LossPermille / 10.0 + " %" + (s.Hidden ? ", invisible pour XInput" : ""));
            Button copy = null; copy = Ui.Press("Copier le rapport", delegate { try { Clipboard.SetText(report.ToString()); copy.Content = "Copié"; } catch (System.Runtime.InteropServices.COMException) { } });
            Add(Ui.Space(Ui.Line2(copy, Ui.Press("Ouvrir le journal", delegate { Open(settings.Folder); }, "Plain")), 0, 10, 0, 18), Ui.Say("G PLAY Controller " + Version + ". Projet indépendant, sans lien avec Microsoft ni Sony.", 12.5, Ui.Soft));
        }
        static TextBlock Limit(TextBlock t) { t.MaxWidth = 480; return t; }

        // ---------------------------------------------------------------- captures pour la documentation et les essais

        void Capture(string folder)
        {
            Directory.CreateDirectory(folder); window.WindowStartupLocation = WindowStartupLocation.Manual; window.Left = -6000; window.Top = 0; window.ShowActivated = false; window.ShowInTaskbar = false; window.Show(); firewall = Firewall.Open();
            string line; Console.WriteLine("FENETRE"); while ((line = Console.ReadLine()) != null && line != "fin")
            {
                string[] w = line.Split(' '); if (w[0] == "autoriser") { foreach (WaitingPhone p in engine.Waiting()) engine.Allow(p.Key); Console.WriteLine("ok"); continue; }
                medium = w.Length > 2 ? w[2] : "wifi"; for (int i = 0; i < Tabs.GetLength(0); i++) if (Tabs[i, 0] == w[0]) ((RadioButton)nav.Children[i]).IsChecked = true; tab = w[0]; drawn = null; Refresh(); Pump(120); if (view != null) ShowPad(); Pump(60);
                Grid root = (Grid)window.FindName("Root"); RenderTargetBitmap b = new RenderTargetBitmap((int)(root.ActualWidth * 1.5), (int)(root.ActualHeight * 1.5), 144, 144, PixelFormats.Pbgra32); DrawingVisual back = new DrawingVisual(); using (DrawingContext c = back.RenderOpen()) { c.DrawRectangle(window.Background, null, new Rect(root.RenderSize)); c.DrawRectangle(new VisualBrush(root), null, new Rect(root.RenderSize)); } b.Render(back);
                PngBitmapEncoder e = new PngBitmapEncoder(); e.Frames.Add(BitmapFrame.Create(b)); using (FileStream f = File.Create(System.IO.Path.Combine(folder, w[1] + ".png"))) e.Save(f); Console.WriteLine("ok");
            }
            quitting = true; window.Close();
        }
        static void Pump(int ms) { DispatcherFrame f = new DispatcherFrame(); DispatcherTimer t = new DispatcherTimer(); t.Interval = TimeSpan.FromMilliseconds(ms); t.Tick += delegate { t.Stop(); f.Continue = false; }; t.Start(); Dispatcher.PushFrame(f); }
    }
}
