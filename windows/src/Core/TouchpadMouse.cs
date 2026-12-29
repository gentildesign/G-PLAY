// Le pavé tactile d'une manette PlayStation n'existe pas sur une Xbox 360 : il déplace alors la souris de Windows.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using GPlay.Emulation;

namespace GPlay.Core
{
    public class TouchpadMouse
    {
        sealed class Track { public bool Down, Click; public byte Id; public int X, Y; public double RestX, RestY; }
        readonly Dictionary<uint, Track> tracks = new Dictionary<uint, Track>();
        // Traverser le pavé de gauche à droite déplace le pointeur de 1100 points
        const double SpeedX = 1100.0 / 65535, SpeedY = 540.0 / 65535;

        public void Follow(uint id, ref PadState s, bool click)
        {
            lock (tracks)
            {
                Track t; if (!tracks.TryGetValue(id, out t)) tracks[id] = t = new Track();
                if (s.Finger1.Down && t.Down && t.Id == s.Finger1.Id)
                {
                    t.RestX += (s.Finger1.X - t.X) * SpeedX; t.RestY += (s.Finger1.Y - t.Y) * SpeedY;
                    int dx = (int)t.RestX, dy = (int)t.RestY; t.RestX -= dx; t.RestY -= dy;
                    if (dx != 0 || dy != 0) Send(dx, dy, 1);
                }
                t.Down = s.Finger1.Down; t.Id = s.Finger1.Id; t.X = s.Finger1.X; t.Y = s.Finger1.Y;
                if (click != t.Click) { t.Click = click; Send(0, 0, click ? 2 : 4); }
            }
        }

        public void Release(uint id)
        {
            lock (tracks) { Track t; if (tracks.TryGetValue(id, out t)) { if (t.Click) Send(0, 0, 4); tracks.Remove(id); } }
        }

        [StructLayout(LayoutKind.Sequential)]
        struct Input { public int Type; public int Dx, Dy, Data, Flags, Time; public IntPtr Extra; }
        [DllImport("user32.dll", SetLastError = true)] static extern int SendInput(int n, Input[] list, int size);

        /// <param name="flags">1 déplacement, 2 clic enfoncé, 4 clic relâché (valeurs de Windows).</param>
        protected virtual void Send(int dx, int dy, int flags)
        {
            Input[] i = new Input[1]; i[0].Type = 0; i[0].Dx = dx; i[0].Dy = dy; i[0].Flags = flags;
            SendInput(1, i, Marshal.SizeOf(typeof(Input)));
        }
    }
}
