// Déplacer, agrandir, estomper ou masquer chaque commande, directement sur l'image.
// SPDX-License-Identifier: AGPL-3.0-only
import { h } from '../../js/dom.js';
import { PADS } from '../../js/layouts.js';
import { profile, save } from '../../js/store.js';

export function edit(s, done, toast) {
  const p = profile(), list = PADS.ps.controls, before = JSON.stringify(p.moves.ps ?? {}), of = (id) => ((p.moves.ps ??= {})[id] ??= {}), defs = Object.fromEntries(list.map((c) => [c.id, c])), touches = new Map(); let picked = null, alone = false;
  const ids = () => (!picked ? [] : defs[picked].group && !alone ? list.filter((c) => c.group === defs[picked].group).map((c) => c.id) : [picked]), slider = (label, min, max) => h('input', { type: 'range', min, max, step: 0.01, ariaLabel: label }), name = h('strong'), size = slider('Taille', 0.6, 1.8), alpha = slider('Opacité', 0.15, 1);
  const hide = h('button', { onclick: () => { const v = !of(ids()[0]).hidden; for (const id of ids()) of(id).hidden = v; draw(); } }), solo = h('button', { onclick: () => { alone = !alone; draw(); } }), reset = h('button', { onclick: () => { p.moves.ps = {}; picked = null; draw(); } }, 'Tout remettre en place');
  const bar = h('div.bench.hud', h('div.line', name, solo, hide, reset, h('button', { onclick: () => { p.moves.ps = JSON.parse(before); close(); } }, 'Annuler'), h('button.main', { onclick: () => { save(); toast('Disposition enregistrée', 'ok'); close(); } }, 'Terminer')), h('div.line.slides', h('label', 'Taille', size), h('label', 'Opacité', alpha)));
  const fill = (e) => e.style.setProperty('--p', ((e.value - e.min) / (e.max - e.min)) * 100 + '%'); size.oninput = () => { for (const id of ids()) of(id).size = Number(size.value); draw(); }; alpha.oninput = () => { for (const id of ids()) of(id).alpha = Number(alpha.value); draw(); };
  function draw() {
    s.layout(); const now = ids(); for (const [id, e] of Object.entries(s.nodes)) e.classList.toggle('picked', now.includes(id)); bar.classList.toggle('empty', !picked); hide.hidden = solo.hidden = !picked; if (!picked) { name.textContent = 'Touchez une commande, puis déplacez-la'; return; }
    const m = of(now[0]); name.textContent = now.length > 1 ? 'Les quatre boutons' : defs[picked].name; size.value = m.size ?? 1; alpha.value = m.alpha ?? 1; fill(size); fill(alpha); hide.textContent = m.hidden ? 'Afficher' : 'Masquer'; solo.hidden = !defs[picked].group; solo.textContent = alone ? 'Grouper' : 'Un seul'; bar.classList.toggle('up', s.rects[picked].y > s.size[1] * 0.5);
  }
  s.editor = {
    start(id, x, y) { let best = null, d = 1.25; for (const [k, r] of Object.entries(s.rects)) { const v = Math.max(Math.abs(x - r.x) / (r.w / 2), Math.abs(y - r.y) / (r.h / 2)); if (v < d) { d = v; best = k; } } if (!best) return; if (picked !== best && !(defs[best].group && picked && defs[picked].group)) alone = false; picked = best; touches.set(id, { x, y, from: ids().map((k) => [k, of(k).x ?? 0, of(k).y ?? 0]) }); draw(); },
    move(id, x, y) { const t = touches.get(id); if (!t) return; for (const [k, a, b] of t.from) { of(k).x = Math.round((a + (x - t.x) / s.unit) / 2) * 2; of(k).y = Math.round((b + (y - t.y) / s.unit) / 2) * 2; } draw(); }, end(id) { touches.delete(id); },
  };
  function close() { s.editor = null; bar.remove(); for (const e of Object.values(s.nodes)) e.classList.remove('picked'); s.layout(); done(); }
  s.root.append(bar); draw(); return { close() { save(); close(); } };
}
