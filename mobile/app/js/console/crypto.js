// Les calculs de chiffrement dont la console a besoin. Écrits ici parce que Web Crypto est asynchrone, et que ni lui
// ni Android ne connaissent secp256k1 ou une signature GCM au compteur de 16 octets.
// SPDX-License-Identifier: AGPL-3.0-only

export const random = (n) => crypto.getRandomValues(new Uint8Array(n));
export const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
export const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
export const text = (b) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
export const base64 = (b) => btoa(text(b));
export const unbase64 = (s) => bytes(atob(s.trim()));
export const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };

// ---------------------------------------------------------------- SHA-256

const K = new Uint32Array(64), H0 = new Uint32Array(8);
{ // Parties décimales des racines carrées et cubiques des premiers nombres premiers
  const root = (v, n) => { let lo = 0n, hi = 1n << 40n; while (hi - lo > 1n) { const m = (lo + hi) >> 1n; if (m ** n <= v) lo = m; else hi = m; } return Number(lo & 0xffffffffn); };
  for (let p = 2, i = 0; i < 64; p++) { let ok = true; for (let d = 2; d * d <= p; d++) if (p % d === 0) { ok = false; break; } if (!ok) continue; if (i < 8) H0[i] = root(BigInt(p) << 64n, 2n); K[i++] = root(BigInt(p) << 96n, 3n); }
}

export function sha256(m) {
  const h = H0.slice(), w = new Uint32Array(64), b = new Uint8Array((m.length + 72) & ~63), v = new DataView(b.buffer), r = (x, n) => (x >>> n) | (x << (32 - n));
  b.set(m); b[m.length] = 0x80; v.setUint32(b.length - 8, Math.floor(m.length / 0x20000000)); v.setUint32(b.length - 4, m.length << 3);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + (r(x, 7) ^ r(x, 18) ^ (x >>> 3)) + w[i - 7] + (r(y, 17) ^ r(y, 19) ^ (y >>> 10)); }
    let [a, c, d, e, f, g, j, k] = h;
    for (let i = 0; i < 64; i++) {
      const t = (k + (r(f, 6) ^ r(f, 11) ^ r(f, 25)) + ((f & g) ^ (~f & j)) + K[i] + w[i]) >>> 0, u = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) >>> 0;
      k = j; j = g; g = f; f = (e + t) >>> 0; e = d; d = c; c = a; a = (t + u) >>> 0;
    }
    h[0] += a; h[1] += c; h[2] += d; h[3] += e; h[4] += f; h[5] += g; h[6] += j; h[7] += k;
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer); for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]); return out;
}

export function hmac(key, m) {
  const k = new Uint8Array(64); k.set(key.length > 64 ? sha256(key) : key);
  return sha256(concat(k.map((x) => x ^ 0x5c), sha256(concat(k.map((x) => x ^ 0x36), m))));
}

// ---------------------------------------------------------------- AES-128

const SBOX = new Uint8Array(256), T = new Uint32Array(256);
{
  let p = 1, q = 1;
  do { // p parcourt le corps, q est son inverse
    p ^= (p << 1) ^ (p & 0x80 ? 0x11b : 0); p &= 255; q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 0x80) q ^= 9;
    const l = (x, n) => ((x << n) | (x >> (8 - n))) & 255; SBOX[p] = q ^ l(q, 1) ^ l(q, 2) ^ l(q, 3) ^ l(q, 4) ^ 0x63;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) { const s = SBOX[i], d = (s << 1) ^ (s & 0x80 ? 0x11b : 0); T[i] = ((d << 24) | (s << 16) | (s << 8) | (d ^ s)) >>> 0; }
}

export class Aes {
  constructor(key) {
    const w = this.w = new Uint32Array(44), v = new DataView(key.buffer, key.byteOffset, 16), sub = (x) => (SBOX[x >>> 24] << 24) | (SBOX[(x >>> 16) & 255] << 16) | (SBOX[(x >>> 8) & 255] << 8) | SBOX[x & 255];
    for (let i = 0; i < 4; i++) w[i] = v.getUint32(i * 4);
    for (let i = 4, c = 1; i < 44; i++) { let t = w[i - 1]; if (i % 4 === 0) { t = sub((t << 8) | (t >>> 24)) ^ (c << 24); c = (c << 1) ^ (c & 0x80 ? 0x11b : 0); } w[i] = w[i - 4] ^ t; }
  }
  /** Chiffre un bloc de 16 octets. */
  block(b) {
    const w = this.w, v = new DataView(b.buffer, b.byteOffset, 16), r8 = (x) => (x >>> 8) | (x << 24), r16 = (x) => (x >>> 16) | (x << 16), r24 = (x) => (x >>> 24) | (x << 8);
    let s0 = v.getUint32(0) ^ w[0], s1 = v.getUint32(4) ^ w[1], s2 = v.getUint32(8) ^ w[2], s3 = v.getUint32(12) ^ w[3], k = 4;
    const mix = (a, c, d, e) => T[a >>> 24] ^ r8(T[(c >>> 16) & 255]) ^ r16(T[(d >>> 8) & 255]) ^ r24(T[e & 255]);
    for (let i = 1; i < 10; i++, k += 4) { const a = mix(s0, s1, s2, s3) ^ w[k], c = mix(s1, s2, s3, s0) ^ w[k + 1], d = mix(s2, s3, s0, s1) ^ w[k + 2], e = mix(s3, s0, s1, s2) ^ w[k + 3]; s0 = a; s1 = c; s2 = d; s3 = e; }
    const last = (a, c, d, e) => (SBOX[a >>> 24] << 24) | (SBOX[(c >>> 16) & 255] << 16) | (SBOX[(d >>> 8) & 255] << 8) | SBOX[e & 255];
    const out = new Uint8Array(16), o = new DataView(out.buffer);
    o.setUint32(0, last(s0, s1, s2, s3) ^ w[40]); o.setUint32(4, last(s1, s2, s3, s0) ^ w[41]); o.setUint32(8, last(s2, s3, s0, s1) ^ w[42]); o.setUint32(12, last(s3, s0, s1, s2) ^ w[43]);
    return out;
  }
}

/** AES-128-CFB128 : chaque bloc dépend du précédent. */
export function cfb(key, iv, data, decrypt = false) {
  const aes = new Aes(key), out = new Uint8Array(data.length); let last = iv;
  for (let o = 0; o < data.length; o += 16) {
    const k = aes.block(last), n = Math.min(16, data.length - o); for (let i = 0; i < n; i++) out[o + i] = data[o + i] ^ k[i];
    if (n === 16) last = (decrypt ? data : out).slice(o, o + 16);
  }
  return out;
}

// ---------------------------------------------------------------- Signature GCM (données lues mais non chiffrées)

/** Produit dans le corps de GCM : x multiplié par h, sur quatre mots de 32 bits. */
function times(x, h) {
  let z0 = 0, z1 = 0, z2 = 0, z3 = 0, [v0, v1, v2, v3] = h;
  for (let i = 0; i < 128; i++) {
    if ((x[i >> 5] >>> (31 - (i & 31))) & 1) { z0 ^= v0; z1 ^= v1; z2 ^= v2; z3 ^= v3; }
    const low = v3 & 1; v3 = (v3 >>> 1) | (v2 << 31); v2 = (v2 >>> 1) | (v1 << 31); v1 = (v1 >>> 1) | (v0 << 31); v0 = (v0 >>> 1) ^ (low ? 0xe1000000 : 0);
  }
  x[0] = z0; x[1] = z1; x[2] = z2; x[3] = z3;
}
const words = (b) => { const v = new DataView(b.buffer, b.byteOffset, 16); return new Uint32Array([v.getUint32(0), v.getUint32(4), v.getUint32(8), v.getUint32(12)]); };

/** Les quatre premiers octets de la signature AES-128-GCM de « data », avec un compteur de départ de 16 octets. */
export function gmac(aes, iv, data) {
  const h = words(aes.block(new Uint8Array(16))), hash = (b, bits) => {
    const x = new Uint32Array(4), pad = new Uint8Array((b.length + 15) & ~15); pad.set(b);
    for (let o = 0; o < pad.length; o += 16) { const w = words(pad.subarray(o, o + 16)); for (let i = 0; i < 4; i++) x[i] ^= w[i]; times(x, h); }
    x[bits] ^= b.length * 8; times(x, h); return x;
  };
  const start = hash(iv, 3), j = new Uint8Array(16), jv = new DataView(j.buffer); for (let i = 0; i < 4; i++) jv.setUint32(i * 4, start[i]);
  const s = hash(data, 1), k = aes.block(j), out = new Uint8Array(4); for (let i = 0; i < 4; i++) out[i] = (s[0] >>> (24 - i * 8)) ^ k[i]; return out;
}

// ---------------------------------------------------------------- Échange de clés sur la courbe secp256k1

const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const mod = (x) => { const r = x % P; return r < 0n ? r + P : r; };
const inverse = (a) => { let [r, s, x, y] = [mod(a), P, 1n, 0n]; while (r > 1n) { const q = s / r; [r, s] = [s - q * r, r]; [x, y] = [y - q * x, x]; } return mod(x); };
const number = (b) => BigInt('0x' + hex(b)), to32 = (n) => unhex(n.toString(16).padStart(64, '0'));

function twice([x, y, z]) { if (!z) return [0n, 1n, 0n]; const a = mod(x * x), b = mod(y * y), c = mod(b * b), d = mod(2n * (mod((x + b) ** 2n) - a - c)), e = 3n * a, f = mod(e * e), nx = mod(f - 2n * d); return [nx, mod(e * (d - nx) - 8n * c), mod(2n * y * z)]; }
/** Ajoute un point ordinaire (x2, y2) à un point projeté. */
function plus([x, y, z], [x2, y2]) {
  if (!z) return [x2, y2, 1n]; const zz = mod(z * z), u = mod(x2 * zz), s = mod(y2 * zz * z), h = mod(u - x), r = mod(s - y);
  if (!h) return r ? [0n, 1n, 0n] : twice([x, y, z]); const hh = mod(h * h), hhh = mod(h * hh), v = mod(x * hh), nx = mod(r * r - hhh - 2n * v); return [nx, mod(r * (v - nx) - y * hhh), mod(z * h)];
}
function multiply(k, point) { let q = [0n, 1n, 0n]; for (const bit of k.toString(2)) { q = twice(q); if (bit === '1') q = plus(q, point); } const i = inverse(q[2]), ii = mod(i * i); return [mod(q[0] * ii), mod(q[1] * ii * i)]; }

export class KeyPair {
  constructor(secret = null) { let d = secret ? number(secret) : 0n; while (d < 1n || d >= N) d = number(random(32)); this.d = d; const [x, y] = multiply(d, G); this.publicKey = concat([4], to32(x), to32(y)); }
  /** Le secret commun, ou une erreur si la clé reçue n'est pas un point de la courbe. */
  shared(key) {
    if (key.length !== 65 || key[0] !== 4) throw new Error('clé publique illisible'); const x = number(key.subarray(1, 33)), y = number(key.subarray(33));
    if (x >= P || y >= P || mod(y * y - x * x * x - 7n)) throw new Error('clé publique hors de la courbe'); return to32(multiply(this.d, [x, y])[0]);
  }
}
