// Lit le début d'une image compressée : est-elle complète en elle-même, sinon de quelle image précédente dépend-elle ?
// Porté en JavaScript depuis chiaki-ng (lib/src/bitstream.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only

class Bits {
  /** Saute les octets 3 glissés par le codeur après deux zéros. */
  constructor(b, at, max = 96) { const r = [], from = []; for (let i = at; i < b.length && r.length < max; i++) { if (i - at > 1 && b[i] === 3 && !b[i - 1] && !b[i - 2]) continue; r.push(b[i]); from.push(i); } this.b = r; this.from = from; this.p = 0; }
  u(n) { let v = 0; while (n--) { v = v * 2 + (((this.b[this.p >> 3] ?? 0) >> (7 - (this.p & 7))) & 1); this.p++; } return v; }
  ue() { let z = 0; while (!this.u(1)) if (++z > 31) throw new RangeError('illisible'); return 2 ** z - 1 + this.u(z); }
}
/** Place du premier octet après chaque marque 00 00 01. */
function* units(b, limit = b.length) { for (let i = 0; i + 3 < limit; i++) if (!b[i] && !b[i + 1] && b[i + 2] === 1) { yield i + 3; i += 2; } }
const hex2 = (x) => x.toString(16).padStart(2, '0');

export class Slices {
  /** @param kind 'h264' ou 'h265' */
  constructor(kind) { this.kind = kind; this.bits = 4; this.codec = null; }

  /** Retient ce qu'il faut de l'en-tête, et rend le nom exact du format pour le décodeur. */
  header(b) {
    for (const at of units(b)) {
      if (this.kind === 'h264' && (b[at] & 31) === 7) {
        const r = new Bits(b, at + 1), profile = r.u(8), limits = r.u(8), level = r.u(8); this.codec = `avc1.${hex2(profile)}${hex2(limits)}${hex2(level)}`; r.ue();
        if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(profile)) { if (r.ue() === 3) r.u(1); r.ue(); r.ue(); r.u(1); if (r.u(1)) return this.codec; }
        this.bits = r.ue() + 4; const order = r.ue(); if (order === 0) r.ue(); if (order !== 1) { r.ue(); this.gap = { at: r.from[r.p >> 3], mask: 128 >> (r.p & 7) }; } return this.codec;
      }
      if (this.kind === 'h265' && ((b[at] >> 1) & 63) === 33) {
        const r = new Bits(b, at + 2); r.u(4); const layers = r.u(3); r.u(1); r.u(2); const tier = r.u(1), profile = r.u(5); let compat = 0; for (let i = 0; i < 32; i++) compat += r.u(1) * 2 ** i; const limits = Array.from({ length: 6 }, () => r.u(8)), level = r.u(8); while (limits.length && !limits.at(-1)) limits.pop();
        this.codec = ['hev1', profile, compat.toString(16).toUpperCase(), 'LH'[tier] + level, ...limits.map((x) => x.toString(16).toUpperCase())].join('.'); if (layers) return this.codec;
        r.ue(); if (r.ue() === 3) r.u(1); r.ue(); r.ue(); if (r.u(1)) { r.ue(); r.ue(); r.ue(); r.ue(); } r.ue(); r.ue(); this.bits = r.ue() + 4; return this.codec;
      }
    }
    return null;
  }

  /**
   * Après une perte, la console saute les images que nous n'avons pas. Certains décodeurs prennent ce saut pour une panne,
   * sauf si l'en-tête l'annonce : on y lève donc ce drapeau (gaps_in_frame_num_value_allowed_flag).
   */
  tolerant(b) { const c = b.slice(); if (this.kind === 'h264' && this.gap) c[this.gap.at] |= this.gap.mask; return c; }

  /** @returns { key, back } : image complète, ou nombre d'images en arrière dont elle dépend (0 : la précédente). Null si illisible. */
  first(b) {
    try {
      for (const at of units(b, Math.min(b.length, 400))) {
        if (this.kind === 'h264') {
          const type = b[at] & 31; if (type !== 1 && type !== 5) continue; const r = new Bits(b, at + 1); r.ue(); const s = r.ue() % 5; if (type === 5) return { key: true, whole: true, back: -1 }; if (s === 2) return { key: false, whole: true, back: -1 };
          r.ue(); r.u(this.bits); if (r.u(1)) { if (r.u(1)) r.ue(); } let back = 0;
          if (r.u(1)) for (let i = 0; i < 3; i++) { const m = r.ue(); if (m === 3) break; const v = r.ue(); if (m === 0) back = v; } return { key: false, whole: false, back };
        }
        const type = (b[at] >> 1) & 63; if (type > 21) continue; const r = new Bits(b, at + 2), one = r.u(1); if (type >= 16) return { key: true, whole: true, back: -1 }; r.ue(); if (!one) r.ue(); if (r.ue() === 2) return { key: false, whole: true, back: -1 };
        r.u(this.bits); let back = -1; if (!r.u(1)) { const n = r.ue(); r.ue(); for (let i = 0; i < n && i < 16; i++) { r.ue(); if (r.u(1)) { back = i; break; } } } return { key: false, whole: false, back };
      }
    } catch (e) { if (!(e instanceof RangeError)) throw e; } return null;
  }
}
