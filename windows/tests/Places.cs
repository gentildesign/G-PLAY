// Témoin : note chaque changement d'occupation des quatre places XInput, avec les programmes de G PLAY en marche.
using System;
using System.Diagnostics;
using System.Threading;
using GPlay.Diagnostics;
static class Places
{
    static void Main(string[] a)
    {
        int ms = a.Length > 0 ? int.Parse(a[0]) : 10000; string last = null; Stopwatch w = Stopwatch.StartNew();
        while (w.ElapsedMilliseconds < ms)
        {
            string now = ""; XInputState x; for (int i = 0; i < 4; i++) now += XInputReader.Read(i, out x) ? (i + 1).ToString() : "-";
            now += "  recepteurs " + Process.GetProcessesByName("gplay-console").Length + "  temoins " + Process.GetProcessesByName("XWatch").Length;
            if (now != last) { Console.WriteLine(DateTime.Now.ToString("HH:mm:ss.fff") + "  " + now); last = now; }
            Thread.Sleep(40);
        }
    }
}
