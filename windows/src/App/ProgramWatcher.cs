// Surveille le programme au premier plan pour appliquer le profil du jeu.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using GPlay.Core;

namespace GPlay.App
{
    public sealed class ProgramWatcher : IDisposable
    {
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);

        readonly Engine engine; readonly Timer timer; IntPtr last; string program = "";

        public ProgramWatcher(Engine engine) { this.engine = engine; timer = new Timer(delegate { Look(); }, null, 300, 400); }

        void Look()
        {
            IntPtr w = GetForegroundWindow();
            // Dans un navigateur, le jeu change sans que la fenêtre change : on suit aussi le titre de la page
            if (w == IntPtr.Zero || w == last && !Browsers.Has(program)) return;
            try
            {
                if (w != last)
                {
                    int id; GetWindowThreadProcessId(w, out id); last = w;
                    using (Process p = Process.GetProcessById(id)) using (Process me = Process.GetCurrentProcess()) { if (p.Id == me.Id) { program = ""; return; } program = p.ProcessName; }
                }
                StringBuilder t = new StringBuilder(300); if (Browsers.Has(program)) GetWindowText(w, t, t.Capacity);
                engine.SetProgram(program, t.ToString(), w);
            }
            catch (ArgumentException) { } catch (InvalidOperationException) { }
        }

        public void Dispose() { timer.Dispose(); }
    }
}
