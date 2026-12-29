// Bluetooth direct avec l'application Android (RFCOMM). L'iPhone ne permet pas ce profil : voir docs/LIMITES.md.
using System;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Threading;
using GPlay.Core;

namespace GPlay.Net
{
    /// <summary>Adresse Bluetooth au format de Windows (SOCKADDR_BTH, 30 octets).</summary>
    sealed class BluetoothEndPoint : EndPoint
    {
        public ulong Device; public Guid Service; public uint Port;
        public BluetoothEndPoint(ulong device, Guid service, uint port) { Device = device; Service = service; Port = port; }
        public override AddressFamily AddressFamily { get { return (AddressFamily)32; } }
        public override SocketAddress Serialize()
        {
            SocketAddress a = new SocketAddress(AddressFamily, 30);
            a[0] = 32;
            for (int i = 0; i < 8; i++) a[2 + i] = (byte)(Device >> (8 * i));
            byte[] g = Service.ToByteArray(); for (int i = 0; i < 16; i++) a[10 + i] = g[i];
            for (int i = 0; i < 4; i++) a[26 + i] = (byte)(Port >> (8 * i));
            return a;
        }
        public override EndPoint Create(SocketAddress a)
        {
            ulong d = 0; for (int i = 0; i < 8; i++) d |= (ulong)a[2 + i] << (8 * i);
            byte[] g = new byte[16]; for (int i = 0; i < 16; i++) g[i] = a[10 + i];
            uint p = 0; for (int i = 0; i < 4; i++) p |= (uint)a[26 + i] << (8 * i);
            return new BluetoothEndPoint(d, new Guid(g), p);
        }
        public override string ToString()
        {
            string s = Device.ToString("X12"); return s.Substring(0, 2) + ":" + s.Substring(2, 2) + ":" + s.Substring(4, 2) + ":" + s.Substring(6, 2) + ":" + s.Substring(8, 2) + ":" + s.Substring(10, 2);
        }
    }

    public sealed class BluetoothServer : IDisposable
    {
        readonly Engine engine; readonly Socket socket; volatile bool stop;

        /// <summary>Port RFCOMM attribué par Windows.</summary>
        public readonly uint Channel;

        /// <summary>Lève SocketException si ce PC n'a pas de Bluetooth utilisable.</summary>
        public BluetoothServer(Engine engine)
        {
            this.engine = engine;
            socket = new Socket((AddressFamily)32, SocketType.Stream, (ProtocolType)3);
            try
            {
                socket.Bind(new BluetoothEndPoint(0, Guid.Empty, 0xFFFFFFFF));
                socket.Listen(4);
                Channel = ((BluetoothEndPoint)socket.LocalEndPoint).Port;
                Advertise((BluetoothEndPoint)socket.LocalEndPoint);
            }
            catch { socket.Close(); throw; }
            Thread t = new Thread(Run); t.IsBackground = true; t.Name = "Bluetooth"; t.Start();
        }

        void Run()
        {
            while (!stop)
            {
                Socket c;
                try { c = socket.Accept(); } catch (SocketException) { if (stop) return; Thread.Sleep(500); continue; } catch (ObjectDisposedException) { return; }
                Thread t = new Thread(delegate() { new FramedLink(new NetworkStream(c, true), "Bluetooth", c.RemoteEndPoint.ToString()).Talk(engine); }); t.IsBackground = true; t.Name = "Bluetooth client"; t.Priority = ThreadPriority.AboveNormal; t.Start();
            }
        }

        // ---- annonce du service, pour que le téléphone trouve le bon canal ----
        [StructLayout(LayoutKind.Sequential)]
        struct SocketAddressPointer { public IntPtr Address; public int Length; }
        [StructLayout(LayoutKind.Sequential)]
        struct AddressInfo { public SocketAddressPointer Local, Remote; public int SocketType, Protocol; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct QuerySet
        {
            public int Size; public string Name; public IntPtr Class, Version; public string Comment; public int NameSpace; public IntPtr Provider; public string Context;
            public int Protocols; public IntPtr ProtocolList; public string Query; public int Addresses; public IntPtr AddressList; public int Flags; public IntPtr Blob;
        }
        [DllImport("ws2_32.dll", CharSet = CharSet.Unicode, EntryPoint = "WSASetServiceW", SetLastError = true)]
        static extern int WSASetService(ref QuerySet q, int operation, int flags);

        static void Advertise(BluetoothEndPoint local)
        {
            SocketAddress a = local.Serialize();
            IntPtr address = Marshal.AllocHGlobal(30), info = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(AddressInfo))), service = Marshal.AllocHGlobal(16);
            try
            {
                for (int i = 0; i < 30; i++) Marshal.WriteByte(address, i, a[i]);
                AddressInfo c = new AddressInfo(); c.Local.Address = address; c.Local.Length = 30; c.Remote.Address = address; c.Remote.Length = 30; c.SocketType = 1; c.Protocol = 3;
                Marshal.StructureToPtr(c, info, false);
                Marshal.Copy(Wire.BluetoothService.ToByteArray(), 0, service, 16);
                QuerySet q = new QuerySet(); q.Size = Marshal.SizeOf(typeof(QuerySet)); q.Name = "G PLAY Controller"; q.Comment = "Manette virtuelle"; q.Class = service; q.NameSpace = 16; q.Addresses = 1; q.AddressList = info;
                if (WSASetService(ref q, 0, 0) != 0) throw new SocketException(Marshal.GetLastWin32Error());
            }
            finally { Marshal.FreeHGlobal(address); Marshal.FreeHGlobal(info); Marshal.FreeHGlobal(service); }
        }

        public void Dispose() { stop = true; socket.Close(); }
    }
}
