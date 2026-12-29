// Le vrai récepteur avec de vraies frappes, mais qui n'écrit que dans la page « Essai des jeux web » : aucune autre fenêtre ne peut en recevoir.
using System; using System.Net; using System.Runtime.InteropServices; using System.Text;
using GPlay.App; using GPlay.Core;
class ReceveurWeb
{
    sealed class Guarded : InputSender
    {
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
        [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; } [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
        [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p); [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p); [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr w, int kind); [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        /// <summary>Un clic part vers la fenêtre sous le pointeur, même si une autre est devant : il doit rester dans la page d'essai.</summary>
        bool Over { get { Point p; GetCursorPos(out p); return GetAncestor(WindowFromPoint(p), 3) == GetAncestor(GetForegroundWindow(), 3); } }
        public string Place() { Point p; GetCursorPos(out p); return "POINTEUR " + p.X + "," + p.Y + (Over ? " dans la page" : " hors de la page"); }
        /// <summary>Sort le pointeur de la page, comme un joueur qui a bougé sa souris ailleurs.</summary>
        public string Dehors() { Rect r; if (IsFront(GetForegroundWindow()) && GetWindowRect(GetForegroundWindow(), out r)) SetCursorPos(r.R + 60, r.B - 5); return Place(); }
        public string Centre() { IntPtr w = GetForegroundWindow(); Rect r; if (IsFront(w) && GetWindowRect(w, out r)) SetCursorPos((r.L + r.R) / 2, (r.T + r.B) / 2); return Place(); }
        public override void Key(KeyDef k, bool down) { if (k.Mouse > 0 && down && !Over) { Console.WriteLine("CLIC RETENU : " + Place()); return; } base.Key(k, down); }
        public override bool IsFront(IntPtr w) { if (!base.IsFront(w)) return false; StringBuilder t = new StringBuilder(300); GetWindowText(w, t, 300); return t.ToString().StartsWith("Essai des jeux web"); }
    }
    static int Main(string[] a)
    {
        int udp = int.Parse(a[1]); Settings s = Settings.Load(a[0]); s.Bluetooth = false; s.AcceptAll = true; s.GuideButton = false; s.TouchpadMouse = false;
        if (Array.IndexOf(a, "manette") >= 0) s.WebPadPages = "Essai des jeux web";
        Guarded input = new Guarded();
        using (Receiver r = new Receiver(s, IPAddress.Loopback, udp, udp + 1, null, input, true, 0))
        {
            Console.WriteLine("PRET " + r.UdpError + r.WebError);
            string line; while ((line = Console.ReadLine()) != null && line != "fin") if (line == "centre") Console.WriteLine(input.Centre()); else if (line == "dehors") Console.WriteLine(input.Dehors()); else if (line == "pointeur") Console.WriteLine(input.Place()); else if (line == "profil") Console.WriteLine("PROFIL " + r.Engine.Program + " / " + (r.Engine.Profile == null ? "aucun" : r.Engine.Profile.Name) + " / " + r.Engine.Page);
        }
        return 0;
    }
}
