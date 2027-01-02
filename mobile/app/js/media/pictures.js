// Recompose chaque image à partir de ses morceaux, et sait quoi faire quand il en manque.
// Porté en JavaScript depuis chiaki-ng (lib/src/videoreceiver.c et frameprocessor.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { after16 } from './packets.js';
import { repair } from './repair.js';
import { Slices } from './slices.js';

const MOST = 512, MEMORY = 16;      // morceaux par image ; images gardées par le décodeur
const PATIENCE = 250, AGAIN = 1000; // ms sans image lisible avant d'en demander une complète, puis entre deux demandes

export class Pictures {
  /** @param on { picture({ data, key, whole, lost, view }), broken(première, dernière), stuck() } */
  constructor(on, kind = 'h264', now = () => performance.now()) { this.on = on; this.now = now; this.slices = new Slices(kind); this.views = []; this.view = -1; this.current = -1; this.done = 0; this.closed = true; this.known = []; this.b = new Uint8Array(0); this.waiting = false; this.since = 0; this.asked = -1e9; this.lost = 0; this.count = { received: 0, missing: 0, whole: 0, repaired: 0, dropped: 0 }; }
  describe(views) { this.views = views; this.view = -1; }

  push(p) {
    if (this.current >= 0 && after16(this.current, p.frame)) return;
    if (p.stream !== this.view) { const v = this.views[p.stream]; if (!v) return; this.view = p.stream; this.codec = this.slices.header(v.header); this.head = this.slices.tolerant(v.header); }
    if (this.current < 0 || after16(p.frame, this.current)) {
      if (this.current >= 0) { if (!this.closed) this.flush(); this.settle(); }
      const next = (this.done + 1) & 0xffff; if (after16(p.frame, next) && !(p.frame === 1 && this.current < 0)) { if (this.current >= 0) this.count.missing += Math.max(0, ((p.frame - this.current) & 0xffff) - 1) * this.total; this.on.broken(next, (p.frame - 1) & 0xffff); this.hurt(); }
      this.current = p.frame; this.begin(p);
    }
    this.put(p); if (!this.closed && (this.sources + this.spares >= this.k || p.unit === p.total - 1)) this.flush();
  }

  begin(p) {
    this.k = p.total - p.spare; this.m = Math.max(1, p.spare); this.total = p.total; this.sources = this.spares = 0; this.closed = this.k < 1 || this.k + this.m > MOST; this.size = p.data.length + (p.unit < this.k ? (p.data[0] << 8) | p.data[1] : 0); this.stride = (this.size + 15) & ~15;
    const n = (this.k + this.m) * this.stride; if (this.b.length < n) this.b = new Uint8Array(n * 2); else this.b.fill(0, 0, n); this.sizes = new Uint16Array(this.k + this.m);
  }
  put(p) {
    if (p.unit >= this.k + this.m || p.data.length > this.size || this.sizes[p.unit]) return; this.sizes[p.unit] = p.data.length; if (!this.closed) this.b.set(p.data, p.unit * this.stride); if (p.unit < this.k) this.sources++; else this.spares++;
  }
  /** Le compte des paquets arrivés et perdus, que la console attend pour régler son débit. */
  settle() { const got = this.sources + this.spares; this.count.received += got; this.count.missing += Math.max(0, this.total - got); }

  flush() {
    this.closed = true; const { b, stride, size } = this;
    if (this.sources < this.k) {
      if (!repair(b, size, stride, this.k, this.m, (i) => this.sizes[i] > 0)) { this.on.broken((this.done + 1) & 0xffff, this.current); this.miss(); return; }
      this.count.repaired++; for (let i = 0; i < this.k; i++) { const pad = (b[i * stride] << 8) | b[i * stride + 1]; if (pad < size) this.sizes[i] = size - pad; }
    }
    let n = 0; for (let i = 0; i < this.k; i++) { const l = this.sizes[i] - 2; if (l <= 0) continue; b.copyWithin(n, i * stride + 2, i * stride + 2 + l); n += l; }
    const data = b.subarray(0, n), s = this.slices.first(data) ?? { key: false, whole: false, back: -1 };
    if (this.waiting && !s.key) { this.miss(); return; }
    if (!s.whole && s.back >= 0 && !this.known.includes((this.current - s.back - 1) & 0xffff)) { this.miss(); return; }
    if (s.key) this.known = []; this.known.push(this.current); if (this.known.length > MEMORY) this.known.shift(); this.done = this.current; this.waiting = false; this.since = 0; this.count.whole++;
    this.on.picture({ data, key: s.key, whole: s.whole, lost: this.lost, view: this.view }); this.lost = 0;
  }

  /** Une image de moins. Si cela dure, on demande à la console une image complète. */
  miss() { this.lost++; this.count.dropped++; this.hurt(); }
  hurt() { const t = this.now(); this.since ||= t; if (t - this.since > PATIENCE || this.waiting) this.ask(t); }
  ask(t = this.now()) { if (t - this.asked < AGAIN) return; this.asked = t; this.on.stuck(); }
  /** Le décodeur a perdu le fil : rien ne sert plus avant la prochaine image complète. */
  restart() { const t = this.now(); this.waiting = true; this.known = []; if (t - this.asked > PATIENCE) this.asked = -1e9; this.ask(t); }
}
