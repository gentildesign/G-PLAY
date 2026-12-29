// La page en mode application : le pont natif est simulé, mais les messages UDP partent vraiment vers le récepteur.
import dgram from 'node:dgram'; import net from 'node:net';
import { check, finish, receiver, sleep, until, watch } from './helpers.mjs';
import { phone } from './navigateur.mjs';
const only = process.argv.slice(2), part = async (n, f) => { if (!only.length || only.includes(String(n))) await f(); };
const text = (b) => Buffer.from(b).toString('latin1');

/** Un téléphone avec son application. Le port du récepteur d'essai remplace 47800. */
async function app(r, info = {}, more = {}) {
  const calls = [], udp = dgram.createSocket('udp4'); let page = null, cable = null; udp.bind(0, '127.0.0.1');
  const event = (...a) => page?.evaluate((a) => window.GPLAY?.event(...a), a).catch(() => {});
  udp.on('message', (m, from) => event('udp', from.address, 47800, text(m)));
  const host = { nets: [{ kind: 'wifi', address: '127.0.0.9', prefix: 24 }], paired: [], state: 'permission', reachable: true, ...more };
  const p = await phone('about:blank', { init: `window.GPLAY_INFO = ${JSON.stringify({ platform: 'android', system: 'android', name: 'Téléphone simulé', version: '1.0', haptics: true, amplitude: true, bluetooth: 'direct', cable: 'partage', battery: 61, charging: false, ...info })};
    const f = (n) => (...a) => window.__native(n, a); ${info.platform === 'ios' ? `window.webkit = { messageHandlers: { gplay: { postMessage: ([n, ...a]) => window.__native(n, a) } } };` : `window.GPlayNative = Object.fromEntries(['udpSend','udpScan','networks','bluetoothList','bluetoothAsk','streamOpen','streamSend','streamClose','tick','rumble','quit','keepAwake','openSettings'].map((n) => [n, f(n)]));`}` });
  page = p.page;
  await page.exposeFunction('__native', (n, a) => {
    calls.push([n, ...a]);
    if (n === 'udpSend' && host.reachable) udp.send(Buffer.from(a[2], 'latin1'), r.udp, '127.0.0.1');
    if (n === 'udpScan' && host.reachable) udp.send(Buffer.from(a[1], 'latin1'), r.udp, '127.0.0.1');
    if (n === 'networks') event('net', JSON.stringify(host.nets));
    if (n === 'bluetoothList') event('bt-list', JSON.stringify(host.paired), host.state);
    if (n === 'bluetoothAsk') { host.state = 'ok'; host.paired = [{ name: 'PC DU SALON', address: 'AA:BB:CC:DD:EE:FF' }]; event('bt-list', JSON.stringify(host.paired), 'ok'); }
    if (n === 'streamOpen') host.open?.(a, event); if (n === 'streamSend') host.send?.(Buffer.from(a[1], 'latin1')); if (n === 'streamClose') host.close?.();
  });
  await page.goto(`http://127.0.0.1:${r.web}/${more.hash ?? ''}`); await sleep(350);
  return { ...p, calls, host, event, async quit() { await p.browser.close(); udp.close(); cable?.destroy(); } };
}
const live = (p) => p.page.waitForFunction(() => gplay.app.conn.live, null, { timeout: 8000 }).then(() => true, () => false);

await part(1, async () => {
  console.log('1. Application Android : découverte, autorisation, jeu, vibrations, retour');
  const r = await receiver(), p = await app(r); await p.page.tap('.side.xbox');
  check(await p.page.waitForFunction(() => gplay.app.conn.state === 'waiting', null, { timeout: 6000 }).then(() => true, () => false), 'PC trouvé tout seul, accord demandé'); r.say('autoriser'); check(await live(p), 'connecté en UDP, code de session reçu');
  const s = await until(async () => (await r.state()).find((x) => x.Player >= 0)); check(s?.Battery === 61 && s.Name === 'Téléphone simulé' && s.Platform === 1, `le PC affiche ${s?.Name}, batterie ${s?.Battery} %`);
  const w = watch(s.Player); await until(() => w.rows.length); await p.touch([await p.where('west')]); check(await until(() => w.rows.at(-1).buttons === 0x4000, 800), 'X reçu par Windows'); await p.touch([]); w.stop(); check(p.calls.some(([n]) => n === 'tick'), 'petit coup sous le doigt'); check(p.calls.some(([n, on]) => n === 'keepAwake' && on === true), 'écran gardé allumé');
  await p.page.tap('.hud .round'); await sleep(200); await p.event('back'); await sleep(300); check(!(await p.page.$('.sheet')), 'retour : ferme les réglages'); await p.event('back'); await sleep(80); await p.event('back'); await sleep(80); check(p.calls.some(([n]) => n === 'quit'), 'retour deux fois : quitte');
  p.host.reachable = false; check(await until(async () => (await r.state()).some((x) => x.Lost), 3000), 'réseau coupé : commandes relâchées'); await until(() => p.page.evaluate(() => gplay.app.conn.state === 'lost'), 4000); p.host.reachable = true; check(await live(p), 'réseau revenu : reprise seule'); check(!p.errors.length, 'aucune erreur ' + p.errors); await p.quit(); await r.stop();
});

await part(2, async () => {
  console.log('2. Écran de connexion : trois chemins, adresse à la main, lien depuis le PC');
  const r = await receiver(['--accepter-tout']), p = await app(r, {}, { reachable: false }); await p.page.tap('.side.ps'); await p.page.waitForSelector('.sheet', { timeout: 5000 }); check((await p.page.textContent('.way')).includes('Aucun PC trouvé'), 'aucun PC : l’écran de connexion s’ouvre et cherche');
  p.host.reachable = true; check(await p.page.waitForSelector('.pcs button', { timeout: 5000 }).then(() => true, () => false), 'le PC apparaît dès qu’il répond'); await p.page.click('.media button >> nth=2'); check((await p.page.textContent('.way')).includes('Autoriser le Bluetooth'), 'Bluetooth : l’accord n’est demandé qu’ici'); await p.page.click('.way .wide'); check(await until(async () => (await p.page.textContent('.way')).includes('PC DU SALON'), 1500), 'ordinateur associé affiché');
  p.host.nets.push({ kind: 'usb', address: '127.0.0.42', prefix: 28 }); await p.page.click('.media button >> nth=0'); check(await until(async () => (await p.page.textContent('.media button >> nth=0')).includes('Prêt'), 4000), 'câble : partage USB reconnu');
  await p.page.click('.media button >> nth=1'); await p.page.fill('.manual input', '300.1.1.1'); await p.page.click('.manual button'); check((await p.page.textContent('.toast')).includes('quatre nombres'), 'adresse fausse : expliquée'); await p.page.fill('.manual input', '127.0.0.1'); await p.page.click('.manual button'); check(await live(p), 'adresse à la main : connecté'); check((await p.page.textContent('.banner')).includes('Déconnecter'), 'bandeau à jour'); await p.page.click('.banner button'); check(await until(async () => !(await r.state()).length, 2000), 'déconnexion : manette débranchée'); check(!p.errors.length, 'aucune erreur ' + p.errors); await p.quit(); await r.stop();
  const q = await receiver(), l = await app(q, { open: `127.0.0.1/${q.code}` }); await l.page.tap('.side.xbox'); check(await live(l), 'lien « Ouvrir l’application » : relié et autorisé sans clic sur le PC'); await l.quit(); await q.stop();
});

await part(3, async () => {
  console.log('3. iPhone par câble, de la page au vrai récepteur');
  // Le téléphone simulé écoute, le récepteur vient à lui par un faux service Apple : même trajet qu'un vrai câble
  const { appleService } = await import('./service-apple.mjs'); const lines = []; let line = null, p = null;
  const apple = await appleService((s) => { line = s; let b = Buffer.alloc(0); lines.push(s); p?.event('usb-open'); s.on('data', (d) => { b = Buffer.concat([b, d]); while (b.length >= 2 && b.length >= b.readUInt16LE(0) + 2) { const n = b.readUInt16LE(0); p?.event('usb-data', text(b.subarray(2, n + 2))); b = b.subarray(n + 2); } }); s.on('close', () => { if (line === s) { line = null; p?.event('usb-close'); } }); s.on('error', () => {}); });
  const r = await receiver(['--accepter-tout', '--service-apple', apple.port]);
  p = await app(r, { platform: 'ios', system: 'ios', name: 'iPhone simulé', bluetooth: 'partage', cable: 'direct' }, { reachable: false, open: ([kind], event) => event(line ? 'usb-open' : 'usb-close'), send: (m) => line?.write(Buffer.concat([Buffer.from([m.length & 255, m.length >> 8]), m])) });
  await until(() => line, 4000); if (line) await p.event('usb-open'); await p.page.tap('.side.xbox'); check(await live(p), 'câble branché : connecté sans rien toucher'); const s = await until(async () => (await r.state()).find((x) => x.Player >= 0)); check(s?.Medium === 'USB' && s.Platform === 2, `le PC voit ${s?.Name} par ${s?.Medium}`);
  const w = watch(s.Player); await until(() => w.rows.length); await p.touch([await p.where('east')]); check(await until(() => w.rows.at(-1).buttons === 0x2000, 800), 'B reçu par Windows'); await p.touch([]); w.stop(); check(p.calls.filter(([n]) => n === 'streamOpen').length < 12, 'pas de boucle d’ouverture (' + p.calls.filter(([n]) => n === 'streamOpen').length + ')'); check(p.calls.some(([n]) => n === 'keep'), 'réglages confiés à l’application');
  line.destroy(); check(await until(async () => (await r.state()).some((x) => x.Lost), 3000), 'câble arraché : commandes relâchées'); check(await until(() => p.page.evaluate(() => gplay.app.conn.live), 8000), 'rebranché : reprise seule'); check(!p.errors.length, 'aucune erreur ' + p.errors); await p.quit(); await r.stop(); apple.close();
});
await part(4, async () => {
  console.log('4. Tous les onglets des réglages, dans les trois modes, et vieux navigateur');
  const r = await receiver(['--accepter-tout']);
  const visit = async (p, mode) => {
    await p.page.waitForFunction(() => window.gplay || document.querySelector('.side')); await p.page.tap('.side.xbox'); await sleep(500); if (!(await p.page.$('.sheet'))) await p.page.tap('.hud .round'); await p.page.waitForSelector('.sheet'); const seen = [];
    for (const haptic of [true, false]) { await p.page.evaluate((on) => { gplay.store.haptic = on; }, haptic); const n = await p.page.locator('.sheet nav button').count();
      for (let i = 0; i < n; i++) { await p.page.click('.sheet nav button >> nth=' + i); const t = await p.page.evaluate(() => ({ text: document.querySelector('.sheet').innerText, wide: [...document.querySelectorAll('.sheet *')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && e.clientWidth).length })); if (/\b(false|undefined|null|NaN|true)\b|\[object/.test(t.text) || t.text.length < 40 || t.wide) seen.push(i + ' : ' + t.text.slice(0, 80).replace(/\n/g, ' ') + ' ' + t.wide); } }
    check(!seen.length && !p.errors.length, mode + ' : textes propres, rien ne déborde ' + seen.join(' | ') + p.errors);
  };
  const a = await app(r); await visit(a, 'Android'); await a.quit();
  const i = await app(r, { platform: 'ios', system: 'ios', bluetooth: 'partage', cable: 'direct' }); await visit(i, 'iPhone'); await i.quit();
  const w = await phone(`http://127.0.0.1:${r.web}/`); await visit(w, 'navigateur'); await w.browser.close();
  for (const [name, init] of [['navigateur', ''], ['application', 'window.GPlayNative = {};']]) { const o = await phone(`http://127.0.0.1:${r.web}/`, { init: init + 'delete Element.prototype.replaceChildren;' }); const t = await o.page.textContent('#ancien').catch(() => ''); check(name === 'application' ? t.includes('WebView') : t.includes('Mettez-le à jour'), 'vieux téléphone, ' + name + ' : message clair'); await o.browser.close(); }
  await r.stop();
});
finish();
