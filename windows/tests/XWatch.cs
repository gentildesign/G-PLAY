// Lit une manette par XInput et écrit chaque changement avec son heure (ns, même horloge que Node.js).
using System;
using System.Diagnostics;
using System.Text;
using GPlay.Diagnostics;

static class XWatch
{
    static int Main(string[] a)
    {
        int index = int.Parse(a[0]), hz = a.Length > 1 ? int.Parse(a[1]) : 0;
        XInputState last = new XInputState(); bool first = true;
        long step = hz > 0 ? Stopwatch.Frequency / hz : 0, next = Stopwatch.GetTimestamp();
        System.IO.Stream o = Console.OpenStandardOutput();
        System.Threading.Thread quit = new System.Threading.Thread(delegate() { Console.ReadLine(); Environment.Exit(0); }); quit.IsBackground = true; quit.Start();
        // La manette vient peut-être d'être branchée : Windows met un instant à la montrer
        for (int i = 0; i < 3000 && !XInputReader.Read(index, out last); i++) System.Threading.Thread.Sleep(1);
        while (true)
        {
            if (step > 0) { while (Stopwatch.GetTimestamp() < next) System.Threading.Thread.SpinWait(50); next += step; } else System.Threading.Thread.SpinWait(200);
            XInputState s;
            if (!XInputReader.Read(index, out s)) { Console.WriteLine("absente"); return 1; }
            if (!first && s.Buttons == last.Buttons && s.LX == last.LX && s.LY == last.LY && s.RX == last.RX && s.RY == last.RY && s.LT == last.LT && s.RT == last.RT) continue;
            first = false; last = s;
            long ns = (long)(Stopwatch.GetTimestamp() * (1e9 / Stopwatch.Frequency));
            byte[] b = Encoding.ASCII.GetBytes(ns + " " + s.Buttons + " " + s.LT + " " + s.RT + " " + s.LX + " " + s.LY + " " + s.RX + " " + s.RY + "\n");
            o.Write(b, 0, b.Length); o.Flush();
        }
    }
}
