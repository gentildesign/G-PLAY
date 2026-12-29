// Assemble l'application : accueil, manette, connexion automatique, écrans.
import { Connection } from './connection.js';
import { h, icon, wordmark } from './dom.js';
import { finder, MEDIA } from './finder.js';
import { PADS } from './layouts.js';
import { native } from './native.js';
import { flush, keyBytes, profile, rememberPc, save, store } from './store.js';
import { Surface } from './surface.js';
import { SocketTransport } from './transports.js';
import { Panel } from './panel.js';

const stage = document.getElementById('stage'), safe = document.getElementById('safe');
const code = Number(new URLSearchParams(location.hash.slice(1)).get('c')) || Number(native.info.open?.split('/')[1]) || 0;
if (code) history.replaceState(null, '', location.pathname);

export const app = { stage, code, pc: null, conn: null, surface: null, panel: null, status: 'off' };

// ---------------------------------------------------------------- connexion

const identity = () => { const p = profile(); return { key: keyBytes(), code: app.code, layout: PADS[p.pad].code, output: p.output === 'ds4' ? 1 : 0, platform: { android: 1, ios: 2 }[native.info.platform] ?? 3, name: store.name || native.info.name, setup: p.name }; };

const conn = app.conn = new Connection({
  state(state, detail) {
    const before = app.status; app.status = state;
    if (state === 'on') { native.keepAwake(true); native.rumble(0, 0); if (before !== 'on') toast(`Connecté à ${conn.pcName}`, 'ok'); if (app.pc) rememberPc({ ...app.pc, name: conn.pcName }); }
    if (state === 'lost' && before === 'on') toast('Connexion coupée, reprise en cours');
    if (state === 'ended') { native.keepAwake(false); toast('Déconnecté depuis le PC'); }
    hud(); app.panel.refresh(); if (detail?.slow) app.panel.refresh();
  },
  stats() { hud(); },
  feedback(f) {
    const k = store.rumble / 100, large = Math.min(255, f.large * k), small = Math.min(255, f.small * k);
    // Le PC répète l'état des moteurs : on n'agit que sur un changement
    if (large !== app.large || small !== app.small) { app.large = large; app.small = small; native.rumble(Math.round(large), Math.round(small)); }
    app.surface.color(f.color);
  },
  echo(e) { app.tool?.echo?.(e); },
  profile(name) {
    // Un profil du PC s'active avec son jeu : celui du même nom suit sur le téléphone
    const twin = name && store.profiles.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (twin && twin.id !== store.active) { app.before = store.active; use(twin.id); toast('Profil ' + twin.name); } else if (!name && app.before) { const b = app.before; app.before = null; if (store.profiles.some((p) => p.id === b)) use(b); }
  },
  // Toujours coupé après quelques secondes : l'adresse du PC a peut-être changé
  async search() {
    if (!native.app || !app.pc || app.pc.stream || conn.state === 'waiting') return;
    finder.scan(); const twin = finder.list.find((p) => p.pc === app.pc.pc && p.address !== app.pc.address);
    if (twin) connect(twin);
  },
});

export function connect(pc) { app.pc = pc; conn.connect(finder.transport(pc), identity()); }
export function disconnect() { app.pc = null; conn.close(); native.rumble(0, 0); native.keepAwake(false); }
export function reconnect() { if (!native.app) conn.connect(new SocketTransport(location.host), identity()); else if (app.pc) connect(app.pc); }

async function autoConnect() {
  if (conn.transport) return true;
  const a = await finder.automatic(); if (!a) return false;
  app.pc = a.pc; conn.connect(a.transport, identity()); return true;
}

// ---------------------------------------------------------------- profils

/** Applique le profil actif à l'écran et au PC. */
export function refresh() { app.surface.build(); conn.update(identity()); hud(); }
export function use(id) { store.active = id; save(); refresh(); app.panel.refresh(); }

// ---------------------------------------------------------------- écrans

export function toast(text, kind = '') {
  const t = h('div.toast' + (kind && '.' + kind), { role: 'status' }, text); stage.querySelector('.toast')?.remove(); stage.append(t);
  setTimeout(() => t.classList.add('out'), 2200); setTimeout(() => t.remove(), 2600);
}

const LABEL = { off: 'Connecter un PC', connecting: 'Recherche du PC', waiting: 'Autoriser sur le PC', lost: 'Reconnexion', refused: 'Refusé par le PC', full: 'PC complet', nodriver: 'Pilote absent', version: 'Mise à jour requise', ended: 'Connecter un PC' };
const hudNodes = {};
function buildHud() {
  const n = hudNodes;
  n.root = h('div.hud',
    n.link = h('button.link', { onclick: () => app.panel.open('connexion'), ariaLabel: 'Connexion' }, n.bars = h('i.bars', h('i'), h('i'), h('i'), h('i')), n.text = h('span')),
    h('div.row', n.battery = h('span.battery', n.level = h('i')), n.gear = h('button.round', { onclick: () => app.panel.open('manette'), ariaLabel: 'Réglages' }, icon('gear'))));
  app.surface.root.append(n.root);
}
function hud() {
  const n = hudNodes; if (!n.root) return; const on = conn.live;
  n.root.dataset.state = conn.state; n.bars.dataset.q = conn.quality;
  n.text.textContent = on ? (store.stats ? `${conn.rtt < 10 ? conn.rtt.toFixed(1).replace('.', ',') : Math.round(conn.rtt)} ms` : conn.player < 4 ? 'Joueur ' + (conn.player + 1) : 'Connecté') : LABEL[conn.state];
  n.link.title = on ? `${conn.pcName}, ${MEDIA[conn.transport?.medium] ?? 'Wi-Fi'}` : '';
  const known = conn.battery <= 100; n.battery.hidden = !known; if (known) { n.level.style.width = conn.battery + '%'; n.battery.dataset.low = conn.battery < 20 && !conn.charging; n.battery.title = conn.battery + ' %'; n.battery.ariaLabel = `Batterie ${conn.battery} %`; }
}

function home() {
  const pick = (id) => async (e) => {
    const p = profile(); p.pad = id; if (id === 'xbox') p.output = 'xbox'; store.chosen = true; save();
    stage.style.setProperty('--accent', id === 'xbox' ? '#7bd65a' : '#5b8cff'); native.tick(2);
    root.classList.add('leaving', 'to-' + id); play(); setTimeout(() => root.remove(), 420);
    fullscreen(); if (app.target) { follow(app.target + '/' + app.code); return; } if (!(await autoConnect())) app.panel.open('connexion');
  };
  const side = (id) => h('button.side.' + id, { onclick: pick(id), ariaLabel: 'Manette ' + PADS[id].name }, h('img', { src: `img/manette-${id}.webp`, alt: '', draggable: false }), h('b', PADS[id].name));
  const root = h('section.home', h('header', wordmark(), h('p', 'Choisissez votre manette')), side('xbox'), side('ps'));
  stage.append(root);
}

export function play() { if (app.surface.root.isConnected) return; stage.prepend(app.surface.root); app.surface.build(); hud(); }

export function fullscreen() { if (native.app || document.fullscreenElement || !document.documentElement.requestFullscreen) return; document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); }

// ---------------------------------------------------------------- taille de l'écran

function fit() {
  const w = innerWidth, hh = innerHeight, turned = hh > w && !native.app;   // tenu droit dans un navigateur : la page se tourne
  stage.classList.toggle('turned', turned); stage.style.width = (turned ? hh : w) + 'px'; stage.style.height = (turned ? w : hh) + 'px';
  const s = getComputedStyle(safe), [t, r, b, l] = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(s['padding' + k]) || 0), v = turned ? [r, b, l, t] : [t, r, b, l];
  ['--st', '--sr', '--sb', '--sl'].forEach((k, i) => stage.style.setProperty(k, v[i] + 'px'));
  if (app.surface?.root.isConnected) app.surface.layout();
}
addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));

// ---------------------------------------------------------------- démarrage

app.surface = new Surface(stage, (s) => conn.push(s));
app.panel = new Panel(app);
buildHud(); finder.begin(); finder.change = () => app.panel.refresh();

native.on('battery', (level, charging) => { conn.battery = level; conn.charging = charging; hud(); });
if (native.info.battery != null) { conn.battery = native.info.battery; conn.charging = !!native.info.charging; }
else navigator.getBattery?.().then((b) => { const f = () => { conn.battery = Math.round(b.level * 100); conn.charging = b.charging; hud(); }; f(); b.onlevelchange = b.onchargingchange = f; });
// L'iPhone branché ouvre lui-même la liaison
native.on('usb-open', () => { if (!conn.live && store.auto && conn.transport?.kind !== 'usb') connect({ pc: 'cable', name: 'PC', medium: 'usb', stream: true }); });
let back = -9999;
native.on('back', () => { if (app.tool) app.tool.close(); else if (app.panel.isOpen) app.panel.close(); else if (performance.now() - back < 2000) native.quit(); else { back = performance.now(); toast('Encore une fois pour quitter'); } });
// Lien « Ouvrir l'application » de la page du PC : adresse et code suffisent
const follow = (target) => { const [address, c] = target.split('/'); app.code = Number(c); if (!store.chosen) { app.target = address; return; } app.panel.close(); connect({ pc: 'ip-' + address, name: address, address, medium: finder.mediumOf(address) }); };
native.on('open', follow);
if (!native.app) fetch('application.json').then((r) => r.ok && r.json()).then((o) => { app.apk = !!o?.apk; app.panel.refresh(); }).catch(() => {});
native.on('safe', fit);
addEventListener('pagehide', () => { flush(); conn.close(); });

fit();
if (native.info.open) follow(native.info.open);
if (store.chosen) { play(); if (store.auto && !app.pc) autoConnect().then((ok) => { if (!ok) app.panel.open('connexion'); }); } else home();
// Pour les essais automatiques
window.gplay = { app, store, finder, native };
