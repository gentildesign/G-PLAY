// Joue l'APK sur un téléphone Android simulé, relié à un faux PC : node essai.mjs application.apk
import { execFile, execFileSync } from 'node:child_process'; import { promisify } from 'node:util'; import fs from 'node:fs'; import path from 'node:path'; import { FakePc } from '../../mobile/tests/faux-pc.mjs';
const out = path.join(import.meta.dirname, 'images'), ID = 'cd.gplay.controller'; fs.mkdirSync(out, { recursive: true }); let bad = 0;
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 }), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), check = (ok, what) => { if (!ok) bad++; console.log((ok ? '  OK     ' : '  ECHEC  ') + what); if (!ok) console.log(`::error title=Essai Android::${what}`); return ok; };
// Les gestes n'arrêtent pas le faux PC : sans réponse de sa part, le téléphone se croirait déconnecté
const swipe = (x1, y1, x2, y2, ms) => promisify(execFile)('adb', ['shell', 'input', 'swipe', ...[x1, y1, x2, y2, ms].map((v) => String(Math.round(v)))]);
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(100); } return false; };
const shot = (n) => fs.writeFileSync(path.join(out, n + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
const pc = new FakePc(); await pc.udp();
adb('install', '-r', '-t', process.argv[2]); adb('logcat', '-c'); adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`); await sleep(9000); shot('1-accueil');
const size = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)\s*$/m).slice(1).map(Number), W = Math.max(...size), H = Math.min(...size), density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160; console.log(`écran ${W}x${H}, densité ${density}`);
adb('shell', 'input', 'tap', String(Math.round(W * 0.25)), String(Math.round(H * 0.5))); await sleep(3500); shot('2-choix');
// 10.0.2.2 est l'ordinateur vu depuis le téléphone simulé
adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'gplay://pc/10.0.2.2/777', ID); if (!check(await until(() => pc.hello, 15000), 'le lien du PC ouvre l’application et la relie')) { const run = (...a) => { try { return adb('shell', ...a); } catch (e) { return 'échec ' + (e.stdout ?? '') + (e.stderr ?? ''); } }; console.log(`::notice title=Réseau::${[run('ip', '-4', '-o', 'addr'), run('ping', '-c', '2', '-W', '2', '10.0.2.2'), run('dumpsys', 'connectivity').split('\n').filter((l) => /NetworkAgentInfo\{|Active default/.test(l)).map((l) => l.slice(0, 260)).join('%0A'), adb('logcat', '-d', '-v', 'brief', '-s', 'GPLAY').split('\n').slice(-12).join('%0A')].join('%0A').replace(/\n/g, '%0A').slice(0, 3800)}`); } console.log(pc.hello);
check(pc.hello?.platform === 1 && pc.hello?.code === 777 && pc.hello?.battery <= 100, 'présentation complète : Android, code et batterie'); check(await until(() => pc.pings > 6, 8000), 'liaison UDP dans les deux sens'); await sleep(1500); shot('3-manette');
{ // La manette doit remplir tout l'écran, encoche comprise. On regarde l'image : quand Android réduit une application, il lui cache sa vraie taille
  const light = (x, y) => execFileSync('convert', [path.join(out, '3-manette.png'), '-crop', `1x1+${Math.round(x)}+${Math.round(y)}`, '-colorspace', 'Gray', '-depth', '8', 'gray:-'])[0], left = light(6, H * 0.5), top = light(W * 0.22, 6);
  check(left > 22 && top > 30, `plein écran : la coque touche les bords (clarté ${left} à gauche, ${top} en haut)`);
}
const button = [W - 108 * density, H / 2 + (14 + 47) * density]; let hit = false;
// La position exacte dépend des marges de l'écran : on essaie autour du bouton A
for (const [dx, dy] of [[0, 0], [-24, 0], [24, 0], [0, 18], [0, -18], [-40, 0]]) { if (hit) break; pc.states.length = 0; await swipe(button[0] + dx * density, button[1] + dy * density, button[0] + dx * density, button[1] + dy * density, 250); hit = await until(() => pc.states.some((s) => s.buttons === 0x1000), 1500); }
check(hit, 'un doigt sur A : le PC reçoit A'); check(await until(() => pc.states.at(-1)?.buttons === 0, 2000), 'doigt levé : A relâché');
// Un téléphone simulé sans carte graphique affiche très peu d'images par seconde, et la page lit le doigt à chaque image.
// Geste vif puis geste lent : si le lent donne bien plus de positions, c'est l'affichage qui limite, pas le joystick.
{ let x = 0; const y = H / 2 + 16 * density, push = async (dx, ms) => { pc.states.length = 0; await swipe(x, y, x + dx * density, y, ms); await sleep(500); return { on: pc.states.filter((s) => s.lx > 0), end: pc.states.at(-1) }; };
  // L'encoche décale la manette : posé près du centre, le doigt ne fait pas bouger le joystick
  for (const c of [116, 165]) { x = c * density; pc.states.length = 0; await swipe(x, y, x, y, 300); await sleep(500); if (!pc.states.some((s) => Math.abs(s.lx) > 500 || Math.abs(s.ly) > 500)) break; }
  const fast = await push(90, 1500), slow = await push(60, 6000), v = slow.on.map((s) => s.lx), middle = new Set(v.filter((n) => n > 500 && n < 32000)), rising = v.every((n, i) => !i || n >= v[i - 1] - 400);
  console.log('  geste vif :', fast.on.map((s) => s.lx).join(' ')); console.log('  geste lent :', v.join(' '), 'durée', slow.on.length ? slow.on.at(-1).t - slow.on[0].t : 0, 'ms');
  check(Math.max(0, ...fast.on.map((s) => s.lx)) > 30000 && fast.end?.lx === 0, 'joystick : à fond, puis retour au centre'); check(middle.size > 8 && rising, `joystick progressif : ${middle.size} positions intermédiaires en geste lent (${fast.on.length} en geste vif)`);
  if (!(middle.size > 8 && rising)) console.log(`::notice title=Joystick::vif ${fast.on.map((s) => s.lx).join(' ')} / lent ${v.join(' ')}`.slice(0, 3500)); }
pc.vibrate(255, 100); await sleep(500); const v = adb('shell', 'dumpsys', 'vibrator_manager'); check(v.includes(ID), 'la vibration du jeu atteint le moteur du téléphone'); pc.vibrate(0, 0);
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await sleep(1200); check(pc.bye || pc.states.at(-1)?.buttons === 0, 'application quittée : commandes relâchées'); pc.hello = null; adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`); const p = pc.pings; check(await until(() => pc.pings > p + 4, 12000), 'retour dans l’application : la liaison reprend'); await sleep(800); shot('4-retour');
const log = adb('logcat', '-d', '-v', 'brief').split('\n').filter((l) => /E\/AndroidRuntime|FATAL|chromium.*(Uncaught|Error)|[EW]\/GPLAY/.test(l)); check(!log.length, 'aucun plantage ni erreur ' + log.slice(0, 12).join(' | '));
console.log(bad ? `${bad} ECHEC(S)` : 'TOUT EST BON'); process.exit(bad ? 1 : 0);
