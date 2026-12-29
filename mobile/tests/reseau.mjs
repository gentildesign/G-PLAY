// Essai réel de bout en bout : protocole du téléphone -> récepteur -> pilote -> XInput.
import { Connection } from '../app/js/connection.js';
import * as P from '../app/js/protocol.js';
import { check, finish, key, receiver, sleep, TestUdp, until, watch } from './helpers.mjs';

const identity = (more) => ({ key: key(), code: 0, layout: 0, output: 0, platform: 1, name: 'Essai', setup: 'Par défaut', ...more });
const B = (...names) => names.reduce((v, n) => v | (1 << P.BIT[n]), 0);
const state = (o) => ({ ...P.neutral(), ...o });
const player = (r, c) => until(async () => (await r.state()).find((s) => s.Player >= 0 && (!c || s.Id === c.session)));

// node reseau.mjs 2 4 : seulement ces parties. Sans numéro : toutes.
const wanted = process.argv.slice(2), part = async (n, f) => { if (!wanted.length || wanted.includes(String(n))) await f(); };

await part(1, async () => {
  console.log('1. Autorisation et connexion');
  const r = await receiver(), states = [];
  const c = new Connection({ state: (s) => states.push(s) });
  c.connect(new TestUdp(r.udp), identity());
  check(await until(() => c.state === 'waiting'), 'téléphone inconnu : attend une autorisation');
  check((await r.state()).length === 0, 'aucune manette branchée avant l’accord');
  r.say('autoriser');
  check(await until(() => c.live), 'connecté après l’accord sur le PC');
  const s = await player(r, c); check(s, 'manette vue par Windows, joueur ' + (s?.Player + 1));
  c.close(); check(await until(async () => (await r.state()).length === 0), 'manette débranchée à la fermeture');
  const q = new Connection(); q.connect(new TestUdp(r.udp), identity({ code: r.code }));
  check(await until(() => q.live), 'code du QR : connexion directe'); q.close();
  const f = new Connection(); f.connect(new TestUdp(r.udp), identity({ code: 12345 }));
  await until(() => f.state === 'waiting'); r.say('refuser');
  check(await until(() => f.state === 'refused'), 'refus sur le PC : téléphone prévenu'); f.close();
  await r.stop();
});

await part(2, async () => {
  console.log('2. Latence de bout en bout (sans réseau radio)');
  const r = await receiver(['--accepter-tout']);
  const c = new Connection(); c.connect(new TestUdp(r.udp), identity()); await until(() => c.live);
  const p = (await player(r, c)).Player, w = watch(p); await until(() => w.rows.length > 0); await sleep(200);
  const times = [];
  for (let i = 0; i < 150; i++) {
    const n = w.rows.length, t = Number(process.hrtime.bigint());
    c.push(state({ buttons: i & 1 ? 0 : B('south') })); await until(() => w.rows.length > n, 500);
    if (w.rows[n]) times.push((w.rows[n].t - t) / 1e6); await sleep(24 + (i % 7));
  }
  times.sort((a, b) => a - b);
  check(times.length === 150 && times[142] < 5, `150 changements : médiane ${times[75].toFixed(2)} ms, 95 % sous ${times[142]?.toFixed(2)} ms`);
  await sleep(1100); check(c.rtt > 0 && c.rtt < 30, `aller-retour affiché : ${c.rtt.toFixed(1)} ms, qualité ${c.quality}/4`);
  w.stop(); c.close();
  await r.stop();
});

await part(3, async () => {
  console.log('3. Pertes : 25 % des paquets perdus, retard variable de 0 à 12 ms');
  const r = await receiver(['--accepter-tout']);
  const t = new TestUdp(r.udp, { loss: 0.25, jitter: 12 }), c = new Connection(); c.connect(t, identity()); await until(() => c.live, 10000);
  const p = (await player(r, c)).Player, w = watch(p, 60); await until(() => w.rows.length > 0); await sleep(200);
  // Appuis très brefs (6 ms), lus par un jeu à 60 images par seconde
  const N = 200, names = ['south', 'east', 'west', 'north', 'l1', 'r1'];
  for (let i = 0; i < N; i++) { c.push(state({ buttons: B(names[i % 6]) })); await sleep(6); c.push(P.neutral()); await sleep(45); }
  await sleep(400);
  let seen = 0, before = 0; for (const x of w.rows) { let up = x.buttons & ~before; before = x.buttons; while (up) { seen++; up &= up - 1; } }
  check(seen === N, `${N} appuis de 6 ms envoyés, ${seen} vus par un jeu à 60 images/s (${t.dropped} paquets perdus sur ${t.count})`);
  check(w.rows.at(-1).buttons === 0, 'aucun bouton resté enfoncé');
  let bad = 0; for (let i = 0; i < 40; i++) { const v = Math.round(Math.sin(i) * 32767); c.push(state({ lx: v, ry: -v, lt: i * 6 })); await sleep(60); if (w.rows.at(-1).lx !== v || w.rows.at(-1).lt !== i * 6) bad++; }
  check(bad <= 1, `joysticks et gâchettes justes malgré les pertes (${bad} retard sur 40)`);
  w.stop(); c.close();
  await r.stop();
});

await part(4, async () => {
  console.log('4. Pressions simultanées');
  const r = await receiver(['--accepter-tout']);
  const c = new Connection(); c.connect(new TestUdp(r.udp), identity()); await until(() => c.live);
  const p = (await player(r, c)).Player, w = watch(p); await until(() => w.rows.length > 0);
  c.push(state({ buttons: B('south', 'east', 'l1', 'r1', 'up', 'l3', 'ltPulled', 'rtPulled'), lt: 200, rt: 90, lx: 12000, ly: -30000, rx: -5000, ry: 32767 })); await sleep(80);
  const x = w.rows.at(-1);
  check(x.buttons === (0x1000 | 0x2000 | 0x100 | 0x200 | 1 | 0x40) && x.lt === 200 && x.rt === 90 && x.lx === 12000 && x.ly === -30000 && x.rx === -5000 && x.ry === 32767, '6 boutons, 2 gâchettes et 2 joysticks en même temps');
  w.stop(); c.close();
  await r.stop();
});

await part(5, async () => {
  console.log('5. Coupure et reprise');
  const r = await receiver(['--accepter-tout']);
  const t = new TestUdp(r.udp), states = [], c = new Connection({ state: (s) => states.push(s) }); c.connect(t, identity()); await until(() => c.live);
  const first = await player(r, c), w = watch(first.Player); await until(() => w.rows.length > 0);
  c.push(state({ buttons: B('south'), rt: 255, lx: 32767 })); await sleep(60); t.cut = true; const cut = Date.now();
  await until(() => w.rows.at(-1).buttons === 0 && w.rows.at(-1).rt === 0 && w.rows.at(-1).lx === 0, 2000);
  check(w.rows.at(-1).buttons === 0 && Date.now() - cut < 900, `commandes relâchées ${Date.now() - cut} ms après la coupure`);
  check(await until(() => c.state === 'lost', 3000), 'coupure signalée au joueur'); await sleep(500);
  c.push(P.neutral()); t.cut = false; const back = Date.now();
  check(await until(() => c.live, 3000), `reconnexion automatique en ${Date.now() - back} ms`);
  c.push(state({ buttons: B('north') })); await sleep(80);
  check((await r.state())[0].Player === first.Player && w.rows.at(-1).buttons === 0x8000, 'même manette, même joueur, commandes reparties');
  w.stop(); c.close();
  await r.stop();
});

await part(6, async () => {
  console.log('6. Plusieurs téléphones, vibrations et type de manette');
  const r = await receiver(['--accepter-tout']);
  const list = []; for (let i = 0; i < 5; i++) { const c = new Connection(); c.connect(new TestUdp(r.udp), identity({ name: 'Joueur ' + (i + 1) })); await until(() => c.live || c.state === 'full'); list.push(c); }
  check(list.slice(0, 4).every((c) => c.live) && list[4].state === 'full', 'quatre manettes en même temps, la cinquième est prévenue');
  check(await until(async () => { const l = await r.state(); return new Set(l.map((s) => s.Slot)).size === 4 && new Set(l.map((s) => s.Player)).size === 4 && l.every((s) => s.Player >= 0); }), 'joueurs 1, 2, 3 et 4 bien distincts');
  { const seen = []; for (const s of await r.state()) seen.push([s, watch(s.Player)]); await until(() => seen.every(([, w]) => w.rows.length)); list.slice(0, 4).forEach((c, i) => c.push(state({ lt: 50 + i }))); await sleep(150);
    check(list.slice(0, 4).every((c, i) => seen.find(([s]) => s.Id === c.session)[1].rows.at(-1).lt === 50 + i), 'chaque téléphone commande sa propre manette'); for (const [, w] of seen) w.stop(); }
  // Un téléphone éteint brutalement ne garde pas sa place si quelqu'un d'autre arrive
  list[1].stopped = true; clearInterval(list[1].pinger); clearTimeout(list[1].beat); await until(async () => (await r.state()).some((s) => s.Lost), 2000); const extra = new Connection(); extra.connect(new TestUdp(r.udp), identity({ name: 'Remplaçant' })); check(await until(() => extra.live), 'téléphone éteint : sa place est rendue au suivant'); extra.close();
  for (const c of list) c.close(); await until(async () => (await r.state()).length === 0);
  let echo = null; const c = new Connection({ echo: (e) => (echo = e) }); c.test = true; c.connect(new TestUdp(r.udp), identity()); await until(() => c.live); await player(r, c);
  c.push(state({ buttons: B('guide', 'west'), lt: 33 }));
  check(await until(() => echo && echo.source === 1 && echo.buttons === (0x400 | 0x4000) && echo.lt === 33), 'mode test : le téléphone voit ce que XInput a reçu, bouton Xbox compris');
  c.push(P.neutral()); c.update({ layout: 1, output: 1 });
  check(await until(async () => { const s = (await r.state()).find((x) => x.Id === c.session); return s && s.Kind === 2 && s.Layout === 1; }), 'passage en DualShock 4 sans se reconnecter'); check(c.live, 'connexion gardée');
  c.close();
  await r.stop();
});

finish();
