// Recalcule les morceaux d'image perdus en route, grâce aux morceaux de secours que la console envoie avec chaque image.
// Même code correcteur que jerasure (Cauchy, mots de 8 bits), utilisé par chiaki-ng (lib/src/fec.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
const EXP = new Uint8Array(512), LOG = new Uint8Array(256); { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 0x80 ? 0x11d : 0); } }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0), inverse = (a) => EXP[255 - LOG[a]];
/** Poids du morceau source « j » dans le morceau de secours « i », quand il y en a « m ». */
const weight = (i, j, m) => inverse(i ^ (m + j));
const addTimes = (out, o, from, f, n, k) => { if (!k) return; if (k === 1) { for (let i = 0; i < n; i++) out[o + i] ^= from[f + i]; return; } const l = LOG[k]; for (let i = 0; i < n; i++) { const v = from[f + i]; if (v) out[o + i] ^= EXP[l + LOG[v]]; } };

/**
 * Répare sur place. @param b les morceaux bout à bout, chacun sur « stride » octets ; @param k morceaux sources ; @param m morceaux de secours ;
 * @param have(i) dit si le morceau est arrivé. @returns faux s'il en manque trop.
 */
export function repair(b, size, stride, k, m, have) {
  const lost = [], rows = []; for (let j = 0; j < k; j++) if (!have(j)) lost.push(j); if (!lost.length) return true; if (k + m > 256) return false;
  for (let i = 0; i < m && rows.length < lost.length; i++) if (have(k + i)) rows.push(i); const n = lost.length; if (rows.length < n) return false;
  // Ce que les morceaux perdus doivent valoir dans chaque morceau de secours
  const sums = rows.map((i) => { const s = b.slice((k + i) * stride, (k + i) * stride + size); for (let j = 0; j < k; j++) if (have(j)) addTimes(s, 0, b, j * stride, size, weight(i, j, m)); return s; });
  const a = rows.map((i) => lost.map((j) => weight(i, j, m))), inv = rows.map((_, i) => rows.map((_, j) => +(i === j)));
  for (let c = 0; c < n; c++) {
    let p = c; while (p < n && !a[p][c]) p++; if (p === n) return false; [a[c], a[p]] = [a[p], a[c]]; [inv[c], inv[p]] = [inv[p], inv[c]]; const q = inverse(a[c][c]); for (let j = 0; j < n; j++) { a[c][j] = mul(a[c][j], q); inv[c][j] = mul(inv[c][j], q); }
    for (let r = 0; r < n; r++) { const f = a[r][c]; if (r === c || !f) continue; for (let j = 0; j < n; j++) { a[r][j] ^= mul(f, a[c][j]); inv[r][j] ^= mul(f, inv[c][j]); } }
  }
  lost.forEach((j, r) => { b.fill(0, j * stride, j * stride + size); for (let c = 0; c < n; c++) addTimes(b, j * stride, sums[c], 0, size, inv[r][c]); }); return true;
}

/** Fabrique les morceaux de secours : sert à la console d'essai. */
export function spare(units, m) { const k = units.length, n = Math.max(...units.map((u) => u.length)); return Array.from({ length: m }, (_, i) => { const s = new Uint8Array(n); units.forEach((u, j) => addTimes(s, 0, u, 0, u.length, weight(i, j, m))); return s; }); }
