// Déchiffre et vérifie l'image et le son. Même chiffrement que les commandes (console/ciphers.js), écrit pour aller vite :
// à 15 Mbit/s, il passe ici environ 1 700 paquets par seconde.
// Porté en JavaScript depuis chiaki-ng (lib/src/gkcrypt.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { StreamCipher } from '../console/ciphers.js';
import { Aes } from '../console/crypto.js';

// Les quatre tables d'AES et sa table de substitution, retrouvées par le calcul
const S = new Uint8Array(256), T0 = new Uint32Array(256), T1 = new Uint32Array(256), T2 = new Uint32Array(256), T3 = new Uint32Array(256);
{
  let p = 1, q = 1; const turn = (x, n) => ((x << n) | (x >> (8 - n))) & 255;
  do { p ^= ((p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 255; q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 0x80) q ^= 0x09; S[p] = q ^ turn(q, 1) ^ turn(q, 2) ^ turn(q, 3) ^ turn(q, 4) ^ 0x63; } while (p !== 1); S[0] = 0x63;
  for (let i = 0; i < 256; i++) { const s = S[i], d = ((s << 1) ^ (s & 0x80 ? 0x11b : 0)) & 255, t = ((d << 24) | (s << 16) | (s << 8) | (d ^ s)) >>> 0; T0[i] = t; T1[i] = (t >>> 8) | (t << 24); T2[i] = (t >>> 16) | (t << 16); T3[i] = (t >>> 24) | (t << 8); }
}
const swap = (x) => ((x << 24) | ((x & 0xff00) << 8) | ((x >>> 8) & 0xff00) | (x >>> 24)) >>> 0;

// Ce que devient un octet sorti par la droite dans le corps de GCM
const R = new Uint32Array(256); for (let i = 0; i < 256; i++) { let v = i; for (let k = 0; k < 8; k++) v = v & 1 ? (v >>> 1) ^ 0xe1000000 : v >>> 1; R[i] = v >>> 0; }

/** Signature GCM sur quatre octets, avec une table de 256 entrées par clé. */
class Signer {
  constructor(key) {
    this.aes = new Aes(key); const h = new DataView(this.aes.block(new Uint8Array(16)).buffer), m = this.m = new Uint32Array(1024); let a = h.getUint32(0), b = h.getUint32(4), c = h.getUint32(8), d = h.getUint32(12);
    for (let i = 128; i; i >>= 1) { m.set([a, b, c, d], i * 4); const low = d & 1; d = (d >>> 1) | (c << 31); c = (c >>> 1) | (b << 31); b = (b >>> 1) | (a << 31); a = (a >>> 1) ^ (low ? 0xe1000000 : 0); }
    for (let i = 2; i < 256; i <<= 1) for (let j = 1; j < i; j++) for (let k = 0; k < 4; k++) m[(i + j) * 4 + k] = m[i * 4 + k] ^ m[j * 4 + k];
  }
  /** x = (x + 16 octets de « b ») · h, pour chaque bloc, puis la longueur. */
  hash(b, n, last, hole) {
    const m = this.m; let x0 = 0, x1 = 0, x2 = 0, x3 = 0; const w = this.word = this.word ?? new Uint8Array(16);
    const step = (q, o) => {
      x0 ^= (q[o] << 24) | (q[o + 1] << 16) | (q[o + 2] << 8) | q[o + 3]; x1 ^= (q[o + 4] << 24) | (q[o + 5] << 16) | (q[o + 6] << 8) | q[o + 7]; x2 ^= (q[o + 8] << 24) | (q[o + 9] << 16) | (q[o + 10] << 8) | q[o + 11]; x3 ^= (q[o + 12] << 24) | (q[o + 13] << 16) | (q[o + 14] << 8) | q[o + 15]; turn();
    };
    const turn = () => {
      let z0 = 0, z1 = 0, z2 = 0, z3 = 0;
      for (let i = 15; i >= 0; i--) { const x = i > 11 ? x3 : i > 7 ? x2 : i > 3 ? x1 : x0, e = ((x >>> ((3 - (i & 3)) << 3)) & 255) << 2; if (i < 15) { const r = R[z3 & 255]; z3 = (z3 >>> 8) | (z2 << 24); z2 = (z2 >>> 8) | (z1 << 24); z1 = (z1 >>> 8) | (z0 << 24); z0 = (z0 >>> 8) ^ r; } z0 ^= m[e]; z1 ^= m[e + 1]; z2 ^= m[e + 2]; z3 ^= m[e + 3]; }
      x0 = z0; x1 = z1; x2 = z2; x3 = z3;
    };
    const full = n & ~15; for (let o = 0; o < full; o += 16) { if (o <= hole && hole < o + 16) { w.set(b.subarray(o, o + 16)); w.fill(0, hole - o, hole - o + 4); step(w, 0); } else step(b, o); }
    if (n > full) { w.fill(0); w.set(b.subarray(full, n)); if (hole >= full) w.fill(0, hole - full, hole - full + 4); step(w, 0); }
    if (last === 3) x3 ^= n * 8; else x1 ^= n * 8; turn(); return [x0, x1, x2, x3];
  }
  sign(iv, b, hole) { const j = new Uint8Array(16), v = new DataView(j.buffer); this.hash(iv, 16, 3, -99).forEach((x, i) => v.setUint32(i * 4, x)); const s = this.hash(b, b.length, 1, hole)[0]; return (new DataView(this.aes.block(j).buffer).getUint32(0) ^ s) >>> 0; }
}

const REFRESH = 45000;
export class MediaCipher extends StreamCipher {
  constructor(handshake, secret) { super(3, handshake, secret); this.seen = 0; this.signers = new Map(); const v = new DataView(this.iv.buffer, this.iv.byteOffset, 16); this.start = [0, 4, 8, 12].map((i) => v.getUint32(i, true)); }

  /** La console n'envoie que les 32 bits bas de la position ; on retrouve le reste. */
  place(low) { const turn = 2 ** 32; let p = Math.floor(this.seen / turn) * turn + low; if (p - this.seen > turn / 2 && p >= turn) p -= turn; else if (this.seen - p > turn / 2) p += turn; return p; }

  /** L'état du masque au bloc « n », en quatre mots petit-boutistes. */
  counter(n) { const c = this.now ??= new Uint32Array(4); let carry = n; for (let i = 0; i < 4; i++) { const v = this.start[i] + (carry % 2 ** 32); c[i] = v % 2 ** 32; carry = Math.floor(carry / 2 ** 32) + (v >= 2 ** 32 ? 1 : 0); } return c; }

  /** Vrai si le paquet vient bien de la console. « hole » : place de la signature dans le paquet. */
  genuine(position, b, hole) {
    const i = Math.floor(Math.max(0, position - 1) / REFRESH); let s = this.signers.get(i); if (!s) { s = new Signer(i ? this.signKey(i, this.first) : this.first); this.signers.set(i, s); if (this.signers.size > 4) this.signers.delete(this.signers.keys().next().value); }
    const c = this.counter(Math.floor(position / 16)), iv = this.ivNow ??= new Uint8Array(16); for (let k = 0; k < 16; k++) iv[k] = c[k >> 2] >>> ((k & 3) * 8);
    if (s.sign(iv, b, hole) !== (((b[hole] << 24) | (b[hole + 1] << 16) | (b[hole + 2] << 8) | b[hole + 3]) >>> 0)) return false; if (position > this.seen) this.seen = position; return true;
  }

  /** Déchiffre sur place. La position est toujours un multiple de 16 ici ; sinon, le calcul lent s'en charge. */
  open(position, b) {
    if (position % 16) { b.set(this.apply(position, b)); return b; }
    const w = this.aes.w, c = this.counter(position / 16), n = b.length; let c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3];
    for (let o = 0; o < n; o += 16) {
      let s0 = swap(c0) ^ w[0], s1 = swap(c1) ^ w[1], s2 = swap(c2) ^ w[2], s3 = swap(c3) ^ w[3];
      for (let k = 4; k < 40; k += 4) { const a = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ w[k], d = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ w[k + 1], e = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ w[k + 2], f = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ w[k + 3]; s0 = a; s1 = d; s2 = e; s3 = f; }
      const r0 = ((S[s0 >>> 24] << 24) | (S[(s1 >>> 16) & 255] << 16) | (S[(s2 >>> 8) & 255] << 8) | S[s3 & 255]) ^ w[40], r1 = ((S[s1 >>> 24] << 24) | (S[(s2 >>> 16) & 255] << 16) | (S[(s3 >>> 8) & 255] << 8) | S[s0 & 255]) ^ w[41], r2 = ((S[s2 >>> 24] << 24) | (S[(s3 >>> 16) & 255] << 16) | (S[(s0 >>> 8) & 255] << 8) | S[s1 & 255]) ^ w[42], r3 = ((S[s3 >>> 24] << 24) | (S[(s0 >>> 16) & 255] << 16) | (S[(s1 >>> 8) & 255] << 8) | S[s2 & 255]) ^ w[43];
      if (n - o >= 16) { b[o] ^= r0 >>> 24; b[o + 1] ^= r0 >>> 16; b[o + 2] ^= r0 >>> 8; b[o + 3] ^= r0; b[o + 4] ^= r1 >>> 24; b[o + 5] ^= r1 >>> 16; b[o + 6] ^= r1 >>> 8; b[o + 7] ^= r1; b[o + 8] ^= r2 >>> 24; b[o + 9] ^= r2 >>> 16; b[o + 10] ^= r2 >>> 8; b[o + 11] ^= r2; b[o + 12] ^= r3 >>> 24; b[o + 13] ^= r3 >>> 16; b[o + 14] ^= r3 >>> 8; b[o + 15] ^= r3; }
      else { const r = [r0, r1, r2, r3]; for (let i = 0; i < n - o; i++) b[o + i] ^= r[i >> 2] >>> (24 - (i & 3) * 8); }
      c0 = (c0 + 1) >>> 0; if (!c0) { c1 = (c1 + 1) >>> 0; if (!c1) { c2 = (c2 + 1) >>> 0; if (!c2) c3 = (c3 + 1) >>> 0; } }
    }
    return b;
  }
}
