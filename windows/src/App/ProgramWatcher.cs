// Surveille le programme au premier plan pour appliquer le profil du jeu.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using GPlay.Core;

namespace GPlay.App
{
    public sealed class ProgramWatcher : IDisposable
    {
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);

        readonly Engine engine; readonly Timer timer; IntPtr last;

        public ProgramWatcher(Engine engine) { this.engine = engine; timer = new Timer(delegate { Look(); }, null, 500, 1000); }

        void Look()
        {
            IntPtr w = GetForegroundWindow();
            if (w == last || w == IntPtr.Zero) return;
            last = w;
            int id; GetWindowThreadProcessId(w, out id);
            try { using (Process p = Process.GetProcessById(id)) if (p.Id != Process.GetCurrentProcess().Id) engine.SetProgram(p.ProcessName); }
            catch (ArgumentException) { } catch (InvalidOperationException) { }
        }

        public void Dispose() { timer.Dispose(); }
    }
}
