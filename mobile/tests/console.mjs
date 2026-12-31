// L'application contre une fausse console, par de vraies prises réseau : association, séance, commandes, vibrations, coupures.
// SPDX-License-Identifier: AGPL-3.0-only
import { check, finish, sleep, until } from './helpers.mjs'; import { FakeConsole, nodeNet } from './fausse-console.mjs';
import { ConsoleLink } from '../app/js/console/link.js'; import { accountId, pair } from '../app/js/console/pairing.js'; import { Search } from '../app/js/console/search.js'; import { BIT, neutral } from '../app/js/protocol.js'; import dgram from 'node:dgram';
const only = process.argv.slice(2), part = async (n, name, f) => { if (!only.length || only.includes(String(n))) { console.log(`${n}. ${name}`); await f(); } };
let last = 20; const base = Number(process.env.GPLAY_PORT ?? 0) % 200, place = () => `127.0.${base}.${++last}`;
const link = (events = {}, wake) => { const states = [], l = new ConsoleLink(nodeNet, { ...events, state: (s, d) => { states.push(d?.code ? s + ':' + d.code : s); events.state?.(s, d); } }, wake); l.states = states; return l; };
const saved = (c) => ({ id: 'x', name: c.name, address: c.address, target: c.target, key: Buffer.from(c.key).toString('hex'), secret: c.secret.toString('hex'), ps5: c.t.ps5, medium: 'wifi' });
const code = async (f) => { try { await f(); return 'ok'; } catch (e) { return e.code ?? String(e); } };

await part(1, 'Association avec le code affiché', async () => {
  for (const [target, account] of [['ps5_1', 'AQIDBAUGBwg='], ['ps4_10', 'AQIDBAUGBwg='], ['ps4_9', 'AQIDBAUGBwg='], ['ps4_8', 'JoueurDeKin']]) {
    const c = await new FakeConsole({ address: place(), target, account, name: 'Salon été' }).start(), go = (o = {}) => pair(nodeNet, { address: c.address, target, account, pin: c.pin, ...o });
    const k = await go().catch((e) => e); check(k.key === Buffer.from(c.key).toString('hex') && k.secret === c.secret.toString('hex') && k.mac === '0011aabbccdd' && k.name === 'Salon été', `${target} : associée, clé et nom reçus ${k.message ?? ''}`);
    if (target !== 'ps4_9') { check(await code(() => go({ pin: 11111111 })) === 'code', `${target} : mauvais code reconnu`); check(await code(() => go({ account: target === 'ps4_8' ? 'Autre' : 'CQIDBAUGBwg=' })) === 'compte', `${target} : mauvais compte reconnu`); }
    if (target === 'ps5_1') { c.showing = false; const t = performance.now(); check(await code(go) === 'ecran', `écran du code fermé : dit en ${((performance.now() - t) / 1000).toFixed(1)} s`); } await c.stop();
  }
  check(accountId('AQIDBAUGBwg=') === 'AQIDBAUGBwg=' && accountId('578437695752307201') === 'AQIDBAUGBwg=' && accountId('0102030405060708') === 'AQIDBAUGBwg=' && accountId('joueur') === null && accountId('') === null, 'numéro de compte : trois écritures acceptées, le reste refusé');
});

await part(2, 'Séance et commandes sur PS5 et PS4', async () => {
  for (const target of ['ps5_1', 'ps4_10', 'ps4_9']) {
    const c = await new FakeConsole({ address: place(), target, paired: true, early: target === 'ps4_10' }).start(), got = [], l = link({ feedback: (f) => got.push(f) }), t = performance.now(); l.connect(saved(c)); const ok = await until(() => l.live, 6000); check(ok, `${target} : connectée en ${Math.round(performance.now() - t)} ms ${ok ? '' : l.journal.join(' | ')}`); if (!ok) { l.close(); await c.stop(); continue; }
    await until(() => c.controller, 1000); const ctrl = c.log.find((x) => x[0] === 'ctrl')[1]; check(ctrl.okAuth && ctrl.did === '00180000000700400080' && ctrl.os === 'Win10.0.0\0' && (c.t.old || ctrl.rate === '00000000') && (!c.t.ps5 || (ctrl.kind === '01000000' && ctrl.pad === '3')), `${target} : en-têtes chiffrés lus par la console`);
    check(c.big.version === (c.t.ps5 ? 12 : 9) && c.big.signed && c.big.end === 0 && c.big.session === 'Abcdefghijklmnopqrstuvwxyz0123456789' && c.big.spec.streamResolutions[0].resolution.height === 360, `${target} : présentation complète et signée`); check(c.controller?.[2] === 1 && c.controller[3] === 2 && c.infoAck, `${target} : manette branchée`);
    await until(() => c.axes); check(c.axes.size === (c.t.ps5 ? 0x1c : 0x19) && c.axes.head.startsWith('a0ff7fff7fff7fff7f9999ff7f'), `${target} : posture de repos ${c.axes.head}`);
    const s = neutral(), bit = (...n) => n.reduce((a, k) => a | (1 << BIT[k]), 0), put = async (o, f, what) => { l.push({ ...neutral(), ...o }); check(await until(f, 1000), `${target} : ${what}`); };
    await put({ buttons: bit('south') }, () => c.state[0x88] === 255, 'croix'); await put({ buttons: bit('south', 'east', 'l1', 'up') }, () => c.state[0x88] && c.state[0x89] && c.state[0x84] && c.state[0x80], 'quatre à la fois'); await put(s, () => ![0x88, 0x89, 0x84, 0x80].some((k) => c.state[k]), 'tout relâché');
    for (const [k, x] of [['west', 0x8a], ['north', 0x8b], ['left', 0x82], ['right', 0x83], ['down', 0x81], ['r1', 0x85]]) { l.push({ ...s, buttons: bit(k) }); if (!check(await until(() => c.state[x] === 255, 500), `${target} : ${k}`)) break; } l.push(s);
    for (const [k, x] of [['l3', 0x0f], ['r3', 0x10], ['start', 0x0c], ['back', 0x0d], ['touch', 0x11], ['guide', 0x0e]]) { l.push({ ...s, buttons: bit(k) }); if (!check(await until(() => c.state[x] === 1, 500), `${target} : ${k}`)) break; } l.push(s);
    await put({ lt: 130, rt: 255 }, () => c.state[0x86] === 130 && c.state[0x87] === 255, 'gâchettes progressives'); await put({ lx: 32767, ly: 32767, rx: -20000, ry: -32767 }, () => c.axes.lx === 32767 && c.axes.ly === -32767 && c.axes.rx === -20000 && c.axes.ry === 32767, 'joysticks, haut et bas dans le bon sens');
    await put({ f1: { id: 5, x: 65535, y: 32768 } }, () => c.touch?.id === 5 && c.touch.x === 1919 && Math.abs(c.touch.y - (c.t.ps5 ? 540 : 471)) < 2, 'doigt sur le pavé'); await put(s, () => c.touch === null, 'doigt levé');
    c.rumble(200, 90); check(await until(() => got.at(-1)?.large === 200 && got.at(-1).small === 90, 800), `${target} : vibration reçue`); c.light(2, 10, 20, 255); check(await until(() => got.at(-1).color?.[2] === 255 && l.player === 1, 800), `${target} : lumière et numéro de joueur`); await sleep(1300);
    check(c.beats > 0 && c.traffic > 3 && c.badSigns <= (c.early ? 1 : 0) && !c.log.some((x) => x[0] === 'compte' || x[0] === 'illisible'), `${target} : nouvelles régulières, ${c.badSigns} signature fausse`); check(l.rtt > 0 && l.rtt < 60, `${target} : ${l.rtt.toFixed(1)} ms aller-retour`);
    l.push({ ...s, buttons: bit('south') }); await sleep(30); l.close(); check(await until(() => c.bye, 800) && c.state[0x88] === 0, `${target} : départ propre, rien d’enfoncé`); await c.stop();
  }
});

await part(3, 'Refus expliqués', async () => {
  const c = await new FakeConsole({ address: place(), paired: true }).start(), l = link(), good = saved(c), fails = async (o, what, ms = 7000) => { l.connect({ ...good, ...o }); return until(() => l.state === 'failed' && l.detail.code, ms).then((r) => check(r === what, `${what} : ${r}`)); };
  await fails({ key: Buffer.from('ffffffff').toString('hex') }, 'oubliee'); await fails({ secret: '00'.repeat(16) }, 'oubliee'); await fails({ address: place() }, 'refus'); c.busy = 99; await fails({}, 'occupee', 12000);
  c.busy = 2; l.connect(good); check(await until(() => l.live, 9000), 'occupée un instant par notre séance d’avant : elle finit par répondre'); l.close(); await c.stop();
  const p = await new FakeConsole({ address: place(), target: 'ps4_9', paired: true, version: '9.0' }).start(); l.connect({ ...saved(p), target: 'ps4_10' }); check(!(await until(() => l.live, 1500)), 'mauvaise adresse de séance : pas de fausse connexion'); l.close(); await p.stop();
});

await part(4, 'Code d’accès du compte', async () => {
  const c = await new FakeConsole({ address: place(), paired: true, passcode: '4321' }).start(), l = link(); l.connect(saved(c)); check(await until(() => l.state === 'passcode', 3000), 'code demandé'); l.passcode('0000'); check(await until(() => l.state === 'passcode' && l.detail.wrong, 3000), 'faux code : redemandé'); l.passcode('4321'); check(await until(() => l.live, 4000), 'bon code : connectée'); l.close();
  l.connect(saved(c)); await until(() => l.state === 'passcode', 3000); l.close(); await sleep(200); check(l.state === 'off', 'abandon pendant la demande'); await c.stop();
});

await part(5, 'Réseau qui perd un paquet sur cinq', async () => {
  const c = await new FakeConsole({ address: place(), paired: true, loss: 0.2 }).start(), l = link(); l.connect(saved(c)); check(await until(() => l.live, 12000), 'connectée malgré les pertes'); const s = neutral(); let stuck = 0, missed = 0;
  for (let i = 0; i < 60; i++) { const k = i % 2 ? 'south' : 'r1', x = i % 2 ? 0x88 : 0x85; l.push({ ...s, buttons: 1 << BIT[k], lx: i * 500 }); if (!(await until(() => c.state[x] === 255, 450))) missed++; l.push(s); if (!(await until(() => !c.state[x], 450))) stuck++; }
  check(!stuck && !missed, `60 appuis : ${missed} perdu, ${stuck} resté enfoncé, ${c.dropped} paquets perdus`); check(await until(() => c.axes.lx === 0, 500), 'joystick revenu au centre'); check(c.presses.length === 120, `chaque changement compté une seule fois : ${c.presses.length} sur 120`); l.close(); await c.stop();
});

await part(6, 'Coupure, reprise, arrêt de la console', async () => {
  const c = await new FakeConsole({ address: place(), paired: true }).start(), l = link(); l.connect(saved(c)); await until(() => l.live, 5000); c.loss = 1; const t = performance.now(); check(await until(() => l.state === 'lost', 8000), `coupure vue en ${((performance.now() - t) / 1000).toFixed(1)} s`); c.loss = 0; check(await until(() => l.live, 15000), 'reprise seule'); await sleep(300); l.push({ ...neutral(), buttons: 1 << BIT.south }); check(await until(() => c.state[0x88] === 255, 800), 'les commandes repartent'); c.shut(); check(await until(() => l.state === 'ended', 2000), 'console éteinte : dit, sans insister'); await c.stop();
});

await part(7, 'Particularités : nom absent, essai du réseau exigé', async () => {
  const c = await new FakeConsole({ address: place(), paired: true, needRehearsal: true }).start(), l = link(); l.connect(saved(c)); check(await until(() => l.live, 14000), 'essai du réseau fait quand la console l’exige'); l.close(); await c.stop();
  const d = await new FakeConsole({ address: place(), paired: true, silentName: true }).start(); l.connect(saved(d)); check(await until(() => l.live, 14000) && /^\d{10}[\w+/]{64}$/.test(d.big.session), 'sans nom de séance : un nom proposé'); l.close(); await d.stop();
});

await part(8, 'Recherche et réveil', async () => {
  { // La même console répond à deux adresses, comme par le Wi-Fi et par un câble
    let turns = 0; const s = new Search({ scan() {}, send() {} }, () => turns++), say = (from) => s.receive(from, new TextEncoder().encode('HTTP/1.1 200 Ok\nhost-id:0011AABBCCDD\nhost-type:PS5\nhost-name:Salon\n')); for (let i = 0; i < 4; i++) { say('10.0.2.2'); say('10.0.2.3'); }
    check(s.list.length === 1 && s.list[0].address === '10.0.2.2' && turns === 1, 'deux adresses pour une console : la première est gardée'); s.found.get('0011aabbccdd').seen -= 8000; say('10.0.2.3'); check(s.list[0].address === '10.0.2.3', 'adresse muette : on passe à l’autre');
    s.sure = (id, a) => a === '10.0.2.2'; say('10.0.2.2'); say('10.0.2.3'); check(s.list[0].address === '10.0.2.2', 'adresse tapée à la main : elle passe devant');
  }
  for (const target of ['ps5_1', 'ps4_9']) {
    const c = await new FakeConsole({ address: place(), target, paired: true, asleep: true, name: 'Chambre' }).start(), u = dgram.createSocket('udp4'), air = { scan: (port, b) => u.send(b, port, c.address), send: (a, port, b) => u.send(b, port, a) }, s = new Search(air, () => {}); u.on('message', (m, r) => s.receive(r.address, new Uint8Array(m))); s.watch(true);
    const f = await until(() => s.list[0], 2000); check(f && f.name === 'Chambre' && !f.ready && f.target === target && f.ps5 === c.t.ps5 && f.address === c.address, `${target} : trouvée en veille`); const l = link({}, (x) => s.wake(x)); l.connect(saved(c), true); check(l.state === 'waking' && await until(() => l.live, 20000), `réveillée puis connectée, ${c.wakes} appel(s)`); s.watch(false); l.rest(); check(await until(() => c.asleep, 1500), 'mise en veille'); u.close(); await c.stop();
  }
});
finish();
