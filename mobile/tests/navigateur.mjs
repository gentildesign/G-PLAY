// Ouvre l'application dans Chrome avec un écran tactile, comme sur un téléphone.
import { createRequire } from 'node:module';
import path from 'node:path';
import { ROOT } from './helpers.mjs';
const { chromium } = createRequire(path.resolve(ROOT, '../ultimate-simulator/package.json'))('playwright-core');
export async function phone(url, { width = 844, height = 390, scale = 2, init } = {}) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true, isMobile: true, locale: 'fr-FR' }); if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'load' }); const cdp = await ctx.newCDPSession(page);
  /** Pose tous les doigts donnés : [[x, y], …]. Une liste vide les lève. */
  const touch = async (points, type) => cdp.send('Input.dispatchTouchEvent', { type: type ?? (points.length ? 'touchStart' : 'touchEnd'), touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  /** Centre d'une commande à l'écran, avec un décalage en fraction de sa taille. */
  const where = (id, dx = 0, dy = 0) => page.evaluate(([id, dx, dy]) => { const r = document.querySelector(`[data-id="${id}"]`).getBoundingClientRect(); return [r.left + r.width * (0.5 + dx), r.top + r.height * (0.5 + dy)]; }, [id, dx, dy]);
  return { browser, page, cdp, errors, touch, where };
}
