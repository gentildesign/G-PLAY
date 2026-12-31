// Joue l'APK sur un téléphone Android simulé, relié à un faux PC : node essai.mjs application.apk
import { execFileSync } from 'node:child_process'; import path from 'node:path'; import { FakePc } from '../../mobile/tests/faux-pc.mjs'; import { ID, adb, begin, check, finish, out, seen, shot, sleep, swipe, until } from './gestes.mjs';
const pc = new FakePc(); await pc.udp(); const { W, H, density } = await begin(process.argv[2]); shot('1-accueil');
// Un téléphone simulé surchargé perd parfois un toucher : on regarde s'il a servi, comme le ferait un joueur
for (let n = 1; n < 4; n++) { adb('shell', 'input', 'tap', String(Math.round(W * 0.25)), String(Math.round(H * 0.5))); await sleep(3500); if (!(await seen()).includes('Choisissez votre manette')) break; console.log(`::notice title=Accueil::toucher ${n} sans effet`); } shot('2-choix');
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
finish();
