// Remet le son dans l'ordre. Chaque paquet répète les morceaux précédents : une perte isolée ne s'entend pas.
// Porté en JavaScript depuis chiaki-ng (lib/src/audioreceiver.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { after16 } from './packets.js';

const OPUS = 5, LATE = 3;   // morceaux plus récents arrivés avant de renoncer à celui qui manque
export class Sounds {
  /** @param sound(octets | null) un morceau, ou null s'il est perdu */
  constructor(sound) { this.sound = sound; this.next = -1; this.early = new Map(); this.count = { received: 0, missing: 0, silent: 0 }; this.seen = -1; }

  push(p) {
    if (p.codec !== OPUS || p.haptics || !p.size || p.source + p.spare !== p.total || p.data.length !== p.size * p.total) return;
    if (this.seen >= 0 && after16(p.frame, this.seen)) this.count.missing += Math.max(0, ((p.frame - this.seen) & 0xffff) - Math.max(1, p.source)); if (this.seen < 0 || after16(p.frame, this.seen)) this.seen = p.frame; this.count.received++;
    for (let i = 0; i < p.total; i++) this.take((i < p.source ? p.frame + i : p.frame - p.spare + i - p.source) & 0xffff, p.data.subarray(i * p.size, (i + 1) * p.size));
  }
  take(n, b) {
    if (this.next < 0) this.next = n; if (after16(this.next, n) || this.early.has(n)) return; this.early.set(n, b.slice());
    while (this.early.size) { const x = this.early.get(this.next); if (!x && this.early.size < LATE) return; this.early.delete(this.next); if (!x) this.count.silent++; this.next = (this.next + 1) & 0xffff; this.sound(x ?? null); }
  }
}
