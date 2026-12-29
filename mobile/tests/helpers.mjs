// Outils des essais : lance le vrai récepteur sur 127.0.0.1 et lit la manette par XInput, comme un jeu.
import { spawn } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BIN = process.env.GPLAY_BIN ?? path.join(ROOT, 'build', 'essais');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const key = () => new Uint8Array(randomBytes(16));

let failures = 0;
export function check(ok, what) { if (!ok) failures++; console.log((ok ? '  OK     ' : '  ECHEC  ') + what); return ok; }
export function finish() { console.log(failures ? `${failures} ECHEC(S)` : 'TOUT EST BON'); process.exit(failures ? 1 : 0); }

let port = Number(process.env.GPLAY_PORT ?? 48100);
export async function receiver(options = []) {
  const udp = port++, web = port++, folder = fs.mkdtempSync(path.join(os.tmpdir(), 'gplay-'));
  const p = spawn(path.join(BIN, 'gplay-console.exe'), ['--console', '--adresse', '127.0.0.1', '--udp', udp, '--web', web, '--reglages', folder, '--sans-souris', '--sans-bluetooth', '--sans-bouton-central', '--pages', path.join(ROOT, 'mobile', 'app'), ...options].map(String));
  process.once('exit', () => { try { p.kill(); fs.rmSync(folder, { recursive: true, force: true }); } catch { /* déjà fait */ } });
  const line = await new Promise((ok, no) => { p.stdout.once('data', (d) => ok(String(d))); p.once('exit', (c) => no(new Error('récepteur arrêté ' + c))); p.stderr.on('data', (d) => console.error(String(d))); });
  if (!line.includes('udp=ok web=ok')) throw new Error('un port d’essai est pris, changer GPLAY_PORT : ' + line);
  return {
    udp, web, folder, line, code: Number(/code=(\d+)/.exec(line)[1]),
    state: async () => (await fetch(`http://127.0.0.1:${web}/etat.json`)).json(),
    say: (s) => p.stdin.write(s + '\n'),
    async stop() { p.stdin.write('fin\n'); await new Promise((r) => (p.exitCode !== null ? r() : p.once('exit', r))); fs.rmSync(folder, { recursive: true, force: true }); },
  };
}

/** Chaque changement vu par un jeu qui lit la manette « hz » fois par seconde (0 = sans arrêt). */
export function watch(player, hz = 0) {
  const p = spawn(path.join(BIN, 'XWatch.exe'), [String(player), String(hz)]), rows = []; let rest = '';
  p.stdout.on('data', (d) => { const l = (rest + d).split('\n'); rest = l.pop(); for (const x of l) { const n = x.trim().split(' ').map(Number); if (n.length === 8) rows.push({ t: n[0], buttons: n[1], lt: n[2], rt: n[3], lx: n[4], ly: n[5], rx: n[6], ry: n[7] }); } });
  return { rows, stop: () => p.stdin.write('\n') };
}

/** Transport UDP des essais, avec pertes, retard et désordre à la demande, dans les deux sens. */
export class TestUdp {
  constructor(port, { loss = 0, delay = 0, jitter = 0 } = {}) { this.port = port; Object.assign(this, { loss, delay, jitter }); this.cut = false; this.dropped = 0; this.count = 0; }
  open() { this.s = dgram.createSocket('udp4'); this.s.on('message', (m) => this.pass(() => this.onmessage?.(new Uint8Array(m)))); this.s.bind(0, '127.0.0.1', () => this.onopen?.()); }
  pass(f) { this.count++; if (this.cut || Math.random() < this.loss) { this.dropped++; return; } const d = this.delay + Math.random() * this.jitter; if (d) setTimeout(f, d); else f(); }
  send(b) { this.pass(() => { try { this.s.send(b, this.port, '127.0.0.1'); } catch { /* fermé */ } }); }
  close() { const s = this.s; setTimeout(() => { try { s.close(); } catch { /* déjà fermé */ } }, 50); }
}

export async function until(f, ms = 5000) { const end = Date.now() + ms; while (Date.now() < end) { const r = await f(); if (r) return r; await sleep(10); } return null; }
