// L'application réelle dans Chrome tactile : du doigt jusqu'à XInput.
import { check, finish, receiver, sleep, until, watch } from './helpers.mjs';
import { phone } from './navigateur.mjs';
const only = process.argv.slice(2), part = async (n, f) => { if (!only.length || only.includes(String(n))) await f(); };
const live = (p) => p.page.waitForFunction(() => gplay.app.conn.live, null, { timeout: 8000 }).then(() => true, () => false);
const session = (r) => until(async () => (await r.state()).find((s) => s.Player >= 0));
const choose = async (p, id) => { await p.page.tap('.side.' + id); await sleep(500); };

await part(1, async () => {
  console.log('1. Premier lancement, autorisation, jeu à plusieurs doigts');
  const r = await receiver(), p = await phone(`http://127.0.0.1:${r.web}/`); await choose(p, 'xbox');
  check(await p.page.waitForFunction(() => gplay.app.conn.state === 'waiting', null, { timeout: 5000 }).then(() => true, () => false), 'le téléphone demande l’accord du PC : « ' + (await p.page.textContent('.hud .link')) + ' »');
  r.say('autoriser'); check(await live(p), 'accord donné : connecté');
  const s = await session(r), w = watch(s.Player); await until(() => w.rows.length); const last = () => w.rows.at(-1), seen = (f) => until(() => f(last()), 800);
  const ls = await p.where('ls'), d = (await p.where('ls', 0.3))[0] - ls[0];
  await p.touch([ls]); await p.touch([[ls[0] + d * 2, ls[1]]], 'touchMove'); check(await seen((x) => x.lx === 32767 && x.ly === 0), 'joystick gauche à fond à droite');
  await p.touch([[ls[0] + d * 2, ls[1]], await p.where('south')]); check(await seen((x) => x.lx === 32767 && x.buttons === 0x1000), 'A en plus, sans lâcher le joystick');
  await p.touch([[ls[0] + d * 2, ls[1]], await p.where('south'), await p.where('rt', 0, 0.45), await p.where('r1'), await p.where('back')]); check(await seen((x) => x.lx === 32767 && x.buttons === (0x1000 | 0x200 | 0x20) && x.rt === 255), 'cinq doigts : joystick, A, RT, RB et View');
  await p.touch([]); check(await seen((x) => x.buttons === 0 && x.rt === 0 && x.lx === 0), 'tout relâché');
  await p.touch([await p.where('rt', 0, -0.2)]); check(await seen((x) => x.rt > 40 && x.rt < 160), 'gâchette à mi-course : ' + last().rt + '/255'); await p.touch([]);
  await p.touch([await p.where('dpad', 0.3, -0.3)]); check(await seen((x) => x.buttons === 9), 'croix en diagonale haut-droite'); await p.touch([]);
  // Du toucher dans la page à l'état lu par un jeu
  // Écart des deux horloges : l'aller-retour le plus court borne l'erreur
  let off = 0, best = 1e9; for (let i = 0; i < 80; i++) { const a = Number(process.hrtime.bigint()) / 1e6, q = await p.page.evaluate(() => performance.now()), b = Number(process.hrtime.bigint()) / 1e6; if (b - a < best) { best = b - a; off = (a + b) / 2 - q; } }
  const t = []; for (let i = 0; i < 60; i++) { const n = w.rows.length; await p.page.evaluate(() => { const e = document.querySelector('[data-id=south]'), b = e.getBoundingClientRect(), c = new Touch({ identifier: 9, target: e, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }); window.t9 = c; window.at = performance.now(); e.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [c], changedTouches: [c] })); });
    const at = await p.page.evaluate(() => window.at); if (await until(() => w.rows.length > n, 300)) t.push(w.rows[n].t / 1e6 - at - off); const m = w.rows.length; await p.page.evaluate(() => document.querySelector('[data-id=south]').dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [window.t9] }))); await until(() => w.rows.length > m, 300); await sleep(25); }
  t.sort((a, b) => a - b); check(t.length === 60 && t[30] < 6 && t[0] > -best / 2, `de la page au jeu : médiane ${t[30]?.toFixed(2)} ms, 90 % sous ${t[54]?.toFixed(2)} ms (à ± ${(best / 2).toFixed(2)} ms)`);
  await p.touch([ls]); await p.touch([[ls[0] + d, ls[1]]], 'touchMove'); await p.page.evaluate(() => dispatchEvent(new Event('blur'))); check(await seen((x) => x.lx === 0), 'appel reçu ou appli quittée : tout se relâche'); await p.touch([]);
  check(!p.errors.length, 'aucune erreur dans la page ' + p.errors); w.stop(); await p.page.close(); await sleep(150); const gone = !(await r.state()).some((x) => !x.Lost); await p.browser.close(); check(gone && (await r.state()).length === 0, 'onglet fermé : la manette est débranchée tout de suite'); await r.stop();
});

await part(2, async () => {
  console.log('2. Personnalisation, profils, calibration, test, mémoire');
  const r = await receiver(['--accepter-tout']), url = `http://127.0.0.1:${r.web}/`, p = await phone(url); await choose(p, 'ps'); check(await live(p), 'manette PlayStation connectée');
  await p.page.tap('.hud .round'); await sleep(250); await p.page.click('text=Déplacer et redimensionner'); await sleep(350); const a = await p.where('south'); await p.touch([a]); await p.touch([[a[0] - 60, a[1] - 20]], 'touchMove'); await p.touch([]); await sleep(60); const b = await p.where('south');
  check(Math.abs(b[0] - a[0] + 60) < 3 && Math.abs(b[1] - a[1] + 20) < 3, 'les quatre boutons suivent le doigt'); await p.page.evaluate(() => { const s = document.querySelector('.toolbar input'); s.value = 1.3; s.dispatchEvent(new Event('input')); }); await p.page.click('text=Terminer'); await sleep(250);
  const size = await p.page.evaluate(() => document.querySelector('[data-id=south]').offsetWidth); await p.page.reload(); await sleep(900); const c = await p.where('south'); check(Math.abs(c[0] - b[0]) < 2 && (await p.page.evaluate(() => document.querySelector('[data-id=south]').offsetWidth)) === size && size > 65, 'position et taille gardées après fermeture'); check(await live(p), 'reconnexion toute seule à l’ouverture');
  const s = await session(r), w = watch(s.Player); await until(() => w.rows.length); await p.touch([c]); check(await until(() => w.rows.at(-1).buttons === 0x1000, 800), 'le bouton déplacé fonctionne à sa nouvelle place'); await p.touch([]); w.stop();
  await p.page.tap('.hud .round'); await p.page.click('nav >> text=Profils'); await p.page.click('text=Dupliquer'); check((await p.page.evaluate(() => gplay.store.profiles.length)) === 2, 'profil dupliqué'); await p.page.click('nav >> text=Manette'); await p.page.click('text=DualShock 4');
  check(await until(async () => (await r.state())[0]?.Kind === 2, 3000), 'profil en DualShock 4 : le PC change de manette'); await p.page.click('nav >> text=Profils'); await p.page.click('.pcs button >> nth=0'); check(await until(async () => (await r.state())[0]?.Kind === 0, 3000), 'retour au premier profil : Xbox 360'); await p.page.click('.shut'); await sleep(300);
  await p.page.evaluate(async () => (await import('./js/tools.js')).calibrate(gplay.app)); for (const id of ['ls', 'rs']) { const o = await p.where(id), rr = await p.page.evaluate((id) => gplay.app.surface.rects[id].r, id); await p.touch([o]); for (let i = 0; i < 12; i++) { await p.touch([[o[0] + (i & 1), o[1]]], 'touchMove'); await sleep(155); } for (let i = 0; i <= 130; i++) { const q = i / 40 * 2 * Math.PI; await p.touch([[o[0] + Math.cos(q) * rr * 0.75, o[1] + Math.sin(q) * rr * 0.75]], 'touchMove'); } await p.touch([]); await sleep(80); }
  const k = await p.page.evaluate(() => ({ l: gplay.app.tool === null, reach: gplay.store.profiles[0].ls.reach, dead: gplay.store.profiles[0].ls.dead })); check(k.l && Math.abs(k.reach - 1.17) < 0.05 && k.dead < 0.12, `calibration : course ${Math.round(k.reach * 100)} %, zone morte ${Math.round(k.dead * 100)} %`);
  await p.page.evaluate(async () => (await import('./js/tools.js')).test(gplay.app)); const ids = await p.page.evaluate(() => Object.keys(gplay.app.surface.nodes)); for (const id of ids) { const o = await p.where(id, 0, id === 'lt' || id === 'rt' ? 0.35 : 0), stick = id === 'ls' || id === 'rs'; await p.touch([id === 'dpad' ? await p.where(id, 0.3) : o]); if (stick) await p.touch([[o[0] + 60, o[1]]], 'touchMove'); await sleep(110); await p.touch([]); await sleep(20); }
  await sleep(150); check((await p.page.textContent('.slim strong')) === 'Tout est bon', `test : ${ids.length} commandes confirmées par Windows (${await p.page.textContent('.slim strong')}) manque : ${await p.page.evaluate(() => Object.entries(gplay.app.surface.nodes).filter(([, e]) => !e.classList.contains('ok')).map(([k]) => k).join(' '))}`); await p.page.click('.slim button'); check(!p.errors.length, 'aucune erreur dans la page ' + p.errors); await p.browser.close(); await r.stop();
});

await part(3, async () => {
  console.log('3. Écrans de toutes tailles');
  const r = await receiver(['--accepter-tout']);
  for (const [name, width, height] of [['petit téléphone', 640, 360], ['tenu droit', 390, 844], ['grand téléphone', 932, 430], ['tablette', 1180, 820]]) {
    const p = await phone(`http://127.0.0.1:${r.web}/`, { width, height, scale: 1 }); await choose(p, 'xbox'); await live(p); const s = await until(async () => (await r.state()).find((x) => x.Player >= 0 && !x.Lost)), w = watch(s.Player); await until(() => w.rows.length); const wrong = [];
    for (const [id, bit] of [['south', 0x1000], ['east', 0x2000], ['l1', 0x100], ['r3', 0x80], ['guide', 0x400], ['start', 0x10]]) { await p.touch([await p.where(id)]); if (!(await until(async () => (id === 'guide' ? (await r.state()).some((x) => x.State.Buttons & bit) : w.rows.at(-1).buttons === bit), 400))) wrong.push(id); await p.touch([]); await until(() => w.rows.at(-1).buttons === 0, 400); }
    const o = await p.where('ls'), up = width < height ? [o[0] + 90, o[1]] : [o[0], o[1] - 90]; await p.touch([o]); await p.touch([up], 'touchMove'); if (!(await until(() => w.rows.at(-1).ly === 32767 && Math.abs(w.rows.at(-1).lx) < 300, 400))) wrong.push('joystick'); await p.touch([]);
    check(!wrong.length, `${name} ${width}×${height} : touchers justes ${wrong}`); w.stop(); await p.page.close(); await sleep(150); const gone = !(await r.state()).some((x) => !x.Lost); await p.browser.close(); await until(async () => !(await r.state()).some((x) => !x.Lost), 2000);
  }
  await r.stop();
});
finish();
