// Essai réel de l'émulation : branche des manettes virtuelles et les relit par XInput (Xbox) et par HID (DualShock 4).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using GPlay.Diagnostics;
using GPlay.Emulation;

static class EmulationTest
{
    static int failures;
    static void Check(bool ok, string what) { if (!ok) failures++; Console.WriteLine((ok ? "  OK     " : "  ECHEC  ") + what); }

    static bool Wait(Func<bool> test, int ms)
    {
        Stopwatch w = Stopwatch.StartNew();
        while (w.ElapsedMilliseconds < ms) { if (test()) return true; Thread.Sleep(1); }
        return test();
    }

    static int Main()
    {
        Console.WriteLine("Pilote ViGEmBus present : " + VigemBus.IsInstalled);
        using (VigemBus bus = VigemBus.Open())
        {
            Xbox(bus);
            DualShock(bus);
            Four(bus);
        }
        Console.WriteLine(failures == 0 ? "TOUT EST BON" : failures + " ECHEC(S)");
        return failures;
    }

    static void Xbox(VigemBus bus)
    {
        Console.WriteLine("Manette Xbox 360 virtuelle, relue par XInput");
        using (VirtualPad pad = bus.Plug(PadKind.Xbox360))
        {
            PadFeedback last = new PadFeedback();
            pad.Feedback += delegate(PadFeedback f) { last = f; };
            int index = -1;
            Check(Wait(delegate { index = PadLocator.Find(pad, new PadState()); XInputState t; return index >= 0 && XInputReader.Read(index, out t); }, 4000), "reconnue par Windows, joueur " + (index + 1));
            XInputState r = new XInputState();

            string[] names = { "haut", "bas", "gauche", "droite", "Menu", "View", "L3", "R3", "LB", "RB", "Xbox", null, "A", "B", "X", "Y" };
            for (int bit = 0; bit < 16; bit++)
            {
                if (names[bit] == null || bit == 10) continue;
                PadState s = new PadState(); s.Buttons = (Buttons)(1u << bit);
                pad.Submit(ref s);
                bool seen = Wait(delegate { XInputReader.Read(index, out r); return r.Buttons == (1 << bit); }, 300);
                Check(seen, "bouton " + names[bit]);
                s = new PadState(); pad.Submit(ref s);
                Wait(delegate { XInputReader.Read(index, out r); return r.Buttons == 0; }, 300);
            }

            // Le bouton Xbox ouvre la barre de jeu, qui retient ensuite les manettes : seulement sur demande, et on la referme
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "--central") >= 0)
            {
                PadState g = new PadState(), none = new PadState(); g.Buttons = Buttons.Guide; pad.Submit(ref g);
                Check(Wait(delegate { XInputReader.Read(index, out r); return r.Buttons == 0x400; }, 300), "bouton Xbox");
                Thread.Sleep(80); pad.Submit(ref none); Thread.Sleep(3000); pad.Submit(ref g); Thread.Sleep(120); pad.Submit(ref none); Thread.Sleep(1200);
            }

            PadState all = new PadState(); all.Buttons = (Buttons)0xF3C0;
            pad.Submit(ref all);
            Check(Wait(delegate { XInputReader.Read(index, out r); return r.Buttons == 0xF3C0; }, 300), "8 boutons en meme temps");

            bool exact = true;
            for (int v = -32767; v <= 32767; v += 4369)
            {
                PadState s = new PadState(); s.LX = (short)v; s.LY = (short)-v; s.RX = (short)(v / 2); s.RY = (short)(-v / 3);
                pad.Submit(ref s);
                if (!Wait(delegate { XInputReader.Read(index, out r); return r.LX == s.LX && r.LY == s.LY && r.RX == s.RX && r.RY == s.RY; }, 300)) exact = false;
            }
            Check(exact, "joysticks analogiques, valeurs exactes");

            exact = true;
            for (int v = 0; v <= 255; v++)
            {
                PadState s = new PadState(); s.LT = (byte)v; s.RT = (byte)(255 - v);
                pad.Submit(ref s);
                if (!Wait(delegate { XInputReader.Read(index, out r); return r.LT == s.LT && r.RT == s.RT; }, 300)) exact = false;
            }
            Check(exact, "gachettes progressives, 256 niveaux exacts");

            Check(XInputReader.Vibrate(index, 200, 90) && Wait(delegate { return last.Large == 200 && last.Small == 90; }, 1000), "vibrations du jeu recues : " + last.Large + " / " + last.Small);
            XInputReader.Vibrate(index, 0, 0);

            List<double> times = new List<double>();
            for (int i = 0; i < 400; i++)
            {
                PadState s = new PadState(); s.LX = (short)(i + 1);
                long t0 = Stopwatch.GetTimestamp();
                pad.Submit(ref s);
                do XInputReader.Read(index, out r); while (r.LX != s.LX && (Stopwatch.GetTimestamp() - t0) * 1000.0 / Stopwatch.Frequency < 50);
                times.Add((Stopwatch.GetTimestamp() - t0) * 1000.0 / Stopwatch.Frequency);
            }
            times.Sort();
            Console.WriteLine("  Delai envoi -> visible par un jeu : median " + times[200].ToString("0.00") + " ms, 99 % sous " + times[396].ToString("0.00") + " ms");
        }
    }

    static void Four(VigemBus bus)
    {
        Console.WriteLine("Debranchement et rebranchement");
        bool ok = true;
        for (int i = 0; i < 3; i++)
        {
            VirtualPad p = bus.Plug(PadKind.Xbox360);
            int index = -1; XInputState t;
            if (!Wait(delegate { index = PadLocator.Find(p, new PadState()); return index >= 0 && XInputReader.Read(index, out t); }, 4000)) ok = false;
            p.Dispose();
            if (!Wait(delegate { return !XInputReader.Read(index, out t); }, 3000)) ok = false;
        }
        Check(ok, "3 cycles brancher / debrancher propres");
    }

    // ---- DualShock 4, relu par la voie HID standard ----
    static void DualShock(VigemBus bus)
    {
        Console.WriteLine("Manette DualShock 4 virtuelle, relue par HID");
        List<string> before = Hid.Paths();
        using (VirtualPad pad = bus.Plug(PadKind.DualShock4))
        {
            string path = null;
            Check(Wait(delegate { foreach (string p in Hid.Paths()) if (!before.Contains(p)) { path = p; return true; } return false; }, 5000), "reconnue par Windows (054C:05C4)");
            if (path == null) return;
            using (SafeFileHandle h = Hid.CreateFile(path, 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero))
            {
                Check(!h.IsInvalid, "ouverture HID");
                Hid.HidD_SetNumInputBuffers(h, 2);
                byte[] r = new byte[64];
                PadState s = new PadState();
                s.Buttons = Buttons.South | Buttons.L1 | Buttons.Up | Buttons.Right | Buttons.Guide | Buttons.Touchpad | Buttons.Start;
                s.LX = 32767; s.LY = 32767; s.RX = -32767; s.LT = 77; s.RT = 255;
                s.Finger1.Down = true; s.Finger1.Id = 5; s.Finger1.X = 65535; s.Finger1.Y = 32768;
                // Le pilote ne livre un rapport que lorsqu'on en envoie : on alimente pendant la lecture
                bool stop = false;
                Thread feed = new Thread(delegate() { while (!stop) { pad.Submit(ref s); Thread.Sleep(4); } });
                feed.Start();
                int got = 0;
                for (int i = 0; i < 12; i++) Hid.ReadFile(h, r, 64, out got, IntPtr.Zero);
                stop = true; feed.Join();
                Console.WriteLine("  rapport " + got + " octets : " + BitConverter.ToString(r, 0, 44));
                Check(r[0] == 1 && r[1] == 255 && r[2] == 0 && r[3] == 0 && r[4] == 128, "joysticks");
                Check((r[5] & 15) == 1 && (r[5] & 0x20) != 0 && (r[5] & 0xD0) == 0, "croix directionnelle en diagonale et bouton Croix");
                Check(r[6] == (0x01 | 0x04 | 0x08 | 0x20), "L1, L2, R2 et Options");
                Check((r[7] & 3) == 3, "bouton PS et clic du pave tactile");
                Check(r[8] == 77 && r[9] == 255, "L2 et R2 progressifs");
                int x = r[36] | ((r[37] & 15) << 8), y = (r[37] >> 4) | (r[38] << 4);
                Check(r[35] == 5 && x == 1919 && y > 465 && y < 476, "position du doigt sur le pave tactile : " + x + ", " + y);
            }
        }
    }

    static class Hid
    {
        [StructLayout(LayoutKind.Sequential)]
        struct InterfaceData { public int Size; public Guid Class; public int Flags; public IntPtr Reserved; }
        [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid g);
        [DllImport("hid.dll")] internal static extern bool HidD_SetNumInputBuffers(SafeFileHandle h, int n);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr p, int f);
        [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr s, IntPtr i, ref Guid g, int n, ref InterfaceData d);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr s, ref InterfaceData d, IntPtr b, int size, out int need, IntPtr i);
        [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr s);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] internal static extern SafeFileHandle CreateFile(string n, uint a, uint sh, IntPtr sec, uint c, uint f, IntPtr t);
        [DllImport("kernel32.dll", SetLastError = true)] internal static extern bool ReadFile(SafeFileHandle h, byte[] b, int n, out int got, IntPtr o);

        internal static List<string> Paths()
        {
            List<string> list = new List<string>();
            Guid g; HidD_GetHidGuid(out g);
            IntPtr set = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
            InterfaceData d = new InterfaceData(); d.Size = Marshal.SizeOf(typeof(InterfaceData));
            for (int i = 0; SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref g, i, ref d); i++)
            {
                int need; SetupDiGetDeviceInterfaceDetail(set, ref d, IntPtr.Zero, 0, out need, IntPtr.Zero);
                IntPtr b = Marshal.AllocHGlobal(need); Marshal.WriteInt32(b, 8);
                if (SetupDiGetDeviceInterfaceDetail(set, ref d, b, need, out need, IntPtr.Zero))
                {
                    string p = Marshal.PtrToStringUni(new IntPtr(b.ToInt64() + 4));
                    if (p.ToLowerInvariant().Contains("vid_054c&pid_05c4")) list.Add(p);
                }
                Marshal.FreeHGlobal(b);
            }
            SetupDiDestroyDeviceInfoList(set);
            return list;
        }
    }
}
