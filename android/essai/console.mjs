// Joue l'APK sur un téléphone Android simulé, seul face à une fausse PS5, sans PC : node console.mjs application.apk
import { FakeConsole } from '../../mobile/tests/fausse-console.mjs'; import { FakePc } from '../../mobile/tests/faux-pc.mjs'; import { ID, adb, begin, check, finish, go, openPage, shot, sleep, swipe, until } from './gestes.mjs';
const box = await new FakeConsole({ name: 'PS5 simulee' }).start(), { density } = await begin(process.argv[2]), page = await openPage(density);
/** Ce que le téléphone et la console ont noté chacun de leur côté. */
const traces = async () => console.log(`== écran\n${await page.text().catch(String)}\n== journal\n${await page.run(() => gplay.app.link.journal.join('\n')).catch(String)}\n== côté console\n${box.heard.join('\n') || 'rien'}\n== côté téléphone\n${(await go('logcat', '-d', '-v', 'time', '-s', 'GPLAY:V').catch(String)).split('\n').slice(-60).join('\n')}`);
process.on('uncaughtException', async (e) => { console.log(`::error title=Essai Android::${e.message}`); shot('9-arret'); await traces().catch(() => {}); process.exit(1); });

await page.touch('.side.xbox'); shot('2-choix');
// Comme un joueur qui utilisait son PC, passe par l'accueil du téléphone, puis veut sa console
if (process.env.APRES_PC) {
  const pc = new FakePc(); await pc.udp(); await go('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'gplay://pc/10.0.2.2/777', ID); check(await until(() => pc.pings > 6, 20000), 'd’abord relié au PC');
  await go('input', 'keyevent', 'KEYCODE_HOME'); await sleep(1200); await go('am', 'start', '-W', '-n', `${ID}/.MainActivity`); const p = pc.pings; check(await until(() => pc.pings > p + 4, 12000), 'retour dans l’application'); pc.quiet(); await sleep(6000);
}
if (!(await page.run(() => !!document.querySelector('.sheet')))) { await page.touch('.hud .round'); await sleep(500); }
await page.touch('.sheet nav button', 'Connexion'); await page.touch('.which button', 'Console'); const since = Date.now();
check(await page.says('PS5 simulee', 20000), `console trouvée en ${((Date.now() - since) / 1000).toFixed(1)} s`); shot('5-console');
// Le réseau du téléphone simulé étiquette mal les réponses à un appel général (10.0.2.3 au lieu de 10.0.2.2) : on donne l'adresse à la main
if (!check(await page.fill('.way .manual input', '10.0.2.2') && await page.says('Question envoyée', 4000), 'adresse de la console tapée à la main')) await traces(); await sleep(2500);
await page.touch('.pcs button', 'PS5 simulee'); check(await page.says('Votre compte'), 'elle demande le compte'); check(await page.fill('.manual input', '578437695752307201', '6-compte'), 'numéro de compte tapé'); check(await page.says('Associer PS5'), 'elle demande le code');
// Ici, le réseau avale les deux premiers appels (60 octets chacun) : l'association doit réussir quand même, au deuxième essai
const cut = !process.env.APRES_PC && await go('su', '0', 'iptables', '-I', 'OUTPUT', '-p', 'tcp', '--dport', '9295', '-m', 'quota', '--quota', '120', '-j', 'DROP').then(() => true, (e) => { console.log(`::notice title=Réseau::coupure impossible à simuler ${String(e.stderr ?? e).slice(0, 200)}`); return false; });
check(await page.fill('.pin', '12345678', '6-code'), 'code tapé'); if (!check(await until(() => box.paired, 12000), 'téléphone associé à la console')) { await traces(); finish(); }
if (cut) check((await go('logcat', '-d', '-s', 'GPLAY:V')).includes('nouvel essai'), 'associé malgré deux appels perdus');
if (!check(await until(() => box.sessions > 0 && box.axes, 20000), 'séance ouverte, joysticks reçus')) { await traces(); finish(); }
check(await page.says('aller-retour'), 'l’écran montre la console connectée'); shot('7-console'); await go('input', 'keyevent', '4'); await sleep(900); shot('8-console-jeu'); if (!check(box.sessions === 1, 'une seule liaison, sans coupure')) await traces();

const press = async (what) => { box.presses.length = 0; await page.touch('[data-id=south]', '', 250); check(await until(() => box.presses.includes('8088ff'), 3000), `un doigt sur croix : la console reçoit croix${what}`); check(await until(() => !box.state[0x88], 3000), `doigt levé : croix relâchée${what}`); };
await press('');
{ const [x, y] = await page.at('[data-id=ls]'); let far = 0; const watch = setInterval(() => { far = Math.max(far, box.axes.lx); }, 20); await swipe(x, y, x + 90 * density, y, 1500); await sleep(800); clearInterval(watch); check(far > 30000 && Math.abs(box.axes.lx) < 300, `joystick : jusqu’à ${far}, puis ${box.axes.lx} au centre`); }
box.rumble(255, 100); await sleep(500); check(adb('shell', 'dumpsys', 'vibrator_manager').includes(ID), 'la console fait vibrer le téléphone'); box.rumble(0, 0);
{ const n = box.sessions, b = box.beats; await sleep(12000); check(box.sessions === n && box.beats > b && !box.badSigns, `douze secondes sans coupure : ${box.beats - b} nouvelles, ${box.badSigns} signature fausse`); }
// Un appel, un message : on quitte l'application, puis on y revient
await go('input', 'keyevent', 'KEYCODE_HOME'); await sleep(4000); await go('am', 'start', '-W', '-n', `${ID}/.MainActivity`); await sleep(12000); await press(' après un retour dans l’application'); shot('8-retour');
await traces(); console.log(`::notice title=Console::${JSON.stringify({ séances: box.sessions, nouvelles: box.beats, trafic: box.traffic, axes: box.axes, journal: box.log.slice(0, 5) })}`.slice(0, 1500)); page.close(); await box.stop(); finish();
