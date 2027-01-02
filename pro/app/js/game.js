// L'écran de jeu : l'image de la console en plein écran, les commandes par-dessus, et ce qu'il faut savoir de la liaison.
// SPDX-License-Identifier: AGPL-3.0-only
import { h, icon } from '../../js/dom.js';
import { Surface } from '../../js/surface.js';
import { Screen } from '../../js/media/screen.js';
import { BIT, neutral } from '../../js/protocol.js';
import { native } from '../../js/native.js';
import { profile, save } from '../../js/store.js';
import { edit } from './editor.js';
import { merge } from './pads.js';
import { able, pro, sayView, viewFor } from './options.js';
import { PATH, WHY } from './texts.js';

const num = (v, n = 0) => (v ?? 0).toFixed(n).replace('.', ',');

export class Game {
  constructor(app) {
    this.app = app; this.touchState = neutral(); this.extra = neutral(); this.detail = []; this.editor = null; this.picture = false;
    this.root = h('section.game', { hidden: true }); this.canvas = h('canvas', { ariaLabel: 'Image de la console' }); this.surface = new Surface(app.stage, (s) => { this.touchState = s; if (s.buttons || s.f1 || this.surface.controls.touches.size) this.touched(); this.push(); });
    this.handle = h('button.handle.hud', { onclick: () => this.menu(true), ariaLabel: 'Menu du jeu' }, this.bars = h('i.bars', h('i'), h('i'), h('i'), h('i')), this.ping = h('span'), icon('menu'));
    this.measures = h('aside.measures.hud', { hidden: true }); this.veil = h('div.veil.hud', { hidden: true }); this.sheet = h('div.pause.hud', { hidden: true }); this.root.append(this.canvas, this.surface.root); this.surface.root.append(this.measures, this.handle, this.veil, this.sheet); app.stage.append(this.root);
    // Un doigt posé sur l'image ramène les commandes et le menu
    this.root.addEventListener('pointerdown', (e) => { this.wake(); if (e.pointerType === 'touch' && pro.show === 'auto' && !this.root.classList.contains('covered')) this.touched(); }); this.root.addEventListener('pointermove', () => this.wake(), { passive: true });
  }
  get link() { return this.app.link; }
  get open() { return !this.root.hidden; }

  // ------------------------------------------------------------ séance

  /** @param c console associée ; l'image et le son se préparent avant d'appeler la console */
  async play(c) {
    this.show(); this.console = c; this.picture = false; this.detail = []; this.history = []; this.shaped = null; this.slow = 0; const { link } = this;
    this.screen ??= new Screen(this.canvas, native.info.image, { stats: (s) => this.measured(s), shape: (w, hh) => this.shape(w, hh), started: (d) => { this.detail.push(`décodeur ${d.codec}, ${d.width} sur ${d.height}, ${d.hard ? 'puce' : 'processeur'}, son ${d.sound ? 'oui' : 'non'}`); }, problem: (n, more) => this.trouble(n, more), note: (t) => { if (this.detail.length < 60) this.detail.push(t); } }, native.mediaPull);
    const ready = this.screen.unlock({ volume: pro.volume / 100, reserve: pro.reserve }); if (pro.full) this.full(true); const view = viewFor(c.ps5); this.screen.kind = view.kind; link.view = view; link.media = this.screen; this.veiled(c.ready === false ? 'waking' : 'connecting'); await ready; if (!this.open) return; native.keepAwake(true); link.connect(this.app.road(c), c.ready === false);
  }
  show() { this.root.hidden = false; this.app.stage.dataset.screen = 'game'; this.surface.enabled = true; this.surface.build(); this.pads(); this.wake(); this.measure(pro.measures); this.status(); }
  hide() { this.root.hidden = true; this.app.stage.dataset.screen = ''; this.sheet.hidden = true; this.veil.hidden = true; clearTimeout(this.late); }
  /** Garde la dernière image pour l'accueil, puis raccroche proprement. */
  async leave({ rest = false } = {}) { if (this.picture) await this.app.keepPicture(this.canvas, this.console); if (rest) this.link.rest(); else this.link.close(); this.silence(); native.keepAwake(false); this.full(false); this.hide(); this.app.stage.querySelector('.toast')?.remove(); this.app.home.show(); }
  silence() { this.extra = neutral(); this.app.pads.rumble(0, 0); native.rumble(0, 0); }
  /** Reprend la séance avec les nouveaux réglages d'image. */
  again() { const c = this.console; this.link.close(); this.menu(false); this.play({ ...c, ready: true }); }
  full(on) { if (native.info.platform !== 'windows') return; if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}); }

  state(state, detail) {
    if (!this.open || this.editor) return; clearTimeout(this.late); this.status(); this.veiled(state, detail);
    if (state === 'on') { this.push(); this.late = setTimeout(() => { if (this.link.live && !this.shaped) this.veiled('dark'); }, 7000); } else { this.shaped = null; this.silence(); } if (['failed', 'ended'].includes(state)) { native.keepAwake(false); this.menu(false); }
  }
  shape(w, hh) { const first = !this.shaped; this.shaped = [w, hh]; this.picture = true; if (first) { clearTimeout(this.late); this.detail.push(`image ${w} sur ${hh} à l’écran`); this.veiled('shown'); } }

  trouble(name, more) {
    this.detail.push(`problème : ${name} ${more ?? ''}`); if (name === 'son') { this.app.toast('Le son ne peut pas être joué sur cet appareil'); return; }
    if (name === 'decodeur' && (pro.kind === 'h265' || (pro.size || able.best) > 720)) { const c = this.console; pro.kind = 'h264'; pro.size = 720; save(); this.app.toast('Format refusé par cet appareil : passage en 720p'); this.link.close(); this.play({ ...c, ready: true }); return; } this.veiled('dark');
  }

  /** Le voile dit où en est la liaison. Il s'efface quand l'image arrive. */
  veiled(state, detail = this.link.detail) {
    const v = this.veil, name = this.console?.name ?? 'la console', ps5 = this.console?.ps5, home = h('button', { onclick: () => this.leave() }, 'Accueil'), again = h('button.main', { onclick: () => this.play({ ...this.console, ready: undefined }) }, 'Réessayer');
    if (state === 'shown' || (state === 'on' && this.shaped)) { v.hidden = true; this.cover(); return; } const say = (title, about, ...more) => { v.hidden = false; v.dataset.state = state; v.replaceChildren(h('div', h('h2', title), about && h('p', about), h('div.row', more))); this.cover(); };
    if (state === 'connecting') say('Connexion à ' + name, sayView(viewFor(ps5)), h('button', { onclick: () => this.leave() }, 'Annuler'));
    else if (state === 'waking') say('Réveil de ' + name, 'Une console en veille met jusqu’à 40 secondes à répondre.', h('button', { onclick: () => this.leave() }, 'Annuler'));
    else if (state === 'on') say('Connecté à ' + name, 'L’image arrive.');
    else if (state === 'lost') say('Liaison coupée', 'La reprise est automatique dès que la console répond.', h('button', { onclick: () => this.leave() }, 'Arrêter'));
    else if (state === 'ended') say('La console s’est arrêtée', 'La séance est terminée.', home, h('button.main', { onclick: () => this.play({ ...this.console, ready: false }) }, 'La rallumer'));
    else if (state === 'failed') { const [t, a] = WHY[detail?.code] ?? ['Connexion impossible', 'Réessayez. Si cela continue, partagez le journal.']; say(t, a, home, h('button', { onclick: () => this.share() }, 'Partager le journal'), again); }
    else if (state === 'dark') say('Les commandes marchent, mais pas l’image', 'La console est reliée et vous pouvez la commander. Son image n’arrive pas ou ne peut pas être lue ici.', h('button', { onclick: () => { v.hidden = true; this.cover(); } }, 'Jouer sans image'), h('button', { onclick: () => this.share() }, 'Partager le journal'), again);
    else if (state === 'passcode') {
      const go = () => { if (/^\d{4}$/.test(input.value)) { input.blur(); this.link.passcode(input.value); } else this.app.toast('Le code a quatre chiffres'); }, input = h('input.code', { type: 'text', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', ariaLabel: 'Code d’accès à quatre chiffres', onkeydown: (e) => { if (e.key === 'Enter') go(); } });
      say('Code d’accès', detail?.wrong ? 'Code faux. Réessayez.' : `Votre compte est protégé par un code sur ${name}.`, h('button', { onclick: () => this.leave() }, 'Annuler'), input, h('button.main', { onclick: go }, 'Valider')); input.focus();
    }
  }

  /** Sous un menu ou un message, les commandes et les mesures s'effacent : on lit sans gêne. */
  cover() { this.root.classList.toggle('covered', !this.sheet.hidden || !this.veil.hidden); }

  // ------------------------------------------------------------ commandes

  push() { const { pads } = this.app, blocked = !this.sheet.hidden || this.app.settings.open || this.editor; this.link.push(merge(blocked ? [this.extra] : [this.touchState, pads.state, pads.keys, this.extra])); }
  /** Un appui bref demandé depuis le menu, pour les boutons que la manette n'a pas. */
  press(bit) { this.extra = { ...neutral(), buttons: 1 << BIT[bit] }; this.push(); setTimeout(() => { this.extra = neutral(); this.push(); }, 120); }
  /** La manette à l'écran s'efface quand une vraie manette sert, et revient au premier toucher. */
  pads(hand = this.hand) { this.hand = hand; const on = this.editor || pro.show === 'on' || (pro.show === 'auto' && (hand ?? (this.app.pads.name || !matchMedia('(pointer: coarse)').matches ? 'pad' : 'touch')) === 'touch'); this.surface.root.classList.toggle('bare', !on); this.surface.enabled = !!on && this.sheet.hidden; if (!on) this.surface.controls.release(); }
  touched() { if (this.hand !== 'touch') this.pads('touch'); }

  feedback(f) { if (f.large !== this.large || f.small !== this.small) { this.large = f.large; this.small = f.small; if (this.hand !== 'pad' || !this.app.pads.rumble(f.large, f.small)) native.rumble(pro.buzz ? f.large : 0, pro.buzz ? f.small : 0); } this.surface.color(f.color); }

  // ------------------------------------------------------------ par-dessus l'image

  wake() { this.root.classList.remove('calm'); clearTimeout(this.rest); this.rest = setTimeout(() => this.root.classList.add('calm'), 3000); }
  status() { const { link } = this; this.bars.dataset.q = link.quality; this.ping.textContent = link.live ? `${num(link.rtt, link.rtt < 10 ? 1 : 0)} ms` : ''; if (!this.measures.hidden) this.write(); }

  measured(s) {
    this.stats = s; this.history.push(s); if (this.history.length > 20) this.history.shift(); if (!this.measures.hidden) this.write(); this.app.settings.tick?.();
    // L'appareil jette des images plusieurs fois de suite : mieux vaut une image plus légère qu'une image en retard
    if (s.late > (this.wasLate ?? 0) && this.link.live && this.history.length > 5) { if (++this.slow === 3) this.app.toast('Cet appareil peine à suivre. Essayez une qualité plus basse.'); } this.wasLate = s.late;
  }
  measure(on) { pro.measures = on; save(); this.measures.hidden = !on; if (on) this.write(); }
  rows() {
    const s = this.stats ?? {}, { link } = this, sound = this.screen?.sound ?? {}; return [['Image', s.size ? s.size.replace('x', ' sur ') : 'aucune'], ['Reçues', `${num(s.received)} par seconde`], ['Affichées', `${num(s.shown)} par seconde`], ['Débit', `${num((s.rate ?? 0) / 1000, 1)} Mbit/s`], ['Paquets perdus', `${num((s.loss ?? 0) * 100, 1)} %`], ['Réparées, perdues', `${s.repaired ?? 0}, ${s.dropped ?? 0}`], ['Aller-retour', `${num(link.rtt, 1)} ms`], ['Irrégularité', `${num(s.jitter, 1)} ms`], ['Décodage', `${num(s.decode, 1)} ms, ${s.hard ? 'puce' : 'processeur'}${s.kept > 0 ? `, ${s.kept} en attente` : ''}`], ['Réserve de son', `${num(sound.level)} ms, ${sound.holes ?? 0} coupure${sound.holes > 1 ? 's' : ''}`]];
  }
  write() { this.measures.replaceChildren(...this.rows().map(([k, v]) => h('p', h('span', k), h('b', v)))); }

  menu(on) {
    const m = this.sheet; if (on === !m.hidden) return; m.hidden = !on; this.cover(); this.surface.controls.release(); this.pads(); this.push(); if (!on) { this.wake(); return; }
    const tap = (name, label, f, ico) => h('button.tile', { onclick: f }, h('span.disc', ico.length > 2 ? icon(ico) : h('b', ico)), label), send = (bit) => () => { this.menu(false); this.press(bit); }, muted = pro.volume === 0;
    m.replaceChildren(h('div.top', h('div', h('h2', this.console?.name ?? 'Console'), h('p', this.link.live ? `${this.shaped ? `${this.shaped[1]}p, ${num(this.stats?.shown)} images par seconde` : 'Sans image'}, ${num(this.link.rtt, 1)} ms` : 'Non reliée')), h('button.main', { onclick: () => this.menu(false) }, 'Reprendre')),
      h('div.tiles', tap('ps', 'Bouton PS', send('guide'), 'guide'), tap('create', 'Create', send('back'), 'create'), tap('options', 'Options', send('start'), 'menu'), tap('touch', 'Pavé tactile', send('touch'), 'view'), tap('son', muted ? 'Remettre le son' : 'Couper le son', () => { pro.volume = muted ? this.app.loud || 100 : ((this.app.loud = pro.volume), 0); save(); this.screen?.volume(pro.volume / 100); this.menu(false); }, 'sound'),
        tap('commandes', this.surface.root.classList.contains('bare') ? 'Montrer les commandes' : 'Cacher les commandes', () => { const bare = this.surface.root.classList.contains('bare'); pro.show = bare ? 'on' : 'off'; save(); this.menu(false); this.pads(); }, 'pad'), tap('deplacer', 'Déplacer les commandes', () => { this.menu(false); this.arrange(); }, 'move'), tap('mesures', pro.measures ? 'Cacher les mesures' : 'Montrer les mesures', () => { this.measure(!pro.measures); this.menu(false); }, 'test'),
        native.info.platform === 'windows' && tap('plein', document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran', () => { pro.full = !document.fullscreenElement; save(); this.full(pro.full); this.menu(false); }, 'screen'), tap('reglages', 'Réglages', () => { this.menu(false); this.app.settings.show(); }, 'gear')),
      h('div.row', h('button', { onclick: () => this.leave() }, 'Arrêter de jouer'), h('button', { onclick: () => this.leave({ rest: true }) }, 'Arrêter et mettre la console en veille')));
  }
  /** Touche « retour » : du plus proche au plus loin. */
  back() { if (this.editor) this.editor.close(); else if (!this.sheet.hidden) this.menu(false); else if (['failed', 'ended'].includes(this.link.state)) this.leave(); else this.menu(true); }

  /** Sans console reliée, les commandes se règlent sur un fond neutre. */
  arrange() { const alone = !this.open; if (alone) { this.show(); this.veil.hidden = true; this.cover(); } this.editor = edit(this.surface, () => { this.editor = null; this.root.classList.remove('arranging'); this.pads(); this.push(); if (alone) { this.hide(); this.app.home.show(); this.app.settings.show('commandes'); } }, this.app.toast); this.root.classList.add('arranging'); this.pads(); this.push(); }

  /** Ce qu'il faut pour comprendre une panne. Ni clé, ni compte, ni adresse, ni nom. */
  report() { const { link } = this, v = link.view; return [`G PLAY PRO ${native.info.version}, ${native.info.system}, ${/Chrom\w*\/[\d.]+/.exec(navigator.userAgent)?.[0] ?? 'navigateur inconnu'}`, `demandé : ${v ? `${v.width} sur ${v.height}, ${v.fps} images/s, ${v.rate} kbit/s, ${v.kind}` : 'rien'} ; puce : H.264 ${able.h264}, HEVC ${able.h265}`, `état : ${link.state} ${link.detail?.code ?? ''}`, ...link.journal, '', ...this.detail, ...this.history?.slice(-4).map((s) => JSON.stringify(s)) ?? []].join('\n'); }
  share() { native.share(this.report()); if (native.info.platform === 'windows') this.app.toast('Journal copié : collez-le dans un message', 'ok'); }
}
