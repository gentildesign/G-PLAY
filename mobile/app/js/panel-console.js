// La partie « Console » de l'onglet Connexion : trouver sa PS4 ou sa PS5, l'associer une fois, s'y connecter.
import { connectConsole, disconnect, reconnect, toast } from './app.js';
import { accountId } from './console/pairing.js';
import { consoles, isCable, ROADS } from './consoles.js';
import { h, icon } from './dom.js';
import { finder, validAddress } from './finder.js';
import { native } from './native.js';
import { save, store } from './store.js';

const PATH = { true: ['Paramètres', 'Système', 'Lecture à distance'], false: ['Paramètres', 'Paramètres de connexion de lecture à distance'] };
const path = (ps5) => h('b', PATH[ps5].join(' › '));
const WHY = {
  refus: ['La console refuse la connexion', 'Activez la lecture à distance dans ses paramètres, puis réessayez.'], attente: ['Console injoignable', 'Vérifiez qu’elle est allumée et sur le même réseau que le téléphone.'], reseau: ['Console injoignable', 'Vérifiez qu’elle est allumée et sur le même réseau que le téléphone.'],
  oubliee: ['Association à refaire', 'La console ne reconnaît plus ce téléphone. Oubliez-la ci-dessous, puis associez-la de nouveau.'], occupee: ['Console déjà prise', 'Un autre appareil utilise la lecture à distance. Arrêtez-le, puis réessayez.'], version: ['Version non reconnue', 'Mettez à jour le logiciel de la console, puis réessayez.'],
  plantage: ['La lecture à distance s’est arrêtée', 'Redémarrez la console, puis réessayez.'], prise: ['Code non donné', 'Réessayez et tapez le code d’accès de votre compte.'], ferme: ['La console a fermé la liaison', 'Elle bloque peut-être la lecture à distance pour ce jeu. Revenez à son accueil, puis réessayez.'],
};
const PAIR = {
  ecran: (c) => ['La console n’attend pas d’appareil. Ouvrez ', path(c.ps5), ', « Associer un appareil », et gardez cet écran affiché.'], code: () => 'Code refusé. Vérifiez les huit chiffres : la console en donne un nouveau à chaque ouverture.',
  reseau: () => 'Console injoignable. Vérifiez qu’elle est allumée et sur le même réseau que le téléphone.', attente: () => 'Console injoignable. Vérifiez qu’elle est allumée et sur le même réseau que le téléphone.',
  compte: () => 'Ce compte n’est pas celui de la console. Changez-le ci-dessus.', refus: () => 'La console refuse. Activez d’abord la lecture à distance dans ses paramètres.',
};
/** Deux touchers pour ce qui ne se rattrape pas d'un geste. */
const sure = (label, again, f, ico) => h('button', { onclick: (e) => { const b = e.currentTarget; if (b.sure) f(); else { b.sure = true; b.lastChild.textContent = again; } } }, ico && icon(ico), label);

export class ConsolePart {
  constructor(panel) { this.panel = panel; this.road = null; this.pairing = null; this.form = { name: store.psn, pin: '', pass: '' }; this.problem = null; this.busy = false; }
  get link() { return this.panel.app.link; }
  draw() { this.panel.draw(); }

  view() { if (this.pairing) return store.account || !consoles.needsNumber(this.pairing) ? this.code() : this.account(); return [this.banner(), this.link.state === 'passcode' && this.passcode(), this.tiles(), h('div.way', this.way()), this.end()]; }

  banner() {
    const { link } = this, on = link.live, name = link.pcName || 'la console', TEXT = {
      off: ['Aucune console connectée', 'Le téléphone parle directement à votre PS4 ou votre PS5, sans ordinateur.'], ended: ['La console s’est arrêtée', 'Touchez-la ci-dessous pour reprendre.'], connecting: ['Connexion à ' + name, 'Quelques secondes suffisent.'],
      waking: ['Réveil de ' + name, 'Une console en veille met jusqu’à 40 secondes à répondre.'], lost: ['Connexion coupée', 'La reprise est automatique dès que la console répond.'], passcode: ['Code d’accès demandé', `Votre compte est protégé sur ${name}.`], failed: WHY[link.detail?.code] ?? ['Connexion impossible', 'Réessayez. Si cela continue, partagez le journal ci-dessous.'] };
    const [title, about] = on ? [link.pcName, `${ROADS[link.transport.medium] ?? 'Wi-Fi'}, ${link.rtt.toFixed(1).replace('.', ',')} ms aller-retour`] : TEXT[link.state];
    return h('div.banner', { 'data-state': link.state }, h('i.dot'), h('div', h('strong', title), h('p', about)), on || ['connecting', 'waking', 'lost', 'passcode'].includes(link.state) ? h('button', { onclick: () => { disconnect(); this.draw(); } }, on ? 'Déconnecter' : 'Annuler') : link.state === 'failed' && link.console && h('button', { onclick: () => reconnect() }, 'Réessayer'));
  }

  passcode() {
    const send = () => { if (!/^\d{4}$/.test(input.value)) { toast('Quatre chiffres'); return; } this.form.pass = ''; input.blur(); this.link.passcode(input.value); };
    const input = h('input', { type: 'text', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', value: this.form.pass, ariaLabel: 'Code d’accès à quatre chiffres', oninput: () => { this.form.pass = input.value; }, onkeydown: (e) => { if (e.key === 'Enter') send(); } });
    return h('div.manual', h('label', 'Code'), input, h('button', { onclick: send }, 'Valider'), this.link.detail?.wrong && h('span.warn', 'Code faux'));
  }

  tiles() {
    const has = (f) => finder.nets.some((n) => f(n.kind)), best = consoles.list.find((c) => !c.away); this.shown = this.road ?? (this.link.live || best ? (isCable((this.link.live ? this.link.transport.medium : best.road)) ? 'usb' : 'wifi') : 'wifi');
    const tile = (k, name, state) => h('button' + (k === this.shown ? '.on' : ''), { role: 'tab', ariaSelected: String(k === this.shown), onclick: () => { this.road = k; this.draw(); } }, icon(k), h('span', name, h('small' + (state === 'Prêt' ? '.ok' : ''), state)));
    return h('div.media.two', { role: 'tablist' }, tile('wifi', 'Wi-Fi', has((k) => !isCable(k) && k !== 'bluetooth') ? 'Prêt' : 'Désactivé'), tile('usb', 'Câble', has(isCable) ? 'Prêt' : 'À brancher'));
  }

  way() {
    const cable = this.shown === 'usb', { link } = this, list = consoles.list.filter((c) => c.away || isCable(c.road) === cable);
    const about = (c) => (link.live && link.console?.id === c.id ? 'Connectée' : c.away ? 'Associée, ne répond pas pour l’instant' : !c.paired ? (c.ready ? 'À associer' : 'En veille, à allumer avant l’association') : c.ready ? 'Allumée' : 'En veille, touchez pour la réveiller') + (c.game && c.ready ? `, ${c.game}` : '');
    const pick = (c) => () => { if (c.paired) connectConsole(c); else if (!c.ready) toast('Allumez d’abord la console'); else { this.pairing = c; this.problem = null; this.form.pin = ''; this.draw(); } };
    const rows = list.length ? h('div.pcs', list.map((c) => { const mine = link.live && link.console?.id === c.id; return h('button' + (mine ? '.on' : ''), { onclick: pick(c) }, icon('pad'), h('span', c.name, h('small', about(c))), mine && icon('check')); })) : h('p.none', h('i.spin'), cable ? 'En attente d’une console au bout du câble.' : 'Aucune console trouvée pour l’instant. Elle doit être allumée, sur le même Wi-Fi ou sur le point d’accès du téléphone.');
    const go = () => { const a = input.value.trim().replace(/,/g, '.'); if (!validAddress(a)) { toast('Adresse à quatre nombres, comme 192.168.1.30'); return; } input.blur(); consoles.manual.add(a); consoles.search.ask(a); toast('Question envoyée à ' + a); };
    const input = h('input', { type: 'text', inputMode: 'decimal', placeholder: '192.168.1.30', ariaLabel: 'Adresse IP de la console', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    if (!cable) return [rows, h('div.manual', h('label', 'Adresse IP'), input, h('button', { onclick: go }, 'Chercher')), h('p.note', 'Pas de box ? Activez le point d’accès du téléphone et connectez-y la console.')];
    if (list.some((c) => !c.away)) return rows;
    return [rows, h('p', 'Une console n’écoute pas une manette de téléphone par sa prise USB. Le câble qui marche est un câble réseau :'), h('ol', h('li', 'Branchez un adaptateur USB-C vers Ethernet sur le téléphone.'), h('li', 'Reliez-le à la prise LAN de la console avec un câble réseau.'), h('li', 'Activez « Partage de connexion Ethernet » (Android 11 ou plus récent).'), h('li', 'Sur la console, choisissez le réseau par câble.')),
      h('button.wide', { onclick: () => native.openSettings('partage') }, 'Ouvrir les réglages'), h('p.note', 'Un câble USB direct entre le téléphone et la console peut être essayé avec le partage par USB, mais les consoles l’ignorent en général.')];
  }

  end() {
    const { link } = this, c = !link.transport && consoles.list.find((x) => x.paired);
    return h('div.actions', link.live && sure('Mettre en veille', 'Confirmer la mise en veille', () => link.rest()), c && sure('Oublier ' + c.name, 'Confirmer', () => { consoles.forget(c.id); this.draw(); }, 'trash'), link.journal.length > 0 && h('button', { onclick: () => native.share(this.report()) }, icon('copy'), 'Partager le journal'));
  }
  /** Ce qu'il faut pour comprendre une panne. Ni clé, ni numéro de compte, ni adresse. */
  report() { const { link } = this; return [`G PLAY ${native.info.version}, ${native.info.name}`, 'réseaux : ' + (finder.nets.map((n) => n.kind).join(', ') || 'aucun'), 'état : ' + link.state + (link.detail?.code ? ' ' + link.detail.code : ''), ...link.journal].join('\n'); }

  // ------------------------------------------------------------ association, une seule fois

  title(text) { return h('div.banner', h('i.dot'), h('div', h('strong', text)), h('button', { onclick: () => { this.pairing = null; this.problem = null; this.draw(); } }, 'Annuler')); }
  tell(...problem) { this.problem = problem; this.busy = false; if (this.panel.isOpen) this.draw(); }

  account() {
    const find = async () => {
      const name = input.value.trim(), direct = name.length !== 16 && accountId(name); if (direct) { keep(direct); return; } if (!/^[\w-]{3,16}$/.test(name)) { toast('Le pseudo a 3 à 16 lettres ou chiffres'); return; } if (this.busy) return; this.busy = true; this.problem = null; store.psn = name; save(); input.blur(); this.draw();
      const r = await consoles.account(name); if (r.id) { store.account = r.id; save(); this.tell(); this.problem = null; this.draw(); toast('Compte trouvé', 'ok'); } else this.tell(r.problem === 'service' ? 'Ce service de recherche ne répond pas en ce moment.' : 'Pseudo introuvable. Vérifiez-le, et que « Tout le monde » peut vous trouver dans vos réglages de confidentialité PlayStation.');
    };
    const keep = (id) => { store.account = id; save(); this.form.name = store.psn; this.problem = null; this.draw(); toast('Compte enregistré', 'ok'); };
    const input = h('input', { type: 'text', maxLength: 20, autocomplete: 'off', autocapitalize: 'none', spellcheck: false, value: this.form.name, placeholder: 'Pseudo PlayStation', ariaLabel: 'Pseudo ou numéro de compte', oninput: () => { this.form.name = input.value; }, onkeydown: (e) => { if (e.key === 'Enter') find(); } });
    const paste = async () => { const id = await consoles.pasted(); if (!id) { toast('Le texte copié ne contient pas de numéro de compte'); return; } keep(id); };
    return [this.title('Votre compte PlayStation'), h('p', 'La console veut savoir à qui appartient ce téléphone. Donnez le pseudo du compte ouvert sur la console ; aucun mot de passe n’est demandé.'),
      h('div.manual', input, h('button', { onclick: find, disabled: this.busy }, this.busy ? 'Recherche…' : 'Chercher')), this.problem && h('p.warn', this.problem),
      this.problem && h('ol', h('li', 'Ouvrez l’autre site et cherchez votre pseudo.'), h('li', 'Copiez « Encoded ID », une suite de 12 signes finie par =.'), h('li', 'Revenez ici et touchez « Coller le numéro ».')),
      h('div.actions', this.problem && h('button', { onclick: () => native.browse('psnaccountid.com') }, 'Ouvrir l’autre site'), h('button', { onclick: paste }, icon('copy'), 'Coller le numéro')),
      h('p.note', 'Le pseudo est envoyé à psn.flipscreen.games, un site indépendant de Sony, qui rend le numéro public du compte. Il reste ensuite dans le téléphone.')];
  }

  code() {
    const c = this.pairing, old = !consoles.needsNumber(c), who = old ? this.form.name.trim() : store.account;
    const go = async () => {
      const pin = input.value.replace(/\D/g, ''); if (pin.length !== 8) { toast('Le code a huit chiffres'); return; } if (old && !who) { toast('Indiquez le pseudo du compte'); return; } if (this.busy) return; this.busy = true; this.problem = null; input.blur(); this.draw();
      try { const k = await consoles.pair(c, who, pin); this.busy = false; this.pairing = null; this.form.pin = ''; store.psn = this.form.name.trim(); save(); connectConsole(k); this.draw(); }
      catch (e) { this.link.log(`association : ${e.message}`); this.tell(...[(PAIR[e.code]?.(c) ?? 'La console n’a pas répondu comme prévu. Gardez son écran ouvert, puis réessayez.')].flat()); }
    };
    const input = h('input.pin', { type: 'text', inputMode: 'numeric', maxLength: 9, autocomplete: 'off', value: this.form.pin, placeholder: '1234 5678', ariaLabel: 'Code à huit chiffres', oninput: () => { this.form.pin = input.value; }, onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const name = old && h('input', { type: 'text', maxLength: 16, autocomplete: 'off', value: this.form.name, placeholder: 'Pseudo PlayStation', ariaLabel: 'Pseudo PlayStation', oninput: () => { this.form.name = name.value; }, onchange: () => { store.psn = name.value.trim(); save(); this.draw(); } });
    return [this.title('Associer ' + c.name), h('ol', h('li', 'Sur la console, ouvrez ', path(c.ps5), '.'), h('li', c.ps5 ? 'Activez la lecture à distance, puis choisissez « Associer un appareil ».' : 'Activez la lecture à distance, puis choisissez « Ajouter un appareil ».'), h('li', 'Tapez ici les huit chiffres affichés sur la télévision.')),
      h('div.manual', name, input, h('button.main', { onclick: go, disabled: this.busy }, this.busy ? 'Association…' : 'Associer')), this.problem && h('p.warn', this.problem),
      !old && h('div.actions', h('button', { onclick: () => { store.account = ''; save(); this.problem = null; this.draw(); } }, `Changer de compte${store.psn ? ` (${store.psn})` : ''}`)), h('p.note', 'À faire une seule fois. Le code change à chaque ouverture de cet écran.')];
  }
}
