// Dialogue direct avec le pilote ViGEmBus (codes IOCTL publics du projet ViGEm, licence MIT).
// Aucune bibliothèque externe : le récepteur reste un seul petit fichier .exe.
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace GPlay.Emulation
{
    /// <summary>Le pilote est absent, trop ancien ou refuse la connexion.</summary>
    public sealed class VigemException : Exception
    {
        public readonly int Code;
        public VigemException(string message, int code) : base(message + " (code " + code + ")") { Code = code; }
    }

    public enum PadKind { Xbox360 = 0, DualShock4 = 2 }

    /// <summary>Connexion unique au bus. La fermer débranche toutes les manettes virtuelles.</summary>
    public sealed class VigemBus : IDisposable
    {
        const int MaxTargets = 16;
        static readonly Guid Interface = new Guid("96E42B22-F5E9-42F8-B043-ED0F932F014F");

        // CTL_CODE(FILE_DEVICE_BUS_EXTENDER = 0x2A, fonction, METHOD_BUFFERED, accès)
        internal const uint PlugIn = (0x2Au << 16) | (2u << 14) | (0x801u << 2);
        internal const uint Unplug = (0x2Au << 16) | (2u << 14) | (0x802u << 2);
        internal const uint CheckVersion = (0x2Au << 16) | (2u << 14) | (0x803u << 2);
        internal const uint WaitReady = (0x2Au << 16) | (2u << 14) | (0x804u << 2);
        internal const uint XusbNotification = (0x2Au << 16) | (3u << 14) | (0xA01u << 2);
        internal const uint XusbSubmit = (0x2Au << 16) | (2u << 14) | (0xA02u << 2);
        internal const uint Ds4Submit = (0x2Au << 16) | (2u << 14) | (0xA03u << 2);
        internal const uint Ds4Notification = (0x2Au << 16) | (2u << 14) | (0xA04u << 2);

        readonly SafeFileHandle handle;
        readonly object gate = new object();

        internal SafeFileHandle Handle { get { return handle; } }

        VigemBus(SafeFileHandle h) { handle = h; }

        /// <summary>Vrai si le pilote est installé et présent.</summary>
        public static bool IsInstalled { get { return FindPath() != null; } }

        public static VigemBus Open()
        {
            string path = FindPath();
            if (path == null) throw new VigemException("Le pilote ViGEmBus n'est pas installé", 2);
            // Lecture + écriture, partagé, asynchrone
            SafeFileHandle h = Native.CreateFile(path, 0xC0000000, 3, IntPtr.Zero, 3, 0x80 | 0x20000000 | 0x80000000 | 0x40000000, IntPtr.Zero);
            if (h.IsInvalid) throw new VigemException("Le pilote ViGEmBus refuse la connexion", Marshal.GetLastWin32Error());
            VigemBus bus = new VigemBus(h);
            using (IoRequest r = new IoRequest(h, 8))
            {
                Marshal.WriteInt32(r.Buffer, 0, 8);
                Marshal.WriteInt32(r.Buffer, 4, 1);
                int error = r.Run(CheckVersion, 8, 0);
                if (error != 0) { h.Dispose(); throw new VigemException("Version de ViGEmBus incompatible", error); }
            }
            return bus;
        }

        /// <summary>Branche une nouvelle manette virtuelle, sur le premier numéro de série libre.</summary>
        public VirtualPad Plug(PadKind kind)
        {
            lock (gate)
            {
                int error = 0;
                for (uint serial = 1; serial <= MaxTargets; serial++)
                {
                    using (IoRequest r = new IoRequest(handle, 16))
                    {
                        Marshal.WriteInt32(r.Buffer, 0, 16);
                        Marshal.WriteInt32(r.Buffer, 4, (int)serial);
                        Marshal.WriteInt32(r.Buffer, 8, (int)kind);
                        Marshal.WriteInt16(r.Buffer, 12, unchecked((short)(kind == PadKind.Xbox360 ? 0x045E : 0x054C)));
                        Marshal.WriteInt16(r.Buffer, 14, unchecked((short)(kind == PadKind.Xbox360 ? 0x028E : 0x05C4)));
                        error = r.Run(PlugIn, 16, 0);
                        if (error != 0) continue;

                        Marshal.WriteInt32(r.Buffer, 0, 8);
                        Marshal.WriteInt32(r.Buffer, 4, (int)serial);
                        error = r.Run(WaitReady, 8, 0);
                        // ERROR_INVALID_PARAMETER : pilote antérieur à 1.17, qui ne connaît pas cette attente
                        if (error != 0 && error != 87) { UnplugSerial(serial); throw new VigemException("La manette virtuelle ne démarre pas", error); }
                    }
                    return kind == PadKind.Xbox360 ? (VirtualPad)new Xbox360Pad(this, serial) : new DualShock4Pad(this, serial);
                }
                throw new VigemException("Impossible de brancher une manette virtuelle", error);
            }
        }

        internal void UnplugSerial(uint serial)
        {
            if (handle.IsClosed) return;
            using (IoRequest r = new IoRequest(handle, 8))
            {
                Marshal.WriteInt32(r.Buffer, 0, 8);
                Marshal.WriteInt32(r.Buffer, 4, (int)serial);
                r.Run(Unplug, 8, 0);
            }
        }

        public void Dispose() { handle.Dispose(); }

        static string FindPath()
        {
            Guid id = Interface;
            IntPtr set = Native.SetupDiGetClassDevs(ref id, IntPtr.Zero, IntPtr.Zero, 0x12);
            if (set == new IntPtr(-1)) return null;
            try
            {
                Native.InterfaceData data = new Native.InterfaceData();
                data.Size = Marshal.SizeOf(typeof(Native.InterfaceData));
                if (!Native.SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref id, 0, ref data)) return null;
                int need;
                Native.SetupDiGetDeviceInterfaceDetail(set, ref data, IntPtr.Zero, 0, out need, IntPtr.Zero);
                if (need <= 0) return null;
                IntPtr detail = Marshal.AllocHGlobal(need);
                try
                {
                    Marshal.WriteInt32(detail, IntPtr.Size == 8 ? 8 : 6);
                    if (!Native.SetupDiGetDeviceInterfaceDetail(set, ref data, detail, need, out need, IntPtr.Zero)) return null;
                    return Marshal.PtrToStringUni(new IntPtr(detail.ToInt64() + 4));
                }
                finally { Marshal.FreeHGlobal(detail); }
            }
            finally { Native.SetupDiDestroyDeviceInfoList(set); }
        }
    }

    /// <summary>Une requête réutilisable vers le pilote : mémoire et évènement alloués une fois, rien à chaque envoi.</summary>
    internal sealed class IoRequest : IDisposable
    {
        public readonly IntPtr Buffer;
        readonly int size;
        readonly SafeFileHandle handle;
        readonly ManualResetEvent done = new ManualResetEvent(false);
        readonly IntPtr overlapped;
        bool disposed;

        public IoRequest(SafeFileHandle handle, int size)
        {
            this.handle = handle; this.size = size;
            Buffer = Marshal.AllocHGlobal(size);
            for (int i = 0; i < size; i++) Marshal.WriteByte(Buffer, i, 0);
            overlapped = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(NativeOverlapped)));
        }

        /// <summary>Envoie la requête et attend sa fin. Rend 0 ou le code d'erreur Windows.</summary>
        public int Run(uint code, int inLength, int outLength)
        {
            if (handle.IsClosed) return 6;
            NativeOverlapped o = new NativeOverlapped();
            o.EventHandle = done.SafeWaitHandle.DangerousGetHandle();
            done.Reset();
            Marshal.StructureToPtr(o, overlapped, false);
            int moved;
            try
            {
                if (Native.DeviceIoControl(handle, code, Buffer, inLength, outLength > 0 ? Buffer : IntPtr.Zero, outLength, out moved, overlapped)) return 0;
                int error = Marshal.GetLastWin32Error();
                if (error != 997) return error;
                return Native.GetOverlappedResult(handle, overlapped, out moved, true) ? 0 : Marshal.GetLastWin32Error();
            }
            catch (ObjectDisposedException) { return 6; }
        }

        public void Cancel() { try { if (!handle.IsClosed) Native.CancelIoEx(handle, overlapped); } catch (ObjectDisposedException) { } }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            Marshal.FreeHGlobal(Buffer);
            Marshal.FreeHGlobal(overlapped);
            done.Dispose();
        }
    }

    internal static class Native
    {
        [StructLayout(LayoutKind.Sequential)]
        internal struct InterfaceData { public int Size; public Guid Class; public int Flags; public IntPtr Reserved; }

        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        internal static extern IntPtr SetupDiGetClassDevs(ref Guid guid, IntPtr enumerator, IntPtr parent, int flags);
        [DllImport("setupapi.dll", SetLastError = true)]
        internal static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr info, ref Guid guid, int index, ref InterfaceData data);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        internal static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, ref InterfaceData data, IntPtr detail, int size, out int need, IntPtr info);
        [DllImport("setupapi.dll")]
        internal static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        internal static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool DeviceIoControl(SafeFileHandle h, uint code, IntPtr input, int inLength, IntPtr output, int outLength, out int moved, IntPtr overlapped);
        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool GetOverlappedResult(SafeFileHandle h, IntPtr overlapped, out int moved, bool wait);
        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool CancelIoEx(SafeFileHandle h, IntPtr overlapped);
    }
}
