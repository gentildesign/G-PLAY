// Lance le vrai programme Windows de G PLAY PRO, ouvre sa page dans Chrome, et le relie à la console d'essai.
// SPDX-License-Identifier: AGPL-3.0-only
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(path.resolve(ROOT, '../ultimate-simulator/package.json'))('playwright-core');
export const IMAGES = path.join(ROOT, 'mobile/tests/images-simulees.bin');

export async function host({ saved = null, folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gpro-')), pages = true } = {}) {
  const p = spawn(path.join(ROOT, 'build/essais/gplay-pro.exe'), ['--essai', '--reglages', folder, '--port', '0', ...(pages ? ['--pages', ROOT] : [])]); process.once('exit', () => { try { p.kill(); } catch { /* fini */ } }); const lines = [], wait = []; let rest = ''; p.stdout.on('data', (d) => { const l = (rest + d).split(/\r?\n/); rest = l.pop(); for (const x of l) (wait.shift() ?? ((y) => lines.push(y)))(x); });
  const line = () => (lines.length ? Promise.resolve(lines.shift()) : new Promise((ok) => wait.push(ok))); const url = await line();
  return { url, folder, ask: (t) => { p.stdin.write(t + '\n'); return line(); }, async stop(clean = true) { p.stdin.write('fin\n'); await new Promise((r) => (p.exitCode !== null ? r() : p.once('exit', r))); if (clean) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } };
}
export async function open(url, { width = 1280, height = 720, channel = process.env.GPLAY_NAVIGATEUR ?? 'chrome', args = [], init, touch = false } = {}) {
  const browser = await chromium.launch({ channel, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...args] }), ctx = await browser.newContext({ viewport: { width, height }, locale: 'fr-FR', hasTouch: touch }); if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(6000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text() + ' ' + (m.location()?.url ?? '').replace(/k=\w+/, ''))); await page.goto(url, { waitUntil: 'load' }); return { browser, page, errors };
}
/** Une console déjà associée, telle que l'application la garde. */
export const known = (c) => ({ id: '0011aabbccdd', name: c.name, address: c.address, target: c.target, key: Buffer.from(c.key).toString('hex'), secret: c.secret.toString('hex'), ps5: c.t.ps5 });
