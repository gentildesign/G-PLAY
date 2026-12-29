// Messages du protocole GPP (docs/PROTOCOLE.md). Aucune dépendance : le même fichier sert au téléphone et aux essais.
export const VERSION = 1, UDP_PORT = 47800, WEB_PORT = 47801;
export const TYPE = { DISCOVER: 0x01, ANNOUNCE: 0x02, HELLO: 0x03, WELCOME: 0x04, INPUT: 0x10, PING: 0x11, PONG: 0x12, FEEDBACK: 0x13, BYE: 0x14, ECHO: 0x16, PROFILE: 0x17 };
export const ANSWER = { ACCEPTED: 0, WAITING: 1, REFUSED: 2, FULL: 3, NO_DRIVER: 4, BAD_VERSION: 5 };

/** Numéro de bit de chaque bouton. */
export const BIT = {
  up: 0, down: 1, left: 2, right: 3, start: 4, back: 5, l3: 6, r3: 7, l1: 8, r1: 9, guide: 10, touch: 11,
  south: 12, east: 13, west: 14, north: 15, ltPulled: 16, rtPulled: 17,
};

const utf8 = new TextEncoder(), text8 = new TextDecoder();

class Writer {
  constructor(type, size = 300) { this.b = new Uint8Array(size); this.v = new DataView(this.b.buffer); this.n = 0; this.u8(0x47).u8(0x50).u8(VERSION).u8(type); }
  u8(x) { this.v.setUint8(this.n, x); this.n += 1; return this; }
  u16(x) { this.v.setUint16(this.n, x, true); this.n += 2; return this; }
  i16(x) { this.v.setInt16(this.n, x, true); this.n += 2; return this; }
  u32(x) { this.v.setUint32(this.n, x >>> 0, true); this.n += 4; return this; }
  bytes(x) { this.b.set(x, this.n); this.n += x.length; return this; }
  text(s) { let t = utf8.encode(s ?? ''); while (t.length > 100) { s = s.slice(0, -1); t = utf8.encode(s); } return this.u8(t.length).bytes(t); }
  done() { return this.b.slice(0, this.n); }
}

class Reader {
  constructor(b) { this.b = b; this.v = new DataView(b.buffer, b.byteOffset, b.byteLength); this.p = 4; }
  u8() { const x = this.v.getUint8(this.p); this.p += 1; return x; }
  u16() { const x = this.v.getUint16(this.p, true); this.p += 2; return x; }
  i16() { const x = this.v.getInt16(this.p, true); this.p += 2; return x; }
  u32() { const x = this.v.getUint32(this.p, true); this.p += 4; return x; }
  hex(n) { let s = ''; for (let i = 0; i < n; i++) s += this.u8().toString(16).padStart(2, '0'); return s; }
  text() { const n = this.u8(), s = text8.decode(this.b.subarray(this.p, this.p + n)); this.p += n; return s; }
}

export const discover = (nonce) => new Writer(TYPE.DISCOVER, 8).u32(nonce).done();

export const hello = ({ key, code = 0, nonce, layout, output, platform, battery = 255, name, setup = '' }) =>
  new Writer(TYPE.HELLO).bytes(key).u32(code).u32(nonce).u8(layout).u8(output).u8(platform).u8(battery).text(name).text(setup).done();

export const ping = ({ session, time, rtt = 0, battery = 255, charging = false, test = false }) =>
  new Writer(TYPE.PING, 24).u32(session).u32(time).u16(Math.min(65535, Math.round(rtt * 10))).u8(battery).u8((charging ? 1 : 0) | (test ? 2 : 0)).done();

export const bye = (session) => new Writer(TYPE.BYE, 8).u32(session).done();

/** État au repos. Axes de -32767 à 32767, Y positif vers le haut ; gâchettes de 0 à 255 ; doigts de 0 à 65535. */
export const neutral = () => ({ buttons: 0, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, f1: null, f2: null });

/** @param past les trois états de boutons précédents, du plus récent au plus ancien */
export function input(session, sequence, edge, past, s) {
  const w = new Writer(TYPE.INPUT, 51).u32(session).u32(sequence).u32(s.buttons).i16(s.lx).i16(s.ly).i16(s.rx).i16(s.ry).u8(s.lt).u8(s.rt)
    .u16(edge & 0xffff).u32(past[0]).u32(past[1]).u32(past[2]).u8((s.f1 ? 1 : 0) | (s.f2 ? 2 : 0));
  for (const f of [s.f1, s.f2]) w.u8(f ? f.id & 127 : 0).u16(f ? f.x : 0).u16(f ? f.y : 0);
  return w.done();
}

/** Lit un message du PC. Rend null si ce n'en est pas un, ou s'il est incomplet. */
export function read(b) {
  if (b.length < 4 || b[0] !== 0x47 || b[1] !== 0x50 || b[2] !== VERSION) return null;
  const r = new Reader(b);
  try {
    switch (b[3]) {
      case TYPE.ANNOUNCE: return { type: 'announce', nonce: r.u32(), pc: r.hex(8), udp: r.u16(), web: r.u16(), ready: !!(r.u8() & 1), name: r.text() };
      case TYPE.WELCOME: return { type: 'welcome', nonce: r.u32(), answer: r.u8(), session: r.u32(), slot: r.u8(), player: r.u8(), output: r.u8(), name: r.text() };
      case TYPE.PONG: return { type: 'pong', time: r.u32(), player: r.u8(), loss: r.u16(), large: r.u8(), small: r.u8(), color: [r.u8(), r.u8(), r.u8()] };
      case TYPE.FEEDBACK: return { type: 'feedback', large: r.u8(), small: r.u8(), color: [r.u8(), r.u8(), r.u8()] };
      case TYPE.BYE: return { type: 'bye', session: r.u32(), reason: b.length > 8 ? r.u8() : 0 };
      case TYPE.ECHO: return { type: 'echo', source: r.u8(), buttons: r.u16(), lt: r.u8(), rt: r.u8(), lx: r.i16(), ly: r.i16(), rx: r.i16(), ry: r.i16() };
      case TYPE.PROFILE: return { type: 'profile', name: r.text() };
      default: return null;
    }
  } catch { return null; }
}
