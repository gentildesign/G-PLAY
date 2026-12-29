// Chemin principal : UDP, sans attente ni accusé de réception.
using System;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using GPlay.Core;

namespace GPlay.Net
{
    public sealed class UdpServer : IDisposable
    {
        sealed class Link : ILink
        {
            readonly Socket socket; readonly IPEndPoint to; string medium;
            public Link(Socket s, IPEndPoint e) { socket = s; to = e; }
            public string Medium { get { return medium ?? (medium = NetworkMap.MediumOf(to.Address)); } }
            public string Address { get { return to.ToString(); } }
            public void Send(byte[] m) { try { socket.SendTo(m, to); } catch (SocketException) { } catch (ObjectDisposedException) { } }
        }

        readonly Socket socket; readonly Engine engine; volatile bool stop;

        public UdpServer(Engine engine, IPAddress bind, int port)
        {
            this.engine = engine;
            socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            // Sans ce réglage, un téléphone qui s'éteint fait échouer la réception de tous les autres
            socket.IOControl(unchecked((int)0x9800000C), new byte[4], null);
            socket.ReceiveBufferSize = 1 << 16;
            socket.Bind(new IPEndPoint(bind, port));
            Thread t = new Thread(Run); t.IsBackground = true; t.Name = "UDP"; t.Priority = ThreadPriority.Highest; t.Start();
        }

        void Run()
        {
            byte[] b = new byte[2048];
            Link link = null; string address = null;
            while (!stop)
            {
                try
                {
                    EndPoint from = new IPEndPoint(IPAddress.Any, 0);
                    int n = socket.ReceiveFrom(b, ref from);
                    IPEndPoint ip = (IPEndPoint)from; string a = ip.ToString();
                    if (link == null || a != address) { link = new Link(socket, ip); address = a; }
                    engine.Receive(link, b, n);
                }
                catch (SocketException e) { if (stop) return; if (e.SocketErrorCode != SocketError.MessageSize) Thread.Sleep(5); }
                catch (ObjectDisposedException) { return; }
                catch (Exception e) { Trace.WriteLine("UDP : " + e); }
            }
        }

        public void Dispose() { stop = true; socket.Close(); }
    }
}
