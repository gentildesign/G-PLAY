// Les réglages : image, son, commandes à l'écran, manette, liaison, à propos.
// SPDX-License-Identifier: AGPL-3.0-only
import { consoles } from '../../js/consoles.js';
import { h, icon } from '../../js/dom.js';
import { validAddress } from '../../js/finder.js';
import { PRESETS } from '../../js/layouts.js';
import { native } from '../../js/native.js';
import { profile, save, store } from '../../js/store.js';
import { able, makeProfile, pro, sayView, viewFor } from './options.js';

const TABS = { image: ['Image', 'screen'], son: ['Son', 'sound'], commandes: ['Commandes à l’écran', 'move'], manette: ['Manette', 'pad'], liaison: ['Liaison', 'wifi'], apropos: ['À propos', 'profile'] };
const CURVES = [['lineaire', 'Régulière'], ['precise', 'Précise'], ['rapide', 'Rapide']];

export class Settings {
  constructor(app) { this.app = app; this.tab = 'image'; this.root = h('section.settings.hud', { hidden: true, role: 'dialog', ariaLabel: 'Réglages' }); app.stage.append(this.root); }
  get open() { return !this.root.hidden; }
  show(tab = this.tab) { this.tab = tab; this.root.hidden = false; this.app.game.surface.controls.release(); this.app.game.push(); this.draw(); }
  hide() { this.root.hidden = true; this.live = null; save(); this.app.game.push(); this.app.home.refresh(); }
  /** Appelé à chaque mesure, et à chaque mouvement de la manette. */
  tick() { if (this.open) this.live?.(); }

  draw() {
    this.live = null; const at = this.root.querySelector('.page')?.scrollTop ?? 0, same = this.shown === this.tab; this.shown = this.tab;
    this.root.replaceChildren(h('nav', { role: 'tablist' }, h('button.close', { onclick: () => this.hide() }, icon('close'), 'Fermer'), Object.entries(TABS).map(([k, [name, ico]]) => h('button' + (k === this.tab ? '.on' : ''), { role: 'tab', ariaSelected: String(k === this.tab), onclick: () => { this.tab = k; this.draw(); } }, icon(ico), h('span', name)))), h('div.page', h('h2', TABS[this.tab][0]), this[this.tab]()));
    if (same) this.root.querySelector('.page').scrollTop = at; this.live?.();
  }

  // ------------------------------------------------------------ pièces

  choice(label, list, value, set, about) { return h('div.set', h('div', h('strong', label), about && h('p', about)), h('div.switch', { role: 'group', ariaLabel: label }, list.map(([v, t]) => h('button' + (v === value ? '.on' : ''), { ariaPressed: String(v === value), onclick: () => { set(v); save(); this.draw(); } }, t)))); }
  range(label, { min, max, step = 1, value, say, set, about }) {
    const out = h('output', say(value)), input = h('input', { type: 'range', min, max, step, ariaLabel: label }); input.value = value; const fill = () => input.style.setProperty('--p', ((input.value - min) / (max - min)) * 100 + '%'); fill(); input.oninput = () => { const v = Number(input.value); out.textContent = say(v); fill(); set(v); save(); }; return h('div.set', h('div', h('strong', label), about && h('p', about)), h('div.slide', input, out));
  }
  onoff(label, value, set, about) { return h('div.set', h('div', h('strong', label), about && h('p', about)), h('button.toggle', { role: 'switch', ariaChecked: String(!!value), ariaLabel: label, onclick: () => { set(!value); save(); this.draw(); } }, h('i'))); }

  // ------------------------------------------------------------ pages

  image() {
    const { link, game } = this.app, ps5 = game.console?.ps5 ?? this.app.home.chosen?.ps5 ?? true, v = viewFor(ps5), live = link.live && link.view, changed = live && ['height', 'fps', 'rate', 'kind'].some((k) => live[k] !== v[k]);
    return [changed && h('div.notice', h('p', `Nouveau réglage : ${sayView(v)}. La séance reprend en quelques secondes.`), h('button.main', { onclick: () => { this.hide(); game.again(); } }, 'Appliquer maintenant')),
      this.choice('Qualité', [[0, 'Automatique'], [360, '360p'], [540, '540p'], [720, '720p'], ...(ps5 ? [[1080, '1080p']] : [])], pro.size, (x) => { pro.size = x; }, pro.size ? null : `Cet appareil : ${Math.min(able.best, ps5 ? 1080 : 720)}p`),
      this.choice('Fluidité', [[30, '30 images'], [60, '60 images']], pro.fps, (x) => { pro.fps = x; }, 'Par seconde'),
      this.range('Débit', { min: 0, max: 30, value: pro.rate, say: (x) => (x ? `${x} Mbit/s` : 'Automatique'), set: (x) => { pro.rate = x; }, about: 'Baissez-le si l’image se coupe' }),
      ps5 && able.h265 && this.choice('Format', [['h264', 'H.264'], ['h265', 'HEVC']], pro.kind, (x) => { pro.kind = x; }, 'HEVC est plus net à débit égal, si tout le matériel suit'), h('p.help', able.h264 === 'puce' ? 'L’image est décodée par la puce vidéo de cet appareil.' : 'Cet appareil n’a pas de puce pour cette image : le processeur la décode. Préférez 720p.')];
  }
  son() {
    const { game } = this.app; return [this.range('Volume', { min: 0, max: 100, value: pro.volume, say: (x) => `${x} %`, set: (x) => { pro.volume = x; game.screen?.volume(x / 100); } }),
      this.choice('Réserve de son', [[30, 'Courte'], [45, 'Normale'], [90, 'Longue']], pro.reserve, (x) => { pro.reserve = x; game.screen?.reserve(x); }, 'Plus longue, elle évite les coupures ; plus courte, le son colle mieux à l’image')];
  }
  commandes() {
    const p = profile(), { game, toast } = this.app, redo = () => { game.surface.layout(); game.pads(); }, name = h('input', { type: 'text', maxLength: 24, value: p.name, ariaLabel: 'Nom du profil', onchange: () => { p.name = name.value.trim() || p.name; save(); this.draw(); } });
    return [h('div.set.top', h('div', h('strong', 'Profil'), h('p', 'Un profil par jeu, si vous voulez')), h('div.profiles', store.profiles.map((x) => h('button' + (x === p ? '.on' : ''), { onclick: () => { store.active = x.id; save(); redo(); this.draw(); } }, x.name)), h('button', { onclick: () => { if (store.profiles.length > 11) { toast('Douze profils au plus'); return; } const n = { ...structuredClone(p), id: makeProfile('').id, name: `Profil ${store.profiles.length + 1}` }; store.profiles.push(n); store.active = n.id; save(); this.draw(); } }, icon('plus'), 'Copier'), store.profiles.length > 1 && h('button', { onclick: (e) => { const b = e.currentTarget; if (!b.sure) { b.sure = true; b.lastChild.textContent = 'Confirmer'; return; } store.profiles = store.profiles.filter((x) => x !== p); store.active = store.profiles[0].id; save(); redo(); this.draw(); } }, icon('trash'), 'Supprimer'))),
      h('div.set', h('strong', 'Nom'), name), this.choice('Affichage', [['auto', 'Automatique'], ['on', 'Toujours'], ['off', 'Jamais']], pro.show, (x) => { pro.show = x; game.pads(); }, 'Automatique : elles s’effacent dès qu’une vraie manette sert'), this.choice('Disposition', Object.entries(PRESETS).filter(([, x]) => x.ps).map(([k, x]) => [k, x.name]), p.preset, (x) => { p.preset = x; redo(); }, PRESETS[p.preset].about),
      this.range('Taille', { min: 70, max: 140, value: Math.round(p.size * 100), say: (x) => `${x} %`, set: (x) => { p.size = x / 100; redo(); } }), this.range('Opacité', { min: 15, max: 100, value: Math.round(p.alpha * 100), say: (x) => `${x} %`, set: (x) => { p.alpha = x / 100; redo(); } }),
      h('div.set', h('div', h('strong', 'Place de chaque commande'), h('p', 'Déplacer, agrandir, estomper, masquer')), h('button', { onclick: () => { this.hide(); this.app.home.hide(); game.arrange(); } }, 'Ouvrir')),
      this.onoff('Joysticks flottants', p.ls.float, (x) => { p.ls.float = p.rs.float = x; redo(); }, 'Ils naissent là où le pouce se pose'), native.info.haptics && this.onoff('Petit toucher sous le doigt', store.haptic, (x) => { store.haptic = x; })];
  }
  manette() {
    const { pads } = this.app, p = profile(), view = h('div.readout'), dot = () => h('span.well', h('i')), l = dot(), r = dot(), bars = h('div.pulls', h('i'), h('i')), names = h('p'); view.append(l, r, bars, names); const NAMES = { up: 'Haut', down: 'Bas', left: 'Gauche', right: 'Droite', start: 'Options', back: 'Create', l3: 'L3', r3: 'R3', l1: 'L1', r1: 'R1', guide: 'PS', touch: 'Pavé', south: 'Croix', east: 'Rond', west: 'Carré', north: 'Triangle' }, ORDER = ['up', 'down', 'left', 'right', 'start', 'back', 'l3', 'r3', 'l1', 'r1', 'guide', 'touch', 'south', 'east', 'west', 'north'];
    this.live = () => { const s = pads.state, k = (v) => (v / 32767) * 34; l.firstChild.style.transform = `translate(${k(s.lx)}px,${-k(s.ly)}px)`; r.firstChild.style.transform = `translate(${k(s.rx)}px,${-k(s.ry)}px)`; bars.children[0].style.setProperty('--v', s.lt / 255); bars.children[1].style.setProperty('--v', s.rt / 255); names.textContent = ORDER.filter((_, i) => s.buttons & (1 << i)).map((n) => NAMES[n]).join(', ') || (pads.name ? 'Appuyez sur un bouton pour l’essayer' : ''); };
    const stick = (o, side) => [this.range(`Zone morte ${side}`, { min: 0, max: 30, value: Math.round(o.dead * 100), say: (x) => `${x} %`, set: (x) => { o.dead = x / 100; } })];
    return [h('div.set.top', h('div', h('strong', pads.name || 'Aucune manette branchée'), h('p', pads.name ? 'Reliée à cet appareil' : 'Branchez une DualSense, une DualShock 4 ou une manette Xbox, en USB ou en Bluetooth, puis appuyez sur un de ses boutons.'))), pads.name && view,
      stick(p.pl, 'gauche'), stick(p.pr, 'droite'), this.choice('Réponse des joysticks', CURVES, p.pl.curve, (x) => { p.pl.curve = p.pr.curve = x; }), this.onoff('Vibrations du jeu', pro.buzz, (x) => { pro.buzz = x; if (!x) pads.rumble(0, 0); }),
      h('p.help', 'Les gâchettes adaptatives, le haut-parleur et le micro de la DualSense ne sont pas pris en charge. Son pavé tactile sert de bouton, sans le glissement du doigt.'), native.info.platform === 'windows' && h('p.help', 'Sans manette, le clavier dépanne : ZQSD et IJKL pour les joysticks, flèches pour la croix, Entrée pour Croix, Retour arrière pour Rond, A pour Carré, E pour Triangle, 1 et 3 pour L2 et R2, F et R pour L1 et R1, O pour Options, C pour Create, P pour PS, Tab pour le pavé.')];
  }
  liaison() {
    const { game, toast, home } = this.app, c = home.chosen, rows = h('div.numbers'); this.live = () => rows.replaceChildren(...game.rows().map(([k, v]) => h('p', h('span', k), h('b', v))));
    const far = c && h('input', { type: 'text', inputMode: 'decimal', placeholder: '10.8.0.5', value: pro.far[c.id] ?? '', ariaLabel: 'Adresse à distance', onchange: () => { const a = far.value.trim(); if (!a) { delete pro.far[c.id]; pro.road = 'local'; } else if (validAddress(a)) { pro.far[c.id] = a; toast('Adresse enregistrée', 'ok'); } else { toast('Une adresse a quatre nombres, comme 10.8.0.5'); return; } save(); this.draw(); } });
    return [this.onoff('Mesures sur l’image', pro.measures, (x) => game.measure(x)), this.app.link.live ? rows : h('p.help', 'Les mesures apparaissent ici pendant une séance.'),
      c && h('div.set', h('div', h('strong', 'Jouer hors de la maison'), h('p', `Adresse de ${c.name} à travers votre VPN`)), far), c && h('p.help', 'Installez un VPN sur votre box ou un appareil resté chez vous, puis donnez ici l’adresse de la console. G PLAY PRO n’ouvre aucun port de votre box et n’utilise pas les serveurs de Sony.'),
      h('div.row', h('button', { onclick: () => game.share() }, icon('copy'), 'Partager le journal'), c && h('button', { onclick: (e) => { const b = e.currentTarget; if (!b.sure) { b.sure = true; b.lastChild.textContent = 'Confirmer l’oubli'; return; } if (this.app.link.console?.id === c.id) this.app.link.close(); consoles.forget(c.id); delete pro.far[c.id]; this.app.forgetPicture(c.id); save(); this.hide(); game.hide(); home.show(); } }, icon('trash'), 'Oublier ' + c.name)), h('p.help', 'Le journal ne contient ni clé, ni compte, ni adresse.')];
  }
  apropos() {
    return [h('p', `G PLAY PRO, version ${native.info.version}.`), h('p', 'Développé par Gentil Design.'), h('p.help', 'Application indépendante, sans lien avec Sony Interactive Entertainment. PlayStation, PS5, PS4, DualSense et DualShock sont des marques de leur propriétaire.'), h('p.help', 'La liaison avec la console reprend le travail du projet libre chiaki-ng, sous licence AGPL 3.0. Le code de G PLAY PRO est public, sous la même licence.'), h('div.row', h('button', { onclick: () => native.browse('github.com/gentildesign/G-PLAY') }, 'Voir le code source')),
      h('p.help', 'Cette application n’enregistre rien et n’envoie ni votre image ni vos commandes à personne d’autre que votre console. La dernière image du jeu reste dans cet appareil, pour l’accueil.')];
  }
}
