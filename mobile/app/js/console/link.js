// La liaison avec une console. Elle offre à l'écran les mêmes gestes que celle du PC (connection.js).
// SPDX-License-Identifier: AGPL-3.0-only
import { neutral } from '../protocol.js';
import { TARGET } from './ciphers.js';
import { ConsoleError } from './http.js';
import { PadSender } from './pad.js';
import { open } from './session.js';
import { farewell, heartbeat, openStream } from './stream.js';

const same = (a, b) => a === b || (a && b && a.id === b.id && a.x === b.x && a.y === b.y), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SILENCE = 4500, ABSENCE = 15000, STUBBORN = 60000;   // ms sans un mot de la console ; ms d'application endormie après lesquelles elle a sûrement raccroché ; durée des essais de reprise
/** Ces refus ne passent pas tout seuls : inutile d'insister. */
const FINAL = new Set(['oubliee', 'compte', 'version', 'prise']);

export class ConsoleLink {
  /** @param events { state(nom, détail), stats(), feedback(f) } ; @param wake réveille une console : (console) -> void */
  constructor(net, events, wake = () => {}) { this.net = net; this.on = events; this.wake = wake; this.state = 'off'; this.pad = neutral(); this.output = 1; this.player = 255; this.rtt = this.jitter = this.loss = 0; this.battery = 255; this.charging = false; this.test = false; this.pcName = ''; this.console = null; this.transport = null; this.run = 0; this.journal = []; this.isConsole = true; this.view = this.media = null; }   // « view » et « media » : l'image, pour G PLAY PRO seulement

  get live() { return this.state === 'on'; }
  get quality() { return !this.live ? 0 : this.rtt + this.jitter * 2 < 15 ? 4 : this.rtt + this.jitter * 2 < 35 ? 3 : this.rtt < 80 ? 2 : 1; }
  set(state, detail) { this.state = state; this.detail = detail; this.on.state?.(state, detail); }
  log(t) { this.journal.push(`${((performance.now() - (this.began ?? performance.now())) / 1000).toFixed(1)} s  ${t}`); if (this.journal.length > 120) this.journal.shift(); }
  update() {} tick() {}

  /** @param c { id, name, address, target, key, secret, medium } ; @param asleep la console est en veille : la réveiller d'abord */
  connect(c, asleep = false) { this.close(false); this.console = c; this.transport = { kind: 'console', medium: c.medium ?? 'wifi' }; this.pcName = c.name; this.began = performance.now(); this.journal = []; this.log(`${TARGET[c.target].ps5 ? 'PS5' : 'PS4'}, protocole ${TARGET[c.target].name}, par ${this.transport.medium}`); this.go(++this.run, asleep); }

  async go(run, asleep) {
    const here = () => run === this.run, start = performance.now(); let waking = asleep, was = false;
    this.set(asleep ? 'waking' : 'connecting');
    for (;;) {
      if (waking) { this.log('réveil demandé'); this.wake(this.console); }
      try { await this.join(here); if (!here()) return; was = true; waking = false; const why = await this.ended; if (!here()) return; this.log('liaison perdue : ' + why); this.drop(); if (/shutting down/i.test(why)) { this.run++; this.set('ended'); return; } this.since = performance.now(); this.set('lost'); await sleep(400); continue; }
      catch (e) {
        if (!here()) return; this.drop(); const code = e instanceof ConsoleError ? e.code : 'inconnue'; this.log('échec : ' + (e.message || e));
        const patience = was ? STUBBORN : waking ? 45000 : code === 'occupee' || code === 'attente' ? 8000 : 0;   // notre propre séance d'avant peut mettre quelques secondes à se fermer
        if (FINAL.has(code) || performance.now() - (was ? this.since : start) > patience) { this.run++; this.set('failed', { code, detail: e.detail || (e instanceof ConsoleError ? '' : e.message) }); return; }
        this.on.search?.(); await sleep(waking ? 2500 : 1500); if (!here()) return;
      }
    }
  }

  async join(here) {
    const c = this.console; let lost; this.ended = new Promise((ok) => { lost = ok; });
    const say = (t) => this.log(t), session = await open(this.net, c, { log: say, view: this.view ?? undefined, closed: (why) => lost('contrôle ' + why), passcode: (wrong) => new Promise((ok, no) => { if (!here()) { no(); return; } this.answer = (code) => { this.answer = null; this.set('connecting'); ok(code); }; this.refuse = no; this.set('passcode', { wrong }); }) });
    if (!here()) { session.close(); return; } this.session = session; if (session.target !== c.target) c.target = session.target;
    const stream = await openStream(this.net, c.address, session, { log: say, view: this.view ?? undefined, secured: (h, s) => this.media?.secure(h, s, TARGET[session.target].ps5), described: (b) => this.media?.describe(b), closed: (why) => lost(why), beat: (d) => { this.jitter = this.rtt ? this.jitter * 0.8 + Math.abs(d - this.rtt) * 0.2 : 0; this.rtt = this.rtt ? this.rtt * 0.7 + d * 0.3 : d; this.on.stats?.(); }, data: (kind, b) => this.receive(kind, b) });
    if (!here()) { farewell(stream); stream.close(); session.close(); return; }
    this.stream = stream; this.media?.attach(stream); this.sender = new PadSender(stream, TARGET[session.target].ps5); this.large = this.small = 0; this.color = [0, 0, 0]; let n = 0, heard = stream.heard, mute = 0;
    // Un téléphone figé un instant n'a rien pu entendre : seul compte le silence pendant que l'application tourne
    this.beat = setInterval(() => { stream.traffic(...(this.media?.loss() ?? [])); if (++n % 5 === 0) heartbeat(stream); if (stream.heard !== heard) { heard = stream.heard; mute = 0; } else mute += 200; if (mute > SILENCE || (mute > 400 && performance.now() - heard > ABSENCE)) lost('silence'); }, 200);
    this.set('on'); this.sender.push(this.pad);
  }

  receive(kind, b) {
    if (kind === 7 && b.length >= 3) { this.large = b[1]; this.small = b[2]; }
    else if (kind === 9 && (b.length === 0x19 || b.length === 0x11)) { const i = b.length === 0x19 ? 8 : 0; this.player = b[i] ? b[i] - 1 : 255; this.color = [...b.subarray(i + 1, i + 4)]; } else return;
    this.on.feedback?.({ large: this.large, small: this.small, color: this.color });
  }

  /** Nouvel état de la manette. Part immédiatement s'il a changé. */
  push(s) { const p = this.pad; if (s.buttons === p.buttons && s.lx === p.lx && s.ly === p.ly && s.rx === p.rx && s.ry === p.ry && s.lt === p.lt && s.rt === p.rt && same(s.f1, p.f1) && same(s.f2, p.f2)) return false; this.pad = { ...s }; this.sender?.push(this.pad); return true; }

  passcode(code) { this.answer?.(code); }
  /** Met la console en veille, puis se déconnecte. */
  rest() { this.session?.sleep(); this.log('mise en veille demandée'); this.run++; setTimeout(() => this.close(), 300); }

  drop() { clearInterval(this.beat); this.sender?.close(); this.sender = null; this.stream?.close(); this.stream = null; this.media?.rest(); this.session?.close(); this.session = null; this.rtt = this.jitter = 0; this.player = 255; this.on.feedback?.({ large: 0, small: 0, color: [0, 0, 0] }); }
  close(tell = true) { this.run++; this.refuse?.(); this.refuse = this.answer = null; if (this.stream) { this.sender?.push(neutral()); farewell(this.stream); } if (this.console) this.drop(); this.transport = null; if (tell) { this.console = null; this.set('off'); } }
}
