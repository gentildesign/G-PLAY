// Le strict nécessaire de Protocol Buffers pour les messages du flux.
// SPDX-License-Identifier: AGPL-3.0-only
import { bytes, concat } from './crypto.js';
const varint = (n) => { const out = []; do { out.push((n & 127) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Uint8Array.from(out); };

/** fields : [numéro, valeur]… Un nombre ou un booléen s'écrit tel quel ; du texte ou des octets, avec leur longueur. */
export const encode = (...fields) => concat(...fields.flatMap(([n, v]) => (typeof v === 'number' || typeof v === 'boolean' ? [varint(n * 8), varint(Number(v))] : ((b) => [varint(n * 8 + 2), varint(b.length), b])(typeof v === 'string' ? bytes(v) : v))));

/** Rend { numéro: valeur } ; la première valeur gagne. Null si le message est abîmé. */
export function decode(b) {
  const out = {}; let i = 0; const read = () => { let n = 0, m = 1; for (;;) { if (i >= b.length || m > 2 ** 63) throw new RangeError(); const x = b[i++]; n += (x & 127) * m; m *= 128; if (x < 128) return n; } };
  try { while (i < b.length) { const t = read(), n = Math.floor(t / 8); let v; switch (t & 7) { case 0: v = read(); break; case 1: v = b.slice(i, i += 8); break; case 2: { const l = read(); if (i + l > b.length) return null; v = b.slice(i, i += l); break; } case 5: v = b.slice(i, i += 4); break; default: return null; } out[n] ??= v; } } catch { return null; } return out;
}
