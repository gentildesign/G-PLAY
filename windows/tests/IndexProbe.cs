// Compare le numéro annoncé par le pilote et la place réelle de la manette dans XInput.
using System;
using System.Diagnostics;
using System.Text;
using System.Threading;
using GPlay.Diagnostics;
using GPlay.Emulation;
static class IndexProbe
{
    static void Main(string[] a)
    {
        short mark = short.Parse(a[0]); StringBuilder o = new StringBuilder("marque " + mark + " :"); string last = null;
        using (VigemBus bus = VigemBus.Open()) using (VirtualPad p = bus.Plug(PadKind.Xbox360))
        {
            Stopwatch w = Stopwatch.StartNew(); PadState s = new PadState(); s.RX = mark;
            while (w.ElapsedMilliseconds < int.Parse(a.Length > 1 ? a[1] : "2500"))
            {
                p.Submit(ref s); int real = -1; XInputState x;
                for (int i = 0; i < 4; i++) if (XInputReader.Read(i, out x) && x.RX == mark) real = i;
                string now = "trouve=" + PadLocator.Find(p, s) + " reel=" + real; if (now != last) { o.Append("  " + w.ElapsedMilliseconds + " ms " + now); last = now; }
                Thread.Sleep(5);
            }
        }
        Console.WriteLine(o);
    }
}
