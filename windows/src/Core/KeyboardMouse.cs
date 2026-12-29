// Beaucoup de jeux web ignorent les manettes : les commandes du téléphone deviennent alors des touches et des mouvements de souris.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using GPlay.Emulation;

namespace GPlay.Core
{
    public sealed class KeyboardMouse
    {
        /// <summary>Les commandes, dans l'ordre des boutons du protocole, puis gâchettes et joystick gauche. Le joystick droit est la souris.</summary>
        public static readonly string[] Controls = { "up", "down", "left", "right", "menu", "view", "l3", "r3", "lb", "rb", "guide", "touchpad", "a", "b", "x", "y", "lt", "rt", "stickUp", "stickDown", "stickLeft", "stickRight" };
        /// <summary>Appui qui fait passer le joystick des flèches aux lettres, sans quitter le jeu.</summary>
        public const string Swap = "Swap";
        static readonly string[] Arrows = { "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight" }, Letters = { "KeyW", "KeyS", "KeyA", "KeyD" };

        sealed class Track { public int Slot; public uint On; public ulong Keys; public short RX, RY; public double RestX, RestY; public long Moved; }
        readonly Dictionary<uint, Track> tracks = new Dictionary<uint, Track>();
        readonly Settings settings; readonly InputSender sender; readonly object gate = new object();
        ulong held, muted; int[][] tables = new int[2][];
        IntPtr window;
        /// <summary>L'appui « Swap » d'un téléphone : le moteur l'enregistre et fait vibrer.</summary>
        public event Action<uint> Swapped;

        public KeyboardMouse(Settings settings, InputSender sender) { this.settings = settings; this.sender = sender; Rebuild(); }

        /// <summary>La fenêtre qui a le droit de recevoir les frappes. Aucune autre n'en reçoit, même un court instant.</summary>
        public void Aim(IntPtr target) { lock (gate) if (target != window) { window = target; } }
        public bool Ready { get { return sender.IsFront(window); } }

        /// <summary>La touche d'une commande, réglages compris. Vide : rien.</summary>
        public static string KeyFor(Settings s, string control, bool letters)
        {
            string own; if (s.WebKeys != null && s.WebKeys.TryGetValue(control, out own)) return own;
            string[] stick = letters ? Letters : Arrows, pad = letters ? Arrows : Letters; bool car = s.WebStyle == "voiture";
            switch (control)
            {
                case "up": return pad[0]; case "down": return pad[1]; case "left": return pad[2]; case "right": return pad[3];
                // En voiture, la gâchette avance : pencher le joystick en avant ne doit pas accélérer par erreur
                case "stickUp": return car ? "" : stick[0]; case "stickDown": return car ? "" : stick[1]; case "stickLeft": return stick[2]; case "stickRight": return stick[3];
                case "rt": return car ? stick[0] : "MouseLeft"; case "lt": return car ? stick[1] : "MouseRight";
                case "a": return "Space"; case "b": return "KeyX"; case "x": return "KeyE"; case "y": return "KeyF";
                case "lb": return car ? "KeyC" : "ShiftLeft"; case "rb": return car ? "ShiftLeft" : "KeyR";
                case "menu": return "Enter"; case "view": return "Escape"; case "l3": return Swap; case "r3": return "MouseLeft";
                default: return "";
            }
        }

        /// <summary>À rappeler quand les réglages changent.</summary>
        public void Rebuild()
        {
            int[][] t = new int[2][];
            for (int l = 0; l < 2; l++) { t[l] = new int[Controls.Length]; for (int c = 0; c < Controls.Length; c++) { string id = KeyFor(settings, Controls[c], l == 1); t[l][c] = id == Swap ? -2 : KeyDef.Find(id); } }
            lock (gate) tables = t;
        }

        static bool Past(bool was, int value, int press, int release) { return value > (was ? release : press); }

        /// <summary>Traduit l'état d'un téléphone. Les touches communes à deux commandes ne se relâchent qu'avec la dernière.</summary>
        public void Follow(uint id, int slot, ref PadState s)
        {
            bool swap = false;
            lock (gate)
            {
                Track t; if (!tracks.TryGetValue(id, out t)) { tracks[id] = t = new Track(); t.Slot = slot; t.Moved = Stopwatch.GetTimestamp(); }
                uint on = (uint)s.Buttons & 0xFFFF, was = t.On;
                if (Past((was & 1u << 16) != 0, s.LT, 80, 50)) on |= 1u << 16;
                if (Past((was & 1u << 17) != 0, s.RT, 80, 50)) on |= 1u << 17;
                // Une diagonale franche donne deux touches ; un léger écart n'en donne qu'une
                if (Past((was & 1u << 18) != 0, s.LY, 12500, 9500)) on |= 1u << 18;
                if (Past((was & 1u << 19) != 0, -s.LY, 12500, 9500)) on |= 1u << 19;
                if (Past((was & 1u << 20) != 0, -s.LX, 12500, 9500)) on |= 1u << 20;
                if (Past((was & 1u << 21) != 0, s.LX, 12500, 9500)) on |= 1u << 21;
                // Le deuxième joueur prend l'autre jeu de touches, comme dans les jeux web à deux sur un clavier
                int[] table = tables[settings.WebLetters ^ t.Slot % 2 == 1 ? 1 : 0]; ulong keys = 0;
                for (int c = 0; c < table.Length; c++)
                {
                    if ((on & 1u << c) == 0) continue;
                    if (table[c] >= 0) keys |= 1ul << table[c]; else if (table[c] == -2 && (was & 1u << c) == 0) swap = true;
                }
                t.On = on; t.Keys = keys; t.RX = s.RX; t.RY = s.RY;
                Apply();
            }
            if (swap) { Action<uint> h = Swapped; if (h != null) h(id); }
        }

        void Apply()
        {
            ulong want = 0; foreach (Track t in tracks.Values) want |= t.Keys;
            ulong up = held & ~want, down = want & ~held;
            for (int i = 0; up != 0; i++, up >>= 1) if ((up & 1) != 0) { ulong bit = 1ul << i; held &= ~bit; if ((muted & bit) != 0) muted &= ~bit; else sender.Key(KeyDef.All[i], false); }
            for (int i = 0; down != 0; i++, down >>= 1) if ((down & 1) != 0)
            {
                if (!sender.IsFront(window)) return;
                held |= 1ul << i;
                // Pointeur sorti du navigateur : on le ramène au lieu de cliquer sur une autre fenêtre
                if (KeyDef.All[i].Mouse > 0 && !sender.IsOver(window)) { muted |= 1ul << i; sender.Bring(window); } else sender.Key(KeyDef.All[i], true);
            }
        }

        /// <summary>Fait avancer la souris selon le joystick droit : doux près du centre, rapide au bord.</summary>
        public void Tick(uint id, long now)
        {
            lock (gate)
            {
                Track t; if (!tracks.TryGetValue(id, out t)) return;
                double x = t.RX / 32767.0, y = t.RY / 32767.0, m = Math.Sqrt(x * x + y * y), dt = Math.Min(0.03, (now - t.Moved) / (double)Stopwatch.Frequency);
                t.Moved = now; if (m < 0.1) { t.RestX = t.RestY = 0; return; }
                double v = Math.Pow(Math.Min(1, (m - 0.1) / 0.85), 1.8) * 15 * settings.MouseSpeed * dt / m;
                t.RestX += x * v; t.RestY -= y * v;
                int dx = (int)t.RestX, dy = (int)t.RestY; t.RestX -= dx; t.RestY -= dy;
                if (dx == 0 && dy == 0 || !sender.IsFront(window)) return;
                if (!sender.IsOver(window)) { sender.Bring(window); return; }
                sender.Hold(window, ref dx, ref dy); if (dx != 0 || dy != 0) sender.Move(dx, dy);
            }
        }

        public void Release(uint id) { lock (gate) if (tracks.Remove(id)) Apply(); }
    }

    /// <summary>Les navigateurs reconnus.</summary>
    public static class Browsers
    {
        static readonly string[] Names = { "chrome", "msedge", "firefox", "brave", "opera", "opera_gx", "vivaldi", "chromium", "browser", "arc", "librewolf", "waterfox", "thorium", "duckduckgo", "maxthon", "ucbrowser" };
        public static bool Has(string program) { return Array.Exists(Names, delegate(string n) { return string.Equals(n, program, StringComparison.OrdinalIgnoreCase); }); }
        /// <summary>Le titre de la page contient-il un des mots donnés, séparés par des virgules ?</summary>
        public static bool TitleHas(string title, string words)
        {
            if (string.IsNullOrEmpty(title) || string.IsNullOrEmpty(words)) return false;
            foreach (string w in words.Split(',', ';')) { string n = w.Trim(); if (n.Length > 1 && title.IndexOf(n, StringComparison.CurrentCultureIgnoreCase) >= 0) return true; }
            return false;
        }
    }
}
