// L'écran de jeu : dessine la manette, suit les doigts, montre ce qui est enfoncé.
import { Controls } from './controls.js';
import { h, icon } from './dom.js';
import { PADS, place, unit } from './layouts.js';
import { native } from './native.js';
import { BIT } from './protocol.js';
import { profile, store } from './store.js';

const img = (name, cls = '') => h('img' + (cls && '.' + cls), { src: `img/${name}.webp`, draggable: false, alt: '' });

export class Surface {
  /** @param send reçoit l'état complet à chaque changement */
  constructor(stage, send) {
    this.stage = stage; this.root = h('section.play', { ariaLabel: 'Manette' }); this.body = h('div.shell'); this.pads = h('div.pads'); this.root.append(this.body, this.pads);
    this.nodes = {}; this.last = 0; this.enabled = true; this.editor = null; this.watch = null;
    this.controls = new Controls((s, v) => { send(s); this.show(v); this.watch?.(s, v); });
    this.listen();
  }

  get pad() { return profile().pad; }

  /** Dessine la manette du profil actif. */
  build() {
    const p = this.pad, def = PADS[p];
    this.root.dataset.pad = p; this.nodes = {}; this.pads.textContent = ''; this.stage.style.setProperty('--accent', p === 'xbox' ? '#7bd65a' : '#5b8cff');
    for (const c of def.controls) {
      const e = h('div.c.' + c.kind + (c.shape ? '.' + c.shape : '') + (c.side ? '.side-' + c.side : ''), { 'data-id': c.id, role: 'img', ariaLabel: c.name });
      if (c.kind === 'stick') e.append(img('socle'), e.cap = img('stick-' + p, 'cap'));
      else if (c.kind === 'dpad') e.append(e.cap = h('span.cross', img('croix-' + p)), ...['u', 'd', 'l', 'r'].map((k) => h('i.arm.' + k)));
      else if (c.kind === 'trigger') e.append(h('span.face', e.fill = h('i.fill'), h('b', c.label)));
      else if (c.kind === 'touchpad') e.append(h('i.light'), h('span.plate', e.dots = h('span.dots')));
      else {
        const mark = c.icon ? icon(c.icon) : h('b', c.label); if (c.color) mark.style.color = c.color;
        if (c.group) e.append(img('puits'), h('span.key', img('bouton-' + p), h('i.glow', { style: { color: c.color } }), mark));
        else if (c.shape === 'small') e.append(h('span.key', img('petit'), mark)); else if (c.shape === 'guide') e.append(h('span.key', img('central'), h('i.ring'), mark));
        else e.append(h('span.key', h('span.face', mark)));
      }
      this.nodes[c.id] = e; this.pads.append(e);
    }
    this.layout();
  }

  /** Place chaque commande selon l'écran, la disposition et les réglages du joueur. */
  layout() {
    const box = this.pads, w = box.clientWidth, hh = box.clientHeight; if (!w || !hh) return;
    const p = profile(), rects = this.rects = place(p.pad, p, w, hh); this.size = [w, hh]; this.unit = unit(w, hh);
    for (const [id, r] of Object.entries(rects)) {
      const e = this.nodes[id]; if (!e) continue;
      Object.assign(e.style, { left: r.x - r.w / 2 + 'px', top: r.y - r.h / 2 + 'px', width: r.w + 'px', height: r.h + 'px', opacity: r.hidden ? (this.editor ? 0.18 : 0) : r.alpha, fontSize: Math.min(r.w, r.h) * 0.42 + 'px' });
      e.classList.toggle('gone', r.hidden);
    }
    this.controls.setup(PADS[p.pad].controls, rects, p, w); this.paint(p.pad, w, hh);
  }

  /** La coque : lignes et lumière propres à chaque manette. */
  paint(pad, w, h2) {
    const u = this.unit, c = w / 2, over = 90;
    const xbox = `<path d="M${c - 196 * u} ${-over}L${c - 118 * u} ${80 * u}Q${c - 108 * u} ${92 * u} ${c - 92 * u} ${92 * u}H${c + 92 * u}Q${c + 108 * u} ${92 * u} ${c + 118 * u} ${80 * u}L${c + 196 * u} ${-over}Z" fill="url(#g1)" stroke="#000" stroke-opacity=".6" stroke-width="2"/><path d="M${c - 118 * u} ${80 * u}Q${c - 108 * u} ${92 * u} ${c - 92 * u} ${92 * u}H${c + 92 * u}Q${c + 108 * u} ${92 * u} ${c + 118 * u} ${80 * u}" fill="none" stroke="#fff" stroke-opacity=".09"/>`;
    const a = 150 * u, b = 122 * u, seam = (k) => `M${c - k * a} ${-over}L${c - k * b} ${126 * u}C${c - k * 150 * u} ${182 * u} ${c - k * 205 * u} ${h2 * 0.56} ${c - k * 196 * u} ${h2 * 0.74}S${c - k * 150 * u} ${h2 + 10} ${c - k * 128 * u} ${h2 + over}`;
    const ps = `<path d="${seam(1)}H${c + 128 * u}${seam(-1).replace(/^M([\d.-]+) ([\d.-]+)/, `M${c + a} ${-over}`)}" fill="none"/><path d="${seam(1)}H${-over}V${-over}Z" fill="url(#g2)"/><path d="${seam(-1)}H${w + over}V${-over}Z" fill="url(#g3)"/><path d="${seam(1)}" fill="none" stroke="#000" stroke-width="3"/><path d="${seam(-1)}" fill="none" stroke="#000" stroke-width="3"/><path d="${seam(1)}" fill="none" stroke="#fff" stroke-opacity=".10" transform="translate(-2 0)"/><path d="${seam(-1)}" fill="none" stroke="#fff" stroke-opacity=".10" transform="translate(2 0)"/>`;
    this.body.innerHTML = `<svg viewBox="0 0 ${w} ${h2}" width="${w}" height="${h2}" overflow="visible"><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22252a"/><stop offset=".55" stop-color="#101215"/><stop offset="1" stop-color="#090a0c"/></linearGradient><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a4150"/><stop offset=".6" stop-color="#262b36"/><stop offset="1" stop-color="#1b1f28"/></linearGradient><linearGradient id="g3" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#343b49"/><stop offset=".6" stop-color="#232833"/><stop offset="1" stop-color="#191d25"/></linearGradient></defs>${pad === 'xbox' ? xbox : ps}</svg>`;
  }

  // ------------------------------------------------------------ doigts

  /** Position dans la manette, même quand l'écran tenu droit est tourné par la page. */
  point(t) { const b = this.origin ?? (this.origin = this.offset()); return this.stage.classList.contains('turned') ? [t.clientY - b[0], innerWidth - t.clientX - b[1]] : [t.clientX - b[0], t.clientY - b[1]]; }
  offset() { return [this.pads.offsetLeft, this.pads.offsetTop]; }

  listen() {
    const r = this.root, opt = { passive: false }, free = (e) => this.enabled && !e.target.closest?.('.hud,.sheet');
    r.addEventListener('touchstart', (e) => { if (!free(e)) return; e.preventDefault(); this.origin = this.offset(); const now = performance.now(); for (const t of e.changedTouches) this.begin(t.identifier, ...this.point(t), now); }, opt);
    r.addEventListener('touchmove', (e) => { if (!this.enabled) return; e.preventDefault(); if (this.editor) { for (const t of e.changedTouches) this.editor.move(t.identifier, ...this.point(t)); return; } for (const t of e.changedTouches) this.controls.move(t.identifier, ...this.point(t)); this.controls.commit(); }, opt);
    for (const n of ['touchend', 'touchcancel']) r.addEventListener(n, (e) => { for (const t of e.changedTouches) if (this.editor) this.editor.end(t.identifier); else this.controls.end(t.identifier); }, opt);
    // À la souris, pour essayer depuis un ordinateur
    r.addEventListener('mousedown', (e) => { if (!free(e) || e.button) return; this.origin = this.offset(); this.begin('m', ...this.point(e), performance.now()); });
    addEventListener('mousemove', (e) => { if (!e.buttons) return; if (this.editor) this.editor.move('m', ...this.point(e)); else { this.controls.move('m', ...this.point(e)); this.controls.commit(); } });
    addEventListener('mouseup', () => (this.editor ? this.editor.end('m') : this.controls.end('m')));
    r.addEventListener('contextmenu', (e) => e.preventDefault());
    // Application quittée ou appel reçu : plus aucun bouton ne doit rester enfoncé
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.controls.release(); }); addEventListener('blur', () => this.controls.release());
  }

  begin(id, x, y, now) { if (this.editor) { this.editor.start(id, x, y); return; } this.controls.start(id, x, y, now); }

  // ------------------------------------------------------------ affichage

  show(v) {
    const b = v.buttons, pressed = b & ~this.last;
    // Un toucher net à chaque nouvel appui, rien au relâchement ; un seul même si plusieurs boutons arrivent ensemble
    if (pressed && store.haptic) native.tick(store.hapticPower);
    this.last = b; this.next = { ...v };
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(this.next); });
  }

  draw(v) {
    const b = v.buttons, on = (k) => !!(b & (1 << BIT[k]));
    for (const c of PADS[this.pad].controls) {
      const e = this.nodes[c.id], r = this.rects?.[c.id]; if (!e || !r) continue;
      if (c.kind === 'button') { const o = on(c.bit); if (e.on !== o) { e.on = o; e.classList.toggle('on', o); } }
      else if (c.kind === 'stick') {
        const [x, y] = v[c.id], o = v.origin[c.id], k = r.r * 0.42; if (!x && !y && !o && e.still) continue; e.still = !x && !y && !o;
        e.style.transform = o ? `translate3d(${o[0] - r.x}px,${o[1] - r.y}px,0)` : ''; e.cap.style.transform = e.still ? '' : `translate3d(${x * k}px,${y * k}px,0) rotate3d(${-y},${x},0,${Math.hypot(x, y) * 16}deg)`; e.classList.toggle('on', on(c.id === 'ls' ? 'l3' : 'r3'));
      } else if (c.kind === 'trigger') { const p = v[c.id]; if (e.p !== p) { e.p = p; e.fill.style.transform = `scaleY(${p})`; e.classList.toggle('on', p > 0); e.firstChild.style.transform = p ? `translate3d(0,${p * 5}px,0) scaleY(${1 - p * 0.05})` : ''; } }
      else if (c.kind === 'dpad') { const d = b & 15; if (e.d !== d) { e.d = d; const y = (d & 1 ? 1 : 0) - (d & 2 ? 1 : 0), x = (d & 8 ? 1 : 0) - (d & 4 ? 1 : 0); e.cap.style.transform = d ? `perspective(${r.w * 3}px) rotate3d(${y},${x},0,${11}deg)` : ''; ['up', 'down', 'left', 'right'].forEach((k, i) => e.children[i + 1].classList.toggle('on', on(k))); } }
      else if (c.kind === 'touchpad') { const f = v.fingers, n = Math.max(f.length, e.dots.children.length); for (let i = 0; i < n; i++) { let q = e.dots.children[i]; if (!q) e.dots.append(q = h('i')); q.style.opacity = f[i] ? 1 : 0; if (f[i]) q.style.transform = `translate3d(${f[i][0] - r.x + r.w / 2}px,${f[i][1] - r.y + r.h / 2}px,0)`; } e.classList.toggle('on', on('touch')); }
    }
  }

  /** Couleur choisie par le jeu (voyant du DualShock 4). */
  color([r, g, b]) { this.root.style.setProperty('--light', r + g + b ? `rgb(${r},${g},${b})` : ''); }
}
