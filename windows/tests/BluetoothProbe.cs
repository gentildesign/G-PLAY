// Vérifie que Windows annonce bien le service Bluetooth du récepteur (relecture par une requête SDP locale).
using System;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using GPlay.Core;

static class BluetoothProbe
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct QuerySet
    {
        public int Size; public string Name; public IntPtr Class, Version; public string Comment; public int NameSpace; public IntPtr Provider; public string Context;
        public int Protocols; public IntPtr ProtocolList; public string Query; public int Addresses; public IntPtr AddressList; public int Flags; public IntPtr Blob;
    }
    [DllImport("ws2_32.dll", CharSet = CharSet.Unicode, EntryPoint = "WSALookupServiceBeginW", SetLastError = true)] static extern int Begin(ref QuerySet q, int flags, out IntPtr h);
    [DllImport("ws2_32.dll", CharSet = CharSet.Unicode, EntryPoint = "WSALookupServiceNextW", SetLastError = true)] static extern int Next(IntPtr h, int flags, ref int size, IntPtr b);
    [DllImport("ws2_32.dll", EntryPoint = "WSALookupServiceEnd")] static extern int End(IntPtr h);
    [StructLayout(LayoutKind.Sequential)] struct RadioFind { public int Size; }
    [DllImport("bthprops.cpl", SetLastError = true)] static extern IntPtr BluetoothFindFirstRadio(ref RadioFind p, out IntPtr radio);
    [DllImport("bthprops.cpl")] static extern int BluetoothGetRadioInfo(IntPtr radio, byte[] info);

    static int Main()
    {
        using (new Socket((AddressFamily)32, SocketType.Stream, (ProtocolType)3)) { }
        RadioFind f = new RadioFind(); f.Size = 4; IntPtr radio;
        if (BluetoothFindFirstRadio(ref f, out radio) == IntPtr.Zero) { Console.WriteLine("aucune radio Bluetooth"); return 2; }
        byte[] info = new byte[520]; BitConverter.GetBytes(520).CopyTo(info, 0); BluetoothGetRadioInfo(radio, info);
        string a = BitConverter.ToUInt64(info, 8).ToString("X12"); string address = "(" + a.Substring(0, 2) + ":" + a.Substring(2, 2) + ":" + a.Substring(4, 2) + ":" + a.Substring(6, 2) + ":" + a.Substring(8, 2) + ":" + a.Substring(10, 2) + ")";
        IntPtr service = Marshal.AllocHGlobal(16); Marshal.Copy(Wire.BluetoothService.ToByteArray(), 0, service, 16);
        QuerySet q = new QuerySet(); q.Size = Marshal.SizeOf(typeof(QuerySet)); q.Class = service; q.NameSpace = 16; q.Context = address;
        IntPtr h; if (Begin(ref q, 0x0010 | 0x0100 | 0x1000, out h) != 0) { Console.WriteLine("SERVICE ABSENT (" + Marshal.GetLastWin32Error() + ")"); return 1; }
        IntPtr b = Marshal.AllocHGlobal(8192); int size = 8192; int code = Next(h, 0x0010 | 0x0100, ref size, b);
        Console.WriteLine(code == 0 ? "SERVICE ANNONCE : " + ((QuerySet)Marshal.PtrToStructure(b, typeof(QuerySet))).Name : "SERVICE ABSENT (" + Marshal.GetLastWin32Error() + ")");
        End(h); return code;
    }
}
