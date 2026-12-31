// Des doigts à l'état de la manette. Aucun affichage ici : ces règles sont testées à part (tests/commandes.mjs).
import { BIT, neutral } from './protocol.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAP = 190;         // ms : au-delà, un toucher du pavé n'est plus un clic
/** Marge autour d'une commande : le doigt n'a pas besoin d'être précis. */
const REACH = { stick: 1.3, dpad: 1.22, trigger: 1.12, touchpad: 1, button: 1.32 };
const SMALL = { small: 1.5, mini: 1.4, guide: 1.25, pill: 1.7, bumper: 1.14 };

/** Course d'un joystick : zone morte, sensibilité et courbe choisies par le joueur. */
export function shape(x, y, o) {
  const raw = Math.hypot(x, y); if (raw < 1e-6) return [0, 0];
  let v = (Math.min(raw, 1) - o.dead) / (1 - o.dead); if (v <= 0) return [0, 0];
  if (o.curve === 'precise') v = v ** 1.7; else if (o.curve === 'rapide') v = v ** 0.65;
  // Sous 100 %, le joystick est plus doux au centre mais atteint toujours la pleine course au bord : les menus des jeux l'exigent
  v = o.sens < 1 ? v * o.sens + (1 - o.sens) * v ** 4 : Math.min(1, v * o.sens);
  return [x / raw * v, y / raw * v];
}

/** Les 8 directions de la croix ; les diagonales sont un peu plus étroites pour éviter les erreurs. */
export function directions(x, y) {
  if (Math.hypot(x, y) < 0.2) return 0;
  const a = (Math.atan2(-y, x) * 180 / Math.PI + 360) % 360, near = (c) => Math.abs((a - c + 540) % 360 - 180) < 68;
  return (near(90) ? 1 << BIT.up : 0) | (near(270) ? 1 << BIT.down : 0) | (near(180) ? 1 << BIT.left : 0) | (near(0) ? 1 << BIT.right : 0);
}

export class Controls {
  /** @param change appelé avec l'état complet dès qu'un doigt le modifie */
  constructor(change) { this.change = change; this.touches = new Map(); this.list = []; this.rects = {}; this.profile = null; this.view = { ls: [0, 0], rs: [0, 0], lt: 0, rt: 0, buttons: 0, origin: {}, fingers: [] }; this.clicking = 0; this.lastTap = -1e9; }

  setup(list, rects, profile, width) { this.release(); this.list = list.filter((c) => !rects[c.id].hidden); this.rects = rects; this.profile = profile; this.width = width; }

  find(x, y) {
    let best = null, score = 1;
    for (const c of this.list) {
      const r = this.rects[c.id], reach = (c.kind === 'button' && SMALL[c.shape]) || REACH[c.kind];
      const box = c.kind === 'trigger' || c.kind === 'touchpad' || c.shape === 'bumper' || c.shape === 'pill';
      const d = (box ? Math.max(Math.abs(x - r.x) / (r.w / 2), Math.abs(y - r.y) / (r.h / 2)) : Math.hypot(x - r.x, y - r.y) / r.r) / reach;
      if (d < score) { score = d; best = c; }
    }
    if (best) return best;
    // Joystick flottant : il naît sous le pouce, dans la moitié basse de son côté
    for (const c of this.list) {
      if (c.kind !== 'stick' || !this.profile[c.id].float || this.holds(c.id)) continue;
      const r = this.rects[c.id], left = c.side === 'l';
      if ((left ? x < this.width * 0.46 : x > this.width * 0.54) && y > r.y - r.r * 1.9) return c;
    }
    return null;
  }

  holds(id) { for (const t of this.touches.values()) if (t.c.id === id) return true; return false; }

  start(id, x, y, now = performance.now()) {
    const c = this.find(x, y); if (!c) return null;
    if ((c.kind === 'stick' || c.kind === 'dpad' || c.kind === 'trigger') && this.holds(c.id)) return null;
    const t = { c, x, y, x0: x, y0: y, t0: now }; const r = this.rects[c.id];
    if (c.kind === 'stick') {
      // Posé près du centre, le pouce devient le centre : aucun mouvement involontaire au premier contact
      const near = Math.hypot(x - r.x, y - r.y) < r.r * 0.42;
      t.ox = near || this.profile[c.id].float ? x : r.x; t.oy = near || this.profile[c.id].float ? y : r.y;
    }
    if (c.kind === 'touchpad') { t.finger = this.nextFinger = ((this.nextFinger ?? 0) + 1) & 127; t.hold = now - this.lastTap < 300; }
    if (c.group) t.set = this.group(c, x, y, null);
    this.touches.set(id, t); this.update(now);
    return c;
  }

  move(id, x, y, now = performance.now()) {
    const t = this.touches.get(id); if (!t) return;
    t.x = x; t.y = y;
    if (t.c.group) t.set = this.group(t.c, x, y, t.set);
    this.pending = now;
  }

  /** À appeler après une série de move : un seul état pour tous les doigts d'un même évènement. */
  commit() { this.update(this.pending ?? performance.now()); }

  end(id, now = performance.now()) {
    const t = this.touches.get(id); if (!t) return;
    this.touches.delete(id);
    if (t.c.kind === 'touchpad' && !t.hold && now - t.t0 < TAP && Math.hypot(t.x - t.x0, t.y - t.y0) < 10) {
      // Un toucher bref vaut un clic du pavé
      this.lastTap = now; this.clicking = 1; clearTimeout(this.clickTimer);
      this.clickTimer = setTimeout(() => { this.clicking = 0; this.update(performance.now()); }, 50);
    }
    this.update(now);
  }

  release() { clearTimeout(this.clickTimer); this.clicking = 0; this.touches.clear(); if (this.profile) this.update(performance.now()); }

  // Le pouce glisse d'un bouton à l'autre et peut en tenir deux voisins à la fois, comme sur une vraie manette
  group(c, x, y, before) {
    const near = [], all = this.list.filter((k) => k.group === c.group);
    for (const k of all) { const r = this.rects[k.id]; if (Math.hypot(x - r.x, y - r.y) < r.r * (before?.includes(k.id) ? 1.4 : 1.28)) near.push(k.id); }
    if (near.length) return near.slice(0, 2);
    // Un peu à côté : on garde le bouton tenu plutôt que de le lâcher par erreur
    const kept = (before ?? [c.id]).filter((k) => { const r = this.rects[k]; return Math.hypot(x - r.x, y - r.y) < r.r * 1.75; });
    return kept;
  }

  update() {
    const s = neutral(), v = this.view; v.ls = [0, 0]; v.rs = [0, 0]; v.lt = v.rt = 0; v.origin = {}; v.fingers = [];
    let b = 0; const bits = Object.fromEntries(this.list.map((c) => [c.id, c.bit]));
    for (const t of this.touches.values()) {
      const c = t.c, r = this.rects[c.id];
      if (c.kind === 'stick') {
        const o = this.profile[c.id], travel = r.r * 0.6 * o.reach, x = (t.x - t.ox) / travel, y = (t.y - t.oy) / travel, d = Math.max(1, Math.hypot(x, y));
        v[c.id] = [x / d, y / d]; if (o.float) v.origin[c.id] = [t.ox, t.oy];
        const [ax, ay] = shape(x, y, o), left = c.id === 'ls';
        s[left ? 'lx' : 'rx'] = Math.round(ax * 32767); s[left ? 'ly' : 'ry'] = Math.round(-ay * 32767) || 0;
      } else if (c.kind === 'trigger') {
        // Plus le doigt descend sur la gâchette, plus elle est enfoncée ; le tiers bas vaut 100 %
        const p = this.profile.trigger === 'direct' ? 1 : clamp(((t.y - (r.y - r.h / 2)) / r.h - 0.1) / 0.58, 0.08, 1);
        const n = Math.round(p * 255); s[c.id] = n; v[c.id] = p; b |= 1 << (c.id === 'lt' ? BIT.ltPulled : BIT.rtPulled);
      } else if (c.kind === 'dpad') b |= directions((t.x - r.x) / r.r, (t.y - r.y) / r.r);
      else if (c.kind === 'touchpad') {
        const f = { id: t.finger, x: Math.round(clamp((t.x - r.x) / r.w + 0.5, 0, 1) * 65535), y: Math.round(clamp((t.y - r.y) / r.h + 0.5, 0, 1) * 65535) };
        if (!s.f1) s.f1 = f; else if (!s.f2) s.f2 = f;
        v.fingers.push([t.x, t.y]); if (t.hold) b |= 1 << BIT.touch;
      } else if (t.set) for (const id of t.set) b |= 1 << BIT[bits[id]];
      else if (Math.max(Math.abs(t.x - r.x) / r.w, Math.abs(t.y - r.y) / r.h) < 1.1) b |= 1 << BIT[c.bit];
    }
    if (this.clicking) b |= 1 << BIT.touch;
    s.buttons = v.buttons = b >>> 0;
    this.change(s, v);
  }
}
