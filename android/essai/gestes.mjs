// Gestes communs aux essais sur un téléphone Android simulé
import { execFile, execFileSync } from 'node:child_process'; import { promisify } from 'node:util'; import fs from 'node:fs'; import path from 'node:path';
export const out = path.join(import.meta.dirname, 'images'), ID = 'cd.gplay.controller'; fs.mkdirSync(out, { recursive: true }); export const score = { bad: 0 };
export const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 }), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), check = (ok, what) => { if (!ok) score.bad++; console.log((ok ? '  OK     ' : '  ECHEC  ') + what); if (!ok) console.log(`::error title=Essai Android::${what}`); return ok; };
// Les gestes n'arrêtent pas le faux PC : sans réponse de sa part, le téléphone se croirait déconnecté
export const swipe = (x1, y1, x2, y2, ms) => promisify(execFile)('adb', ['shell', 'input', 'swipe', ...[x1, y1, x2, y2, ms].map((v) => String(Math.round(v)))]);
export const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(100); } return false; };
export const shot = (n) => fs.writeFileSync(path.join(out, n + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
// Android décrit la page comme un lecteur d'écran la lirait. Il attend pour cela que plus rien ne change à l'écran
export const go = (...a) => promisify(execFile)('adb', ['shell', ...a], { maxBuffer: 1 << 26 }).then((r) => r.stdout), seen = async () => { try { await go('rm', '-f', '/sdcard/vue.xml'); await go('uiautomator', 'dump', '/sdcard/vue.xml'); return await go('cat', '/sdcard/vue.xml'); } catch (e) { return String(e.stderr ?? e); } };
/** Installe et ouvre l'application, rend la taille de l'écran. */
export async function begin(apk) {
  adb('install', '-r', '-t', apk); adb('logcat', '-c'); adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); adb('shell', 'am', 'start', '-W', '-n', `${ID}/.MainActivity`); await sleep(5000);
  if (!(await until(async () => (await seen()).includes('Choisissez votre manette'), 60000))) console.log('::notice title=Accueil::pas reconnu, on continue'); await sleep(1000);
  const size = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)\s*$/m).slice(1).map(Number), W = Math.max(...size), H = Math.min(...size), density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160; console.log(`écran ${W}x${H}, densité ${density}`); return { W, H, density };
}
export function finish() {
  const log = adb('logcat', '-d', '-v', 'brief').split('\n').filter((l) => /E\/AndroidRuntime|FATAL|chromium.*(Uncaught|Error)|[EW]\/GPLAY/.test(l)); check(!log.length, 'aucun plantage ni erreur ' + log.slice(0, 12).join(' | '));
  console.log(score.bad ? `${score.bad} ECHEC(S)` : 'TOUT EST BON'); process.exit(score.bad ? 1 : 0);
}
