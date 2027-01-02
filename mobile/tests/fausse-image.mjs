// L'image et le son de la console d'essai : SIMULÉS. Ils partent découpés, chiffrés et signés comme ceux d'une vraie console.
// Les calculs viennent de Node et non de l'application : une erreur commune aux deux côtés se verrait.
// SPDX-License-Identifier: AGPL-3.0-only
import crypto from 'node:crypto'; import fs from 'node:fs'; import { spare } from '../app/js/media/repair.js';
const add = (iv, n) => { const o = Buffer.from(iv); let v = BigInt(n); for (let i = 0; i < 16 && v; i++) { const r = BigInt(o[i]) + (v & 255n); o[i] = Number(r & 255n); v = (v >> 8n) + (r >> 8n); } return o; };

export function load(file) { const b = fs.readFileSync(file), n = b.readUInt32BE(0), h = JSON.parse(b.subarray(4, 4 + n)); let at = 4 + n; const take = (l) => b.subarray(at, at += l); return { ...h, header: Buffer.from(h.header, 'base64'), frames: h.frames.map(([l, key]) => ({ key: !!key, data: take(l) })), sound: h.sound.map(take) }; }

export class FakeMedia {
  /** @param keys StreamCipher de la console (clé et compteur de départ) ; @param place() réserve une position ; @param put(octets) envoie */
  constructor(source, keys, place, put, { loss = 0, burst = 0, jitter = 0, fps = source.fps, extra = 0.15 } = {}) { Object.assign(this, { source, keys, place, put, loss, burst, jitter, fps, extra }); this.packet = 0; this.sound = 0; this.soundPacket = 0; this.frame = 1; this.at = 0; this.sentAt = new Map(); this.lost = 0; this.sent = 0; this.bytes = 0; this.ecb = null; this.signers = new Map(); }

  mask(position, b) { this.ecb ??= (() => { const c = crypto.createCipheriv('aes-128-ecb', this.keys.base, null); c.setAutoPadding(false); return c; })(); const n = Math.ceil(b.length / 16), first = position / 16, blocks = Buffer.concat(Array.from({ length: n }, (_, i) => add(this.keys.iv, first + i))), k = this.ecb.update(blocks), o = Buffer.alloc(b.length); for (let i = 0; i < b.length; i++) o[i] = b[i] ^ k[i]; return o; }
  signer(i) { let k = this.signers.get(i); if (!k) { k = i ? this.keys.signKey(i, this.keys.first) : this.keys.first; this.signers.set(i, k); } return k; }
  seal(b, head) {
    const at = this.place(b.length - head), body = this.mask(at + 16, b.subarray(head)); body.copy(b, head); b.writeUInt32BE(at % 2 ** 32, 14); b.fill(0, 10, 14);
    const c = crypto.createCipheriv('aes-128-gcm', this.signer(Math.floor(Math.max(0, at - 1) / 45000)), add(this.keys.iv, Math.floor(at / 16))); c.setAAD(b); c.final(); c.getAuthTag().copy(b, 10, 0, 4); this.sent++; this.bytes += b.length;
    if (this.hole > 0) { this.hole--; this.lost++; return; } if (Math.random() < this.loss) { this.lost++; this.hole = this.burst; return; } this.put(b);
  }

  picture({ key, data }) {
    const room = 1390, k = Math.ceil(data.length / room), m = Math.max(1, Math.ceil(k * this.extra)), units = Array.from({ length: k }, (_, i) => data.subarray(i * room, (i + 1) * room)), size = Math.min(room, Math.max(...units.map((u) => u.length))) + 2;
    const full = units.map((u) => { const x = Buffer.alloc(size); x.writeUInt16BE(size - u.length - 2); u.copy(x, 2); return x; }), all = [...units.map((u, i) => full[i].subarray(0, u.length + 2)), ...spare(full, m).map((x) => Buffer.from(x))], nalu = !key, head = nalu ? 24 : 21;
    all.forEach((u, i) => { const b = Buffer.alloc(head + u.length); b[0] = nalu ? 0x12 : 2; b.writeUInt16BE(this.packet++ & 0xffff, 1); b.writeUInt16BE(this.frame & 0xffff, 3); b.writeUInt32BE(((i << 21) | ((k + m - 1) << 10) | m) >>> 0, 5); b[9] = 3; u.copy(b, head); this.seal(b, head); });
    this.sentAt.set(this.frame & 0xffff, [performance.now(), this.at]); if (this.sentAt.size > 600) this.sentAt.delete(this.sentAt.keys().next().value); this.frame++;
  }
  noise() {
    const s = this.source.sound, n = this.sound++, units = [s[n % s.length], ...[2, 1].map((d) => s[(n - d + s.length) % s.length])], size = units[0].length, b = Buffer.alloc(20 + size * 3); b[0] = 3; b.writeUInt16BE(this.soundPacket++ & 0xffff, 1); b.writeUInt16BE((n + 1) & 0xffff, 3); b.writeUInt32BE(((2 << 16) | (size << 8) | (2 << 4) | 1) >>> 0, 5); b[9] = 5; b[19] = 0; Buffer.concat(units).copy(b, 20); this.seal(b, 20);
  }

  /** Image et son partent à l'heure juste, calés l'un sur l'autre. */
  start() {
    const t0 = performance.now(); let images = 0, sounds = 0; this.on = true; this.begun = t0; const { frames } = this.source;
    const step = () => {
      if (!this.on) return; const t = performance.now() - t0;
      // L'image et le son gardent la même origine, même après un retour à l'image complète
      while (images * 1000 / this.fps <= t - (this.jitter ? Math.random() * this.jitter : 0)) { if (this.wanted) { this.wanted = false; this.at = 0; this.restarts = (this.restarts ?? 0) + 1; } this.picture(frames[this.at]); this.at = (this.at + 1) % frames.length; images++; if (t - images * 1000 / this.fps > 500) break; }
      while (sounds * 10 <= t) { this.noise(); sounds++; } setTimeout(step, 1);
    }; step();
  }
  /** La console reprend avec une image complète quand on lui signale une perte. */
  whole() { this.wanted = true; }
  stop() { this.on = false; }
  describe(encode) { const a = Buffer.alloc(14); a[0] = 2; a[1] = 16; a.writeUInt32BE(48000, 2); a.writeUInt32BE(480, 6); const s = this.source; return encode([1, encode([1, s.width], [2, s.height], [3, s.header])], [2, a]); }
}
