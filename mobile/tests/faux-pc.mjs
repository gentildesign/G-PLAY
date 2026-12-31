// Un PC réduit à l'essentiel, sans pilote ni Windows : il sert à éprouver les vraies applications sur des téléphones simulés.
import dgram from 'node:dgram'; import net from 'node:net'; import { randomInt } from 'node:crypto';
const T = { DISCOVER: 1, ANNOUNCE: 2, HELLO: 3, WELCOME: 4, INPUT: 0x10, PING: 0x11, PONG: 0x12, FEEDBACK: 0x13, BYE: 0x14 };
const message = (type, ...parts) => Buffer.concat([Buffer.from([0x47, 0x50, 1, type]), ...parts]), u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }, u8 = (...v) => Buffer.from(v), str = (s) => { const b = Buffer.from(s); return Buffer.concat([u8(b.length), b]); };

export class FakePc {
  constructor(name = 'FAUX PC') { this.name = name; this.session = randomInt(1, 2 ** 31); this.hello = null; this.states = []; this.pings = 0; this.bye = false; this.reply = null; }
  /** Reçoit un message et répond par la même voie. */
  take(m, reply) {
    if (this.mute || m.length < 4 || m[0] !== 0x47 || m[1] !== 0x50) return; this.reply = reply;
    if (m[3] === T.DISCOVER) reply(message(T.ANNOUNCE, m.subarray(4, 8), Buffer.from('FAUXPC01'), u8(0xb8, 0xba, 0xb9, 0xba), u8(1), str(this.name)));
    if (m[3] === T.HELLO) { let at = 33; const text = () => { const n = m[at]; const s = m.toString('utf8', at + 1, at + 1 + n); at += n + 1; return s; }; at = 32; this.hello = { code: m.readUInt32LE(20), layout: m[28], output: m[29], platform: m[30], battery: m[31], name: text(), setup: text() }; reply(message(T.WELCOME, m.subarray(24, 28), u8(0), u32(this.session), u8(0, 0, this.hello.output), str(this.name))); }
    if (m[3] === T.INPUT) { const s = { t: Date.now(), buttons: m.readUInt32LE(12), lx: m.readInt16LE(16), ly: m.readInt16LE(18), rx: m.readInt16LE(20), ry: m.readInt16LE(22), lt: m[24], rt: m[25] }, l = this.states.at(-1); if (!l || ['buttons', 'lx', 'ly', 'rx', 'ry', 'lt', 'rt'].some((k) => l[k] !== s[k])) this.states.push(s); }
    if (m[3] === T.PING) { this.pings++; reply(message(T.PONG, m.subarray(8, 12), u8(0, 0, 0, 0, 0, 0, 0, 255))); }
    if (m[3] === T.BYE) this.bye = true;
  }
  /** Ne répond plus, comme un PC éteint. */
  quiet() { this.mute = true; }
  vibrate(large, small) { this.reply?.(message(T.FEEDBACK, u8(large, small, 0, 0, 255))); }
  udp(port = 47800, address = '0.0.0.0') { const s = dgram.createSocket('udp4'); s.on('message', (m, from) => this.take(m, (b) => s.send(b, from.port, from.address))); return new Promise((ok) => s.bind(port, address, () => ok(s))); }
  /** Joue le PC au bout du câble : se branche sur le port de l'application. */
  async cable(port = 47802, address = '127.0.0.1', ms = 60000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const s = net.connect(port, address), ok = await new Promise((r) => { s.once('connect', () => r(true)); s.once('error', () => r(false)); });
      if (ok) { s.setNoDelay(true); let b = Buffer.alloc(0); s.on('data', (d) => { b = Buffer.concat([b, d]); while (b.length >= 2 && b.length >= 2 + b.readUInt16LE(0)) { const n = b.readUInt16LE(0); this.take(b.subarray(2, 2 + n), (m) => s.write(Buffer.concat([u8(m.length & 255, m.length >> 8), m]))); b = b.subarray(2 + n); } }); s.on('error', () => {}); return s; }
      await new Promise((r) => setTimeout(r, 500));
    }
    return null;
  }
}
