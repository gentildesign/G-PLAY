// Les réglages, en un seul écran à six onglets.
import { connect, disconnect, fullscreen, reconnect, refresh, toast, use } from './app.js';
import { consoles } from './consoles.js';
import { h, icon } from './dom.js';
import { finder, MEDIA, validAddress } from './finder.js';
import { PADS, PRESETS } from './layouts.js';
import { native } from './native.js';
import { ConsolePart } from './panel-console.js';
import { newProfile, profile, save, store } from './store.js';
import { calibrate, edit, test } from './tools.js';

const TABS = { connexion: ['Connexion', 'wifi'], manette: ['Manette', 'pad'], profils: ['Profils', 'profile'], commandes: ['Commandes', 'target'], vibrations: ['Vibrations', 'vibrate'], outils: ['Outils', 'test'] };
const info = native.info, apple = info.platform === 'ios' || info.system === 'ios', android = info.platform === 'android';

const field = (name, about, control) => h('div.field', h('div', h('span', name), about && h('small', about)), control);
const choice = (options, value, set, name) => h('div.choice', { role: 'radiogroup', ariaLabel: name }, Object.entries(options).map(([k, v]) => h('button' + (k === value ? '.on' : ''), { role: 'radio', ariaChecked: String(k === value), onclick: () => set(k) }, v)));
const toggle = (value, set, name) => h('button.toggle' + (value ? '.on' : ''), { role: 'switch', ariaChecked: String(!!value), ariaLabel: name, onclick: () => set(!value) }, h('i'));
function slider(min, max, step, value, format, set, name) {
  const out = h('output', format(value)), input = h('input', { type: 'range', min, max, step, value, ariaLabel: name, oninput: () => { const v = Number(input.value); out.textContent = format(v); fill(); set(v); } });
  const fill = () => input.style.setProperty('--p', (input.value - min) / (max - min) * 100 + '%'); fill(); return h('div.slider', input, out);
}
const percent = (v) => Math.round(v * 100) + ' %';

export class Panel {
  constructor(app) { this.app = app; this.tab = 'connexion'; this.isOpen = false; this.medium = null; this.box = new ConsolePart(this); this.side = null; }
  /** Montre d'abord ce qui a servi en dernier. Seule l'application Android sait parler à une console. */
  get onBox() { return native.sockets && (this.side ?? store.mode) === 'console'; }

  open(tab = this.tab) {
    this.tab = tab; if (this.isOpen) { this.draw(); return; }
    this.isOpen = true; this.app.surface.enabled = false; this.app.surface.controls.release();
    this.root = h('section.sheet', { role: 'dialog', ariaLabel: 'Réglages' }, this.nav = h('nav'), this.page = h('div.page'), h('button.round.shut', { onclick: () => this.close(), ariaLabel: 'Fermer' }, icon('close')));
    this.page.addEventListener('focusin', (e) => { clearTimeout(this.low); setTimeout(() => this.raise(e.target), 80); }); this.page.addEventListener('focusout', () => { clearTimeout(this.low); this.low = setTimeout(() => this.lower(), 600); });
    // Redessiner sous un doigt ferait perdre son toucher : ce que le réseau apprend attend qu'il se lève
    this.finger = -Infinity; this.late = false; this.root.addEventListener('pointerdown', () => { this.finger = performance.now(); }, true);
    for (const k of ['pointerup', 'pointercancel']) this.root.addEventListener(k, () => setTimeout(() => { this.finger = -Infinity; if (this.late) { this.late = false; this.refresh(); } }, 100), true);
    this.app.stage.append(this.root); this.draw();
  }

  close() { if (!this.isOpen) return; this.isOpen = false; this.side = null; finder.watch(false); consoles.watch(false); this.app.surface.enabled = true; const r = this.root; r.classList.add('out'); setTimeout(() => r.remove(), 200); refreshQuiet(this.app); }

  /** Couché, le clavier du téléphone couvre plus de la moitié de l'écran : le champ touché monte tout en haut, puis tout revient en place. */
  raise(input) {
    if (input !== document.activeElement || !input.matches('input[type=text]') || !(native.app || navigator.maxTouchPoints > 0)) return;   // « pointer: coarse » est faux sur les écrans qui acceptent aussi un stylet
    if (!this.page.classList.contains('typing')) { this.before = this.page.scrollTop; this.page.classList.add('typing'); }
    this.page.scrollTop = (input.closest('.manual') ?? input).offsetTop - this.page.offsetTop - 10;
  }
  lower() { if (!this.page.classList.contains('typing') || document.activeElement?.matches?.('input[type=text]')) return; this.page.classList.remove('typing'); this.page.scrollTop = this.before; }

  /** Redessine si c'est utile, sans couper une saisie en cours. */
  refresh() { if (performance.now() - this.finger < 1500) { this.late = true; return; } if (this.isOpen && this.tab === 'connexion' && !this.page.contains(document.activeElement?.closest?.('input'))) this.draw(); }

  draw() {
    const search = this.tab === 'connexion'; finder.watch(search && !this.onBox); consoles.watch(search && this.onBox);
    this.nav.replaceChildren(...Object.entries(TABS).map(([k, [name, i]]) => h('button' + (k === this.tab ? '.on' : ''), { onclick: () => { this.tab = k; this.draw(); this.page.scrollTop = 0; } }, icon(i), name)));
    const top = this.page.scrollTop; this.page.replaceChildren(...[this[this.tab]()].flat(3).filter((x) => x != null && x !== false)); this.page.scrollTop = top; this.lower();
  }

  // ------------------------------------------------------------ connexion

  connexion() {
    const pick = native.sockets && h('div.which', choice({ pc: 'Ordinateur', console: 'Console PS4 ou PS5' }, this.onBox ? 'console' : 'pc', (v) => { this.side = v; this.draw(); }, 'Jouer sur'));
    return [pick, this.onBox ? this.box.view() : this.computer()];
  }

  computer() {
    const conn = this.app.wire, on = conn.live, medium = conn.transport?.medium;
    const TEXT = {
      off: ['Aucun PC connecté', 'Ouvrez G PLAY Controller sur votre ordinateur, puis choisissez un chemin.'], ended: ['Déconnecté depuis le PC', 'Choisissez à nouveau votre ordinateur pour reprendre.'],
      connecting: ['Recherche du PC', 'Le PC et le téléphone doivent être sur le même réseau, avec G PLAY Controller ouvert sur le PC.'], waiting: ['Autorisez ce téléphone', `Cliquez sur « Autoriser » dans G PLAY Controller, sur ${conn.pcName || 'le PC'}. Une seule fois suffit.`],
      lost: ['Connexion coupée', 'La reprise est automatique dès que le PC répond.'], refused: ['Refusé par le PC', 'Sur le PC, ouvrez Téléphones et débloquez cet appareil.'], full: ['Quatre manettes déjà connectées', 'Déconnectez un téléphone sur le PC, puis réessayez.'],
      nodriver: ['Pilote de manette absent', 'Sur le PC, G PLAY Controller indique comment installer ViGEmBus.'], version: ['Versions différentes', 'Mettez à jour G PLAY Controller sur le PC et sur le téléphone.'],
    };
    const [title, about] = on ? [conn.pcName, `${MEDIA[medium] ?? 'Wi-Fi'}, ${conn.rtt.toFixed(1).replace('.', ',')} ms aller-retour${conn.player < 4 ? `, joueur ${conn.player + 1}` : ''}`] : TEXT[conn.state];
    const banner = h('div.banner', { 'data-state': conn.state }, h('i.dot'), h('div', h('strong', title), h('p', about)),
      on || ['connecting', 'waiting', 'lost'].includes(conn.state) ? h('button', { onclick: () => { disconnect(); this.draw(); } }, on ? 'Déconnecter' : 'Annuler') : (conn.state !== 'off' || !native.app) && h('button', { onclick: () => reconnect() }, 'Réessayer'));

    const state = {
      usb: android ? (finder.nets.some((n) => n.kind === 'usb') ? 'Prêt' : 'À activer') : info.cable === 'direct' ? (finder.cable ? 'Prêt' : 'Branchez le câble') : 'Par partage',
      wifi: !native.app || finder.nets.some((n) => n.kind !== 'usb' && n.kind !== 'bluetooth') ? 'Prêt' : 'Désactivé',
      bluetooth: info.bluetooth === 'direct' ? ({ permission: 'À autoriser', coupe: 'Désactivé' }[finder.bluetooth] ?? (finder.paired.length ? 'Prêt' : 'À associer')) : 'Par partage',
    };
    const wanted = this.medium ?? (on ? medium : finder.list[0]?.medium ?? 'wifi');
    const tiles = h('div.media', { role: 'tablist' }, ['usb', 'wifi', 'bluetooth'].map((k) => h('button' + (k === wanted ? '.on' : ''), { role: 'tab', ariaSelected: String(k === wanted), onclick: () => { this.medium = k; this.draw(); } }, icon(k), h('span', MEDIA[k], h('small' + (state[k] === 'Prêt' ? '.ok' : ''), on && medium === k ? 'Utilisé' : state[k])))));
    return [banner, tiles, h('div.way', this[wanted]())];
  }

  computers(medium, none) {
    const list = finder.list.filter((p) => p.medium === medium), { wire: conn, pc } = this.app;
    if (!list.length) return h('p.none', native.app && h('i.spin'), none);
    return h('div.pcs', list.map((p) => { const mine = conn.live && pc?.address === p.address; return h('button' + (mine ? '.on' : ''), { onclick: () => connect(p) }, icon('pc'), h('span', p.name, h('small', p.ready ? p.address : 'Pilote de manette absent')), mine && icon('check')); }));
  }

  wifi() {
    if (!native.app) return [h('p', 'Cette page vient de votre PC : la liaison est directe. Ajoutez-la à l’écran d’accueil pour la retrouver en plein écran', apple ? ' (bouton Partager, puis « Sur l’écran d’accueil »).' : '.'),
      info.system === 'android' && h('p', 'L’application ajoute la recherche automatique, le Bluetooth direct et des vibrations plus fines.'),
      info.system === 'android' && h('div.actions', this.app.apk && h('a.wide', { href: 'G-PLAY.apk', download: 'G-PLAY.apk' }, 'Télécharger l’application'), h('a.wide', { href: `gplay://pc/${location.hostname}/${this.app.code}` }, 'Ouvrir l’application'))];
    const input = h('input', { type: 'text', inputMode: 'decimal', placeholder: '192.168.1.20', ariaLabel: 'Adresse IP du PC', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const go = () => { const a = input.value.trim().replace(/,/g, '.'); if (!validAddress(a)) { toast('Adresse à quatre nombres, comme 192.168.1.20'); return; } input.blur(); connect({ pc: 'ip-' + a, name: a, address: a, medium: finder.mediumOf(a) }); };
    return [this.computers('wifi', 'Aucun PC trouvé pour l’instant. Le même Wi-Fi ou le point d’accès du téléphone convient.'), h('div.manual', h('label', 'Adresse IP'), input, h('button', { onclick: go }, 'Connecter'))];
  }

  usb() {
    const share = [h('ol', h('li', 'Branchez le téléphone au PC.'), h('li', 'Activez le partage de connexion ', apple ? '(Réglages, Partage de connexion).' : 'par USB dans les réglages.'), h('li', native.app ? 'Votre PC apparaît ici.' : 'Scannez de nouveau le QR code affiché sur le PC.')),
      native.app && h('button.wide', { onclick: () => native.openSettings('partage') }, 'Ouvrir les réglages'), h('p.note', 'Le PC peut alors utiliser Internet par le téléphone. Coupez les données mobiles si vous voulez les économiser : la manette marche sans elles.')];
    if (info.cable === 'direct') return [h('p', finder.cable ? 'Câble relié au PC.' : 'Branchez l’iPhone au PC et touchez « Se fier ». La liaison se fait seule, sans données mobiles. Le PC doit avoir iTunes ou l’application Appareils Apple.'), finder.cable && h('button.wide', { onclick: () => connect({ pc: 'cable', name: 'PC', medium: 'usb', stream: true }) }, 'Utiliser le câble')];
    return [native.app && this.computers('usb', 'En attente du câble et du partage de connexion USB.'), ...share];
  }

  bluetooth() {
    if (info.bluetooth === 'direct' && finder.bluetooth === 'permission') return [h('p', 'Android demande votre accord pour que G PLAY parle à un ordinateur associé.'), h('button.wide', { onclick: () => native.bluetoothAsk() }, icon('bluetooth'), 'Autoriser le Bluetooth')];
    if (info.bluetooth === 'direct' && finder.bluetooth === 'coupe') return [h('p', 'Le Bluetooth du téléphone est coupé.'), h('button.wide', { onclick: () => native.openSettings('bluetooth') }, 'Réglages Bluetooth')];
    if (info.bluetooth === 'direct') return [
      finder.paired.length ? h('div.pcs', finder.paired.map((p) => { const mine = this.app.wire.live && this.app.pc?.address === p.address; return h('button' + (mine ? '.on' : ''), { onclick: () => connect({ pc: 'bt-' + p.address, name: p.name, address: p.address, medium: 'bluetooth', stream: true }) }, icon('pc'), h('span', p.name, h('small', 'Associé')), mine && icon('check')); })) : h('p', 'Associez d’abord le téléphone et le PC dans les réglages Bluetooth, puis revenez ici.'),
      h('button.wide', { onclick: () => native.openSettings('bluetooth') }, 'Réglages Bluetooth'), h('p.note', 'Le Bluetooth répond moins vite que le Wi-Fi ou le câble. Gardez-le pour les jeux calmes ou sans réseau.')];
    return [h('p', apple ? 'iOS interdit aux applications de se présenter comme une manette Bluetooth. Le partage de connexion par Bluetooth marche à la place :' : 'Un navigateur n’a pas accès au Bluetooth. Le partage de connexion par Bluetooth marche à la place :'),
      h('ol', h('li', 'Associez le téléphone et le PC en Bluetooth.'), h('li', 'Activez le partage de connexion du téléphone.'), h('li', 'Sur le PC : icône Bluetooth, « Joindre un réseau personnel ».'), h('li', native.app ? 'Votre PC apparaît ici.' : 'Scannez de nouveau le QR code du PC.')), native.app && this.computers('bluetooth', 'En attente du partage Bluetooth.')];
  }

  // ------------------------------------------------------------ manette

  manette() {
    const p = profile(), set = (o) => { Object.assign(p, o); save(); refresh(); this.draw(); };
    return [h('div.kinds', Object.entries(PADS).map(([k, d]) => h('button' + (p.pad === k ? '.on' : ''), { ariaPressed: String(p.pad === k), onclick: () => set({ pad: k }) }, h('img', { src: `img/manette-${k}.webp`, alt: '' }), d.name))),
      field('Vue par les jeux comme', p.output === 'xbox' ? 'Reconnue par tous les jeux compatibles manette.' : 'Pour les jeux qui gèrent la manette PlayStation ; pavé tactile compris.', choice({ xbox: 'Xbox 360', ds4: 'DualShock 4' }, p.output, (v) => set({ output: v }), 'Type de manette pour Windows')),
      field('Disposition', PRESETS[p.preset]?.about, choice(Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, v.name])), p.preset, (v) => { p.moves[p.pad] = {}; set({ preset: v }); }, 'Disposition')),
      field('Taille', null, slider(0.75, 1.3, 0.01, p.size, percent, (v) => { p.size = v; save(); this.app.surface.layout(); }, 'Taille')), field('Opacité', null, slider(0.2, 1, 0.01, p.alpha, percent, (v) => { p.alpha = v; save(); this.app.surface.layout(); }, 'Opacité')),
      h('button.wide', { onclick: () => { this.close(); edit(this.app); } }, icon('move'), 'Déplacer et redimensionner les commandes')];
  }

  profils() {
    const cur = profile(), name = h('input', { type: 'text', value: cur.name, maxLength: 28, ariaLabel: 'Nom du profil', onchange: () => { cur.name = name.value.trim() || cur.name; save(); refresh(); this.draw(); } });
    const add = (p) => { store.profiles.push(p); use(p.id); this.draw(); }, free = (n) => { let k = n, i = 2; while (store.profiles.some((p) => p.name === k)) k = n + ' ' + i++; return k; };
    return [h('div.pcs', store.profiles.map((p) => h('button' + (p === cur ? '.on' : ''), { onclick: () => { use(p.id); this.draw(); } }, icon('pad'), h('span', p.name, h('small', `${PADS[p.pad].name}, ${PRESETS[p.preset]?.name.toLowerCase() ?? ''}`)), p === cur && icon('check')))),
      h('div.actions', h('button', { onclick: () => add(newProfile(free('Nouveau profil'), cur.pad)) }, icon('plus'), 'Nouveau'), h('button', { onclick: () => add({ ...JSON.parse(JSON.stringify(cur)), id: newProfile('x').id, name: free(cur.name) }) }, icon('copy'), 'Dupliquer'),
        store.profiles.length > 1 && h('button', { onclick: (e) => { const b = e.currentTarget; if (!b.sure) { b.sure = true; b.lastChild.textContent = 'Confirmer'; return; } store.profiles = store.profiles.filter((p) => p !== cur); use(store.profiles[0].id); this.draw(); } }, icon('trash'), 'Supprimer')),
      field('Nom', 'Donnez le même nom qu’un profil du PC : il s’activera tout seul avec le jeu.', name)];
  }

  // ------------------------------------------------------------ commandes

  commandes() {
    const p = profile(), stick = (id, name) => { const s = p[id], put = (o) => { Object.assign(s, o); save(); }; return h('fieldset', h('legend', name),
      field('Sensibilité', null, slider(0.5, 2, 0.05, s.sens, percent, (v) => put({ sens: v }), 'Sensibilité')), field('Zone morte', null, slider(0, 0.3, 0.01, s.dead, percent, (v) => put({ dead: v }), 'Zone morte')),
      field('Réponse', null, choice({ precise: 'Précise', lineaire: 'Linéaire', rapide: 'Rapide' }, s.curve, (v) => { put({ curve: v }); this.draw(); }, 'Réponse')), field('Suit le pouce', 'Le joystick naît là où vous posez le doigt.', toggle(s.float, (v) => { put({ float: v }); this.draw(); }, 'Suit le pouce'))); };
    return [field('Gâchettes', p.trigger === 'direct' ? 'À fond dès le premier contact.' : 'Plus le doigt descend, plus elles s’enfoncent.', choice({ progressif: 'Progressives', direct: 'Directes' }, p.trigger, (v) => { p.trigger = v; save(); this.draw(); }, 'Gâchettes')), stick('ls', 'Joystick gauche'), stick('rs', 'Joystick droit'),
      h('button.wide', { onclick: () => { this.close(); calibrate(this.app); } }, icon('target'), 'Calibrer les joysticks à mes pouces')];
  }

  vibrations() {
    if (!info.haptics) return h('p', apple ? 'Safari ne laisse pas un site faire vibrer l’iPhone. L’application iOS, elle, le peut.' : 'Cet appareil ne permet pas les vibrations.');
    return [field('Retour sous le doigt', 'Un petit coup net à chaque appui.', toggle(store.haptic, (v) => { store.haptic = v; save(); this.draw(); }, 'Retour sous le doigt')), store.haptic && field('Force du retour', null, choice({ 1: 'Légère', 2: 'Nette', 3: 'Forte' }, String(store.hapticPower), (v) => { store.hapticPower = Number(v); save(); native.tick(Number(v)); this.draw(); }, 'Force')),
      field('Vibrations du jeu', info.amplitude ? 'Le téléphone suit les deux moteurs de la manette.' : 'Cet appareil ne règle pas la force : elle est imitée par des impulsions.', slider(0, 200, 5, store.rumble, (v) => (v ? v + ' %' : 'Coupées'), (v) => { store.rumble = v; save(); }, 'Vibrations du jeu')),
      h('button.wide', { onclick: () => { const k = store.rumble / 100; native.rumble(Math.min(255, 200 * k), Math.min(255, 120 * k)); setTimeout(() => native.rumble(0, 0), 600); } }, icon('vibrate'), 'Essayer')];
  }

  outils() {
    const name = h('input', { type: 'text', value: store.name || info.name, maxLength: 28, ariaLabel: 'Nom de ce téléphone', onchange: () => { store.name = name.value.trim(); save(); refresh(); } });
    return [h('button.wide', { onclick: () => { this.close(); test(this.app); } }, icon('test'), 'Tester chaque commande'), h('button.wide', { onclick: () => { this.close(); calibrate(this.app); } }, icon('target'), 'Calibrer les joysticks'),
      field('Nom de ce téléphone', 'Affiché sur le PC.', name), field('Latence à l’écran', null, toggle(store.stats, (v) => { store.stats = v; save(); this.draw(); }, 'Latence à l’écran')), field('Connexion automatique', native.sockets ? 'Rejoint à l’ouverture le dernier PC, ou la console si elle est allumée.' : 'Rejoint le dernier PC à l’ouverture.', toggle(store.auto, (v) => { store.auto = v; save(); this.draw(); }, 'Connexion automatique')),
      !native.app && document.documentElement.requestFullscreen && h('button.wide', { onclick: () => { this.close(); fullscreen(); } }, 'Plein écran'), h('p.note', `G PLAY Controller ${info.version}. Développé par Gentil Design. Projet indépendant, sans lien avec Microsoft ni Sony.`),
      native.sockets && h('p.note', 'La liaison avec les consoles vient du projet libre chiaki-ng, licence AGPL 3. Code source : github.com/gentildesign/G-PLAY')];
  }
}
const refreshQuiet = (app) => app.surface.layout();
