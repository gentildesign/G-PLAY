// Les manettes virtuelles : traduisent l'état commun (PadState) vers le format attendu par Windows.
// Pour ajouter un type de manette : une classe qui hérite de VirtualPad, et une valeur de PadKind.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace GPlay.Emulation
{
    /// <summary>Boutons du protocole, communs à toutes les manettes (voir docs/PROTOCOLE.md).</summary>
    [Flags]
    public enum Buttons : uint
    {
        None = 0,
        Up = 1 << 0, Down = 1 << 1, Left = 1 << 2, Right = 1 << 3,
        Start = 1 << 4,   // Menu / Options
        Back = 1 << 5,    // View / Create
        L3 = 1 << 6, R3 = 1 << 7,
        L1 = 1 << 8, R1 = 1 << 9,
        Guide = 1 << 10,  // Xbox / PS
        Touchpad = 1 << 11,
        South = 1 << 12,  // A / Croix
        East = 1 << 13,   // B / Rond
        West = 1 << 14,   // X / Carré
        North = 1 << 15   // Y / Triangle
    }

    /// <summary>Un doigt sur le pavé tactile : position de 0 à 65535.</summary>
    public struct Finger { public bool Down; public byte Id; public ushort X, Y; }

    /// <summary>État complet de la manette. Axes de -32767 à 32767, Y positif vers le haut.</summary>
    public struct PadState
    {
        public Buttons Buttons;
        public short LX, LY, RX, RY;
        public byte LT, RT;
        public Finger Finger1, Finger2;
    }

    /// <summary>Ce que le jeu renvoie à la manette.</summary>
    public struct PadFeedback { public byte Large, Small, Led, Red, Green, Blue; }

    public abstract class VirtualPad : IDisposable
    {
        protected readonly VigemBus Bus;
        protected readonly uint Serial;
        readonly IoRequest submit, notify;
        readonly Thread listener;
        readonly object gate = new object();
        volatile bool closed;

        /// <summary>Appelé quand le jeu change les vibrations ou le voyant.</summary>
        public event Action<PadFeedback> Feedback;

        public abstract PadKind Kind { get; }

        internal VirtualPad(VigemBus bus, uint serial, int submitSize, int notifySize)
        {
            Bus = bus; Serial = serial;
            submit = new IoRequest(bus.Handle, submitSize);
            notify = new IoRequest(bus.Handle, notifySize);
            listener = new Thread(Listen);
            listener.IsBackground = true;
            listener.Name = "Vibrations " + serial;
            listener.Start();
        }

        /// <summary>Transmet l'état à Windows. Rend faux si le pilote l'a refusé.</summary>
        public bool Submit(ref PadState state)
        {
            lock (gate)
            {
                if (closed) return false;
                int length;
                uint code = Fill(submit.Buffer, ref state, out length);
                return submit.Run(code, length, 0) == 0;
            }
        }

        protected abstract uint Fill(IntPtr buffer, ref PadState state, out int length);
        protected abstract uint PrepareNotification(IntPtr buffer, out int length);
        protected abstract PadFeedback ReadNotification(IntPtr buffer);

        void Listen()
        {
            while (!closed)
            {
                int length;
                uint code = PrepareNotification(notify.Buffer, out length);
                int error = notify.Run(code, length, length);
                if (closed || error == 5 || error == 6 || error == 995) return;
                if (error != 0) { Thread.Sleep(50); continue; }
                Action<PadFeedback> handler = Feedback;
                if (handler != null) { try { handler(ReadNotification(notify.Buffer)); } catch (Exception e) { Trace.WriteLine(e); } }
            }
        }

        public void Dispose()
        {
            lock (gate)
            {
                if (closed) return;
                closed = true;
                Bus.UnplugSerial(Serial);
                notify.Cancel();
            }
            // La mémoire n'est rendue que lorsque plus personne ne s'en sert
            if (listener.Join(2000)) notify.Dispose();
            submit.Dispose();
        }
    }

    /// <summary>Manette Xbox 360 filaire : reconnue par tous les jeux XInput.</summary>
    public sealed class Xbox360Pad : VirtualPad
    {
        internal Xbox360Pad(VigemBus bus, uint serial) : base(bus, serial, 20, 12) { }
        public override PadKind Kind { get { return PadKind.Xbox360; } }

        protected override uint Fill(IntPtr b, ref PadState s, out int length)
        {
            length = 20;
            Marshal.WriteInt32(b, 0, 20);
            Marshal.WriteInt32(b, 4, (int)Serial);
            // Les bits du protocole suivent ceux de XInput ; seul le pavé tactile (bit 11) n'existe pas ici
            Marshal.WriteInt16(b, 8, unchecked((short)((uint)s.Buttons & 0xF7FF)));
            Marshal.WriteByte(b, 10, s.LT);
            Marshal.WriteByte(b, 11, s.RT);
            Marshal.WriteInt16(b, 12, s.LX);
            Marshal.WriteInt16(b, 14, s.LY);
            Marshal.WriteInt16(b, 16, s.RX);
            Marshal.WriteInt16(b, 18, s.RY);
            return VigemBus.XusbSubmit;
        }

        protected override uint PrepareNotification(IntPtr b, out int length)
        {
            length = 12;
            Marshal.WriteInt32(b, 0, 12);
            Marshal.WriteInt32(b, 4, (int)Serial);
            Marshal.WriteInt32(b, 8, 0);
            return VigemBus.XusbNotification;
        }

        protected override PadFeedback ReadNotification(IntPtr b)
        {
            PadFeedback f = new PadFeedback();
            f.Large = Marshal.ReadByte(b, 8); f.Small = Marshal.ReadByte(b, 9); f.Led = Marshal.ReadByte(b, 10);
            return f;
        }
    }

    /// <summary>DualShock 4 USB : pour les jeux qui reconnaissent les manettes PlayStation, pavé tactile compris.</summary>
    public sealed class DualShock4Pad : VirtualPad
    {
        static readonly byte[] Hat = BuildHat();
        byte touchPacket;
        Finger last1, last2;

        internal DualShock4Pad(VigemBus bus, uint serial) : base(bus, serial, 71, 16) { }
        public override PadKind Kind { get { return PadKind.DualShock4; } }

        // Croix directionnelle : 4 bits (haut, bas, gauche, droite) vers les 8 directions du DualShock
        static byte[] BuildHat()
        {
            byte[] t = new byte[16];
            for (int i = 0; i < 16; i++)
            {
                int y = ((i & 1) != 0 ? 1 : 0) - ((i & 2) != 0 ? 1 : 0), x = ((i & 8) != 0 ? 1 : 0) - ((i & 4) != 0 ? 1 : 0);
                t[i] = (byte)(x == 0 && y == 0 ? 8 : y > 0 ? (x < 0 ? 7 : x > 0 ? 1 : 0) : y < 0 ? (x < 0 ? 5 : x > 0 ? 3 : 4) : (x < 0 ? 6 : 2));
            }
            return t;
        }

        static byte Axis(int v) { int r = 128 + (int)Math.Round(v * 127.5 / 32767.0); return (byte)(r < 0 ? 0 : r > 255 ? 255 : r); }

        protected override uint Fill(IntPtr b, ref PadState s, out int length)
        {
            length = 71;
            for (int i = 0; i < 71; i++) Marshal.WriteByte(b, i, 0);
            Marshal.WriteInt32(b, 0, 71);
            Marshal.WriteInt32(b, 4, (int)Serial);
            uint k = (uint)s.Buttons;
            // Sur un DualShock, Y augmente vers le bas
            Marshal.WriteByte(b, 8, Axis(s.LX)); Marshal.WriteByte(b, 9, Axis(-s.LY));
            Marshal.WriteByte(b, 10, Axis(s.RX)); Marshal.WriteByte(b, 11, Axis(-s.RY));
            int w = Hat[k & 15];
            if ((s.Buttons & Buttons.West) != 0) w |= 1 << 4;
            if ((s.Buttons & Buttons.South) != 0) w |= 1 << 5;
            if ((s.Buttons & Buttons.East) != 0) w |= 1 << 6;
            if ((s.Buttons & Buttons.North) != 0) w |= 1 << 7;
            if ((s.Buttons & Buttons.L1) != 0) w |= 1 << 8;
            if ((s.Buttons & Buttons.R1) != 0) w |= 1 << 9;
            if (s.LT > 0) w |= 1 << 10;
            if (s.RT > 0) w |= 1 << 11;
            if ((s.Buttons & Buttons.Back) != 0) w |= 1 << 12;
            if ((s.Buttons & Buttons.Start) != 0) w |= 1 << 13;
            if ((s.Buttons & Buttons.L3) != 0) w |= 1 << 14;
            if ((s.Buttons & Buttons.R3) != 0) w |= 1 << 15;
            Marshal.WriteInt16(b, 12, unchecked((short)w));
            Marshal.WriteByte(b, 14, (byte)(((s.Buttons & Buttons.Guide) != 0 ? 1 : 0) | ((s.Buttons & Buttons.Touchpad) != 0 ? 2 : 0)));
            Marshal.WriteByte(b, 15, s.LT);
            Marshal.WriteByte(b, 16, s.RT);
            // Horloge du capteur, par pas de 5,33 µs, comme la vraie manette
            Marshal.WriteInt16(b, 17, unchecked((short)(ushort)(Stopwatch.GetTimestamp() * 187500.0 / Stopwatch.Frequency % 65536)));
            Marshal.WriteByte(b, 19, 0xFF);
            Marshal.WriteInt16(b, 28, 8192);            // Manette immobile : la gravité seule
            Marshal.WriteByte(b, 37, 0x1B);             // Branchée en USB, batterie pleine
            if (Moved(ref s.Finger1, ref last1) | Moved(ref s.Finger2, ref last2)) touchPacket++;
            Marshal.WriteByte(b, 40, 1);
            Marshal.WriteByte(b, 41, touchPacket);
            WriteFinger(b, 42, ref s.Finger1);
            WriteFinger(b, 46, ref s.Finger2);
            Marshal.WriteByte(b, 51, 0x80); Marshal.WriteByte(b, 55, 0x80);
            Marshal.WriteByte(b, 60, 0x80); Marshal.WriteByte(b, 64, 0x80);
            return VigemBus.Ds4Submit;
        }

        static bool Moved(ref Finger now, ref Finger last)
        {
            bool m = now.Down != last.Down || now.X != last.X || now.Y != last.Y || now.Id != last.Id;
            last = now;
            return m;
        }

        // Pavé tactile du DualShock 4 : 1920 × 943 points, 12 bits par coordonnée
        static void WriteFinger(IntPtr b, int at, ref Finger f)
        {
            int x = f.X * 1919 / 65535, y = f.Y * 942 / 65535;
            Marshal.WriteByte(b, at, (byte)((f.Id & 0x7F) | (f.Down ? 0 : 0x80)));
            Marshal.WriteByte(b, at + 1, (byte)(x & 0xFF));
            Marshal.WriteByte(b, at + 2, (byte)((x >> 8) | ((y & 15) << 4)));
            Marshal.WriteByte(b, at + 3, (byte)(y >> 4));
        }

        protected override uint PrepareNotification(IntPtr b, out int length)
        {
            length = 16;
            Marshal.WriteInt64(b, 8, 0);
            Marshal.WriteInt32(b, 0, 16);
            Marshal.WriteInt32(b, 4, (int)Serial);
            return VigemBus.Ds4Notification;
        }

        protected override PadFeedback ReadNotification(IntPtr b)
        {
            PadFeedback f = new PadFeedback();
            f.Small = Marshal.ReadByte(b, 8); f.Large = Marshal.ReadByte(b, 9);
            f.Red = Marshal.ReadByte(b, 10); f.Green = Marshal.ReadByte(b, 11); f.Blue = Marshal.ReadByte(b, 12);
            return f;
        }
    }
}
