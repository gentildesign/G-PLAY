// Le clavier et la souris de Windows : frappes et mouvements envoyés au programme au premier plan.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace GPlay.Core
{
    /// <summary>Une touche ou un bouton de souris.</summary>
    public sealed class KeyDef
    {
        /// <summary>Nom technique, celui des navigateurs (KeyW, ArrowUp…), et nom affiché.</summary>
        public readonly string Id, Name; public readonly ushort Virtual, Scan; public readonly bool Extended;
        /// <summary>0 pour une touche, 1 gauche, 2 droit, 3 milieu.</summary>
        public readonly int Mouse;
        KeyDef(string id, string name, int v, int scan, bool extended, int mouse) { Id = id; Name = name; Virtual = (ushort)v; Scan = (ushort)scan; Extended = extended; Mouse = mouse; }

        public static readonly KeyDef[] All = Build();
        static KeyDef[] Build()
        {
            List<KeyDef> l = new List<KeyDef>(); Action<string, string, int, int, bool> k = delegate(string id, string name, int v, int scan, bool ext) { l.Add(new KeyDef(id, name, v, scan, ext, 0)); };
            l.Add(new KeyDef("MouseLeft", "Clic gauche", 0, 0, false, 1)); l.Add(new KeyDef("MouseRight", "Clic droit", 0, 0, false, 2)); l.Add(new KeyDef("MouseMiddle", "Clic milieu", 0, 0, false, 3));
            k("ArrowUp", "Flèche haut", 0x26, 0x48, true); k("ArrowDown", "Flèche bas", 0x28, 0x50, true); k("ArrowLeft", "Flèche gauche", 0x25, 0x4B, true); k("ArrowRight", "Flèche droite", 0x27, 0x4D, true);
            // Ni Ctrl ni Alt : Ctrl+W ferme l'onglet, Alt+flèche quitte la page
            k("Space", "Espace", 0x20, 0x39, false); k("Enter", "Entrée", 0x0D, 0x1C, false); k("Escape", "Échap", 0x1B, 0x01, false); k("ShiftLeft", "Maj", 0xA0, 0x2A, false); k("Tab", "Tab", 0x09, 0x0F, false); k("Backspace", "Retour arrière", 0x08, 0x0E, false);
            // Place de la touche sur un clavier américain, comme l'attendent les jeux qui regardent la place ; lettre, pour ceux qui regardent la lettre
            const string rows = "QWERTYUIOP....ASDFGHJKL.....ZXCVBNM";
            for (char c = 'A'; c <= 'Z'; c++) { string n = c == 'W' ? "W (Z)" : c == 'A' ? "A (Q)" : c == 'Q' ? "Q (A)" : c == 'Z' ? "Z (W)" : c.ToString(); k("Key" + c, n, c, 0x10 + rows.IndexOf(c), false); }
            for (int d = 1; d <= 10; d++) k("Digit" + d % 10, (d % 10).ToString(), 0x30 + d % 10, 1 + d, false);
            return l.ToArray();
        }
        public static int Find(string id) { for (int i = 0; i < All.Length; i++) if (All[i].Id == id) return i; return -1; }
    }

    public class InputSender
    {
        // Sur Windows 64 bits, la partie propre à la souris ou au clavier commence à l'octet 8, et l'ensemble fait 40 octets
        [StructLayout(LayoutKind.Explicit, Size = 40)]
        struct Input
        {
            [FieldOffset(0)] public int Type;
            [FieldOffset(8)] public int Dx; [FieldOffset(12)] public int Dy; [FieldOffset(16)] public int Data; [FieldOffset(20)] public int MouseFlags;
            [FieldOffset(8)] public ushort Virtual; [FieldOffset(10)] public ushort Scan; [FieldOffset(12)] public int KeyFlags;
        }
        [DllImport("user32.dll", SetLastError = true)] static extern int SendInput(int n, Input[] list, int size);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [StructLayout(LayoutKind.Sequential)] struct Spot { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct Area { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] static extern bool GetCursorPos(out Spot p);
        [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Area r);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Spot p);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, int kind);

        /// <summary>Vrai tant que cette fenêtre reçoit le clavier.</summary>
        public virtual bool IsFront(IntPtr window) { return window != IntPtr.Zero && GetForegroundWindow() == window; }

        /// <summary>Le pointeur est-il sur cette fenêtre, ou sur un menu qu'elle a ouvert ? Un clic part vers la fenêtre sous le pointeur, pas vers celle qui a le clavier.</summary>
        public virtual bool IsOver(IntPtr window) { Spot p; return GetCursorPos(out p) && GetAncestor(WindowFromPoint(p), 3) == GetAncestor(window, 3); }

        /// <summary>Pose le pointeur au milieu de la fenêtre.</summary>
        public virtual void Bring(IntPtr window) { Area r; if (GetWindowRect(window, out r)) SetCursorPos((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2); }

        /// <summary>Raccourcit un mouvement qui sortirait de la fenêtre.</summary>
        public virtual void Hold(IntPtr window, ref int dx, ref int dy)
        {
            Spot p; Area r; const int edge = 14; if (!GetCursorPos(out p) || !GetWindowRect(window, out r)) return;
            if (dx > 0) dx = Math.Max(0, Math.Min(dx, r.Right - edge - p.X)); else if (dx < 0) dx = Math.Min(0, Math.Max(dx, r.Left + edge - p.X));
            if (dy > 0) dy = Math.Max(0, Math.Min(dy, r.Bottom - edge - p.Y)); else if (dy < 0) dy = Math.Min(0, Math.Max(dy, r.Top + edge - p.Y));
        }

        public virtual void Key(KeyDef k, bool down)
        {
            Input[] i = new Input[1];
            if (k.Mouse > 0) i[0].MouseFlags = (k.Mouse == 1 ? 2 : k.Mouse == 2 ? 8 : 32) * (down ? 1 : 2);
            else { i[0].Type = 1; i[0].Virtual = k.Virtual; i[0].Scan = k.Scan; i[0].KeyFlags = (k.Extended ? 1 : 0) | (down ? 0 : 2); }
            SendInput(1, i, 40);
        }

        public virtual void Move(int dx, int dy) { Input[] i = new Input[1]; i[0].Dx = dx; i[0].Dy = dy; i[0].MouseFlags = 1; SendInput(1, i, 40); }
    }

    /// <summary>Écrit les frappes au lieu de les envoyer, pour les essais.</summary>
    public sealed class InputPrinter : InputSender
    {
        public override bool IsFront(IntPtr window) { return window != IntPtr.Zero; }
        public override bool IsOver(IntPtr window) { return true; }
        public override void Bring(IntPtr window) { }
        public override void Hold(IntPtr window, ref int dx, ref int dy) { }
        public override void Key(KeyDef k, bool down) { Console.WriteLine((down ? "BAS " : "HAUT ") + k.Id); }
        public override void Move(int dx, int dy) { Console.WriteLine("SOURIS " + dx + " " + dy); }
    }
}
