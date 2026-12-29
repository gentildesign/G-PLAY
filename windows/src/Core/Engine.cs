// Le cœur du récepteur : reçoit les messages, gère les téléphones et alimente les manettes virtuelles.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using GPlay.Diagnostics;
using GPlay.Emulation;

namespace GPlay.Core
{
    /// <summary>Un téléphone inconnu qui attend une réponse sur le PC.</summary>
    public sealed class WaitingPhone { public string Key, Name, Medium, Address; public long Seen; internal HelloMessage Hello; internal ILink Link; }

    public sealed class Engine : IDisposable
    {
        public const int MaxPads = 4;
        public readonly Settings Settings;
        public readonly uint PairCode;
        public int UdpPort = Wire.UdpPort, WebPort = Wire.WebPort;
        /// <summary>Appelé quand la liste des téléphones, des demandes ou des profils change.</summary>
        public event Action Changed;

        readonly object gate = new object();
        readonly Dictionary<uint, Session> sessions = new Dictionary<uint, Session>();
        readonly Dictionary<string, WaitingPhone> waiting = new Dictionary<string, WaitingPhone>();
        readonly RNGCryptoServiceProvider random = new RNGCryptoServiceProvider();
        readonly AutoResetEvent wake = new AutoResetEvent(false);
        readonly Thread pump;
        readonly TouchpadMouse mouse; readonly KeyboardMouse keys;
        readonly GameProfile web = new GameProfile();
        VigemBus bus; string busError; long busTried;
        volatile GameProfile profile; volatile string program = "", title = "";
        volatile bool stop; bool fine;

        [DllImport("winmm.dll")] static extern int timeBeginPeriod(int ms);
        [DllImport("winmm.dll")] static extern int timeEndPeriod(int ms);

        /// <param name="input">Clavier et souris de Windows, ou null pour ne jamais y toucher.</param>
        public Engine(Settings settings, InputSender input)
        {
            Settings = settings; web.Name = "Jeux web"; web.Output = "clavier";
            if (input != null) { mouse = new TouchpadMouse(input); keys = new KeyboardMouse(settings, input); keys.Swapped += SwapKeys; }
            PairCode = Random();
            OpenBus();
            pump = new Thread(Pump); pump.IsBackground = true; pump.Name = "Cadence"; pump.Priority = ThreadPriority.AboveNormal;
            pump.Start();
        }

        public bool DriverReady { get { return bus != null; } }
        public string DriverError { get { return busError; } }
        public GameProfile Profile { get { return profile; } }
        public string Program { get { return program; } }
        /// <summary>Titre de la dernière page vue dans un navigateur.</summary>
        public string Page { get; private set; }
        /// <summary>Le profil des jeux web, clavier et souris.</summary>
        public GameProfile Web { get { return web; } }

        uint Random() { byte[] b = new byte[4]; uint v; do { random.GetBytes(b); v = BitConverter.ToUInt32(b, 0); } while (v == 0); return v; }
        void RaiseChanged() { Action c = Changed; if (c != null) c(); }

        bool OpenBus()
        {
            lock (gate)
            {
                if (bus != null) return true;
                busTried = Stopwatch.GetTimestamp();
                try { bus = VigemBus.Open(); busError = null; return true; }
                catch (VigemException e) { busError = e.Message; return false; }
            }
        }

        /// <summary>Nouvelle tentative après l'installation du pilote.</summary>
        public bool RetryDriver() { bool ok = OpenBus(); RaiseChanged(); return ok; }

        // ---------------------------------------------------------------- messages

        /// <summary>Point d'entrée unique de tous les chemins. Peut être appelé de plusieurs fils à la fois.</summary>
        public void Receive(ILink link, byte[] b, int n)
        {
            byte type = Wire.TypeOf(b, n);
            if (type == 0) return;
            if (b[2] != Wire.Version) { if (type == Wire.Hello) Reply(link, 0, Answer.BadVersion, null); return; }
            if (type == Wire.Input)
            {
                InputMessage m;
                if (Messages.ReadInput(b, n, out m)) OnInput(link, ref m);
                return;
            }
            Reader r = new Reader(b, 4, n);
            if (type == Wire.Ping) OnPing(link, ref r);
            else if (type == Wire.Discover) { uint nonce = r.U32(); if (r.Ok) link.Send(Announce(nonce)); }
            else if (type == Wire.Hello) { HelloMessage h; if (Messages.ReadHello(b, n, out h)) OnHello(link, h); }
            else if (type == Wire.Bye) { uint id = r.U32(); Session s = Get(id); if (r.Ok && s != null) Remove(s, false); }
        }

        byte[] Announce(uint nonce)
        {
            byte[] id = new byte[8];
            for (int i = 0; i < 8; i++) id[i] = Convert.ToByte(Settings.PcId.Substring(i * 2, 2), 16);
            return new Writer(Wire.Announce).U32(nonce).Bytes(id).U16(UdpPort).U16(WebPort).U8((byte)(DriverReady ? 1 : 0)).Text(Environment.MachineName).Done();
        }

        Session Get(uint id) { lock (gate) { Session s; return sessions.TryGetValue(id, out s) ? s : null; } }

        void OnInput(ILink link, ref InputMessage m)
        {
            Session s = Get(m.Session);
            if (s == null) { link.Send(new Writer(Wire.Bye).U32(m.Session).U8(0).Done()); return; }
            bool back;
            lock (s.Sync)
            {
                long now = Stopwatch.GetTimestamp();
                back = s.Lost;
                if (!s.Accept(ref m, now)) return;
                if (!ReferenceEquals(s.Link, link) && s.Link.Address != link.Address) s.Link = link;
                s.Output(now, profile, false);
                if (Settings.TouchpadMouse && mouse != null && s.Pad != null && s.Pad.Kind == PadKind.Xbox360) mouse.Follow(s.Id, ref m.State, (s.Shown.Buttons & Buttons.Touchpad) != 0);
                if (s.Pending) wake.Set();
            }
            if (back) RaiseChanged();
        }

        void OnPing(ILink link, ref Reader r)
        {
            uint id = r.U32(), time = r.U32(); int rtt = r.U16(); byte battery = r.U8(), flags = r.U8();
            if (!r.Ok) return;
            Session s = Get(id);
            if (s == null) { link.Send(new Writer(Wire.Bye).U32(id).U8(0).Done()); return; }
            byte[] pong;
            lock (s.Sync)
            {
                s.Rtt = rtt / 10.0; s.Battery = battery; s.Charging = (flags & 1) != 0; s.TestMode = (flags & 2) != 0; s.MuteGuide = s.TestMode || !Settings.GuideButton;
                // Les vibrations sont répétées ici : si l'arrêt s'est perdu en route, le téléphone ne vibre pas sans fin
                pong = new Writer(Wire.Pong).U32(time).U8(s.Player < 0 ? (byte)255 : (byte)s.Player).U16(s.LossPermille)
                    .U8(s.Feedback.Large).U8(s.Feedback.Small).U8(s.Feedback.Red).U8(s.Feedback.Green).U8(s.Feedback.Blue).Done();
            }
            link.Send(pong);
        }

        void OnHello(ILink link, HelloMessage h)
        {
            KnownPhone known = Settings.Find(h.Key);
            bool coded = h.Code != 0 && h.Code == PairCode;
            if (known != null && known.Blocked && !coded) { Reply(link, h.Nonce, Answer.Refused, null); return; }
            if (!coded && !Settings.AcceptAll && (known == null || !known.Allowed))
            {
                bool added;
                lock (gate)
                {
                    WaitingPhone w; added = !waiting.TryGetValue(h.Key, out w);
                    if (added)
                    {
                        // Pas de file sans fin si quelqu'un s'amuse à envoyer des demandes
                        if (waiting.Count >= 8) return;
                        w = new WaitingPhone(); w.Key = h.Key; waiting[h.Key] = w;
                    }
                    w.Name = h.Name; w.Medium = link.Medium; w.Address = link.Address; w.Hello = h; w.Link = link; w.Seen = Stopwatch.GetTimestamp();
                }
                Reply(link, h.Nonce, Answer.Waiting, null);
                if (added) RaiseChanged();
                return;
            }
            Welcome(link, h, known == null || !known.Allowed || known.Name != h.Name);
        }

        void Welcome(ILink link, HelloMessage h, bool remember)
        {
            Session s; bool fresh = false; List<Session> ghosts = new List<Session>();
            lock (gate)
            {
                waiting.Remove(h.Key);
                s = null;
                foreach (Session x in sessions.Values) if (x.Key == h.Key) s = x;
                if (s == null)
                {
                    // Le même téléphone revenu autrement (navigateur puis application), ou une place gardée pour rien :
                    // on libère l'ancienne manette, pour ne pas laisser un joueur 1 fantôme
                    string host = Host(link.Address); int used = sessions.Count; Session oldest = null;
                    foreach (Session x in sessions.Values) if (x.Lost) { if (host != null && x.Link != null && Host(x.Link.Address) == host) ghosts.Add(x); else if (oldest == null || x.LastSeen < oldest.LastSeen) oldest = x; }
                    if (used - ghosts.Count >= MaxPads && oldest != null) ghosts.Add(oldest);
                }
            }
            foreach (Session g in ghosts) Remove(g, false);
            lock (gate)
            {
                if (s == null)
                {
                    int slot = 0; bool taken;
                    do { taken = false; foreach (Session x in sessions.Values) if (x.Slot == slot) { taken = true; slot++; break; } } while (taken);
                    if (slot >= MaxPads) { Reply(link, h.Nonce, Answer.Full, null); return; }
                    uint id; do id = Random(); while (sessions.ContainsKey(id));
                    s = new Session(id, h.Key, slot); s.Keys = keys; s.Asleep = Browsers.Has(program); s.LastSeen = Stopwatch.GetTimestamp();
                    sessions[id] = s; fresh = true;
                }
            }
            if (remember) Settings.Remember(h.Key, h.Name, true, false);
            bool ok = true;
            lock (s.Sync)
            {
                // Le téléphone répète sa demande tant qu'il n'a pas la réponse : la même demande ne rebranche rien
                if (fresh || s.Nonce != h.Nonce || s.Pad == null)
                {
                    s.Nonce = h.Nonce; s.Resync();
                    s.Name = h.Name; s.Setup = h.Setup; s.Layout = h.Layout; s.Platform = h.Platform; s.WantedOutput = h.Output; s.Battery = h.Battery;
                    s.Link = link; s.Lost = false;
                    ok = PlugIfNeeded(s);
                }
                s.LastSeen = Stopwatch.GetTimestamp(); s.Link = link;
            }
            if (!ok) { Remove(s, false); Reply(link, h.Nonce, Answer.NoDriver, null); return; }
            Reply(link, h.Nonce, Answer.Accepted, s);
            GameProfile p = profile;
            if (p != null) link.Send(new Writer(Wire.Profile).Text(p.Name).Done());
            wake.Set(); RaiseChanged();
        }

        // Adresse sans le port ; null quand elle ne désigne pas un appareil à elle seule
        static string Host(string address) { int i = address == null ? -1 : address.LastIndexOf(':'); string h = i > 0 ? address.Substring(0, i) : null; return h == "127.0.0.1" ? null : h; }

        void Reply(ILink link, uint nonce, Answer a, Session s)
        {
            link.Send(new Writer(Wire.Welcome).U32(nonce).U8((byte)a).U32(s == null ? 0 : s.Id).U8(s == null ? (byte)0 : (byte)s.Slot)
                .U8(s == null || s.Player < 0 ? (byte)255 : (byte)s.Player).U8(s == null || s.Pad == null || s.Pad.Kind == PadKind.Xbox360 ? (byte)0 : (byte)1).Text(Environment.MachineName).Done());
        }

        PadKind KindFor(Session s)
        {
            GameProfile p = profile;
            string o = p == null ? "auto" : p.Output;
            if (o == "xbox") return PadKind.Xbox360;
            if (o == "ds4") return PadKind.DualShock4;
            return s.WantedOutput == 1 ? PadKind.DualShock4 : PadKind.Xbox360;
        }

        // À appeler avec s.Sync tenu
        bool PlugIfNeeded(Session s)
        {
            PadKind kind = KindFor(s);
            if (s.Pad != null && s.Pad.Kind == kind) return true;
            if (!OpenBus()) return false;
            if (s.Pad != null) { s.Pad.Dispose(); s.Pad = null; }
            try
            {
                VirtualPad pad = bus.Plug(kind);
                pad.Feedback += delegate(PadFeedback f) { OnFeedback(s, f); };
                s.Pad = pad; s.Player = -1; s.LastIndexCheck = 0;
                s.Output(Stopwatch.GetTimestamp(), profile, true);
                return true;
            }
            catch (VigemException e) { busError = e.Message; Trace.WriteLine(e); return false; }
        }

        /// <summary>Fait vibrer un téléphone un court instant, pour savoir lequel c'est.</summary>
        public void Identify(uint id)
        {
            Session s = Get(id); if (s == null) return;
            PadFeedback on = s.Feedback; on.Large = 220; on.Small = 160; OnFeedback(s, on);
            Timer t = null; t = new Timer(delegate { PadFeedback off = s.Feedback; off.Large = off.Small = 0; OnFeedback(s, off); t.Dispose(); }, null, 450, Timeout.Infinite);
        }

        void OnFeedback(Session s, PadFeedback f)
        {
            GameProfile p = profile;
            int power = p == null ? 100 : Math.Max(0, Math.Min(200, p.Vibration));
            f.Large = (byte)Math.Min(255, f.Large * power / 100); f.Small = (byte)Math.Min(255, f.Small * power / 100);
            s.Feedback = f;
            ILink l = s.Link;
            if (l != null && !s.Lost) l.Send(new Writer(Wire.Feedback).U8(f.Large).U8(f.Small).U8(f.Red).U8(f.Green).U8(f.Blue).Done());
        }

        // ---------------------------------------------------------------- commandes de l'écran

        public List<SessionInfo> Snapshot()
        {
            List<SessionInfo> list = new List<SessionInfo>();
            lock (gate) foreach (Session s in sessions.Values) list.Add(s.Info());
            list.Sort(delegate(SessionInfo a, SessionInfo b) { return a.Slot - b.Slot; });
            return list;
        }

        public List<WaitingPhone> Waiting() { lock (gate) return new List<WaitingPhone>(waiting.Values); }

        public void Allow(string key)
        {
            WaitingPhone w; lock (gate) if (!waiting.TryGetValue(key, out w)) return;
            Settings.Remember(key, w.Name, true, false);
            Welcome(w.Link, w.Hello, false);
        }

        public void Refuse(string key)
        {
            WaitingPhone w; lock (gate) { if (!waiting.TryGetValue(key, out w)) return; waiting.Remove(key); }
            Settings.Remember(key, w.Name, false, true);
            Reply(w.Link, w.Hello.Nonce, Answer.Refused, null);
            RaiseChanged();
        }

        public void Disconnect(uint id) { Session s = Get(id); if (s != null) Remove(s, true); }

        void Remove(Session s, bool tell)
        {
            lock (gate) if (!sessions.Remove(s.Id)) return;
            lock (s.Sync)
            {
                if (tell && s.Link != null) s.Link.Send(new Writer(Wire.Bye).U32(s.Id).U8((byte)(stop ? 2 : 1)).Done());
                if (mouse != null) mouse.Release(s.Id);
                if (keys != null) keys.Release(s.Id);
                if (s.Pad != null) { s.Pad.Dispose(); s.Pad = null; }
            }
            RaiseChanged();
        }

        /// <summary>Un chemin s'est fermé (onglet fermé, Bluetooth coupé) : on relâche tout de suite les commandes.</summary>
        public void LinkClosed(ILink link)
        {
            List<Session> all; lock (gate) all = new List<Session>(sessions.Values);
            foreach (Session s in all) lock (s.Sync) if (ReferenceEquals(s.Link, link) && !s.Lost) Drop(s);
            RaiseChanged();
        }

        void Drop(Session s)
        {
            s.Release(Stopwatch.GetTimestamp(), profile);
            if (mouse != null) mouse.Release(s.Id);
        }

        /// <summary>Programme au premier plan, pour choisir le profil du jeu. Le titre ne sert que pour un navigateur.</summary>
        IntPtr front; string page = "";
        public void SetProgram(string name, string text, IntPtr window)
        {
            if (keys != null) keys.Aim(window);
            if (!Browsers.Has(name)) text = ""; else Page = text;
            if (name == program && text == title && window == front) return;
            // Chaque page doit redécouvrir la manette. Un titre qui compte pendant le jeu, « (3) Jeu », n'est pas une nouvelle page.
            string words = System.Text.RegularExpressions.Regex.Replace(text ?? "", @"[\d\W]+", " ").Trim();
            bool fresh = window != front || words != page; page = words;
            program = name ?? ""; title = text ?? ""; front = window; ChooseProfile();
            if (!fresh) return;
            List<Session> all; lock (gate) all = new List<Session>(sessions.Values);
            foreach (Session s in all) lock (s.Sync) s.Asleep = Browsers.Has(program);
        }

        void SwapKeys(uint id)
        {
            // Hors du fil des messages : l'enregistrement touche au disque
            ThreadPool.QueueUserWorkItem(delegate { Settings.WebLetters = !Settings.WebLetters; Settings.Save(); Identify(id); RaiseChanged(); });
        }

        /// <summary>À rappeler après toute modification des profils.</summary>
        public void ChooseProfile()
        {
            GameProfile p = null;
            foreach (GameProfile x in Settings.Profiles.ToArray()) if (x.Matches(program)) { p = x; break; }
            if (p == null && !string.IsNullOrEmpty(Settings.ActiveProfile)) foreach (GameProfile x in Settings.Profiles.ToArray()) if (x.Name == Settings.ActiveProfile) p = x;
            // Un profil fait exprès pour le navigateur passe avant, celui par défaut après
            bool own = p != null && p.Matches(program);
            if (!own && keys != null && Settings.WebKeyboard && Browsers.Has(program) && !Browsers.TitleHas(title, Settings.WebPadPages)) p = web;
            if (keys != null) keys.Rebuild();
            bool same = ReferenceEquals(p, profile);
            profile = p;
            List<Session> all; lock (gate) all = new List<Session>(sessions.Values);
            foreach (Session s in all) lock (s.Sync)
            {
                PlugIfNeeded(s); s.Output(Stopwatch.GetTimestamp(), p, true);
                if (!same && s.Link != null) s.Link.Send(new Writer(Wire.Profile).Text(p == null ? "" : p.Name).Done());
            }
            RaiseChanged();
        }

        // ---------------------------------------------------------------- cadence

        void Pump()
        {
            while (!stop)
            {
                List<Session> all; lock (gate) all = new List<Session>(sessions.Values);
                bool pending = false, live = false, changed = false;
                long now = Stopwatch.GetTimestamp();
                foreach (Session s in all)
                {
                    bool gone = false;
                    lock (s.Sync)
                    {
                        if (s.Pad == null) { live = true; continue; }
                        if (s.Pending || s.Waking || s.Typing && !keys.Ready) s.Output(now, profile, false);
                        if (s.Typing) keys.Tick(s.Id, now);
                        if (!s.Lost && now - s.LastSeen > Session.Second / 2) { Drop(s); changed = true; }
                        if (s.Lost && now - s.LastSeen > Session.Second * Settings.KeepSeconds) gone = true;
                        if (s.Player < 0 && s.Pad.Kind == PadKind.Xbox360 && now - s.LastIndexCheck > s.LocatePause)
                        {
                            bool hidden = s.Hidden; s.Locate(now);
                            if (s.Player >= 0 || s.Hidden != hidden) changed = true;
                        }
                        if (s.TestMode && !s.Lost) SendEcho(s, now);
                        pending |= s.Pending; live |= !s.Lost;
                    }
                    if (gone) Remove(s, false);
                }
                // Horloge fine de Windows seulement pendant le jeu, pour ne pas user la batterie d'un portable
                if (live != fine) { fine = live; if (live) timeBeginPeriod(1); else timeEndPeriod(1); }
                lock (gate)
                {
                    List<string> old = new List<string>();
                    foreach (WaitingPhone w in waiting.Values) if (now - w.Seen > Session.Second * 6) old.Add(w.Key);
                    foreach (string k in old) { waiting.Remove(k); changed = true; }
                }
                if (bus == null && now - busTried > Session.Second * 3 && VigemBus.IsInstalled && OpenBus()) changed = true;
                if (changed) RaiseChanged();
                wake.WaitOne(pending ? 1 : live ? 8 : 200);
            }
            if (fine) timeEndPeriod(1);
        }

        // Ce que Windows voit vraiment, renvoyé au téléphone en mode test
        /// <summary>Renvoie au téléphone ce que Windows a reçu : à chaque changement, sinon 40 fois par seconde.</summary>
        void SendEcho(Session s, long now)
        {
            XInputState x; byte source = 0;
            if (s.Player >= 0 && XInputReader.Read(s.Player, out x)) source = 1;
            else
            {
                x = new XInputState(); PadState p = s.Shown;
                x.Buttons = (ushort)p.Buttons; x.LT = p.LT; x.RT = p.RT; x.LX = p.LX; x.LY = p.LY; x.RX = p.RX; x.RY = p.RY;
            }
            if (source == 1) x.Buttons |= (ushort)(s.Shown.Buttons & (s.MuteGuide ? Buttons.Touchpad | Buttons.Guide : Buttons.Touchpad));
            // Un appui très bref ne doit pas tomber entre deux envois
            bool same = x.Buttons == s.Echoed.Buttons && x.LT == s.Echoed.LT && x.RT == s.Echoed.RT && x.LX == s.Echoed.LX && x.LY == s.Echoed.LY && x.RX == s.Echoed.RX && x.RY == s.Echoed.RY;
            if (same && now - s.LastEcho < Session.Second / 40) return;
            s.LastEcho = now; s.Echoed = x;
            s.Link.Send(new Writer(Wire.Echo).U8(source).U16(x.Buttons).U8(x.LT).U8(x.RT).U16(x.LX).U16(x.LY).U16(x.RX).U16(x.RY).Done());
        }

        public void Dispose()
        {
            stop = true; wake.Set(); pump.Join(1000);
            List<Session> all; lock (gate) all = new List<Session>(sessions.Values);
            foreach (Session s in all) Remove(s, true);
            if (bus != null) bus.Dispose();
        }
    }
}
