// QR code en octets, niveau de correction M, versions 1 à 6 : bien assez pour une adresse.
using System;
using System.Collections.Generic;
using System.Text;

namespace GPlay.App
{
    public static class QrCode
    {
        // Par version : octets de correction par bloc, nombre de blocs, octets de données par bloc
        static readonly int[,] Plan = { { 10, 1, 16 }, { 16, 1, 28 }, { 26, 1, 44 }, { 18, 2, 32 }, { 24, 2, 43 }, { 16, 4, 27 } };

        /// <summary>Rend la grille [ligne, colonne], vrai pour un carré noir, sans marge.</summary>
        public static bool[,] Make(string text)
        {
            byte[] data = Encoding.UTF8.GetBytes(text); int v = 0;
            while (v < 6 && Plan[v, 1] * Plan[v, 2] < data.Length + 2) v++;
            if (v == 6) throw new ArgumentException("Texte trop long pour ce QR code");
            byte[] words = Interleave(data, v); int n = 21 + 4 * v; bool[,] best = null; int low = int.MaxValue;
            for (int mask = 0; mask < 8; mask++) { bool[,] g = Draw(words, n, v, mask); int p = Penalty(g, n); if (p < low) { low = p; best = g; } }
            return best;
        }

        static byte[] Interleave(byte[] data, int v)
        {
            int ec = Plan[v, 0], blocks = Plan[v, 1], size = Plan[v, 2], total = blocks * size;
            List<bool> bits = new List<bool>(); Put(bits, 4, 4); Put(bits, data.Length, 8); foreach (byte b in data) Put(bits, b, 8);
            for (int i = 0; i < 4 && bits.Count < total * 8; i++) bits.Add(false);
            while (bits.Count % 8 != 0) bits.Add(false);
            byte[] all = new byte[total]; for (int i = 0; i < bits.Count; i++) if (bits[i]) all[i / 8] |= (byte)(128 >> (i % 8));
            for (int i = bits.Count / 8, k = 0; i < total; i++, k++) all[i] = (byte)(k % 2 == 0 ? 0xEC : 0x11);
            byte[] poly = { 1 }; int root = 1;
            for (int i = 0; i < ec; i++) { byte[] next = new byte[poly.Length + 1]; for (int j = 0; j < poly.Length; j++) { next[j] ^= poly[j]; next[j + 1] ^= Times(poly[j], root); } poly = next; root = Times((byte)root, 2); }
            List<byte> o = new List<byte>(); byte[][] fix = new byte[blocks][];
            for (int b = 0; b < blocks; b++)
            {
                byte[] r = new byte[size + ec]; Array.Copy(all, b * size, r, 0, size);
                for (int i = 0; i < size; i++) { byte f = r[i]; if (f != 0) for (int j = 0; j < poly.Length; j++) r[i + j] ^= Times(poly[j], f); }
                fix[b] = new byte[ec]; Array.Copy(r, size, fix[b], 0, ec);
            }
            for (int i = 0; i < size; i++) for (int b = 0; b < blocks; b++) o.Add(all[b * size + i]);
            for (int i = 0; i < ec; i++) for (int b = 0; b < blocks; b++) o.Add(fix[b][i]);
            return o.ToArray();
        }

        static void Put(List<bool> bits, int value, int count) { for (int i = count - 1; i >= 0; i--) bits.Add((value >> i & 1) != 0); }
        static byte Times(byte a, int b) { int r = 0, x = a; for (; b > 0; b >>= 1) { if ((b & 1) != 0) r ^= x; x <<= 1; if (x > 255) x ^= 0x11D; } return (byte)r; }

        static bool[,] Draw(byte[] words, int n, int v, int mask)
        {
            bool[,] g = new bool[n, n], used = new bool[n, n];
            Action<int, int, bool> set = delegate(int r, int c, bool on) { if (r >= 0 && c >= 0 && r < n && c < n) { g[r, c] = on; used[r, c] = true; } };
            foreach (int[] p in new[] { new[] { 0, 0 }, new[] { 0, n - 7 }, new[] { n - 7, 0 } })
                for (int r = -1; r < 8; r++) for (int c = -1; c < 8; c++) { int d = Math.Max(Math.Abs(r - 3), Math.Abs(c - 3)); set(p[0] + r, p[1] + c, d != 2 && d != 4); }
            if (v > 0) { int a = n - 7; for (int r = -2; r < 3; r++) for (int c = -2; c < 3; c++) set(a + r, a + c, Math.Max(Math.Abs(r), Math.Abs(c)) != 1); }
            for (int i = 8; i < n - 8; i++) { set(6, i, i % 2 == 0); set(i, 6, i % 2 == 0); }
            // Niveau M (00) et masque, protégés par leur propre correction
            int form = mask << 10; for (int i = 14; i >= 10; i--) if ((form >> i & 1) != 0) form ^= 0x537 << (i - 10); form = (mask << 10 | form) ^ 0x5412;
            for (int i = 0; i < 15; i++)
            {
                bool on = (form >> i & 1) != 0;
                if (i < 6) set(i, 8, on); else if (i < 8) set(i + 1, 8, on); else if (i == 8) set(8, 7, on); else set(8, 14 - i, on);
                if (i < 8) set(8, n - 1 - i, on); else set(n - 15 + i, 8, on);
            }
            set(n - 8, 8, true);
            int at = 0; bool up = true;
            for (int right = n - 1; right > 0; right -= 2, up = !up)
            {
                if (right == 6) right--;
                for (int k = 0; k < n; k++) for (int j = 0; j < 2; j++)
                {
                    int r = up ? n - 1 - k : k, c = right - j; if (used[r, c]) continue;
                    bool on = at < words.Length * 8 && (words[at / 8] >> (7 - at % 8) & 1) != 0; at++;
                    g[r, c] = on ^ Masked(mask, r, c);
                }
            }
            return g;
        }

        static bool Masked(int m, int r, int c)
        {
            switch (m)
            {
                case 0: return (r + c) % 2 == 0; case 1: return r % 2 == 0; case 2: return c % 3 == 0; case 3: return (r + c) % 3 == 0;
                case 4: return (r / 2 + c / 3) % 2 == 0; case 5: return r * c % 2 + r * c % 3 == 0; case 6: return (r * c % 2 + r * c % 3) % 2 == 0; default: return ((r + c) % 2 + r * c % 3) % 2 == 0;
            }
        }

        static int Penalty(bool[,] g, int n)
        {
            int p = 0, dark = 0;
            for (int way = 0; way < 2; way++) for (int a = 0; a < n; a++)
            {
                int run = 0; bool last = false; int window = 0;
                for (int b = 0; b < n; b++)
                {
                    bool on = way == 0 ? g[a, b] : g[b, a]; if (way == 0 && on) dark++;
                    if (b > 0 && on == last) run++; else run = 1; last = on; if (run == 5) p += 3; else if (run > 5) p++;
                    window = (window << 1 | (on ? 1 : 0)) & 0x7FF; if (b >= 10 && (window == 0x5D0 || window == 0x05D)) p += 40;
                }
            }
            for (int r = 1; r < n; r++) for (int c = 1; c < n; c++) if (g[r, c] == g[r - 1, c] && g[r, c] == g[r, c - 1] && g[r, c] == g[r - 1, c - 1]) p += 3;
            return p + Math.Abs(dark * 20 - n * n * 10) / (n * n) * 10;
        }
    }
}
