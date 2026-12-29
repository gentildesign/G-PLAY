// Jeux web pour de vrai : Chrome visible au premier plan pendant quelques secondes. node web-reel.mjs [clavier|manette] [navigateur]
// À lancer quand personne ne se sert du PC : la fenêtre doit rester devant.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { Connection } from '../app/js/connection.js'; import * as P from '../app/js/protocol.js'; import { BIN, ROOT, check, finish, key, sleep, TestUdp, until } from './helpers.mjs';
const { chromium } = createRequire(path.join(ROOT, '..', 'ultimate-simulator', 'package.json'))('playwright-core');
const mode = process.argv[2] ?? 'clavier', channel = process.argv[3] ?? 'chrome', udp = Number(process.env.GPLAY_PORT ?? 48940), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gplay-')); let out = '';
const p = spawn(path.join(BIN, 'ReceveurWeb.exe'), [folder, udp, mode]); p.stdout.on('data', (d) => (out += d)); process.once('exit', () => { p.kill(); fs.rmSync(folder, { recursive: true, force: true }); }); await until(() => out.includes('PRET'));
const c = new Connection(); c.connect(new TestUdp(udp), { key: key(), code: 0, layout: 0, output: Number(process.env.GPLAY_SORTIE ?? 0), platform: 1, name: 'Essai', setup: '' }); await until(() => c.live);
const b = await chromium.launch({ channel, headless: false, args: ['--window-size=900,640', '--window-position=80,60', ...(process.env.GPLAY_CHROME ?? '').split(' ').filter(Boolean)] }), page = await b.newPage({ viewport: null });
await page.goto(`http://127.0.0.1:${udp + 1}/essai-web`); await page.bringToFront(); await page.evaluate(() => { window.suivi = []; const t0 = performance.now(), n = (e) => suivi.push([Math.round(performance.now() - t0), e.type, e.code ?? '']); for (const t of ['keydown', 'keyup', 'blur', 'focus']) addEventListener(t, n, true); }); await sleep(900);
// Windows laisse parfois la fenêtre neuve derrière : la réduire puis la rouvrir la fait passer devant
p.stdin.write('profil\n'); await sleep(200); if (!/PROFIL (chrome|msedge)/.test(out)) { const cdp = await page.context().newCDPSession(page), { windowId } = await cdp.send('Browser.getWindowForTarget'); for (const windowState of ['minimized', 'normal']) { await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState } }); await sleep(500); } await sleep(600); }
out = ''; p.stdin.write('profil\n'); await sleep(200); console.log('  ' + (/PROFIL.*/.exec(out)?.[0] ?? '?') + ', page active : ' + await page.evaluate(() => document.hasFocus()));
if (mode === 'clavier' && !/PROFIL (chrome|msedge) \/ Jeux web/.test(out)) { console.log('  ARRET  la fenêtre d’essai n’est pas devant'); await b.close(); c.close(); process.exit(2); }
const got = async (s, ms = 90) => { await page.evaluate(() => { recu.length = 0; }); c.push({ ...P.neutral(), ...s }); await sleep(ms); c.push(P.neutral()); await sleep(ms); return page.evaluate(() => recu); }, B = P.BIT;
const ask = async (w) => { out = ''; p.stdin.write(w + '\n'); await until(() => out.includes('POINTEUR')); return out.trim(); };
if (mode === 'clavier') {
  // Comme un joueur : un clic dans la page d'abord, sinon Edge garde les touches pour sa barre d'adresse
  await ask('centre'); await got({ rt: 255 });
  for (const [name, s, code, num, k] of [['Joystick en haut', { ly: 30000 }, 'ArrowUp', 38, 'ArrowUp'], ['Joystick à gauche', { lx: -30000 }, 'ArrowLeft', 37, 'ArrowLeft'], ['A', { buttons: 1 << B.south }, 'Space', 32, ' '], ['Croix en haut', { buttons: 1 << B.up }, 'KeyW', 87, 'w'], ['Croix à gauche', { buttons: 1 << B.left }, 'KeyA', 65, 'a'], ['X', { buttons: 1 << B.west }, 'KeyE', 69, 'e'], ['LB', { buttons: 1 << B.l1 }, 'ShiftLeft', 16, 'Shift'], ['Menu', { buttons: 1 << B.start }, 'Enter', 13, 'Enter']]) {
    const r = (await got(s)).filter((e) => e[0] !== 'souris'), want = JSON.stringify([['bas', code, num, k], ['haut', code, num, k]]); check(JSON.stringify(r) === want, `${name} : ${code}, code ${num}` + (JSON.stringify(r) === want ? '' : ' — reçu ' + JSON.stringify(r)));
    if (JSON.stringify(r) !== want) { await sleep(800); console.log('  SUIVI ' + JSON.stringify(await page.evaluate(() => suivi))); }
  }
  console.log('  ' + await ask('centre')); await sleep(100); const m = (await got({ rx: 26000, ry: -9000 }, 300)).filter((e) => e[0] === 'souris'), dx = m.reduce((n, e) => n + e[1], 0), dy = m.reduce((n, e) => n + e[2], 0); check(dx > 60 && dy > 5 && dx > dy * 2, `Joystick droit : la souris avance (${dx}, ${dy})`); console.log('  ' + await ask('pointeur'));
  const click = (await got({ rt: 255 })).filter((e) => e[0] !== 'souris'); check(JSON.stringify(click) === '[["clic",0],["relâché",0]]', 'RT : clic gauche'); const right = (await got({ lt: 255 })).filter((e) => e[0] !== 'souris'); check(JSON.stringify(right) === '[["clic",2],["relâché",2]]', 'LT : clic droit'); if (out.includes('RETENU')) console.log('  ' + out.trim());
  console.log('  ' + await ask('dehors')); const away = (await got({ rt: 255 })).filter((e) => e[0] !== 'souris'), back = await ask('pointeur'); check(away.length === 0 && back.includes('dans la page') && !out.includes('RETENU'), 'Pointeur sorti de la page : RT le ramène sans cliquer ailleurs (' + back + ')');
  check(JSON.stringify((await got({ rt: 255 })).filter((e) => e[0] !== 'souris')) === '[["clic",0],["relâché",0]]', 'Le clic suivant est dans la page');
  await got({ rx: 32767 }, 1200); check((await ask('pointeur')).includes('dans la page'), 'Joystick droit poussé à fond : le pointeur reste au bord de la page (' + out.trim() + ')');
  check(await page.evaluate(() => document.hasFocus()), 'La page est toujours active'); check(await page.evaluate(() => ![...(navigator.getGamepads() ?? [])].some((g) => g && g.buttons.some((x) => x.pressed))), 'La manette virtuelle reste au repos');
}
if (mode === 'manette') {
  const seen = () => page.evaluate(() => [...navigator.getGamepads()].filter(Boolean).map((g) => ({ id: g.id, map: g.mapping, b: g.buttons.map((x, i) => (x.pressed ? i : -1)).filter((i) => i >= 0), a: g.axes.map((v) => +v.toFixed(2)), rt: +(g.buttons[7]?.value ?? 0).toFixed(2) })));
  c.push({ ...P.neutral(), buttons: 1 << B.south, lx: 16000, rt: 128 }); await sleep(700); const r = await seen(), g = r.find((x) => x.b.includes(0)); console.log('  ' + JSON.stringify(r)); c.push(P.neutral());
  check(!!g, 'Chrome voit la manette et le bouton A'); check(g && Math.abs(g.a[0] - 0.49) < 0.03 && Math.abs(g.rt - 0.5) < 0.03, 'Joystick et gâchette progressifs'); check((await page.evaluate(() => recu)).filter((e) => e[0] !== 'souris').length === 0, 'Aucune frappe en mode manette');
}
if (process.env.GPLAY_IMAGE) { c.push({ ...P.neutral(), lx: 30000, buttons: 1 << B.south }); await sleep(250); await page.screenshot({ path: process.env.GPLAY_IMAGE }); c.push(P.neutral()); await sleep(100); }
await b.close(); c.close(); p.stdin.write('fin\n'); await until(() => p.exitCode !== null); finish();
