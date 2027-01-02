// Le flux entre le téléphone et la console, par-dessus UDP : il porte la poignée de main, puis les commandes.
// La console y envoie aussi l'image et le son du jeu : G PLAY les jette, G PLAY PRO les confie à media/screen.js.
// Porté en JavaScript depuis chiaki-ng (lib/src/takion.c et streamconnection.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { base64, bytes, concat, hmac, KeyPair, random, same, text } from './crypto.js';
import { StreamCipher, TARGET } from './ciphers.js';
import { ConsoleError } from './http.js';
import { decode, encode } from './protobuf.js';

const CHUNK = { DATA: 0, INIT: 1, INIT_ACK: 2, DATA_ACK: 3, COOKIE: 10, COOKIE_ACK: 11 }, WINDOW = 0x19000, MTU = 1454;
export const TYPE = { BIG: 0, BANG: 1, HEARTBEAT: 3, DISCONNECT: 8, STREAMINFO: 13, STREAMINFOACK: 14, CONTROLLER: 21 };
const RESEND = 200, TRIES = 25, now = () => performance.now(), after = (a, b) => ((a - b) | 0) > 0;

export class Stream {
  /** @param on { data(genre, octets), closed(raison), log(texte) } */
  constructor(net, address, port, on) { Object.assign(this, { net, address, port, on }); this.tag = new DataView(random(4).buffer).getUint32(0) || 1; this.sequence = this.tag; this.remote = 0; this.next = 0; this.early = new Map(); this.waiting = new Map(); this.position = 0; this.seen = 0; this.local = this.other = null; this.heard = 0; this.rtt = 0; this.bad = 0; }

  /** Première poignée de main : les deux côtés échangent leurs numéros. */
  open(wait = 6000) {
    return new Promise((ok, no) => {
      this.socket = this.net.udp(this.address, this.port, true); let cookie = null, last = -9999; const start = now();
      const step = () => { if (now() - start > wait) { this.close(); no(new ConsoleError('attente', 'flux ' + this.port)); return; } if (now() - last < 700) return; last = now(); this.socket.send(cookie ? this.packet(CHUNK.COOKIE, 0, cookie, 0) : this.packet(CHUNK.INIT, 0, this.numbers(), 0)); };
      this.timer = setInterval(step, 50); step();
      this.socket.ondata = (b) => {
        const m = this.message(b); if (!m) return; this.heard = now();
        if (m.type === CHUNK.INIT_ACK && !cookie && m.body.length >= 0x30) { this.remote = this.next = new DataView(m.body.buffer, m.body.byteOffset).getUint32(0); cookie = m.body.slice(0x10, 0x30); last = -9999; step(); }
        else if (m.type === CHUNK.COOKIE_ACK && cookie) { clearInterval(this.timer); this.socket.ondata = (x) => this.receive(x); this.timer = setInterval(() => this.repeat(), 50); ok(); }
        else if (m.type === CHUNK.DATA && cookie) this.receive(b);   // l'accusé s'est perdu, mais la console parle déjà
      };
    });
  }
  numbers() { const b = new Uint8Array(16), v = new DataView(b.buffer); v.setUint32(0, this.tag); v.setUint32(4, WINDOW); v.setUint16(8, 0x64); v.setUint16(10, 0x64); v.setUint32(12, this.sequence); return b; }

  /** Réserve une place dans le masque. L'arrondi est celui de la console. */
  advance(n) { if (!this.local) return 0; const at = this.position; this.position += n + n % 16; return at; }
  packet(type, flags, body, position) {
    const b = new Uint8Array(17 + body.length), v = new DataView(b.buffer); v.setUint32(1, this.remote); b[13] = type; b[14] = flags; v.setUint16(15, body.length + 4); b.set(body, 17);
    if (this.local) { b.set(this.local.sign(position, b), 5); v.setUint32(9, position >>> 0); } return b;
  }
  message(b) { if (b.length < 17 || b[0] & 15) return null; const v = new DataView(b.buffer, b.byteOffset, b.length); return v.getUint32(1) === this.tag && v.getUint16(15) + 13 === b.length ? { type: b[13], flags: b[14], body: b.subarray(17) } : null; }

  /** Un message sûr : renvoyé jusqu'à l'accusé de réception. */
  send(channel, data, flags = 1, first = true) {
    const extra = first ? 9 : 8, body = new Uint8Array(extra + data.length), v = new DataView(body.buffer), n = this.sequence; this.sequence = (this.sequence + 1) >>> 0; v.setUint32(0, n); v.setUint16(4, channel); body.set(data, extra);
    const b = this.packet(CHUNK.DATA, flags, body, this.advance(data.length)); this.waiting.set(n, { b, at: now(), tries: 0 }); this.socket.send(b);
  }
  /** Un long message part en morceaux. */
  long(channel, data) { const max = MTU - 50; let i = 0; while (i < data.length || !i) { const room = max - (i ? 25 : 26), part = data.subarray(i, i + room), last = i + part.length >= data.length; this.send(channel, part, last ? 1 : 0, !i); i += part.length; if (last) break; } }

  repeat() { const t = now(); for (const [n, w] of this.waiting) if (t - w.at > RESEND) { if (++w.tries > TRIES) { this.waiting.delete(n); continue; } w.at = t; this.socket.send(w.b); } }

  genuine(b) {
    if (!this.other) return true; const v = new DataView(b.buffer, b.byteOffset, b.length), low = v.getUint32(9), turn = 2 ** 32; let p = Math.floor(this.seen / turn) * turn + low; if (p - this.seen > turn / 2 && p >= turn) p -= turn; else if (this.seen - p > turn / 2) p += turn;
    const c = b.slice(); c.fill(0, 5, 13); if (!same(this.other.sign(p, c), b.subarray(5, 9))) return false; this.seen = p; return true;
  }
  receive(b) {
    const m = this.message(b); if (!m) return; if (!this.genuine(b)) { if (++this.bad < 4) this.on.log('paquet mal signé écarté'); return; } this.heard = now(); const v = new DataView(m.body.buffer, m.body.byteOffset, m.body.length);
    if (m.type === CHUNK.DATA_ACK && m.body.length >= 4) { const n = v.getUint32(0); for (const [k, w] of this.waiting) if (!after(k, n)) { this.waiting.delete(k); if (!w.tries) { const d = now() - w.at; this.rtt = this.rtt ? this.rtt * 0.7 + d * 0.3 : d; this.on.beat?.(d); } } return; }
    if (m.type !== CHUNK.DATA || m.body.length < 9) return;
    const n = v.getUint32(0); if (!after(this.next, n) && ((n - this.next) | 0) < 16) this.early.set(n, m.body.slice());
    const ready = []; while (this.early.has(this.next)) { ready.push(this.early.get(this.next)); this.early.delete(this.next); this.next = (this.next + 1) >>> 0; }
    // Lire d'abord : le message qui apporte la clé doit déjà être suivi d'un accusé signé
    for (const x of ready) this.on.data(x[8], x.subarray(9));
    // L'accusé part aussi pour un message déjà lu : c'est que le précédent s'est perdu
    if (this.timer && (ready.length || after(this.next, n))) { const a = new Uint8Array(12), av = new DataView(a.buffer); av.setUint32(0, (this.next - 1) >>> 0); av.setUint32(4, WINDOW); this.socket.send(this.packet(CHUNK.DATA_ACK, 0, a, this.advance(29))); }
  }

  secure(handshake, secret) { this.local = new StreamCipher(2, handshake, secret); this.other = new StreamCipher(3, handshake, secret); }

  /** Commandes : genre 6 pour les axes, 1 pour les boutons. Rien n'est renvoyé ici, le suivant corrige. */
  feedback(type, number, count, payload) {
    if (!this.local) return; const b = new Uint8Array(12 + payload.length), v = new DataView(b.buffer), at = this.advance(payload.length + 16); b[0] = type; v.setUint16(1, number & 0xffff); b[3] = count; b.set(this.local.apply(at + 16, payload), 12); v.setUint32(4, at >>> 0); b.set(this.local.sign(at, b), 8); this.socket.send(b);
  }
  /** Dit à la console que la route est bonne : sans ces nouvelles, elle croit le lecteur perdu. */
  traffic(received = 0, lost = 0) { if (!this.local) return; const b = new Uint8Array(15), at = this.advance(15), v = new DataView(b.buffer); b[0] = 5; v.setUint16(3, Math.min(received, 65535)); v.setUint16(5, Math.min(lost, 65535)); b.set(this.local.sign(at, b), 7); v.setUint32(11, at >>> 0); this.socket.send(b); }
  close() { clearInterval(this.timer); this.timer = 0; this.socket?.close(); }
}

/** La plus petite image possible : pour une manette seule, qui ne l'affiche pas. */
const SMALL = { width: 640, height: 360, fps: 30, rate: 2000, kind: 'h264' };
/** Ce que l'on demande à la console. */
export const launch = (ps5, handshake, view = SMALL) => `{"sessionId":"sessionId4321","streamResolutions":[{"resolution":{"width":${view.width},"height":${view.height}},"maxFps":${view.fps},"score":10}],"network":{"bwKbpsSent":${view.rate},"bwLoss":0.001000,"mtu":${MTU},"rtt":1,"ports":[53,2053]},"slotId":1,"appSpecification":{"minFps":30,"minBandwidth":0,"extTitleId":"ps3","version":1,"timeLimit":1,"startTimeout":100,"afkTimeout":100,"afkTimeoutDisconnect":100},"konan":{"ps3AccessToken":"accessToken","ps3RefreshToken":"refreshToken"},"requestGameSpecification":{"model":"bravia_tv","platform":"android","audioChannels":"5.1","language":"sp","acceptButton":"X","connectedControllers":["xinput","ds3","ds4"],"yuvCoefficient":"bt601","videoEncoderProfile":"hw4.1","audioEncoderProfile":"audio1"${ps5 ? ',"adaptiveStreamMode": "resize"' : ''}},"userProfile":{"onlineId":"psnId","npId":"npId","region":"US","languagesUsed":["en","jp"]},${ps5 ? `"videoCodec":"${view.kind === 'h265' ? 'hevc' : 'avc'}","dynamicRange":"SDR",` : ''}"handshakeKey":"${base64(handshake)}"}`;

/** Une séance d'essai du réseau, que l'application officielle fait avant la vraie. Son échec n'empêche rien. */
async function rehearse(net, address, log) {
  let heard; const got = new Promise((ok) => { heard = ok; }), s = new Stream(net, address, 9297, { log, data: (t, b) => { if (!t && decode(b)?.[1] === TYPE.BANG) heard(true); } });
  try { await s.open(3000); s.send(1, encode([1, TYPE.BIG], [2, encode([1, 9], [2, ''], [3, ''], [4, ''])])); setTimeout(() => heard(false), 2000); log('essai du réseau : ' + (await got ? 'réponse reçue' : 'sans réponse')); s.send(1, encode([1, TYPE.DISCONNECT], [10, encode([1, 'Client Disconnecting'])])); } catch { log('essai du réseau : port fermé'); } finally { s.close(); }
}

/** Ouvre le flux et branche la manette. @param session rendue par session.js ; @param on.view image voulue, on.secured(clé, secret) et on.described(octets) pour la lire */
export async function openStream(net, address, session, on) {
  const { ps5 } = TARGET[session.target], make = () => new Stream(net, address, 9296, { log: on.log, beat: on.beat, data: (t, b) => data(t, b) });
  let s = make(), pass, stop, stage = 'bang', early = null, on2 = false; const handshake = random(16), pair = new KeyPair();
  const step = (what, f) => new Promise((ok, no) => { const t = setTimeout(() => no(new ConsoleError('attente', what)), 7000); pass = () => { clearTimeout(t); ok(); }; stop = (e) => { clearTimeout(t); no(e); }; f?.(); });
  const info = (m) => { if (m?.[15]) on.described?.(m[15]); s.send(9, encode([1, TYPE.STREAMINFOACK])); s.send(1, encode([1, TYPE.CONTROLLER], [22, encode([2, true], [3, 2])])); stage = 'jeu'; pass(); };
  const data = (kind, b) => {
    if (kind) { if (on2) on.data(kind, b); return; } const m = decode(b); if (!m) return;
    if (m[1] === TYPE.DISCONNECT) { const why = text(decode(m[10] ?? new Uint8Array(0))?.[1] ?? []); on.log('la console a fermé le flux : ' + why); if (on2) on.closed(why); else stop?.(new ConsoleError('ferme', why)); return; }
    if (stage === 'bang' && m[1] === TYPE.STREAMINFO) { early = m; return; }
    if (stage === 'bang' && m[1] === TYPE.BANG) {
      const p = decode(m[3] ?? new Uint8Array(0)) ?? {}; if (!p[4] || !p[3]) { stop(new ConsoleError('version', 'flux')); return; }
      if (!p[8] || !p[9] || !same(hmac(handshake, p[8]), p[9])) { stop(new ConsoleError('inconnue', 'clé de la console')); return; }
      try { const secret = pair.shared(p[8]); s.secure(handshake, secret); on.secured?.(handshake, secret); } catch (e) { stop(new ConsoleError('inconnue', e.message)); return; } stage = 'info'; pass();
    } else if (stage === 'info' && m[1] === TYPE.STREAMINFO) info(m);
  };
  try {
    try { await s.open(4000); } catch { await rehearse(net, address, on.log); s = make(); await s.open(6000); }
    on.log('flux ouvert'); const j = bytes(launch(ps5, handshake, on.view) + '\0'), k = session.cipher.encrypt(0, new Uint8Array(j.length)), spec = base64(j.map((x, i) => x ^ k[i]));
    const big = encode([1, TYPE.BIG], [2, encode([1, ps5 ? 12 : 9], [2, session.name], [3, spec], [4, new Uint8Array(4)], [5, pair.publicKey], [6, hmac(handshake, pair.publicKey)])]);
    await step('présentation', () => s.long(1, big)); on.log('chiffrement en place'); // Les deux réponses arrivent parfois ensemble : la seconde est alors déjà traitée
    await step('description', () => { if (stage === 'jeu') pass(); else if (early) info(early); }); on.log('manette branchée'); on2 = true; return s;
  } catch (e) { try { s.send(1, encode([1, TYPE.DISCONNECT], [10, encode([1, 'Client Disconnecting'])])); } catch { /* jamais ouvert */ } s.close(); throw e; }
}
export const farewell = (s) => { for (let i = 0; i < 2; i++) s.send(1, encode([1, TYPE.DISCONNECT], [10, encode([1, 'Client Disconnecting'])])); };
export const heartbeat = (s) => s.send(1, encode([1, TYPE.HEARTBEAT]));
