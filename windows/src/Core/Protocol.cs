// Messages du protocole GPP (voir docs/PROTOCOLE.md). Aucune dépendance au réseau ni à Windows.
using System;
using System.Text;
using GPlay.Emulation;

namespace GPlay.Core
{
    public static class Wire
    {
        public const byte Version = 1;
        public const int UdpPort = 47800, WebPort = 47801;
        public static readonly Guid BluetoothService = new Guid("7b1f6d0e-5a0c-4a53-9f1e-2f6b1c9d4e10");

        public const byte Discover = 0x01, Announce = 0x02, Hello = 0x03, Welcome = 0x04, Input = 0x10, Ping = 0x11,
            Pong = 0x12, Feedback = 0x13, Bye = 0x14, Echo = 0x16, Profile = 0x17;

        public const int InputLength = 51;
        public const uint LeftPulled = 1u << 16, RightPulled = 1u << 17;

        /// <summary>Type du message, ou 0 si ce n'est pas de l'GPP.</summary>
        public static byte TypeOf(byte[] b, int length)
        {
            return length >= 4 && b[0] == (byte)'G' && b[1] == (byte)'P' ? b[3] : (byte)0;
        }
    }

    public enum Answer : byte { Accepted = 0, Waiting = 1, Refused = 2, Full = 3, NoDriver = 4, BadVersion = 5 }

    public sealed class HelloMessage
    {
        public string Key, Name, Setup;
        public uint Code, Nonce;
        public byte Layout, Output, Platform, Battery;
    }

    public struct InputMessage
    {
        public uint Session, Sequence, Buttons, Past1, Past2, Past3;
        public ushort Edge;
        public PadState State;
    }

    /// <summary>Lecture prudente : un message trop court rend Ok faux au lieu de lever une exception.</summary>
    public struct Reader
    {
        readonly byte[] b; readonly int end; int p;
        public bool Ok;
        public Reader(byte[] buffer, int start, int length) { b = buffer; p = start; end = length; Ok = true; }
        bool Has(int n) { if (p + n <= end) return true; Ok = false; return false; }
        public byte U8() { return Has(1) ? b[p++] : (byte)0; }
        public ushort U16() { if (!Has(2)) return 0; ushort v = (ushort)(b[p] | b[p + 1] << 8); p += 2; return v; }
        public short I16() { return unchecked((short)U16()); }
        public uint U32() { if (!Has(4)) return 0; uint v = (uint)(b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24); p += 4; return v; }
        public string Hex(int n) { if (!Has(n)) return ""; string s = BitConverter.ToString(b, p, n).Replace("-", ""); p += n; return s; }
        public string Text()
        {
            int n = U8();
            if (!Has(n)) return "";
            string s = Encoding.UTF8.GetString(b, p, n); p += n;
            // Un nom vient du réseau : ni retour à la ligne ni caractère invisible à l'écran
            StringBuilder clean = new StringBuilder();
            foreach (char c in s) if (!char.IsControl(c)) clean.Append(c);
            return clean.ToString().Trim();
        }
    }

    public sealed class Writer
    {
        readonly byte[] b = new byte[300]; int n;
        public Writer(byte type) { U8((byte)'G').U8((byte)'P').U8(Wire.Version).U8(type); }
        public Writer U8(byte v) { b[n++] = v; return this; }
        public Writer U16(int v) { b[n++] = (byte)v; b[n++] = (byte)(v >> 8); return this; }
        public Writer U32(uint v) { b[n++] = (byte)v; b[n++] = (byte)(v >> 8); b[n++] = (byte)(v >> 16); b[n++] = (byte)(v >> 24); return this; }
        public Writer Bytes(byte[] v) { Buffer.BlockCopy(v, 0, b, n, v.Length); n += v.Length; return this; }
        public Writer Text(string s)
        {
            s = s ?? "";
            while (Encoding.UTF8.GetByteCount(s) > 100) s = s.Substring(0, s.Length - 1);
            byte[] t = Encoding.UTF8.GetBytes(s);
            return U8((byte)t.Length).Bytes(t);
        }
        public byte[] Done() { byte[] r = new byte[n]; Buffer.BlockCopy(b, 0, r, 0, n); return r; }
    }

    public static class Messages
    {
        public static bool ReadHello(byte[] b, int length, out HelloMessage m)
        {
            Reader r = new Reader(b, 4, length);
            m = new HelloMessage();
            m.Key = r.Hex(16); m.Code = r.U32(); m.Nonce = r.U32();
            m.Layout = r.U8(); m.Output = r.U8(); m.Platform = r.U8(); m.Battery = r.U8();
            m.Name = r.Text(); m.Setup = r.Text();
            if (m.Name.Length == 0) m.Name = "Téléphone";
            return r.Ok;
        }

        public static bool ReadInput(byte[] b, int length, out InputMessage m)
        {
            m = new InputMessage();
            if (length < Wire.InputLength) return false;
            Reader r = new Reader(b, 4, length);
            m.Session = r.U32(); m.Sequence = r.U32(); m.Buttons = r.U32();
            m.State.LX = r.I16(); m.State.LY = r.I16(); m.State.RX = r.I16(); m.State.RY = r.I16();
            m.State.LT = r.U8(); m.State.RT = r.U8();
            m.Edge = r.U16(); m.Past1 = r.U32(); m.Past2 = r.U32(); m.Past3 = r.U32();
            byte down = r.U8();
            m.State.Finger1.Down = (down & 1) != 0; m.State.Finger1.Id = r.U8(); m.State.Finger1.X = r.U16(); m.State.Finger1.Y = r.U16();
            m.State.Finger2.Down = (down & 2) != 0; m.State.Finger2.Id = r.U8(); m.State.Finger2.X = r.U16(); m.State.Finger2.Y = r.U16();
            return r.Ok;
        }
    }
}
