// Relit les manettes comme le fait un jeu : c'est la preuve que Windows a bien reçu les commandes.
using System;
using System.Runtime.InteropServices;

namespace GPlay.Diagnostics
{
    [StructLayout(LayoutKind.Sequential)]
    public struct XInputState
    {
        public uint Packet;
        public ushort Buttons;
        public byte LT, RT;
        public short LX, LY, RX, RY;
    }

    public static class XInputReader
    {
        [StructLayout(LayoutKind.Sequential)]
        struct Vibration { public ushort Large, Small; }

        // L'entrée 100 de XInput est celle qui montre aussi le bouton central (Xbox)
        [DllImport("xinput1_4.dll", EntryPoint = "#100")]
        static extern int GetStateEx(int index, out XInputState state);
        [DllImport("xinput1_4.dll", EntryPoint = "XInputGetState")]
        static extern int GetState(int index, out XInputState state);
        [DllImport("xinput1_4.dll", EntryPoint = "XInputSetState")]
        static extern int SetState(int index, ref Vibration v);

        static bool noEx;

        /// <summary>Lit la manette 0 à 3. Rend faux si aucune manette n'est à cette place.</summary>
        public static bool Read(int index, out XInputState state)
        {
            state = new XInputState();
            if (index < 0 || index > 3) return false;
            if (!noEx) { try { return GetStateEx(index, out state) == 0; } catch (EntryPointNotFoundException) { noEx = true; } }
            return GetState(index, out state) == 0;
        }

        /// <summary>Fait vibrer la manette, comme un jeu.</summary>
        public static bool Vibrate(int index, byte large, byte small)
        {
            Vibration v = new Vibration();
            v.Large = (ushort)(large * 257); v.Small = (ushort)(small * 257);
            return SetState(index, ref v) == 0;
        }
    }
}
