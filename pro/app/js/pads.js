// Les manettes physiques (USB, Bluetooth) et le clavier : les deux donnent le même état que la manette à l'écran.
// SPDX-License-Identifier: AGPL-3.0-only
import { shape } from '../../js/controls.js';
import { native } from '../../js/native.js';
import { BIT, neutral } from '../../js/protocol.js';
import { profile } from '../../js/store.js';
import { pro } from './options.js';

/** Place de chaque bouton dans la disposition « standard » des navigateurs. */
const BUTTONS = ['south', 'east', 'west', 'north', 'l1', 'r1', null, null, 'back', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right', 'guide', 'touch'];
/** Le clavier suffit pour les menus et dépanne dans un jeu. Par position : ZQSD sur un clavier français. */
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'south', Space: 'south', Backspace: 'east', KeyE: 'north', KeyQ: 'west', Tab: 'touch', KeyR: 'r1', KeyF: 'l1', KeyP: 'guide', KeyO: 'start', KeyC: 'back' }, PUSH = { KeyW: ['ly', 1], KeyS: ['ly', -1], KeyA: ['lx', -1], KeyD: ['lx', 1], KeyI: ['ry', 1], KeyK: ['ry', -1], KeyJ: ['rx', -1], KeyL: ['rx', 1], Digit1: ['lt', 1], Digit3: ['rt', 1] };
const clean = (s) => s.replace(/\s*\((?:STANDARD GAMEPAD\s*)?(?:Vendor|Product|STANDARD)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim();
/** Le nom que la manette porte sur sa boîte. */
export function nameOf(id) { const s = id.toLowerCase(); return /0df2/.test(s) ? 'DualSense Edge' : /0ce6|dualsense/.test(s) ? 'DualSense' : /054c.*(05c4|09cc)|dualshock/.test(s) ? 'DualShock 4' : /xinput|xbox|045e/.test(s) ? 'Manette Xbox' : clean(id) || 'Manette'; }

/** Réunit plusieurs sources : tous les boutons, et le joystick le plus poussé. */
export function merge(list) {
  const out = neutral(); for (const s of list) {
    if (!s) continue; out.buttons = (out.buttons | s.buttons) >>> 0; out.lt = Math.max(out.lt, s.lt); out.rt = Math.max(out.rt, s.rt); out.f1 ??= s.f1; out.f2 ??= s.f2;
    for (const [x, y] of [['lx', 'ly'], ['rx', 'ry']]) if (Math.hypot(s[x], s[y]) > Math.hypot(out[x], out[y])) { out[x] = s[x]; out[y] = s[y]; }
  } return out;
}

export class Pads {
  /** @param on { state(état), list(), used(), free() → le clavier est-il au jeu ? } */
  constructor(on) { this.on = on; this.state = neutral(); this.keys = neutral(); this.raw = null; this.name = ''; this.down = new Set(); this.last = ''; this.far = null; }

  begin() {
    addEventListener('gamepadconnected', () => this.look()); addEventListener('gamepaddisconnected', () => this.look()); this.look();
    // Sur Android, l'application lit elle-même la manette : les boutons arrivent sans attendre l'écran
    native.on('pad', (...a) => { const [name, buttons, lx, ly, rx, ry, lt, rt] = a; this.far = { name, buttons, axes: [lx, ly, rx, ry], lt, rt }; this.take(this.far); }); native.on('pad-gone', () => { this.far = null; this.lose(); }); native.padHello();
    const key = (on) => (e) => { if ((on && !this.on.free()) || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.('input,select')) return; if (!KEYS[e.code] && !PUSH[e.code]) return; e.preventDefault(); if (e.repeat) return; if (on) this.down.add(e.code); else this.down.delete(e.code); this.type(); };
    addEventListener('keydown', key(true)); addEventListener('keyup', key(false)); addEventListener('blur', () => { this.down.clear(); this.type(); });
  }
  type() {
    const s = neutral(); for (const k of this.down) { if (KEYS[k]) s.buttons |= 1 << BIT[KEYS[k]]; else { const [n, v] = PUSH[k]; s[n] = n.length === 2 && n[1] === 't' ? 255 : Math.max(-32767, Math.min(32767, s[n] + v * 32767)); } } this.keys = s; if (this.down.size) this.on.used(); this.on.state();
  }

  /** La manette qui a bougé en dernier commande ; une manette au repos ne gêne pas l'autre. */
  look() {
    const list = [...(navigator.getGamepads?.() ?? [])].filter((g) => g?.connected); if (!this.far) { const was = this.name; if (!list.length) { if (was) this.lose(); } else if (!list.some((g) => g.index === this.index)) { this.index = list[0].index; this.name = nameOf(list[0].id); this.on.list(); } }
    clearInterval(this.timer); this.timer = list.length ? setInterval(() => this.read(), 4) : 0;
  }
  read() {
    if (document.hidden) return; let mine = null; for (const g of navigator.getGamepads()) { if (!g?.connected) continue; if (g.index !== this.index && g.buttons.some((b) => b.pressed)) { this.index = g.index; this.name = nameOf(g.id); this.on.list(); } if (g.index === this.index) mine = g; } if (!mine || mine.timestamp === this.stamp) return; this.stamp = mine.timestamp; this.gamepad = mine;
    let buttons = 0; mine.buttons.forEach((b, i) => { if (b.pressed && BUTTONS[i]) buttons |= 1 << BIT[BUTTONS[i]]; }); this.take({ buttons, axes: mine.axes, lt: mine.buttons[6]?.value ?? 0, rt: mine.buttons[7]?.value ?? 0 });
  }
  take(r) {
    if (r.name !== undefined && r.name !== this.name) { this.name = r.name; this.on.list(); } this.raw = r; const p = profile(), s = neutral(), [lx, ly] = shape(r.axes[0], r.axes[1], p.pl), [rx, ry] = shape(r.axes[2], r.axes[3], p.pr), n = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767) || 0;
    s.lx = n(lx); s.ly = n(-ly); s.rx = n(rx); s.ry = n(-ry); s.lt = Math.round(r.lt * 255); s.rt = Math.round(r.rt * 255); s.buttons = (r.buttons | (s.lt > 30 ? 1 << BIT.ltPulled : 0) | (s.rt > 30 ? 1 << BIT.rtPulled : 0)) >>> 0;
    const mark = `${s.buttons},${s.lx},${s.ly},${s.rx},${s.ry},${s.lt},${s.rt}`; if (mark === this.last) return; this.last = mark; this.state = s; if (s.buttons || s.lx || s.ly || s.rx || s.ry) this.on.used(); this.on.state();
  }
  lose() { this.name = ''; this.index = null; this.gamepad = null; this.raw = null; this.last = ''; this.state = neutral(); this.on.list(); this.on.state(); }

  /** Vibration demandée par le jeu, 0 à 255. Rend faux si aucune manette ne sait vibrer. */
  rumble(large, small) {
    clearInterval(this.pulse); if (!pro.buzz) large = small = 0; if (this.far) { const go = () => native.padRumble(large, small); go(); if (large + small) this.pulse = setInterval(go, 900); return true; }
    const g = this.index != null && navigator.getGamepads()[this.index], v = g?.vibrationActuator; if (!v?.playEffect) return false; const go = () => v.playEffect('dual-rumble', { duration: large + small ? 1000 : 0, strongMagnitude: large / 255, weakMagnitude: small / 255 }).catch(() => {}); go(); if (large + small) this.pulse = setInterval(go, 900); return true;
  }
}
