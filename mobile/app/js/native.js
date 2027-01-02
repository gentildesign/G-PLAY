// Pont vers l'application Android ou iOS. Dans un simple navigateur, chaque fonction dit franchement ce qu'elle ne peut pas faire.
// Côté système : window.GPlayNative (Android) ou webkit.messageHandlers.gplay (iOS) ; window.GPLAY_INFO est rempli avant la page.
const android = globalThis.GPlayNative ?? null, ios = globalThis.webkit?.messageHandlers?.gplay ?? null, app = !!(android || ios);
const listeners = {};
// Les octets voyagent en texte, un caractère par octet : le plus rapide à travers le pont
const pack = (b) => String.fromCharCode.apply(null, b), unpack = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const call = (name, ...a) => { if (android) return android[name]?.(...a); ios?.postMessage([name, ...a]); };
const browser = () => {
  const ua = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return { platform: 'web', system: apple ? 'ios' : /Android/.test(ua) ? 'android' : 'autre', name: apple ? (/iPad|Macintosh/.test(ua) ? 'iPad' : 'iPhone') : /Android/.test(ua) ? 'Téléphone Android' : 'Navigateur', haptics: !!navigator.vibrate, amplitude: false, bluetooth: 'non', cable: 'non', version: '1.0' };
};

export const native = {
  app, info: globalThis.GPLAY_INFO ?? browser(),
  on(name, f) { (listeners[name] ??= new Set()).add(f); return () => listeners[name].delete(f); },
  emit(name, ...a) { for (const f of [...(listeners[name] ?? [])]) f(...a); },
  udpSend(address, port, b) { call('udpSend', address, port, pack(b)); },
  /** Appelle tous les PC des réseaux du téléphone ; les réponses arrivent par « udp ». */
  udpScan(port, b) { call('udpScan', port, pack(b)); },
  /** Réseaux actifs du téléphone, rendus par l'évènement « net ». */
  networks() { call('networks'); },
  streamOpen(kind, address) { call('streamOpen', kind, address); },
  streamSend(kind, b) { call('streamSend', kind, pack(b)); },
  streamClose(kind) { call('streamClose', kind); },
  /** Ordinateurs déjà associés en Bluetooth, rendus par l'évènement « bt-list ». */
  bluetoothList() { call('bluetoothList'); },
  /** Demande l'accès au Bluetooth, au moment où l'on choisit ce chemin. */
  bluetoothAsk() { call('bluetoothAsk'); },
  /** Prises réseau directes, pour parler à une console. Seule l'application Android en prête. */
  sockets: !!android?.netOpen,
  netOpen(id, kind, address, port, quiet) { call('netOpen', id, kind, address, port, quiet); },
  netSend(id, b) { call('netSend', id, pack(b)); },
  netClose(id) { call('netClose', id); },
  /** Numéro public d'un compte PlayStation, rendu par « account ». */
  account(name) { call('account', name); },
  browse(host) { call('browse', host); },
  share(text) { call('share', text); },
  paste() { call('paste'); },
  quit() { call('quit'); },
  /** iOS peut vider le stockage d'une page : l'application garde une copie des réglages. */
  keep(text) { if (ios || this.info.vault) call('keep', text); },
  /** Fait vibrer la manette branchée au téléphone (G PLAY PRO). */
  padRumble(large, small) { call('padRumble', large, small); },
  /** Une manette est-elle déjà branchée au téléphone ? Réponse par « pad ». */
  padHello() { if (android?.padHello) call('padHello'); },
  /** Les paquets d'image en attente, si la liaison directe n'a pas pu s'ouvrir. */
  mediaPull: android?.mediaPull ? () => call('mediaPull') : null,
  /** Ouvre une page des réglages du téléphone : wifi, bluetooth, partage. */
  openSettings(page) { call('openSettings', page); },
  keepAwake(on) { if (app) call('keepAwake', on); },
  /** Petit toucher sous le doigt. force : 1 léger, 2 net, 3 fort. */
  tick(force) { if (app) call('tick', force); else navigator.vibrate?.([6, 11, 18][force - 1]); },
  /** Vibration demandée par le jeu, 0 à 255, jusqu'au prochain appel. */
  rumble(large, small) {
    if (app) { call('rumble', large, small); return; }
    // Un navigateur refuse de vibrer avant le premier toucher
    if (!navigator.vibrate || navigator.userActivation?.hasBeenActive === false) return;
    clearInterval(this.pulse); const p = Math.min(1, (large + small * 0.6) / 255);
    if (p < 0.04) { navigator.vibrate(0); return; }
    // Un navigateur ne règle pas la force : on la rend par des impulsions plus ou moins serrées
    const on = Math.round(8 + 32 * p), beat = () => navigator.vibrate(p > 0.9 ? 200 : [on, 40 - on + 8, on, 40 - on + 8, on]); beat(); this.pulse = setInterval(beat, p > 0.9 ? 180 : 140);
  },
};
// Appelé par le système : GPLAY.event('udp', '192.168.1.20', 47800, '...')
globalThis.GPLAY = { event(name, ...a) { const last = a.length - 1; if (name === 'udp' || name.endsWith('-data')) a[last] = unpack(a[last]); native.emit(name, ...a); } };
