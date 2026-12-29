// Liaison continue (Bluetooth, câble de l'iPhone) : chaque message est précédé de sa longueur sur 2 octets.
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using GPlay.Core;

namespace GPlay.Net
{
    public sealed class FramedLink : ILink
    {
        readonly Stream stream; readonly string medium, address; readonly object gate = new object();
        public FramedLink(Stream stream, string medium, string address) { this.stream = stream; this.medium = medium; this.address = address; }
        public string Medium { get { return medium; } }
        public string Address { get { return address; } }

        public void Send(byte[] m)
        {
            byte[] f = new byte[m.Length + 2]; f[0] = (byte)m.Length; f[1] = (byte)(m.Length >> 8); Buffer.BlockCopy(m, 0, f, 2, m.Length);
            try { lock (gate) stream.Write(f, 0, f.Length); } catch (IOException) { } catch (ObjectDisposedException) { }
        }

        /// <summary>Lit jusqu'à la fermeture, puis relâche les commandes du téléphone.</summary>
        public void Talk(Engine engine)
        {
            byte[] h = new byte[2], b = new byte[1024];
            try
            {
                while (Fill(stream, h, 2))
                {
                    int n = h[0] | h[1] << 8;
                    if (n > b.Length || !Fill(stream, b, n)) break;
                    engine.Receive(this, b, n);
                }
            }
            catch (IOException) { } catch (SocketException) { } catch (ObjectDisposedException) { }
            catch (Exception e) { Trace.WriteLine(medium + " : " + e); }
            finally { engine.LinkClosed(this); stream.Close(); }
        }

        public static bool Fill(Stream s, byte[] b, int n) { for (int at = 0; at < n; ) { int got = s.Read(b, at, n - at); if (got <= 0) return false; at += got; } return true; }
    }
}
