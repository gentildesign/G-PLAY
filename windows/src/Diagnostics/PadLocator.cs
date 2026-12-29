// Trouve la vraie place d'une manette virtuelle dans XInput.
// Le pilote ViGEmBus 1.21 répond toujours « joueur 1 » (vérifié avec trois manettes) : on ne s'y fie pas.
using System;
using System.Diagnostics;
using System.Threading;
using GPlay.Emulation;

namespace GPlay.Diagnostics
{
    public static class PadLocator
    {
        static readonly Random random = new Random(unchecked(Environment.TickCount * 31 + Process.GetCurrentProcess().Id));

        static short Near(short v) { int r; lock (random) r = random.Next(20, 90); return (short)(v > 0 ? v - r : v + r); }

        /// <summary>
        /// Décale les joysticks de moins de 0,3 %, bien en dessous de toute zone morte, et cherche ce décalage dans XInput.
        /// Rend 0 à 3, ou -1 si Windows n'a pas encore fini de brancher la manette.
        /// </summary>
        public static int Find(VirtualPad pad, PadState current)
        {
            if (pad.Kind != PadKind.Xbox360) return -1;
            PadState s = current;
            s.LX = Near(s.LX); s.LY = Near(s.LY); s.RX = Near(s.RX); s.RY = Near(s.RY);
            if (!pad.Submit(ref s)) return -1;
            int found = -1; long end = Stopwatch.GetTimestamp() + Stopwatch.Frequency / 250;
            do
            {
                for (int i = 0; i < 4 && found < 0; i++)
                {
                    XInputState x;
                    if (XInputReader.Read(i, out x) && x.LX == s.LX && x.LY == s.LY && x.RX == s.RX && x.RY == s.RY) found = i;
                }
                if (found < 0) Thread.SpinWait(100);
            }
            while (found < 0 && Stopwatch.GetTimestamp() < end);
            pad.Submit(ref current);
            return found;
        }
    }
}
