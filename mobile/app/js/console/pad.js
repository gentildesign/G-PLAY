// Traduit l'état de la manette pour la console : les axes d'un côté, chaque appui ou relâchement de l'autre.
// Porté en JavaScript depuis chiaki-ng (lib/src/feedback.c et feedbacksender.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { concat } from './crypto.js';
import { BIT, neutral } from '../protocol.js';

/** Code de chaque bouton. Un tableau de deux codes : enfoncé, relâché. */
const BUTTONS = [['south', 0x88], ['east', 0x89], ['west', 0x8a], ['north', 0x8b], ['left', 0x82], ['right', 0x83], ['up', 0x80], ['down', 0x81], ['l1', 0x84], ['r1', 0x85], ['l3', [0xaf, 0x8f]], ['r3', [0xb0, 0x90]], ['start', [0xac, 0x8c]], ['back', [0xad, 0x8d]], ['touch', [0xb1, 0x91]], ['guide', [0xae, 0x8e]]];
const press = (code, on) => (Array.isArray(code) ? Uint8Array.of(0x80, code[on ? 0 : 1]) : Uint8Array.of(0x80, code, on ? 255 : 0));
const same = (a, b) => a === b || (a && b && a.id === b.id && a.x === b.x && a.y === b.y);

/** Position des joysticks. Le téléphone est déclaré immobile, posé à plat. */
export function axes(ps5, s) {
  const b = new Uint8Array(ps5 ? 0x1c : 0x19), v = new DataView(b.buffer); b[0] = 0xa0;
  for (const i of [1, 3, 5, 7, 11]) v.setUint16(i, 0x7fff, true); v.setUint16(9, 0x9999, true);   // rotation nulle, un seul g vers le bas
  v.setUint32(13, (6 | (255 << 3) | (255 << 12) | (255 << 21)) >>> 0, true); v.setInt16(17, s.lx); v.setInt16(19, -s.ly); v.setInt16(21, s.rx); v.setInt16(23, -s.ry); if (ps5) b[27] = 1; return b;
}

/** Ce qui a changé entre deux états, dans l'ordre où la console doit l'apprendre. */
export function changes(ps5, a, b) {
  const out = [], [w, h] = ps5 ? [1919, 1079] : [1919, 941], finger = (f, on) => { const x = Math.round(f.x / 65535 * w), y = Math.round(f.y / 65535 * h); return Uint8Array.of(on ? 0xd0 : 0xc0, f.id & 127, x >> 4, ((x & 15) << 4) | (y >> 8), y & 255); };
  const buttons = (on) => { for (const [id, code] of BUTTONS) { const m = 1 << BIT[id], now = !!(b.buttons & m); if (now !== !!(a.buttons & m) && now === on) out.push(press(code, on)); } };
  buttons(false);
  for (const k of ['f1', 'f2']) { if (same(a[k], b[k])) continue; if (a[k] && a[k].id !== b[k]?.id) out.push(finger(a[k], false)); if (b[k]) out.push(finger(b[k], true)); }
  buttons(true); if (a.lt !== b.lt) out.push(Uint8Array.of(0x80, 0x86, b.lt)); if (a.rt !== b.rt) out.push(Uint8Array.of(0x80, 0x87, b.rt)); return out;
}

const TAIL = [20, 50, 100, 200], AXES = [12, 40, 100];   // ms : rappels après le dernier changement
export class PadSender {
  constructor(stream, ps5) { this.stream = stream; this.ps5 = ps5; this.was = neutral(); this.recent = []; this.numbers = { axes: 0, press: 0 }; this.timers = []; this.last = 0; this.steady = setInterval(() => { if (performance.now() - this.last > 180) this.move(); }, 50); this.move(); }

  move() { this.last = performance.now(); this.stream.feedback(6, this.numbers.axes++, 0, axes(this.ps5, this.was)); }
  push(s) {
    const a = this.was, moved = a.lx !== s.lx || a.ly !== s.ly || a.rx !== s.rx || a.ry !== s.ry, events = changes(this.ps5, a, s); this.was = { ...s };
    if (moved) { this.move(); clearTimeout(this.again); const next = (i) => { if (i < AXES.length) this.again = setTimeout(() => { this.move(); next(i + 1); }, AXES[i]); }; next(0); }
    if (!events.length) return;
    // Chaque paquet rappelle les derniers évènements, le plus récent d'abord : un paquet perdu ne laisse pas un bouton enfoncé
    let packet; for (const e of events) { this.recent = [e, ...this.recent].slice(0, 9); packet = [this.numbers.press++, this.recent.length - 1, concat(...this.recent)]; this.stream.feedback(1, ...packet); this.recent.length = Math.min(8, this.recent.length); }
    this.timers.forEach(clearTimeout); this.timers = TAIL.map((t) => setTimeout(() => this.stream.feedback(1, ...packet), t));
  }
  close() { clearInterval(this.steady); clearTimeout(this.again); this.timers.forEach(clearTimeout); }
}
