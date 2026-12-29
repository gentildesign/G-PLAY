// Photographie les écrans : node captures.mjs dossier
import path from 'node:path';
import { key, receiver, sleep, until } from './helpers.mjs';
import { phone } from './navigateur.mjs';
const out = process.argv[2], r = await receiver([]), url = `http://127.0.0.1:${r.web}/`;
const p = await phone(url + '#c=' + r.code), shot = (n, q = p) => q.page.screenshot({ path: path.join(out, n + '.png') });
await sleep(400); await shot('1-accueil'); await p.page.tap('.side.xbox'); await sleep(900);
await p.page.waitForFunction(() => gplay.app.conn.live, null, { timeout: 5000 }); await sleep(2500); await shot('2-xbox');
await p.touch([await p.where('ls', 0.02, 0.02), await p.where('south'), await p.where('rt', 0, 0.1), await p.where('dpad', 0.3, 0)]); await p.touch([await p.where('ls', 0.22, -0.2), await p.where('south'), await p.where('rt', 0, 0.1), await p.where('dpad', 0.3, 0)], 'touchMove'); await sleep(150); await shot('3-xbox-jeu'); await p.touch([]);
for (const t of ['connexion', 'manette', 'commandes', 'profils', 'vibrations', 'outils']) { await p.page.evaluate((t) => gplay.app.panel.open(t), t); await sleep(250); await shot('4-' + t); }
for (const m of ['usb', 'bluetooth']) { await p.page.evaluate((m) => { gplay.app.panel.medium = m; gplay.app.panel.open('connexion'); }, m); await sleep(150); await shot('5-' + m); }
await p.page.evaluate(() => { gplay.store.profiles[0].pad = 'ps'; gplay.app.panel.close(); gplay.app.surface.build(); }); await sleep(400); await shot('6-ps');
await p.touch([await p.where('ls', 0.02, 0.02), await p.where('east'), await p.where('lt', 0, 0.2), await p.where('touch', 0.2, 0)]); await sleep(150); await shot('7-ps-jeu'); await p.touch([]);
await p.page.evaluate(async () => { const t = await import('./js/tools.js'); t.edit(gplay.app); }); await p.touch([await p.where('south')]); await p.touch([]); await sleep(150); await shot('8-edition'); await p.page.evaluate(() => gplay.app.tool.close());
await p.page.evaluate(async () => { const t = await import('./js/tools.js'); t.test(gplay.app); }); await p.touch([await p.where('ls', 0.02, 0.02), await p.where('east'), await p.where('lt', 0, 0.2)]); await p.touch([await p.where('ls', 0.35, 0.02), await p.where('east'), await p.where('lt', 0, 0.2)], 'touchMove'); await sleep(400); await shot('9-test'); await p.touch([]);
const v = await phone(url, { width: 390, height: 844 }); await sleep(400); await shot('10-tenu-droit', v);
console.log('erreurs :', p.errors.concat(v.errors)); await p.browser.close(); await v.browser.close(); await r.stop(); process.exit(0);
