// Personnalisation, calibration et test : ces outils travaillent sur la vraie manette à l'écran.
import { h, icon } from './dom.js';
import { PADS } from './layouts.js';
import { BIT } from './protocol.js';
import { profile, save, stickDefaults } from './store.js';
import { toast } from './app.js';

const later = (app, root, end) => { app.tool = { close() { end(); root.remove(); app.tool = null; } }; return app.tool; };

/** Déplacer, agrandir, estomper ou masquer chaque commande. */
export function edit(app) {
  const s = app.surface, p = profile(), pad = p.pad, before = JSON.stringify(p.moves[pad] ?? {}), moves = () => (p.moves[pad] ??= {}), of = (id) => (moves()[id] ??= {});
  const defs = Object.fromEntries(PADS[pad].controls.map((c) => [c.id, c])), touches = new Map(); let picked = null, alone = false;
  const ids = () => (!picked ? [] : defs[picked].group && !alone ? PADS[pad].controls.filter((c) => c.group === defs[picked].group).map((c) => c.id) : [picked]);
  const name = h('strong', 'Touchez une commande'), size = h('input', { type: 'range', min: 0.6, max: 1.8, step: 0.02, ariaLabel: 'Taille' }), alpha = h('input', { type: 'range', min: 0.15, max: 1, step: 0.01, ariaLabel: 'Opacité' });
  const hide = h('button', { onclick: () => { const v = !of(ids()[0]).hidden; for (const id of ids()) of(id).hidden = v; apply(); } }, 'Masquer'), solo = h('button', { onclick: () => { alone = !alone; apply(); } });
  const bar = h('div.toolbar.hud', h('div.head', name, solo, hide, h('button', { onclick: () => { p.moves[pad] = {}; picked = null; apply(); } }, 'Par défaut'), h('button', { onclick: () => { p.moves[pad] = JSON.parse(before); tool.close(); } }, 'Annuler'), h('button.main', { onclick: () => { save(); toast('Disposition enregistrée', 'ok'); tool.close(); } }, 'Terminer')), h('div.sliders', h('label', 'Taille', size), h('label', 'Opacité', alpha)));
  const fill = (e) => e.style.setProperty('--p', (e.value - e.min) / (e.max - e.min) * 100 + '%');
  size.oninput = () => { for (const id of ids()) of(id).size = Number(size.value); apply(); }; alpha.oninput = () => { for (const id of ids()) of(id).alpha = Number(alpha.value); apply(); };
  const apply = () => {
    s.layout(); const list = ids(); for (const [id, e] of Object.entries(s.nodes)) e.classList.toggle('picked', list.includes(id));
    bar.classList.toggle('empty', !picked); if (!picked) { name.textContent = 'Touchez une commande'; return; }
    const m = of(list[0]); name.textContent = list.length > 1 ? 'Les quatre boutons' : defs[picked].name; size.value = m.size ?? 1; alpha.value = m.alpha ?? 1; fill(size); fill(alpha); hide.textContent = m.hidden ? 'Afficher' : 'Masquer'; solo.hidden = !defs[picked].group; solo.textContent = alone ? 'Grouper' : 'Un seul';
    // La barre s'écarte de la commande choisie
    bar.classList.toggle('up', s.rects[picked].y > s.size[1] * 0.5);
  };
  s.editor = {
    start(id, x, y) { let best = null, d = 1.25; for (const [k, r] of Object.entries(s.rects)) { const v = Math.max(Math.abs(x - r.x) / (r.w / 2), Math.abs(y - r.y) / (r.h / 2)); if (v < d) { d = v; best = k; } } if (!best) return; if (picked !== best && !(defs[best].group && picked && defs[picked].group)) alone = false; picked = best; touches.set(id, { x, y, from: ids().map((k) => [k, of(k).x ?? 0, of(k).y ?? 0]) }); apply(); },
    move(id, x, y) { const t = touches.get(id); if (!t) return; for (const [k, a, b] of t.from) { of(k).x = Math.round((a + (x - t.x) / s.unit) / 2) * 2; of(k).y = Math.round((b + (y - t.y) / s.unit) / 2) * 2; } apply(); },
    end(id) { touches.delete(id); },
  };
  s.root.classList.add('editing'); s.root.append(bar); const tool = later(app, bar, () => { s.editor = null; s.root.classList.remove('editing'); for (const e of Object.values(s.nodes)) e.classList.remove('picked'); s.layout(); }); apply();
}

/** Mesure la course réelle des pouces et leur tremblement, puis règle les joysticks. */
export function calibrate(app) {
  const s = app.surface, p = profile(), steps = [['ls', 'gauche'], ['rs', 'droit']]; let at = 0, far = [], rest = [], turns = 0, angle = null, start = 0, phase = 'repos';
  const text = h('strong'), about = h('p'), bar = h('i'), box = h('div.guide-box.hud', text, about, h('span.progress', bar), h('button', { onclick: () => tool.close() }, 'Quitter')), old = { ls: { ...p.ls }, rs: { ...p.rs } };
  const say = () => { const [id, side] = steps[at]; for (const [k, e] of Object.entries(s.nodes)) e.classList.toggle('picked', k === id); text.textContent = `Joystick ${side}`; about.textContent = phase === 'repos' ? 'Posez le pouce au centre et ne bougez plus.' : 'Faites trois grands cercles, aussi larges que c’est confortable.'; };
  const next = () => {
    const [id] = steps[at], o = p[id], sorted = far.sort((a, b) => a - b), reach = sorted[Math.floor(sorted.length * 0.5)], shake = Math.max(...rest, 0);
    o.reach = Math.max(0.55, Math.min(1.7, Math.round(reach * 0.94 * 100) / 100)); o.dead = Math.max(0.03, Math.min(0.2, Math.round((shake / o.reach * 1.4 + 0.02) * 100) / 100));
    at++; far = []; rest = []; turns = 0; angle = null; phase = 'repos'; bar.style.transform = 'scaleX(0)';
    if (at < steps.length) say(); else { save(); toast(`Joysticks réglés : course ${Math.round(p.ls.reach * 100)} et ${Math.round(p.rs.reach * 100)} %`, 'ok'); done = true; tool.close(); }
  };
  let done = false;
  for (const [id] of steps) p[id] = { ...stickDefaults(), sens: p[id].sens, curve: p[id].curve, float: p[id].float };
  s.controls.profile = p;
  const timer = setInterval(() => {
    const [id] = steps[at], t = [...s.controls.touches.values()].find((x) => x.c.id === id), now = performance.now(); if (!t) { start = 0; angle = null; if (phase === 'repos') rest = []; return; }
    const x = (t.x - t.ox) / (s.rects[id].r * 0.6), y = (t.y - t.oy) / (s.rects[id].r * 0.6), d = Math.hypot(x, y);
    if (phase === 'repos') { start ||= now; if (d > 0.35) { start = now; rest = []; return; } if (now - start > 250) rest.push(d); bar.style.transform = `scaleX(${Math.min(1, (now - start) / 1500)})`; if (now - start > 1500) { phase = 'cercles'; say(); bar.style.transform = 'scaleX(0)'; } return; }
    if (d < 0.3) return; const a = Math.atan2(y, x); if (angle != null) turns += Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle))); angle = a; far.push(d); bar.style.transform = `scaleX(${Math.min(1, turns / (Math.PI * 6))})`; if (turns >= Math.PI * 6 && far.length > 20) next();
  }, 16);
  s.root.append(box); const tool = later(app, box, () => { clearInterval(timer); if (!done) { p.ls = old.ls; p.rs = old.rs; } for (const e of Object.values(s.nodes)) e.classList.remove('picked'); s.layout(); }); say();
}

/** Chaque commande s'allume quand Windows l'a vraiment reçue. */
export function test(app) {
  const s = app.surface, { conn } = app, answers = conn.live && !conn.isConsole, list = PADS[profile().pad].controls, ok = new Set(), sent = new Set(), ds4 = () => conn.output === 1;
  const count = h('strong'), values = h('pre'), box = h('div.guide-box.slim.hud', count, values, h('button.main', { onclick: () => tool.close() }, 'Terminer')); let state = null, seen = null;
  const confirm = (id) => { if (ok.has(id)) return; ok.add(id); s.nodes[id]?.classList.add('ok'); draw(); };
  const f = (v) => (v / 32767).toFixed(2).replace('-0.00', '0.00').replace('.', ',').padStart(5);
  // Les valeurs sont celles que Windows a reçues, pas celles du téléphone
  const draw = () => { const v = (answers && seen) || state; count.textContent = ok.size === list.length ? 'Tout est bon' : `${ok.size} sur ${list.length}`; values.textContent = v ? `G ${f(v.lx)} ${f(v.ly)}\nD ${f(v.rx)} ${f(v.ry)}` : ''; };
  const check = (v, far) => { for (const c of list) if (c.kind === 'button' ? v.buttons & (1 << BIT[c.bit]) : c.kind === 'dpad' ? v.buttons & 15 : c.kind === 'trigger' ? v[c.id] > 60 : c.kind === 'stick' ? Math.hypot(v[c.id === 'ls' ? 'lx' : 'rx'], v[c.id === 'ls' ? 'ly' : 'ry']) > 20000 : false) far(c.id); };
  s.watch = (v) => { state = v; check(v, (id) => { sent.add(id); if (!answers) confirm(id); }); if (v.f1) { sent.add('touch'); confirm('touch'); } draw(); };
  conn.test = true; conn.tick(); s.root.classList.add('testing'); s.root.append(box);
  toast(answers ? 'Une commande s’allume quand le PC l’a reçue' : conn.live ? 'Une console ne confirme pas les commandes : seul le téléphone est testé' : 'Rien n’est connecté : seul le téléphone est testé');
  const tool = later(app, box, () => { conn.test = false; conn.tick(); s.watch = null; s.root.classList.remove('testing'); for (const e of Object.values(s.nodes)) e.classList.remove('ok'); });
  tool.echo = (e) => { seen = e; check(e, (id) => { if (sent.has(id)) confirm(id); }); draw(); }; draw();
}
export { icon };
