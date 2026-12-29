// La vie d'une connexion : demande, commandes, mesure de la latence, coupure et reprise.
// Ne connaît ni l'écran ni le réseau : un « transport » lui est donné (transports.js).
import * as P from './protocol.js';

const REPEATS = [5, 5, 10, 25];   // ms entre les répétitions qui suivent un changement
const IDLE = 50, QUIET = 120;     // rappel en jeu, puis quand rien n'a bougé depuis 10 s
const SILENCE = 1500;             // sans réponse du PC pendant ce temps : coupure

const u32 = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1;
const same = (a, b) => a === b || (a && b && a.id === b.id && a.x === b.x && a.y === b.y);

export class Connection {
  /** @param events { state(name, detail), stats(), feedback(f), echo(e), profile(name) } */
  constructor(events = {}) {
    this.on = events;
    this.state = 'off';
    this.pad = P.neutral(); this.past = [0, 0, 0]; this.edge = 0; this.sequence = 0;
    this.session = 0; this.transport = null; this.identity = null;
    this.rtt = 0; this.jitter = 0; this.loss = 0; this.player = 255; this.pcName = ''; this.output = 0;
    this.battery = 255; this.charging = false; this.test = false;
    this.sent = 0; this.repeat = 0; this.lastChange = 0; this.lastHeard = 0;
  }

  get live() { return this.state === 'on'; }
  /** Une coupure n'est d'abord qu'un soupçon : les commandes continuent de partir tant que le PC n'a pas dit non. */
  get sending() { return !!this.transport && !!this.session && (this.live || this.state === 'lost'); }

  /** @param identity { key, code, layout, output, platform, name, setup } */
  connect(transport, identity) {
    this.close(false);
    this.transport = transport; this.identity = identity; this.stopped = false;
    transport.onmessage = (b) => this.receive(b);
    transport.onopen = () => { this.request(); };
    transport.onclose = () => { if (!this.stopped && transport === this.transport) this.lost(); };
    this.set('connecting');
    this.nonce = u32(); this.since = performance.now();
    transport.open();
    this.pinger = setInterval(() => this.tick(), 250);
  }

  /** Met à jour le type de manette ou la configuration sans couper. */
  update(identity) {
    this.identity = { ...this.identity, ...identity };
    if (this.transport && !this.stopped) { this.nonce = u32(); this.request(); }
  }

  close(tell = true) {
    this.stopped = true;
    clearInterval(this.pinger); clearTimeout(this.beat); this.beat = 0;
    if (this.transport) { if (tell && this.session) for (let i = this.transport.reliable ? 1 : 3; i > 0; i--) this.transport.send(P.bye(this.session)); this.transport.close(); }
    this.transport = null; this.session = 0; this.rtt = 0;
    if (tell) this.set('off');
  }

  set(state, detail) { if (this.state === state && !detail) return; this.state = state; this.on.state?.(state, detail); }

  request() { this.asked = performance.now(); this.transport?.send(P.hello({ ...this.identity, nonce: this.nonce, battery: this.battery })); }

  lost() {
    if (this.state === 'lost' || this.stopped) return;
    const was = this.live;
    this.nonce = u32(); this.since = performance.now();
    if (was) { this.on.feedback?.({ large: 0, small: 0, color: [0, 0, 0] }); this.set('lost'); } else if (this.state !== 'connecting') this.set('lost');
  }

  // Quatre fois par seconde : mesure, demande de reprise, constat de coupure
  tick() {
    const now = performance.now(), t = this.transport;
    if (!t || this.stopped) return;
    if (this.live) {
      if (now - this.lastHeard > SILENCE) { this.lost(); return; }
      t.send(P.ping({ session: this.session, time: (now * 10) >>> 0, rtt: this.rtt, battery: this.battery, charging: this.charging, test: this.test }));
      return;
    }
    if (['refused', 'full', 'nodriver', 'version'].includes(this.state)) return;
    // Un appel toutes les 0,5 s, plus calme pendant que quelqu'un doit cliquer sur le PC
    if (now - this.asked < (this.state === 'waiting' ? 1000 : 450)) return;
    if (t.ready === false) { t.reopen?.(); this.asked = now; } else this.request();
    if (now - this.since > 3000) { this.since = now; this.on.search?.(); if (this.state === 'connecting') this.set('connecting', { slow: true }); }
  }

  receive(b) {
    const m = P.read(b), now = performance.now();
    if (!m) return;
    this.lastHeard = now;
    switch (m.type) {
      case 'welcome': return this.welcome(m);
      case 'pong': {
        if (!this.live) return;
        const rtt = (((now * 10) >>> 0) - m.time) / 10;
        if (rtt >= 0 && rtt < 5000) {
          this.jitter = this.rtt ? this.jitter * 0.8 + Math.abs(rtt - this.rtt) * 0.2 : 0;
          this.rtt = this.rtt ? this.rtt * 0.75 + rtt * 0.25 : rtt;
        }
        this.loss = m.loss / 1000; this.player = m.player;
        this.on.feedback?.(m); this.on.stats?.();
        return;
      }
      case 'feedback': return this.on.feedback?.(m);
      case 'echo': return this.on.echo?.(m);
      case 'profile': return this.on.profile?.(m.name);
      case 'bye':
        if (m.session !== this.session || !this.sending) return;
        if (m.reason === 1) { this.close(false); this.on.feedback?.({ large: 0, small: 0, color: [0, 0, 0] }); this.set('ended'); }
        else { this.session = 0; this.lost(); this.request(); }
    }
  }

  welcome(m) {
    if (m.nonce !== this.nonce && m.answer !== P.ANSWER.BAD_VERSION) return;
    this.pcName = m.name || this.pcName;
    if (m.answer !== P.ANSWER.ACCEPTED) {
      this.set({ 1: 'waiting', 2: 'refused', 3: 'full', 4: 'nodriver', 5: 'version' }[m.answer] ?? 'refused');
      return;
    }
    this.session = m.session; this.player = m.player; this.output = m.output;
    this.repeat = 0; this.set('on'); this.send();
  }

  /** Nouvel état de la manette. Part immédiatement s'il a changé. */
  push(s) {
    const p = this.pad;
    if (s.buttons === p.buttons && s.lx === p.lx && s.ly === p.ly && s.rx === p.rx && s.ry === p.ry && s.lt === p.lt && s.rt === p.rt && same(s.f1, p.f1) && same(s.f2, p.f2)) return false;
    if (s.buttons !== p.buttons) { this.past = [p.buttons, this.past[0], this.past[1]]; this.edge = (this.edge + 1) & 0xffff; }
    this.pad = { ...s }; this.repeat = 0; this.lastChange = performance.now();
    if (this.sending) this.send();
    return true;
  }

  send() {
    clearTimeout(this.beat);
    if (!this.sending) return;
    this.sequence = (this.sequence + 1) >>> 0; this.sent++;
    this.transport.send(P.input(this.session, this.sequence, this.edge, this.past, this.pad));
    // TCP et Bluetooth ne perdent rien : inutile de répéter
    const quiet = performance.now() - this.lastChange > 10000 ? QUIET : IDLE;
    const wait = this.transport.reliable ? Math.max(quiet, 100) : REPEATS[this.repeat++] ?? quiet;
    this.beat = setTimeout(() => this.send(), wait);
  }

  /** De 0 (coupée) à 4 (excellente). */
  get quality() {
    if (!this.live) return 0;
    const cost = this.rtt + this.jitter * 2 + this.loss * 400;
    return cost < 15 ? 4 : cost < 35 ? 3 : cost < 80 ? 2 : 1;
  }
}
