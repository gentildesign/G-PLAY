// Écrit la grille du QR code de chaque texte reçu, une ligne par texte.
using System; using System.Text; using GPlay.App;
static class QrProbe { static void Main(string[] a) { foreach (string t in a) { bool[,] g = QrCode.Make(t); int n = g.GetLength(0); StringBuilder s = new StringBuilder(); for (int r = 0; r < n; r++) for (int c = 0; c < n; c++) s.Append(g[r, c] ? '1' : '0'); Console.WriteLine(s); } } }
