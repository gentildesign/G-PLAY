// Joue l'APK sur un téléphone Android simulé, seul face à une fausse PS5, sans PC : node console.mjs application.apk
import { FakeConsole } from '../../mobile/tests/fausse-console.mjs'; import { FakePc } from '../../mobile/tests/faux-pc.mjs'; import { ID, adb, begin, check, finish, go, shot, sleep, swipe, until } from './gestes.mjs';
const box = await new FakeConsole({ name: 'PS5 simulee' }).start(), { W, H, density } = await begin(process.argv[2]);
// Positions en points, mesurées dans la page et bonnes avec ou sans encoche à gauche. Android ne décrit pas toujours une page web, un toucher marche partout
const tap = async (x, y, wait = 1200) => { await go('input', 'tap', String(Math.round(x * density)), String(Math.round(y * density))); await sleep(wait); }, type = async (t) => { await go('input', 'keyevent', '123', ...Array(22).fill('67')); for (const part of t.match(/.{1,4}/g)) { await go('input', 'text', part); await sleep(500); } await sleep(1500); await go('input', 'keyevent', '66'); await sleep(2000); }, w = W / density, h = H / density;
await tap(w * 0.25, h / 2, 3500); shot('2-choix');
// Comme un joueur qui utilisait son PC, passe par l'accueil du téléphone, puis veut sa console
if (process.env.APRES_PC) {
  const pc = new FakePc(); await pc.udp(); await go('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'gplay://pc/10.0.2.2/777', ID); check(await until(() => pc.pings > 6, 20000), 'd’abord relié au PC');
  await go('input', 'keyevent', 'KEYCODE_HOME'); await sleep(1200); await go('am', 'start', '-W', '-n', `${ID}/.MainActivity`); const p = pc.pings; check(await until(() => pc.pings > p + 4, 12000), 'retour dans l’application'); pc.quiet(); await sleep(6000); await tap(w / 2 + 18, h - 32);
}
// Le téléphone cherche dès que l'onglet s'ouvre : tant que la console n'est pas appelée, l'onglet n'est pas ouvert
const called = () => box.heard.some((x) => x.startsWith('9302 '));
for (let n = 1; n < 5; n++) { await tap(110, 33); await tap(405, 39); if (await until(called, 5000)) break; shot('4-onglet-' + n); await tap(w / 2 + 18, h - 32); }
check(called(), 'onglet Console ouvert, le téléphone cherche'); await sleep(4000); shot('5-console'); await tap(504, 235);
// Un téléphone simulé perd parfois des chiffres : on efface et on retape, comme quelqu'un qui se corrige
for (let n = 1; n < 4 && !box.paired; n++) { await tap(300, 207); await type('578437695752307201'); if (n === 1) shot('6-compte'); await tap(290, 224); await type('12345678'); await until(() => box.paired, 5000); console.log('::notice title=Association::essai ' + n + (box.paired ? ', associé' : ', pas encore')); }
// Ce que le téléphone et la console ont noté chacun de leur côté
const traces = async (when) => { const run = (...a) => go(...a).catch((e) => 'échec ' + (e.stderr ?? e)); console.log(`== ${when}, côté console\n${box.heard.join('\n') || 'rien'}\n== côté téléphone\n${(await run('logcat', '-d', '-v', 'time', '-s', 'GPLAY:V')).split('\n').slice(-70).join('\n')}`); };
await traces('association'); if (!box.paired) { console.log('== port 9295 appelé sans l’application : ' + await go("printf 'SRC3\\0' | timeout 4 nc -u 10.0.2.2 9295; ip -4 -o addr").catch(String)); console.log(box.heard.slice(-3).join('\n')); }
check(await until(() => box.paired, 8000), 'console trouvée par le téléphone, puis associée'); check(await until(() => box.sessions > 0 && box.axes, 12000), 'séance ouverte, joysticks reçus'); await sleep(2500); shot('7-console'); check(box.badSigns === 0 && box.beats > 0, `liaison stable : ${box.beats} nouvelles, ${box.badSigns} signature fausse`);
await go('input', 'keyevent', '4'); await sleep(900); let ok = false; for (const [dx, dy] of [[0, 0], [0, 18], [0, -18], [-24, 0], [24, 0], [-40, 0]]) { if (ok) break; const x = (w - 127 + dx) * density, y = (h / 2 + 64 + dy) * density; await swipe(x, y, x, y, 250); ok = await until(() => box.presses.includes('8088ff'), 1200); }
check(ok, 'un doigt sur croix : la console reçoit croix'); check(await until(() => !box.state[0x88], 2000), 'doigt levé : croix relâchée'); if (!box.sessions) finish(); box.rumble(255, 100); await sleep(500); check(adb('shell', 'dumpsys', 'vibrator_manager').includes(ID), 'la console fait vibrer le téléphone'); box.rumble(0, 0); await sleep(300); shot('8-console-jeu');
console.log(`::notice title=Console::${JSON.stringify({ trouvée: box.log.length > 0, associée: box.paired, séances: box.sessions, nouvelles: box.beats, trafic: box.traffic, appuis: box.presses.length, axes: box.axes, journal: box.log.slice(0, 6) })}`.slice(0, 1800));
await box.stop(); finish();
