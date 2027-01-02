// Lit les paquets d'image et de son envoyés par la console, et la description qu'elle en donne au départ.
// Porté en JavaScript depuis chiaki-ng (lib/src/takion.c, streamconnection.c et audio.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { decode } from '../console/protobuf.js';

export const VIDEO = 2, AUDIO = 3, MAC = 10, KEY = 14;
/** Compare des numéros sur 16 bits, qui repassent par zéro. */
export const after16 = (a, b) => (((a - b) << 16) >> 16) > 0;

/** @returns null si ce n'est ni de l'image ni du son. « data » désigne une partie de « b », sans copie. */
export function parse(b, ps5) {
  const kind = b[0] & 15, video = kind === VIDEO; if (!video && kind !== AUDIO) return null;
  let at = video ? 21 : 19; if (b[0] & 16) at += 3; if (ps5 && !video) at++; if (b.length <= at) return null;
  const word = ((b[5] << 24) | (b[6] << 16) | (b[7] << 8) | b[8]) >>> 0, p = { video, packet: (b[1] << 8) | b[2], frame: (b[3] << 8) | b[4], codec: b[9], low: ((b[14] << 24) | (b[15] << 16) | (b[16] << 8) | b[17]) >>> 0, data: b.subarray(at) };
  if (video) { p.unit = word >>> 21; p.total = ((word >>> 10) & 0x7ff) + 1; p.spare = word & 0x3ff; p.stream = b[20] >> 5; }
  else { p.unit = word >>> 24; p.total = ((word >>> 16) & 0xff) + 1; p.size = (word >>> 8) & 0xff; p.spare = (word >>> 4) & 15; p.source = word & 15; p.haptics = !!ps5 && b[at - 1] === 2; }
  return p;
}

/** Toutes les valeurs d'un champ répété, que decode() réduit à la première. */
function repeated(b, field) {
  const out = []; let i = 0; const read = () => { let n = 0, m = 1; for (;;) { const x = b[i++]; if (x === undefined) return -1; n += (x & 127) * m; m *= 128; if (x < 128) return n; } };
  while (i < b.length) { const t = read(), n = Math.floor(t / 8); if (t < 0) break; if ((t & 7) === 2) { const l = read(); if (l < 0 || i + l > b.length) break; if (n === field) out.push(b.slice(i, i + l)); i += l; } else if ((t & 7) === 0) read(); else if ((t & 7) === 1) i += 8; else if ((t & 7) === 5) i += 4; else break; }
  return out;
}

/** La description du flux : une entrée par taille d'image, avec son en-tête, puis le son. */
export function describe(b) {
  const views = repeated(b, 1).map((r) => decode(r)).filter((r) => r?.[3]).map((r) => ({ width: r[1], height: r[2], header: r[3] })).slice(0, 8), a = decode(b)?.[2]; let audio = null;
  if (a?.length >= 14) { const v = new DataView(a.buffer, a.byteOffset, a.length); audio = { channels: a[0], bits: a[1], rate: v.getUint32(2), frame: v.getUint32(6) }; }
  return { views, audio };
}
