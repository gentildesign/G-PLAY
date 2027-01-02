// Une console d'essai : elle affiche un code, accepte une séance, reçoit le flux et note ce qu'elle comprend.
// Ses calculs viennent de Node, pas de l'application : une erreur commune aux deux côtés se verrait.
// SPDX-License-Identifier: AGPL-3.0-only
import crypto from 'node:crypto'; import dgram from 'node:dgram'; import net from 'node:net';
import { ControlCipher, StreamCipher, TARGET } from '../app/js/console/ciphers.js'; import * as T from '../app/js/console/tables.js'; import { decode, encode } from '../app/js/console/protobuf.js'; import { FakeMedia } from './fausse-image.mjs';
const cfb = (k, iv, b, back) => { const c = (back ? crypto.createDecipheriv : crypto.createCipheriv)('aes-128-cfb', k, iv); return Buffer.concat([c.update(b), c.final()]); };
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

export class FakeConsole {
  constructor(o = {}) { Object.assign(this, { address: '127.0.0.1', target: 'ps5_1', pin: 12345678, account: 'AQIDBAUGBwg=', name: 'PS5 du salon', key: '1a2b3c4d', passcode: null, showing: true, enabled: true, asleep: false, busy: 0, loss: 0, early: false, silentName: false, needRehearsal: false, version: null, media: null, ...o }); this.secret = crypto.randomBytes(16); this.log = []; this.heard = []; this.presses = []; this.axes = null; this.touch = null; this.state = {}; this.paired = !!o.paired; this.sessions = 0; this.wakes = 0; this.beats = 0; this.traffic = 0; this.badSigns = 0; this.dropped = 0; this.applied = -1; this.axesSeen = -1; }
  get t() { return TARGET[this.target]; }
  lose() { if (Math.random() < this.loss) { this.dropped++; return true; } return false; }

  async start() {
    const bind = (port, f) => new Promise((ok, no) => { const s = dgram.createSocket('udp4'); s.on('error', no); s.on('message', (m, r) => { if (this.heard.filter((x) => x.startsWith(port + " ")).length < 10) this.heard.push(`${port} ${r.address}:${r.port} ${m.subarray(0, 6).toString('hex')} ${m.length}`); f(m, r, s); }); s.bind(port, this.address, () => ok(s)); });
    this.udp = [await bind(this.t.ps5 ? 9302 : 987, (m, r, s) => this.found(m.toString(), r, s)), await bind(9295, (m, r, s) => { if (this.showing && m.toString() === (this.t.ps5 ? 'SRC3\0' : 'SRC2\0')) s.send(this.t.ps5 ? 'RES3' : 'RES2', r.port, r.address); }), await bind(9296, (m, r, s) => this.stream(m, r, s)), await bind(9297, (m, r, s) => this.rehearse(m, r, s))];
    this.sockets = new Set(); this.tcp = net.createServer((s) => { this.sockets.add(s); s.on('close', () => this.sockets.delete(s)); s.on('error', () => {}); this.talk(s); }); if (this.enabled && !this.asleep) await this.listen(); return this;
  }
  listen() { return new Promise((ok) => this.tcp.listen(9295, this.address, ok)); }
  found(m, r, s) {
    if (m.startsWith('WAKEUP')) { this.wakes++; this.credential = /user-credential:(\d+)/.exec(m)?.[1]; if (this.asleep && this.credential === String(parseInt(this.key, 16))) setTimeout(() => { this.asleep = false; this.listen(); }, 1500); return; }
    if (!m.startsWith('SRCH')) return; s.send(`HTTP/1.1 ${this.asleep ? '620 Server Standby' : '200 Ok'}\nhost-id:0011AABBCCDD\nhost-type:${this.t.ps5 ? 'PS5' : 'PS4'}\nhost-name:${this.name}\nhost-request-port:997\ndevice-discovery-protocol-version:${this.t.ps5 ? '00030010' : '00020020'}\nsystem-version:${{ ps5_1: '09200000', ps4_10: '11000000', ps4_9: '07550000', ps4_8: '06720000' }[this.target]}\n`, r.port, r.address);
  }

  talk(s) {
    let b = Buffer.alloc(0), ctrl = null;
    s.on('data', (d) => {
      b = Buffer.concat([b, d]); if (ctrl) { ctrl(); return; } const e = b.indexOf('\r\n\r\n', b.indexOf('POST') === 0 ? 40 : 0); if (e < 0) return; const lines = b.subarray(0, e).toString('latin1').split('\r\n'), h = {}; for (const l of lines.slice(1)) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
      const [verb, path] = lines[0].split(' '), rest = b.subarray(e + 4), no = (reason, more = '') => s.end(`HTTP/1.1 403 Forbidden\r\nRP-Application-Reason: ${reason}\r\n${more}Content-Length: 0\r\n\r\n`);
      if (verb === 'POST') { if (rest.length < Number(h['content-length'])) return; this.register(s, path, h, rest, no); return; }
      const base = this.t.old ? '/sce/rp/session' : `/sie/${this.t.ps5 ? 'ps5' : 'ps4'}/rp/sess/`, init = this.t.old ? base : base + 'init', control = this.t.old ? base + '/ctrl' : base + 'ctrl';
      if (path === init) {
        if (this.version && h['rp-version'] !== this.version) { no('80108b11', `RP-Version: ${this.version}\r\n`); return; } if (!this.paired || h['rp-registkey'] !== Buffer.from(this.key).toString('hex')) { no('80108b09'); return; } if (this.busy > 0) { this.busy--; no('80108b10'); return; }
        this.nonce = crypto.randomBytes(16); this.cipher = ControlCipher.session(this.target, this.nonce, this.secret); s.end(`HTTP/1.1 200 OK\r\nRP-Nonce: ${this.nonce.toString('base64')}\r\nContent-Length: 0\r\n\r\n`); return;
      }
      if (path !== control) { s.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n'); return; }
      let inn = 0, out = 0; const c = this.cipher, open = (x) => cfb(c.key, c.iv(inn++), x, true), field = (n) => open(Buffer.from(h[n] ?? '', 'base64')), key = Buffer.alloc(16); key.write(this.key);
      const okAuth = same(field('rp-auth'), key), did = field('rp-did'), os = field('rp-ostype').toString(), rate = this.t.old ? null : field('rp-startbitrate'), kind = this.t.ps5 ? field('rp-streamingtype') : null;
      this.log.push(['ctrl', { okAuth, did: did.subarray(0, 10).toString('hex'), os, rate: rate?.toString('hex'), kind: kind?.toString('hex'), pad: h['rp-padprocno'] }]); if (!okAuth) { no('80108b09'); return; }
      const say = (type, p) => { const x = Buffer.alloc(8); x.writeUInt32BE(p?.length ?? 0); x.writeUInt16BE(type, 4); s.write(p ? Buffer.concat([x, cfb(c.key, c.iv(out++), Buffer.from(p))]) : x); };
      const type16 = Buffer.alloc(16); type16[0] = this.t.ps5 ? 2 : 0; b = rest; this.control = s; this.say = say; const id = Buffer.concat([Buffer.from([0x4a]), Buffer.from('Abcdefghijklmnopqrstuvwxyz0123456789')]), welcome = () => { if (!this.silentName) say(0x33, id); };
      // L'en-tête et le premier message arrivent souvent collés, puis coupés n'importe où
      const top = Buffer.from(`HTTP/1.1 200 OK\r\nRP-Server-Type: ${cfb(c.key, c.iv(out++), type16).toString('base64')}\r\n\r\n`); s.write(top); if (this.passcode) say(0x4); else welcome();
      ctrl = () => { while (b.length >= 8) { const n = b.readUInt32BE(0), t = b.readUInt16BE(4); if (b.length < 8 + n) return; const p = n ? open(b.subarray(8, 8 + n)) : Buffer.alloc(0); b = b.subarray(8 + n); this.log.push(['msg', t, p.toString('hex')]); if (t === 0x8004) { if (p.toString() === this.passcode) { say(0x5, [0]); welcome(); } else { say(0x5, [1]); say(0x4); } } if (t === 0x50) { this.asleep = true; } } }; ctrl();
    });
  }

  register(s, path, h, body, no) {
    const t = this.t, want = t.old ? '/sce/rp/regist' : `/sie/${t.ps5 ? 'ps5' : 'ps4'}/rp/sess/rgst`; if (path !== want) { no('80108bff'); return; } let nonce;
    if (t.old) { const e = Buffer.from('e1ec9c3addbd0885fc0e1d789032c004', 'hex'); nonce = Uint8Array.from({ length: 16 }, (_, i) => (body[0x11c + i] ^ e[i]) + 0x29 + i); }
    else { const m = Buffer.concat([body.subarray(0x191, 0x199), body.subarray(0xc7, 0xcf)]), k = t.ps5 ? T.codeB5 : T.codeB4, w = t.ps5 ? -0x2d : 0x29; nonce = Uint8Array.from({ length: 16 }, (_, i) => ((m[i] - w - i) & 255) ^ k[i * 32 + (body[0] >> 3)]); }
    const c = ControlCipher.pairing(this.target, nonce, this.pin, body[0x18d] & 31), inside = cfb(c.key, c.iv(0), body.subarray(0x1e0), true).toString('latin1'); this.log.push(['regist', inside, h['rp-version']]);
    if (!/^Client-Type: /.test(inside)) { no('80108b09'); return; } if (!inside.includes(`${this.account.endsWith('=') ? 'Np-AccountId' : 'Np-Online-Id'}: ${this.account}\r\n`)) { no('80108b02'); return; }
    const p = t.ps5 ? 'PS5' : 'PS4', key = Buffer.alloc(8); key.write(this.key); const answer = cfb(c.key, c.iv(0), Buffer.from(`AP-Ssid: x\r\nAP-Bssid: 0\r\n${p}-Mac: 0011aabbccdd\r\n${p}-RegistKey: ${Buffer.from(this.key).toString('hex')}\r\n${p}-Nickname: ${this.name}\r\nRP-KeyType: 2\r\nRP-Key: ${this.secret.toString('hex')}\r\n`));
    this.paired = true; s.write(`HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: ${answer.length}\r\n\r\n`); setTimeout(() => s.end(answer), 20);
  }

  // ---------------------------------------------------------------- le flux

  header(tag, type, flags, body) { const b = Buffer.alloc(17 + body.length); b.writeUInt32BE(tag, 1); b[13] = type; b[14] = flags; b.writeUInt16BE(body.length + 4, 15); b.set(body, 17); return b; }
  association(m, r) { const tag = m.readUInt32BE(17), mine = crypto.randomBytes(4).readUInt32BE() || 1; return { from: r, tag, mine, next: m.readUInt32BE(29), out: mine, cookie: crypto.randomBytes(32), parts: [], early: new Map(), position: 0, wait: new Map() }; }
  rehearse(m, r, s) {
    if (m[13] === 1) { const a = this.trial = this.association(m, r), b = Buffer.alloc(16); b.writeUInt32BE(a.mine); b.writeUInt32BE(0x19000, 4); b.writeUInt16BE(100, 8); b.writeUInt16BE(100, 10); b.writeUInt32BE(a.mine, 12); s.send(this.header(a.tag, 2, 0, Buffer.concat([b, a.cookie])), r.port, r.address); return; }
    const a = this.trial; if (!a || m.readUInt32BE(1) !== a.mine) return; if (m[13] === 10) s.send(this.header(a.tag, 11, 0, Buffer.alloc(0)), r.port, r.address);
    if (m[13] === 0) { const p = decode(m.subarray(26)); if (p?.[1] === 0) { const x = encode([1, 1], [3, encode([1, 9], [2, 1], [3, true], [4, true], [5, ''])]), h = Buffer.alloc(9); h.writeUInt32BE(a.out++); s.send(this.header(a.tag, 0, 1, Buffer.concat([h, x])), r.port, r.address); this.rehearsed = true; } }
  }
  stream(m, r, s) {
    if (this.needRehearsal && !this.rehearsed) return; if (this.lose()) return; const kind = m[0] & 15, put = (b) => { if (!this.lose()) s.send(b, r.port, r.address); };
    if (kind === 0 && m[13] === 1) { if (!this.a || this.a.tag !== m.readUInt32BE(17)) { this.a = this.association(m, r); this.a.put = put; this.a.keys = null; this.applied = -1; this.axesSeen = -1; } const a = this.a, b = Buffer.alloc(16); b.writeUInt32BE(a.mine); b.writeUInt32BE(0x19000, 4); b.writeUInt16BE(100, 8); b.writeUInt16BE(100, 10); b.writeUInt32BE(a.mine, 12); put(this.header(a.tag, 2, 0, Buffer.concat([b, a.cookie]))); return; }
    const a = this.a; if (!a) return; if (kind === 0 && m.readUInt32BE(1) !== a.mine) return;
    const at = kind === 0 ? 9 : kind === 5 ? 11 : 4, mac = kind === 0 ? 5 : kind === 5 ? 7 : 8, position = m.readUInt32BE(at);
    if (a.keys && !(kind === 0 && a.before.has(m.toString('hex')))) { const c = Buffer.from(m); c.fill(0, mac, mac + 4); if (kind === 0 || kind === 5) c.fill(0, at, at + 4); if (!same(a.keys.theirs.sign(position, c), m.subarray(mac, mac + 4))) { this.badSigns++; return; } } else (a.before ??= new Set()).add(m.toString('hex'));
    if (kind === 5) { this.traffic++; this.told = [(this.told?.[0] ?? 0) + m.readUInt16BE(3), (this.told?.[1] ?? 0) + m.readUInt16BE(5)]; return; } if (kind === 1 || kind === 6) { this.play(kind, m, a.keys.theirs.apply(position + 16, m.subarray(12))); return; }
    if (kind !== 0) return; if (m[13] === 10) { if (same(m.subarray(17), a.cookie)) put(this.header(a.tag, 11, 0, Buffer.alloc(0))); return; }
    if (m[13] === 3) { const n = m.readUInt32BE(17); for (const k of a.wait.keys()) if (((k - n) | 0) <= 0) { clearInterval(a.wait.get(k)); a.wait.delete(k); } return; }
    if (m[13] !== 0) return; const n = m.readUInt32BE(17); if (((n - a.next) | 0) >= 0) a.early.set(n, [m[14], m.readUInt16BE(21), m.subarray(25)]); const ready = []; while (a.early.has(a.next)) { ready.push(a.early.get(a.next)); a.early.delete(a.next); a.next = (a.next + 1) >>> 0; }
    const ack = Buffer.alloc(12); ack.writeUInt32BE((a.next - 1) >>> 0); ack.writeUInt32BE(0x19000, 4); put(this.sealed(a, 3, 0, ack, 29));
    for (const [flags, channel, body] of ready) { a.parts.push(a.parts.length ? body : body.subarray(1)); if (!(flags & 1)) continue; const whole = Buffer.concat(a.parts); a.parts = []; this.message(a, channel, whole); }
  }
  sealed(a, type, flags, body, n) { const b = this.header(a.tag, type, flags, body); if (a.keys) { const p = a.position; a.position += n + n % 16; b.set(a.keys.mine.sign(p, b), 5); b.writeUInt32BE(p >>> 0, 9); } return b; }
  tell(a, channel, kind, data) { const h = Buffer.alloc(9), n = a.out; a.out = (a.out + 1) >>> 0; h.writeUInt32BE(n); h.writeUInt16BE(channel, 4); h[8] = kind; const b = this.sealed(a, 0, 1, Buffer.concat([h, data]), data.length); a.put(b); a.wait.set(n, setInterval(() => a.put(b), 150)); }

  message(a, channel, b) {
    const m = decode(b); if (!m) { this.log.push(['illisible']); return; } this.log.push(['flux', m[1], channel]);
    if (m[1] === 0) {
      const p = decode(m[2]), spec = Buffer.from(Buffer.from(p[3]).toString(), 'base64'), k = this.cipher.encrypt(0, new Uint8Array(spec.length)), json = Buffer.from(spec.map((x, i) => x ^ k[i])); this.big = { version: p[1], session: Buffer.from(p[2]).toString(), end: json.at(-1), spec: JSON.parse(json.subarray(0, -1).toString()) };
      const hs = Buffer.from(this.big.spec.handshakeKey, 'base64'), sign = (x) => crypto.createHmac('sha256', hs).update(x).digest(); this.big.signed = same(sign(p[5]), p[6]); const e = crypto.createECDH('secp256k1'); e.generateKeys(); const secret = Buffer.alloc(32); const x = e.computeSecret(Buffer.from(p[5])); x.copy(secret, 32 - x.length); const mine = e.getPublicKey();
      const show = this.media && new FakeMedia(this.media.source, null, (n) => { const p = Math.ceil(a.position / 16) * 16; a.position = p + Math.ceil(n / 16) * 16 + 16; return p; }, (b) => a.put(b), this.media), info = () => this.tell(a, 9, 0, encode([1, 13], [15, show ? show.describe(encode) : encode([1, encode([1, 640], [2, 360], [3, new Uint8Array(64)])], [2, new Uint8Array(14)])])); if (this.early) info();
      this.tell(a, 1, 0, encode([1, 1], [3, encode([1, p[1]], [2, 1], [3, true], [4, true], [5, p[2]], [8, mine], [9, sign(mine)])])); a.keys = { mine: new StreamCipher(3, hs, secret), theirs: new StreamCipher(2, hs, secret) }; if (!this.early) setTimeout(info, 30); this.sessions++;
      // De l'image et du son, que le téléphone doit ignorer
      if (show) { this.show?.stop(); this.show = show; show.keys = a.keys.mine; return; }
      clearInterval(this.noise); this.noise = setInterval(() => { const v = crypto.randomBytes(1200); v[0] = Math.random() < 0.8 ? 2 : 3; a.put(v); }, 20);
    } else if (m[1] === 3) this.beats++; else if (m[1] === 21) this.controller = decode(m[22]); else if (m[1] === 14) { this.infoAck = true; if (this.show && !this.show.on) this.show.start(); } else if (m[1] === 5 || m[1] === 25) { this.asked = [...(this.asked ?? []), m[1] === 5 ? [decode(m[6])[1], decode(m[6])[2]] : 'complète']; this.show?.whole(); } else if (m[1] === 8) { this.bye = Buffer.from(decode(m[10])[1]).toString(); this.stopStream(); }
  }
  stopStream() { clearInterval(this.noise); this.show?.stop(); this.show = null; for (const w of this.a?.wait.values() ?? []) clearInterval(w); this.a?.wait.clear(); }

  /** Comme la vraie : elle n'applique que les évènements qu'elle n'a pas encore vus. */
  play(kind, m, p) {
    const n = m.readUInt16BE(1), v = Buffer.from(p);
    if (kind === 6) { if (n <= this.axesSeen) return; this.axesSeen = n; this.axes = { size: v.length, lx: v.readInt16BE(17), ly: v.readInt16BE(19), rx: v.readInt16BE(21), ry: v.readInt16BE(23), head: v.subarray(0, 17).toString('hex') }; return; }
    const all = []; for (let i = 0; i < v.length;) { const size = v[i] === 0x80 ? (v[i + 1] >= 0x8c ? 2 : 3) : 5; all.push(v.subarray(i, i + size)); i += size; } if (all.length !== m[3] + 1) this.log.push(['compte', all.length, m[3]]);
    for (const e of all.slice(0, Math.max(0, n - this.applied)).reverse()) { this.presses.push(e.toString('hex')); if (e[0] === 0x80) { const c = e[1], two = c >= 0x8c, down = two ? c >= 0xa0 : e[2], id = two ? (c & 0x1f) : c; this.state[id] = down ? (two ? 1 : e[2]) : 0; } else this.touch = e[0] === 0xd0 ? { id: e[1], x: (e[2] << 4) | (e[3] >> 4), y: ((e[3] & 15) << 8) | e[4] } : null; } this.applied = Math.max(this.applied, n);
  }
  rumble(large, small) { this.tell(this.a, 1, 7, Buffer.from([0, large, small])); }
  light(player, ...c) { const b = Buffer.alloc(0x19); b[8] = player; b.set(c, 9); this.tell(this.a, 1, 9, b); }
  shut(why = 'Server shutting down') { this.tell(this.a, 1, 0, encode([1, 8], [10, encode([1, why])])); this.stopStream(); }
  async stop() { this.stopStream(); for (const u of this.udp ?? []) u.close(); for (const s of this.sockets) s.destroy(); if (this.tcp.listening) await new Promise((r) => this.tcp.close(r)); }
}

/** Prises réseau de Node, avec les mêmes gestes que celles du téléphone. */
export const nodeNet = {
  tcp(address, port) { const o = { send: (b) => s.write(b), close: () => { shut = true; s.destroy(); } }; let shut = false, why = 'fin'; const s = net.connect(port, address); const t = setTimeout(() => { why = 'attente'; s.destroy(); }, 5000); s.on('connect', () => { clearTimeout(t); o.onopen?.(); }); s.on('data', (d) => o.ondata?.(new Uint8Array(d))); s.on('error', (e) => { why = e.code === 'ECONNREFUSED' ? 'refus' : 'reseau'; }); s.on('close', () => { clearTimeout(t); if (!shut) o.onclose?.(why); }); return o; },
  udp(address, port) { const o = { send: (b) => { if (!shut) s.send(b, port, address); }, close: () => { if (!shut) { shut = true; setTimeout(() => s.close(), 50); } } }; let shut = false; const s = dgram.createSocket('udp4'); s.on('message', (m) => { const k = m[0] & 15; if (port === 9296 && (k === 2 || k === 3)) return; if (!shut) o.ondata?.(new Uint8Array(m)); }); s.on('error', () => {}); return o; },
};
