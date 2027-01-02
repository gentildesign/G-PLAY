// L'accueil : la dernière image du jeu en fond, la console, et un seul grand bouton. L'association se fait ici aussi.
// SPDX-License-Identifier: AGPL-3.0-only
import { accountId } from '../../js/console/pairing.js';
import { consoles, ROADS } from '../../js/consoles.js';
import { h, icon, LOGO } from '../../js/dom.js';
import { validAddress } from '../../js/finder.js';
import { native } from '../../js/native.js';
import { save, store } from '../../js/store.js';
import { pro, sayView, viewFor } from './options.js';
import { PAIR, PATH } from './texts.js';

const PATIENCE = 4000;

export class Home {
  constructor(app) { this.app = app; this.root = h('section.home', { hidden: true }); this.step = null; this.form = { pin: '', name: store.psn }; app.stage.append(this.root); }
  get open() { return !this.root.hidden; }
  /** La console n'a pas encore eu le temps de répondre. */
  get early() { return performance.now() - this.since < PATIENCE; }
  show(step = null) { this.step = step ?? (store.consoles.length ? null : pro.seen ? { name: 'search' } : { name: 'welcome' }); this.root.hidden = false; this.app.stage.dataset.screen = 'home'; consoles.watch(true); this.since = performance.now(); clearTimeout(this.later); this.later = setTimeout(() => this.refresh(), PATIENCE + 50); this.draw(); }
  hide() { this.root.hidden = true; consoles.watch(false); }
  go(name, more) { this.step = name && { name, ...more }; this.problem = null; this.busy = false; this.draw(); }
  /** Redessine sans voler le champ où l'on écrit. */
  refresh() { if (!this.open) return; const a = document.activeElement; if (this.root.contains(a) && a.matches('input')) { this.stale = true; return; } this.draw(); }

  draw() { const s = this.step?.name ?? 'main', [main, side] = this[s](); this.root.dataset.step = s; this.root.replaceChildren(h('div.back', this.backdrop(s)), h('header', h('span.mark', { html: LOGO }, ), h('b', 'G PLAY PRO'), h('button.gear', { onclick: () => this.app.settings.show(), ariaLabel: 'Réglages' }, icon('gear'))), h('div.body', main), side && h('aside.side', side)); }
  backdrop(s) { const last = s === 'main' && this.app.lastPicture(this.chosen?.id); return last ? h('img', { src: last, alt: '' }) : h('div.glow', h('i')); }

  get chosen() { const list = consoles.list.filter((c) => c.paired); return list.find((c) => c.id === (this.pick ?? store.last_console)) ?? list[0] ?? null; }
  say(c) { const far = pro.road === 'far' && pro.far[c.id]; return far ? 'À distance' : c.away ? (this.early ? 'Recherche…' : 'Ne répond pas pour l’instant') : !c.ready ? 'En veille' : c.game ? `Allumée, ${c.game}` : 'Allumée'; }

  main() {
    const c = this.chosen; if (!c) return this.search(); const others = consoles.list.filter((x) => x.paired && x.id !== c.id), far = pro.far[c.id], { pads } = this.app, mute = c.away && !this.early && !(far && pro.road === 'far');
    return [[h('h1', c.name), h('p.state', { 'data-on': String(!c.away && !!c.ready) }, h('i.dot'), this.say(c), !c.away && c.road && pro.road !== 'far' && `, ${ROADS[c.road] ?? 'Wi-Fi'}`),
      far && h('div.switch', { role: 'group', ariaLabel: 'Chemin' }, [['local', 'À la maison'], ['far', 'À distance']].map(([k, t]) => h('button' + (pro.road === k ? '.on' : ''), { onclick: () => { pro.road = k; save(); this.draw(); } }, t))),
      h('button.start', { onclick: () => this.start(c) }, h('i.tri'), !c.away && !c.ready ? 'Réveiller et jouer' : 'Jouer'), mute && h('p.help', 'Allumez-la, ou vérifiez qu’elle est sur le même réseau que cet appareil.')],
    [others.map((x) => h('button.other', { onclick: () => { this.pick = x.id; this.draw(); } }, x.name, h('small', this.say(x)))), h('button.fact', { onclick: () => this.app.settings.show('image') }, icon('screen'), sayView(viewFor(c.ps5))), h('button.fact', { onclick: () => this.app.settings.show('manette') }, icon('pad'), pads.name || 'Aucune manette branchée'), h('button.fact', { onclick: () => this.go('search') }, icon('plus'), 'Ajouter une console')]];
  }
  start(c) { this.hide(); this.app.game.play(c); }

  welcome() {
    return [[h('h1', 'Votre PS5, sur cet écran'), h('p.lead', 'Jouez à vos jeux d’ici, avec l’image, le son et les commandes.'), h('ul.needs', h('li', 'La console allumée et sur le même réseau que cet appareil.'), h('li', 'La lecture à distance activée dans ', h('b', PATH(true)), '.'), h('li', 'Le pseudo de votre compte PlayStation. Aucun mot de passe.')), h('button.start', { onclick: () => { pro.seen = true; save(); this.go('search'); } }, 'Trouver ma console')]];
  }

  search() {
    const list = consoles.list.filter((c) => !c.away && !c.paired), paired = store.consoles.length > 0, go = () => { const a = input.value.trim().replace(/,/g, '.'); if (!validAddress(a)) { this.app.toast('Une adresse a quatre nombres, comme 192.168.1.30'); return; } input.blur(); consoles.manual.add(a); consoles.search.ask(a); this.app.toast('Question envoyée à ' + a); };
    const input = h('input', { type: 'text', inputMode: 'decimal', placeholder: '192.168.1.30', ariaLabel: 'Adresse IP de la console', autocomplete: 'off', value: this.typed ?? '', oninput: () => { this.typed = input.value; }, onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const pick = (c) => () => { if (!c.ready) { this.app.toast('Allumez d’abord la console'); return; } this.go(consoles.needsNumber(c) && !store.account ? 'account' : 'code', { c }); };
    return [[h('h1', list.length ? 'Choisissez votre console' : 'Recherche de la console'), list.length ? h('div.list', list.map((c) => h('button.found', { onclick: pick(c) }, icon('pad'), h('span', c.name, h('small', c.ready ? `${c.ps5 ? 'PS5' : 'PS4'} allumée, à associer` : 'En veille, à allumer d’abord'))))) : h('p.lead', 'Elle doit être allumée, sur le même Wi-Fi ou le même câble réseau que cet appareil.'),
      h('div.field', h('label', 'Ou son adresse IP'), input, h('button', { onclick: go }, 'Chercher')), paired && h('button.quiet', { onclick: () => this.go(null) }, 'Retour')]];
  }

  account() {
    const c = this.step.c, keep = (id) => { store.account = id; save(); this.go('code', { c }); this.app.toast('Compte enregistré', 'ok'); };
    const go = async () => {
      const name = input.value.trim(), direct = name.length !== 16 && accountId(name); if (direct) { keep(direct); return; } if (!/^[\w-]{3,16}$/.test(name)) { this.app.toast('Le pseudo a 3 à 16 lettres ou chiffres'); return; } if (this.busy) return; this.busy = true; this.problem = null; store.psn = this.form.name = name; save(); input.blur(); this.draw();
      const r = await consoles.account(name); this.busy = false; if (this.step?.name !== 'account') return; if (r.id) keep(r.id); else { this.problem = r.problem === 'service' ? 'Ce service de recherche ne répond pas en ce moment.' : 'Pseudo introuvable. Vérifiez-le, et que « Tout le monde » peut vous trouver dans vos réglages de confidentialité PlayStation.'; this.draw(); }
    };
    const input = h('input', { type: 'text', maxLength: 24, autocomplete: 'off', spellcheck: false, value: this.form.name ?? '', placeholder: 'Pseudo PlayStation', ariaLabel: 'Pseudo PlayStation', oninput: () => { this.form.name = input.value; }, onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    return [[h('h1', 'Votre compte PlayStation'), h('p.lead', 'La console veut savoir qui joue. Donnez le pseudo du compte ouvert sur la console. Aucun mot de passe n’est demandé.'), h('div.field', input, h('button.main', { onclick: go, disabled: this.busy }, this.busy ? 'Recherche…' : 'Continuer')), this.problem && h('p.warn', this.problem),
      this.problem && h('div.row', h('button', { onclick: () => native.browse('psnaccountid.com') }, 'Ouvrir un autre site'), h('button', { onclick: async () => { const id = await consoles.pasted(); if (id) keep(id); else this.app.toast('Aucun numéro de compte dans le texte copié'); } }, 'Coller le numéro')), this.problem && h('p.help', 'Sur l’autre site, cherchez votre pseudo et copiez « Encoded ID », douze signes finis par =.'), !this.problem && h('p.help', 'Le pseudo est envoyé à psn.flipscreen.games, un site indépendant de Sony, qui rend le numéro public du compte. Ce numéro reste ensuite dans cet appareil.'), h('button.quiet', { onclick: () => this.go('search') }, 'Retour')]];
  }

  code() {
    const c = this.step.c, old = !consoles.needsNumber(c), go = async () => {
      const pin = input.value.replace(/\D/g, ''), who = old ? name.value.trim() : store.account; if (pin.length !== 8) { this.app.toast('Le code a huit chiffres'); return; } if (!who) { this.app.toast('Indiquez le pseudo du compte'); return; } if (this.busy) return; this.busy = true; this.problem = null; input.blur(); this.draw();
      try { const k = await consoles.pair(c, who, pin); this.form.pin = ''; store.last_console = k.id; save(); this.pick = k.id; this.go(null); this.app.toast(`${k.name} est associée`, 'ok'); } catch (e) { this.busy = false; this.problem = PAIR[e.code]?.(c.ps5) ?? 'La console n’a pas répondu comme prévu. Gardez son écran ouvert, puis réessayez.'; this.draw(); }
    };
    const input = h('input.pin', { type: 'text', inputMode: 'numeric', maxLength: 9, autocomplete: 'off', value: this.form.pin, placeholder: '1234 5678', ariaLabel: 'Code à huit chiffres', oninput: () => { this.form.pin = input.value; }, onkeydown: (e) => { if (e.key === 'Enter') go(); } }), name = old && h('input', { type: 'text', maxLength: 16, autocomplete: 'off', value: store.psn, placeholder: 'Pseudo PlayStation', ariaLabel: 'Pseudo PlayStation', oninput: () => { store.psn = name.value; } });
    return [[h('h1', 'Associer ' + c.name), h('ol.steps', h('li', 'Sur la console, ouvrez ', h('b', PATH(c.ps5)), '.'), h('li', `Activez la lecture à distance, puis choisissez « ${c.ps5 ? 'Associer un appareil' : 'Ajouter un appareil'} ».`), h('li', 'Tapez ici les huit chiffres affichés sur la télévision.')), h('div.field', name, input, h('button.main', { onclick: go, disabled: this.busy }, this.busy ? 'Association…' : 'Associer')), this.problem && h('p.warn', this.problem), h('div.row', h('button.quiet', { onclick: () => this.go('search') }, 'Retour'), !old && h('button.quiet', { onclick: () => { store.account = ''; save(); this.go('account', { c }); } }, 'Changer de compte'), h('p.help', 'À faire une seule fois.'))]];
  }
}
