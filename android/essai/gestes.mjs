// Gestes communs aux essais sur un téléphone Android simulé
import { execFile, execFileSync } from 'node:child_process'; import { promisify } from 'node:util'; import fs from 'node:fs'; import path from 'node:path';
export const out = path.join(import.meta.dirname, 'images'), ID = process.env.GPLAY_ID ?? 'cd.gplay.controller', MAIN = process.env.GPLAY_MAIN ?? `${ID}/.MainActivity`; fs.mkdirSync(out, { recursive: true }); export const score = { bad: 0 };
export const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 }), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), check = (ok, what) => { if (!ok) score.bad++; console.log((ok ? '  OK     ' : '  ECHEC  ') + what); if (!ok) console.log(`::error title=Essai Android::${what}`); return ok; };
// Les gestes n'arrêtent pas le faux PC : sans réponse de sa part, le téléphone se croirait déconnecté
export const swipe = (x1, y1, x2, y2, ms) => promisify(execFile)('adb', ['shell', 'input', 'swipe', ...[x1, y1, x2, y2, ms].map((v) => String(Math.round(v)))]);
export const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(100); } return false; };
export const shot = (n) => fs.writeFileSync(path.join(out, n + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));
// Android décrit la page comme un lecteur d'écran la lirait. Il attend pour cela que plus rien ne change à l'écran
export const go = (...a) => promisify(execFile)('adb', ['shell', ...a], { maxBuffer: 1 << 26 }).then((r) => r.stdout), seen = async () => { try { await go('rm', '-f', '/sdcard/vue.xml'); await go('uiautomator', 'dump', '/sdcard/vue.xml'); return await go('cat', '/sdcard/vue.xml'); } catch (e) { return String(e.stderr ?? e); } };
/** Installe et ouvre l'application, rend la taille de l'écran. */
export async function begin(apk, sign = 'Choisissez votre manette') {
  adb('install', '-r', '-t', apk); adb('logcat', '-c'); adb('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'); adb('shell', 'am', 'start', '-W', '-n', MAIN); await sleep(5000);
  if (!(await until(async () => (await seen()).includes(sign), 60000))) console.log('::notice title=Accueil::pas reconnu, on continue'); await sleep(1000);
  const size = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)\s*$/m).slice(1).map(Number), W = Math.max(...size), H = Math.min(...size), density = Number(adb('shell', 'wm', 'density').match(/(\d+)\s*$/m)[1]) / 160; console.log(`écran ${W}x${H}, densité ${density}`); return { W, H, density };
}
export function finish() {
  const log = adb('logcat', '-d', '-v', 'brief').split('\n').filter((l) => /E\/AndroidRuntime|FATAL|\/chromium\s*\(.*(Uncaught|Error)|[EW]\/GPLAY/.test(l)); check(!log.length, 'aucun plantage ni erreur ' + log.slice(0, 12).join(' | '));
  console.log(score.bad ? `${score.bad} ECHEC(S)` : 'TOUT EST BON'); process.exit(score.bad ? 1 : 0);
}
/** Lit la page de l'application par le port de mise au point, que ce téléphone simulé laisse ouvert. Un vrai téléphone le garde fermé. */
export async function openPage(density) {
  const pid = (await go('pidof', ID)).trim(); adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid); let list = []; await until(async () => (list = await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).catch(() => [])).length, 15000);
  const t = list.find((x) => x.type === 'page'); if (!t) throw new Error('page fermée à la mise au point'); const ws = new WebSocket(t.webSocketDebuggerUrl), waiting = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('page injoignable')); });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  const run = async (f, ...a) => { const n = ++id, m = await new Promise((ok, no) => { waiting.set(n, ok); setTimeout(() => no(new Error('la page ne répond plus')), 15000).unref(); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true } })); }), x = m.result?.exceptionDetails; if (x || m.error) throw new Error(x?.exception?.description ?? m.error.message); return m.result.result.value; };
  const says = (t, ms = 8000) => until(() => run((t) => document.body.innerText.includes(t), t), ms), text = () => run(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 700));
  const at = async (q, t = '') => { const p = await run((q, t) => { const r = [...document.querySelectorAll(q)].find((e) => e.innerText.includes(t) || !t)?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, q, t); if (!p) throw new Error(`absent de l’écran : ${q} ${t}`); return [p.x * density, p.y * density]; };
  /** Un vrai doigt, là où se trouve vraiment le bouton. */
  const touch = async (q, t, ms = 60) => { const [x, y] = await at(q, t); await swipe(x, y, x, y, ms); await sleep(500); };
  /** Tape au clavier du téléphone. Un téléphone simulé perd parfois des chiffres : on relit, et on retape au besoin. */
  const fill = async (q, t, photo) => { for (let n = 0; n < 4; n++) { await touch(q); if (!(await until(() => run((q) => document.activeElement === document.querySelector(q), q), 3000))) continue; if (photo && !n) { await sleep(1500); shot(photo); const part = await run((q) => document.querySelector(q).getBoundingClientRect().bottom / innerHeight, q); check(part < 0.35, `champ visible au-dessus du clavier (${Math.round(part * 100)} % de l’écran)`); } await go('input', 'keyevent', '123', ...Array(22).fill('67')); for (const part of t.match(/.{1,4}/g)) await go('input', 'text', part); if (await until(() => run((q, t) => document.querySelector(q)?.value === t, q, t), 4000)) { await go('input', 'keyevent', '66'); return true; } } return false; };
  return { run, says, text, at, touch, fill, close: () => ws.close() };
}
