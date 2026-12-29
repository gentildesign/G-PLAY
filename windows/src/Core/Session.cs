// Un téléphone connecté et sa manette virtuelle.
using System;
using System.Diagnostics;
using GPlay.Diagnostics;
using GPlay.Emulation;

namespace GPlay.Core
{
    /// <summary>Un chemin vers un téléphone : UDP, WebSocket ou Bluetooth.</summary>
    public interface ILink
    {
        string Medium { get; }
        string Address { get; }
        void Send(byte[] message);
    }

    /// <summary>Ce que l'écran du récepteur montre d'une session.</summary>
    public sealed class SessionInfo
    {
        public uint Id; public string Key, Name, Medium, Address, Setup;
        public int Slot, Player, Battery; public bool Charging, Lost, Hidden; public byte Layout, Platform;
        public PadKind Kind; public double Rtt; public int LossPermille, Rate;
        public PadState State; public PadFeedback Feedback;
    }

    public sealed class Session
    {
        public static readonly long Second = Stopwatch.Frequency;
        public readonly object Sync = new object();
        public readonly uint Id; public readonly string Key; public readonly int Slot;
        public string Name, Setup; public byte Layout, Platform, WantedOutput; public uint Nonce;
        public int Battery = 255; public bool Charging, TestMode, Lost;
        public ILink Link; public VirtualPad Pad; public int Player = -1;
        public double Rtt; public PadFeedback Feedback;
        public long LastSeen, LastEcho, LastIndexCheck;
        public PadState Shown; public XInputState Echoed;
        /// <summary>Le bouton central s'arrête au récepteur : réglage, ou test en cours (la barre de jeu couperait le test).</summary>
        public bool MuteGuide;
        /// <summary>Vrai quand Windows tarde à montrer la manette aux jeux : barre de jeu ouverte, ou plus de quatre manettes.</summary>
        public bool Hidden; int misses;

        /// <summary>Clavier et souris de remplacement, et s'ils servent en ce moment.</summary>
        public KeyboardMouse Keys; public bool Typing;
        /// <summary>Un navigateur vient de passer devant : il cache la manette aux pages tant qu'elle n'a pas bougé franchement.</summary>
        public bool Asleep; long waking;
        public bool Waking { get { return waking != 0; } }

        readonly ButtonGate gate = new ButtonGate(Second / 50);
        InputMessage last; bool started, resync; uint sequence; ushort edge;
        byte leftPeak = 255, rightPeak = 255;
        PadState previousOutput; bool hasPrevious;

        // Mesures sur la dernière seconde
        long window; int received, expected; uint windowSequence;
        public int LossPermille, Rate;

        public Session(uint id, string key, int slot) { Id = id; Key = key; Slot = slot; }

        /// <summary>Le même téléphone se présente à nouveau : sa numérotation peut avoir changé, ses boutons non.</summary>
        public void Resync() { resync = true; if (Lost) started = false; }

        /// <summary>Prend un paquet de commandes. Rend faux s'il est en retard ou en double.</summary>
        public bool Accept(ref InputMessage m, long now)
        {
            LastSeen = now; Lost = false;
            if (!started)
            {
                started = true; sequence = m.Sequence; edge = m.Edge; window = now; windowSequence = m.Sequence; received = 0;
                gate.Push(m.Buttons);
            }
            else
            {
                int ahead = unchecked((int)(m.Sequence - sequence));
                if (ahead <= 0 && !resync) return false;
                if (resync) { resync = false; window = now; windowSequence = m.Sequence; received = 0; }
                sequence = m.Sequence;
                int missed = unchecked((ushort)(m.Edge - edge));
                edge = m.Edge;
                // Un écart énorme n'est pas une perte : l'application a été relancée
                if (missed > 64) missed = 1;
                // Des changements ont eu lieu dans les paquets perdus : on les rejoue dans l'ordre
                if (missed > 3) gate.Push(m.Past3);
                if (missed > 2) gate.Push(m.Past2);
                if (missed > 1) gate.Push(m.Past1);
                gate.Push(m.Buttons);
            }
            received++;
            if (now - window >= Second)
            {
                expected = unchecked((int)(sequence - windowSequence));
                LossPermille = expected > 0 ? Math.Max(0, Math.Min(1000, (expected - received) * 1000 / expected)) : 0;
                Rate = (int)(received * Second / (now - window));
                window = now; windowSequence = sequence; received = 0;
            }
            if (m.State.LT > 0) leftPeak = m.State.LT;
            if (m.State.RT > 0) rightPeak = m.State.RT;
            last = m;
            return true;
        }

        public bool Pending { get { return gate.Pending; } }

        /// <summary>Envoie au jeu l'état du moment, s'il a changé.</summary>
        public void Output(long now, GameProfile profile, bool force)
        {
            gate.Step(now);
            uint b = gate.Shown;
            PadState s = last.State;
            s.Buttons = (Buttons)(b & 0xFFFF);
            // Une gâchette tapotée très vite garde sa dernière valeur le temps que le jeu la voie
            if (s.LT == 0 && (b & Wire.LeftPulled) != 0) s.LT = leftPeak;
            if (s.RT == 0 && (b & Wire.RightPulled) != 0) s.RT = rightPeak;
            Shown = s;
            if (profile != null) profile.Apply(ref s);
            if (MuteGuide) s.Buttons &= ~Buttons.Guide;
            // Au clavier, la manette virtuelle reste au repos : un jeu qui lit les deux ne doit pas tout recevoir en double
            bool typing = Keys != null && profile != null && profile.Keyboard && !TestMode && !Lost && Keys.Ready;
            if (typing) { Keys.Follow(Id, Slot, ref s); s = new PadState(); } else if (Typing) Keys.Release(Id);
            Typing = typing;
            if (Asleep && !typing && !TestMode) WakeBrowser(ref s, now); else waking = 0;
            if (!force && hasPrevious && Same(ref s, ref previousOutput)) return;
            VirtualPad pad = Pad;
            if (pad != null && pad.Submit(ref s)) { previousOutput = s; hasPrevious = true; }
        }

        // Chrome attend un bouton, ou un joystick à plus de la moitié de sa course. Un premier geste doux est donc renforcé un
        // dixième de seconde, dans la même direction ; ensuite, tout repart exactement comme le doigt.
        void WakeBrowser(ref PadState s, long now)
        {
            const int enough = 16700, touched = 5000, shown = 18400;
            int left = Math.Max(Math.Abs((int)s.LX), Math.Abs((int)s.LY)), right = Math.Max(Math.Abs((int)s.RX), Math.Abs((int)s.RY));
            if ((s.Buttons & ~(Buttons.Guide | Buttons.Touchpad)) != 0 || s.LT > 40 || s.RT > 40 || Math.Max(left, right) > enough) { Asleep = false; waking = 0; return; }
            if (Math.Max(left, right) < touched) { waking = 0; return; }
            if (waking == 0) waking = now;
            if (now - waking > Second / 10) { Asleep = false; waking = 0; return; }
            if (left >= right) { s.LX = (short)(s.LX * shown / left); s.LY = (short)(s.LY * shown / left); }
            else { s.RX = (short)(s.RX * shown / right); s.RY = (short)(s.RY * shown / right); }
        }

        /// <summary>Temps entre deux recherches : court au branchement, puis espacé.</summary>
        public long LocatePause { get { return misses < 40 ? Second / 25 : Second / 2; } }

        /// <summary>Cherche la place de la manette dans XInput, sans gêner la partie.</summary>
        public void Locate(long now)
        {
            LastIndexCheck = now;
            if (Pad == null) return;
            Player = PadLocator.Find(Pad, previousOutput);
            if (Player >= 0) { misses = 0; Hidden = false; } else if (++misses > 40) Hidden = true;
        }

        /// <summary>Relâche toutes les commandes : le téléphone ne répond plus.</summary>
        public void Release(long now, GameProfile profile)
        {
            gate.Release(); last = new InputMessage(); started = false; Lost = true; Rate = 0;
            Output(now, profile, true);
        }

        static bool Same(ref PadState a, ref PadState b)
        {
            return a.Buttons == b.Buttons && a.LX == b.LX && a.LY == b.LY && a.RX == b.RX && a.RY == b.RY && a.LT == b.LT && a.RT == b.RT
                && Same(ref a.Finger1, ref b.Finger1) && Same(ref a.Finger2, ref b.Finger2);
        }
        static bool Same(ref Finger a, ref Finger b) { return a.Down == b.Down && a.Id == b.Id && a.X == b.X && a.Y == b.Y; }

        public SessionInfo Info()
        {
            SessionInfo i = new SessionInfo();
            i.Id = Id; i.Key = Key; i.Name = Name; i.Setup = Setup; i.Slot = Slot; i.Player = Player; i.Battery = Battery; i.Charging = Charging; i.Lost = Lost; i.Hidden = Hidden && Pad != null && Pad.Kind == PadKind.Xbox360;
            i.Layout = Layout; i.Platform = Platform; i.Kind = Pad != null ? Pad.Kind : PadKind.Xbox360; i.Rtt = Rtt; i.LossPermille = LossPermille; i.Rate = Rate;
            i.State = Shown; i.Feedback = Feedback;
            ILink l = Link; if (l != null) { i.Medium = l.Medium; i.Address = l.Address; }
            return i;
        }
    }
}
