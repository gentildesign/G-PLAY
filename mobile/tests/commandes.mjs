// Règles des doigts : précision des joysticks, gâchettes, diagonales, glissements, pressions simultanées, disposition.
import { Controls, directions, shape } from '../app/js/controls.js';
import { PADS, place, PRESETS } from '../app/js/layouts.js';
import { BIT } from '../app/js/protocol.js';
globalThis.localStorage = { getItem: () => null, setItem() {} };
const { newProfile, stickDefaults } = await import('../app/js/store.js');
import { check, finish, sleep } from './helpers.mjs';

const make = (pad = 'xbox', more = {}, w = 800, h = 366) => { let last; const p = newProfile('x', pad, more), r = place(pad, p, w, h), c = new Controls((s, v) => { last = { s, v }; }); c.setup(PADS[pad].controls, r, p, w); return { c, r, p, get s() { return last.s; }, get v() { return last.v; } }; };
const bit = (...n) => n.reduce((v, k) => v | (1 << BIT[k]), 0);

console.log('Joysticks');
{ const k = make(), { c, r } = k; c.start(1, r.ls.x + 5, r.ls.y - 4); check(k.s.lx === 0 && k.s.ly === 0, 'poser le pouce ne bouge rien');
  const travel = r.ls.r * 0.6; c.move(1, r.ls.x + 5 + travel, r.ls.y - 4); c.commit(); check(k.s.lx === 32767 && k.s.ly === 0, 'à fond à droite : 32767, 0');
  c.move(1, r.ls.x + 5, r.ls.y - 4 - travel * 3); c.commit(); check(k.s.lx === 0 && k.s.ly === 32767, 'haut = Y positif, bloqué à fond au-delà de la course');
  c.move(1, r.ls.x + 5 + travel * 0.5, r.ls.y - 4); c.commit(); check(Math.abs(k.s.lx / 32767 - (0.5 - 0.06) / 0.94) < 0.001, 'à moitié : intensité proportionnelle');
  let ok = true; for (let a = 0; a < 360; a += 5) { c.move(1, r.ls.x + 5 + Math.cos(a * Math.PI / 180) * travel * 0.8, r.ls.y - 4 - Math.sin(a * Math.PI / 180) * travel * 0.8); c.commit(); const g = Math.atan2(k.s.ly, k.s.lx) * 180 / Math.PI; if (Math.abs((g - a + 540) % 360 - 180) > 0.1) ok = false; } check(ok, 'direction juste à 0,1° près sur tout le tour');
  c.end(1); check(k.s.lx === 0 && k.s.ly === 0, 'retour au centre au lever');
  check(shape(0.05, 0, stickDefaults())[0] === 0 && shape(0.3, 0, { ...stickDefaults(), curve: 'precise' })[0] < shape(0.3, 0, stickDefaults())[0] && shape(0.3, 0, { ...stickDefaults(), sens: 1.5 })[0] > shape(0.3, 0, stickDefaults())[0], 'zone morte, courbe et sensibilité appliquées'); }
{ const k = make('xbox', { ls: { ...stickDefaults(), float: true } }), { c, r } = k; check(c.start(1, 250, 160)?.id === 'ls' && k.s.lx === 0, 'joystick flottant : naît sous le pouce'); check(c.start(2, r.south.x, r.south.y).id === 'south', 'sans gêner les autres boutons'); }

console.log('Gâchettes');
{ const k = make(), { c, r } = k, top = r.rt.y - r.rt.h / 2, seen = new Set(); c.start(1, r.rt.x, top + 2); check(k.s.rt > 0 && k.s.rt < 40, 'effleurée en haut : ' + k.s.rt + '/255');
  let up = true, before = 0; for (let y = 0; y <= r.rt.h; y += 0.25) { c.move(1, r.rt.x, top + y); c.commit(); if (k.s.rt < before) up = false; before = k.s.rt; seen.add(k.s.rt); }
  check(up && before === 255 && seen.size > 150, `progressive : ${seen.size} niveaux, jusqu’à 255`); c.end(1); check(k.s.rt === 0, 'relâchée au lever');
  const d = make('ps', { trigger: 'direct' }); d.c.start(1, d.r.lt.x, d.r.lt.y - d.r.lt.h * 0.4); check(d.s.lt === 255, 'mode direct : à fond au premier contact'); }

console.log('Boutons');
for (const pad of ['xbox', 'ps']) { const k = make(pad), { c, r } = k, wrong = []; for (const x of PADS[pad].controls) { if (x.kind !== 'button') continue; c.start(1, r[x.id].x, r[x.id].y); if (k.s.buttons !== (1 << BIT[x.bit])) wrong.push(x.id); c.end(1); if (k.s.buttons) wrong.push(x.id + ' reste'); } check(!wrong.length, PADS[pad].name + ' : chaque bouton envoie sa commande et rien d’autre ' + wrong); }
{ const k = make(), { c, r } = k; c.start(1, (r.south.x + r.east.x) / 2, (r.south.y + r.east.y) / 2); check(k.s.buttons === bit('south', 'east'), 'pouce entre A et B : les deux'); c.end(1);
  c.start(1, r.south.x, r.south.y); c.move(1, r.west.x, r.west.y); c.commit(); check(k.s.buttons === bit('west'), 'glisser de A vers X'); c.end(1);
  c.start(1, r.south.x, r.south.y); let holes = 0; for (let i = 0; i < 40; i++) { c.move(1, r.south.x + Math.sin(i) * r.south.r * 1.2, r.south.y + Math.abs(Math.cos(i * 1.7)) * r.south.r * 1.2); c.commit(); if (!(k.s.buttons & bit('south'))) holes++; } check(!holes, 'pouce qui tremble au bord : aucun relâchement parasite'); c.end(1);
  c.start(1, r.ls.x + r.ls.r, r.ls.y); c.start(2, r.south.x, r.south.y); c.start(3, r.rt.x, r.rt.y + r.rt.h / 2); c.start(4, r.lt.x, r.lt.y); c.start(5, r.r1.x, r.r1.y);
  check(k.s.lx > 30000 && k.s.buttons === (bit('south', 'r1', 'ltPulled', 'rtPulled') >>> 0) && k.s.rt === 255 && k.s.lt > 100, 'cinq doigts en même temps'); c.end(2); check(!(k.s.buttons & bit('south')) && k.s.buttons & bit('r1') && k.s.lx > 30000, 'lever un doigt ne lâche pas les autres'); c.release(); check(k.s.buttons === 0 && k.s.lx === 0 && k.s.rt === 0, 'tout se relâche si l’écran est quitté'); }

console.log('Croix et pavé tactile');
check(directions(1, 0) === bit('right') && directions(0, -1) === bit('up') && directions(0.7, 0.7) === bit('right', 'down') && directions(-0.7, -0.7) === bit('left', 'up') && directions(0.05, 0.05) === 0 && directions(1, 0.3) === bit('right'), '8 directions, centre neutre');
{ let bad = 0; for (let a = 0; a < 360; a++) { const d = directions(Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)); if (!d || (d & 3) === 3 || (d & 12) === 12) bad++; } check(!bad, 'jamais de directions opposées ensemble'); }
{ const k = make('ps'), { c, r } = k, t = r.touch; c.start(1, t.x, t.y, 0); check(k.s.f1 && Math.abs(k.s.f1.x - 32768) < 2 && !k.s.buttons, 'doigt au milieu du pavé'); c.start(2, t.x + t.w * 0.4, t.y, 0); c.move(2, t.x + t.w, t.y, 0); c.commit(); check(k.s.f2.x === 65535 && k.s.f1.id !== k.s.f2.id, 'deux doigts suivis'); c.end(2, 1000); c.end(1, 1000); check(!k.s.buttons, 'long toucher : pas de clic');
  c.start(3, t.x, t.y, 2000); c.end(3, 2080); check(k.s.buttons === bit('touch'), 'toucher bref : clic'); await sleep(80); check(!k.s.buttons, 'clic relâché'); c.start(4, t.x, t.y, 2200); check(k.s.buttons === bit('touch'), 'double toucher tenu : clic maintenu'); c.end(4, 3000); check(!k.s.buttons, 'puis relâché'); }

console.log('Dispositions');
{ const screens = { 'petit téléphone 640×360': [640, 360], 'téléphone 780×360': [780, 360], 'iPhone 734×372 utiles': [734, 372], 'grand téléphone 932×430': [932, 430], 'tablette 1180×820': [1180, 820], 'tablette 4:3 1024×768': [1024, 768] };
  for (const [name, [w, h]] of Object.entries(screens)) { const hits = []; for (const preset of Object.keys(PRESETS)) for (const pad of ['xbox', 'ps']) { const r = place(pad, newProfile('x', pad, { preset }), w, h), ids = Object.keys(r);
    const box = (c) => c.kind === 'trigger' || c.kind === 'touchpad' || c.shape === 'bumper' || c.shape === 'pill', by = Object.fromEntries(PADS[pad].controls.map((c) => [c.id, c]));
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const a = r[ids[i]], b = r[ids[j]], ba = box(by[ids[i]]), bb = box(by[ids[j]]); let hit;
      if (ba && bb) hit = Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1; else if (!ba && !bb) hit = Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 1; else { const [q, o] = ba ? [a, b] : [b, a]; hit = Math.hypot(Math.max(0, Math.abs(o.x - q.x) - q.w / 2), Math.max(0, Math.abs(o.y - q.y) - q.h / 2)) < o.r - 1; }
      if (hit) hits.push(`${preset}/${pad} ${ids[i]}-${ids[j]}`); } }
    check(!hits.length, `${name} : aucune commande ne se chevauche ${hits.join(', ')}`); } }
finish();
