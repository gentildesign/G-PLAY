// Sur Windows, la page parle au programme par une liaison locale. Elle offre les mêmes gestes que le pont Android :
// les modules de la manette n'y voient aucune différence. Ce fichier doit être lu avant tous les autres.
// SPDX-License-Identifier: AGPL-3.0-only
const info = globalThis.GPLAY_INFO;
if (info?.platform === 'windows') {
  const at = `ws://${location.host}/`, waiting = [], ws = new WebSocket(`${at}pont?k=${info.key}`), names = ['netOpen', 'netSend', 'netClose', 'udpSend', 'udpScan', 'networks', 'account', 'browse', 'share', 'paste', 'keep', 'keepAwake', 'quit'];
  const send = (m) => { const t = JSON.stringify(m); if (ws.readyState === 1) ws.send(t); else waiting?.push(t); };
  globalThis.GPlayNative = Object.fromEntries(names.map((n) => [n, (...a) => send([n, ...a])])); info.image = `${at}image?k=${info.key}`; delete info.key;
  ws.onopen = () => { for (const t of waiting) ws.send(t); waiting.length = 0; };
  ws.onmessage = (e) => globalThis.GPLAY.event(...JSON.parse(e.data));
  // Le programme s'est arrêté : cette fenêtre ne sert plus à rien
  ws.onclose = () => { globalThis.GPLAY.event('gone'); window.close(); };
}
