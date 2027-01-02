// Le cœur de G PLAY PRO, sans ses écrans : programme Windows réel, page réelle, décodeur réel ; seule la console est SIMULÉE.
// SPDX-License-Identifier: AGPL-3.0-only
import path from 'node:path'; import { check, finish, sleep, until } from '../../mobile/tests/helpers.mjs'; import { FakeConsole } from '../../mobile/tests/fausse-console.mjs'; import { load } from '../../mobile/tests/fausse-image.mjs'; import { host, IMAGES, known, open, ROOT } from './pro.mjs';
const only = process.argv.slice(2), part = async (n, name, f) => { if (!only.length || only.includes(String(n))) { console.log(`${n}. ${name}`); await f(); } }, n = Number(process.env.GPLAY_PORT ?? 0) % 90;
let last = 0; const place = () => `127.0.${130 + n}.${10 + ++last}`;

/** Une séance complète. La page garde l'image décodée pour que l'essai la relise. */
async function play(media, { seconds = 5, detour = false, view = { width: 1280, height: 720, fps: 60, rate: 10000, kind: 'h264' }, args } = {}) {
  const c = await new FakeConsole({ address: place(), paired: true, media }).start(), h = await host(), p = await open(h.url, { args });
  await p.page.waitForFunction(() => window.gplaypro); await p.page.evaluate(async ({ c, view, detour }) => {
    const { native, consoles } = gplaypro, { ConsoleLink } = await import('/js/console/link.js'), { Screen } = await import('/js/media/screen.js'); document.getElementById('stage').remove();
    const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:contain'; document.body.append(canvas); const t = window.T = { stats: [], notes: [], problems: [], seen: [], native };
    let pull = null; if (detour) { const q = [], w = new WebSocket(native.info.image); w.binaryType = 'arraybuffer'; w.onmessage = (e) => q.push(String.fromCharCode(e.data.byteLength >> 8, e.data.byteLength & 255) + String.fromCharCode(...new Uint8Array(e.data))); pull = () => q.splice(0).join(''); }
    t.screen = new Screen(canvas, detour ? null : native.info.image, { stats: (s) => t.stats.push(s), shape: (w, h) => { t.shape = [w, h]; }, started: (d) => { t.started = d; }, problem: (...a) => t.problems.push(a), note: (x) => t.notes.push(x) }, pull); t.screen.kind = view.kind; await t.screen.unlock();
    // Relit le numéro dessiné dans l'image, à chaque rafraîchissement de l'écran
    const small = new OffscreenCanvas(10, 1), g = small.getContext('2d', { willReadFrequently: true }); const look = () => { if (t.shape) { const [w, h] = t.shape, u = h / 720; g.drawImage(canvas, 0, 0, 400 * u, 40 * u, 0, 0, 10, 1); const d = g.getImageData(0, 0, 10, 1).data; let v = 0; for (let i = 0; i < 10; i++) if (d[i * 4] > 128) v |= 1 << i; const e = t.seen.at(-1); if (!e || e[1] !== v) t.seen.push([performance.timeOrigin + performance.now(), v]); } requestAnimationFrame(look); }; look();
    t.link = new ConsoleLink(consoles.net, { state: (s, d) => { t.state = s; t.detail = d; }, stats() {}, feedback() {} }); t.link.view = view; t.link.media = t.screen; t.link.connect(c);
  }, { c: known(c), view, detour });
  const live = await until(() => p.page.evaluate(() => T.state === 'on'), 9000); await sleep(seconds * 1000); return { c, h, p, live, get: (f) => p.page.evaluate(f), async stop() { await p.browser.close(); await h.stop(); await c.stop(); } };
}
/** Retard entre l'envoi d'une image par la console et son apparition dans la page. */
const delays = (c, seen) => { const from = (seen[0]?.[0] ?? 0) + 2000; seen = seen.filter(([t]) => t > from); const origin = performance.timeOrigin, by = new Map(); for (const [t, at] of c.show.sentAt.values()) by.set(at, [...(by.get(at) ?? []), t + origin]); return seen.flatMap(([t, v]) => { const s = (by.get(v) ?? []).filter((x) => x <= t + 1).at(-1); return s && t - s < 900 ? [t - s] : []; }).sort((a, b) => a - b); }, mid = (a, q = 0.5) => a[Math.floor(a.length * q)] ?? NaN;

await part(1, 'Image et son, réseau parfait', async () => {
  const s = await play({ source: load(IMAGES) }); check(s.live, 'séance ouverte'); const t = await s.get(() => ({ started: T.started, stats: T.stats.slice(2), notes: T.notes, problems: T.problems, sound: T.screen.sound, delay: T.screen.delay, seen: T.seen, shape: T.shape })), a = t.stats.at(-1) ?? {};
  check(t.started?.sound && t.shape?.join() === '1280,720', `décodeur ${t.started?.codec}, ${t.started?.hard ? 'puce' : 'processeur'}, ${t.shape}`); check(a.received > 57 && a.shown > 57, `${a.received?.toFixed(1)} images reçues, ${a.shown?.toFixed(1)} décodées par seconde`); check(a.forged === 0 && a.dropped === 0 && a.errors === 0 && a.loss === 0, 'rien de perdu, rien de refusé');
  const d = delays(s.c, t.seen); check(d.length > 100 && mid(d) < 60, `de l’envoi par la console à l’écran : médiane ${mid(d).toFixed(0)} ms, 95 % sous ${mid(d, 0.95).toFixed(0)} ms (décodage ${a.decode?.toFixed(1)} ms)`);
  check(t.sound.playing && t.sound.holes <= 1, `son en lecture, réserve ${t.sound.level?.toFixed(0)} ms, ${t.sound.holes} trou`); check(s.c.told?.[0] > 100 && s.c.told[1] === 0, `compte rendu à la console : ${s.c.told}`); check(!t.problems.length && !s.p.errors.length, 'aucune erreur ' + t.problems + s.p.errors); if (process.env.DETAIL) console.log(t.notes, JSON.stringify(t.stats.slice(0, 2)), JSON.stringify(a));
  if (process.env.GPLAY_VUES) await s.p.page.screenshot({ path: path.join(process.env.GPLAY_VUES, 'noyau.png') }); await s.stop();
});
await part(2, 'Réseau médiocre : 2 % de pertes, arrivées irrégulières', async () => {
  const s = await play({ source: load(IMAGES), loss: 0.02, jitter: 6 }, { seconds: 6 }); check(s.live, 'séance ouverte'); const t = await s.get(() => ({ stats: T.stats.slice(2), sound: T.screen.sound, seen: T.seen.length })), a = t.stats.at(-1) ?? {}, shown = mid(t.stats.map((x) => x.shown).sort((x, y) => x - y));
  check(a.repaired > 8, `${a.repaired} images réparées, ${a.dropped} perdues`); check(shown > 55, `${shown?.toFixed(1)} images par seconde malgré tout`); check(a.loss > 0.005 && s.c.told[1] > 20, `pertes mesurées ${(a.loss * 100).toFixed(1)} %, dites à la console : ${s.c.told[1]} paquets sur ${s.c.show.lost} vraiment perdus`); check(t.sound.holes <= 2, `son : ${t.sound.holes} trou, ${a.silent} morceau muet`); await s.stop();
});
await part(3, 'Pertes lourdes : images irréparables', async () => {
  const s = await play({ source: load(IMAGES), loss: 0.004, burst: 9 }, { seconds: 6 }); const t = await s.get(() => ({ stats: T.stats, problems: T.problems })), a = t.stats.at(-1) ?? {}; check(s.c.asked?.length > 0, `${s.c.asked?.length} signalements à la console, ${s.c.show.restarts ?? 0} reprises sur image complète`); check(a.dropped > 0 && a.shown > 35, `${a.dropped} images perdues, encore ${a.shown?.toFixed(0)} par seconde`); check(a.errors === 0 && !t.problems.length && !s.p.errors.length, 'le décodeur n’a jamais reçu d’image fausse ' + s.p.errors); await s.stop();
});
await part(4, '1080p à 60 images par seconde, 15 Mbit/s', async () => {
  const s = await play({ source: load(path.join(ROOT, 'build/essais/images-1080.bin')) }, { view: { width: 1920, height: 1080, fps: 60, rate: 15000, kind: 'h264' } }); const t = await s.get(() => ({ started: T.started, stats: T.stats.slice(3), seen: T.seen, shape: T.shape })), a = t.stats.at(-1) ?? {}, d = delays(s.c, t.seen);
  check(t.shape?.join() === '1920,1080' && a.rate > 13000, `${t.shape}, ${(a.rate / 1000).toFixed(1)} Mbit/s, ${t.started?.hard ? 'puce' : 'processeur'}`); check(a.shown > 57, `${a.shown?.toFixed(1)} images par seconde, ${a.dropped} perdues, pertes ${(a.loss * 100).toFixed(2)} %`); check(mid(d) < 70, `retard médian ${mid(d).toFixed(0)} ms, 95 % sous ${mid(d, 0.95).toFixed(0)} ms (décodage ${a.decode?.toFixed(1)} ms)`); check(s.c.big.spec.streamResolutions[0].resolution.height === 1080 && s.c.big.spec.videoCodec === 'avc' && s.c.big.spec.network.bwKbpsSent === 15000, 'demande faite à la console'); await s.stop();
});
await part(5, 'HEVC en 1080p', async () => {
  const s = await play({ source: load(path.join(ROOT, 'build/essais/images-hevc.bin')) }, { view: { width: 1920, height: 1080, fps: 60, rate: 12000, kind: 'h265' }, seconds: 4 }); const t = await s.get(() => ({ started: T.started, stats: T.stats, problems: T.problems })), a = t.stats.at(-1) ?? {}; check(a.shown > 55, `${t.started?.codec}, ${a.shown?.toFixed(1)} images par seconde, ${t.started?.hard ? 'puce' : 'processeur'} ${t.problems}`); check(s.c.big.spec.videoCodec === 'hevc' && s.c.log.find(([x]) => x === 'ctrl')[1].kind === '02000000', 'demande faite à la console'); await s.stop();
});
await part(6, 'Coupure du réseau, puis reprise', async () => {
  const s = await play({ source: load(IMAGES) }, { seconds: 2 }); s.c.loss = 1; s.c.show.loss = 1; check(await until(() => s.get(() => T.state === 'lost'), 7000), 'coupure vue'); s.c.loss = 0; const was = await s.get(() => T.stats.length); check(await until(() => s.get(() => T.state === 'on'), 15000), 'séance reprise seule'); await sleep(2500); const a = await s.get((n) => T.stats.at(-1)); check(a.shown > 55, `image de retour, ${a.shown?.toFixed(0)} par seconde`);
  s.c.show.jitter = 0; await s.get(() => T.link.close()); check(await until(() => s.c.bye, 2000), 'départ propre : ' + s.c.bye); check(!s.p.errors.length, 'aucune erreur ' + s.p.errors); await s.stop();
});
await part(7, 'Second chemin : la page va chercher les paquets', async () => {
  const s = await play({ source: load(IMAGES) }, { detour: true, seconds: 4 }); const t = await s.get(() => ({ stats: T.stats, notes: T.notes, seen: T.seen })), a = t.stats.at(-1) ?? {}, d = delays(s.c, t.seen); check(t.notes.includes('image reçue par le pont') && a.shown > 57 && a.loss === 0, `${a.shown?.toFixed(0)} images par seconde, retard médian ${mid(d).toFixed(0)} ms`); check(!s.p.errors.length, 'aucune erreur ' + s.p.errors); await s.stop();
});
finish();
