// Joue l'APK sur un téléphone Android simulé, relié à un faux PC : node essai.mjs application.apk
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { FakePc } from '../../mobile/tests/faux-pc.mjs';
const out = path.join(import.meta.dirname, 'images'), ID = 'cd.gplay.controller'; fs.mkdirSync(out, { recursive: true }); let bad = 0;
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 }), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), check = (ok, what) => { if (!ok) bad++; console.log((ok ? '  OK     ' : '  ECHEC  ') + what); if (!ok) console.log(`::error title=Essai Android::${what}`); return ok; };
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(100); } return false; };
const shot = (n) => fs.writeFileSync(path.join(out, n + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
const pc = new FakePc(); await pc.udp();
adb('install', '-r', '-t', process.argv[2]); adb('logcat', '-c'); adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`); await sleep(9000); shot('1-accueil');
const size = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)\s*$/m).slice(1).map(Number), W = Math.max(...size), H = Math.min(...size), density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160; console.log(`écran ${W}x${H}, densité ${density}`);
adb('shell', 'input', 'tap', String(Math.round(W * 0.25)), String(Math.round(H * 0.5))); await sleep(3500); shot('2-choix');
// 10.0.2.2 est l'ordinateur vu depuis le téléphone simulé
adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'gplay://pc/10.0.2.2/777', ID); check(await until(() => pc.hello, 15000), 'le lien du PC ouvre l’application et la relie'); console.log(pc.hello);
check(pc.hello?.platform === 1 && pc.hello?.code === 777 && pc.hello?.battery <= 100, 'présentation complète : Android, code et batterie'); check(await until(() => pc.pings > 6, 8000), 'liaison UDP dans les deux sens'); await sleep(1500); shot('3-manette');
const button = [W - 108 * density, H / 2 + (14 + 47) * density]; let hit = false;
// La position exacte dépend des marges de l'écran : on essaie autour du bouton A
for (const [dx, dy] of [[0, 0], [-24, 0], [24, 0], [0, 18], [0, -18], [-40, 0]]) { if (hit) break; pc.states.length = 0; adb('shell', 'input', 'swipe', ...[button[0] + dx * density, button[1] + dy * density, button[0] + dx * density, button[1] + dy * density].map((v) => String(Math.round(v))), '250'); hit = await until(() => pc.states.some((s) => s.buttons === 0x1000), 1500); }
check(hit, 'un doigt sur A : le PC reçoit A'); check(await until(() => pc.states.at(-1)?.buttons === 0, 2000), 'doigt levé : A relâché');
{ const x = 116 * density, y = H / 2 + 16 * density; pc.states.length = 0; adb('shell', 'input', 'swipe', ...[x, y, x + 90 * density, y].map((v) => String(Math.round(v))), '500'); await sleep(400); check(pc.states.some((s) => s.lx > 30000) && pc.states.filter((s) => s.lx > 0).length > 4 && pc.states.at(-1).lx === 0, `joystick progressif : ${pc.states.filter((s) => s.lx > 0).length} positions, jusqu’à ${Math.max(0, ...pc.states.map((s) => s.lx))}, puis retour au centre`); }
pc.vibrate(255, 100); await sleep(500); const v = adb('shell', 'dumpsys', 'vibrator_manager'); check(v.includes(ID), 'la vibration du jeu atteint le moteur du téléphone'); pc.vibrate(0, 0);
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await sleep(1200); check(pc.bye || pc.states.at(-1)?.buttons === 0, 'application quittée : commandes relâchées'); pc.hello = null; adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`); const p = pc.pings; check(await until(() => pc.pings > p + 4, 12000), 'retour dans l’application : la liaison reprend'); await sleep(800); shot('4-retour');
const log = adb('logcat', '-d', '-v', 'brief').split('\n').filter((l) => /AndroidRuntime|FATAL|chromium.*(Uncaught|Error)|E\/GPLAY/.test(l)); check(!log.length, 'aucun plantage ni erreur ' + log.slice(0, 12).join(' | '));
console.log(bad ? `${bad} ECHEC(S)` : 'TOUT EST BON'); process.exit(bad ? 1 : 0);
