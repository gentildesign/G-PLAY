// Trouve les ordinateurs, quel que soit le chemin : Wi-Fi, câble ou Bluetooth.
import * as P from './protocol.js';
import { native } from './native.js';
import { store } from './store.js';
import { SocketTransport, StreamTransport, UdpTransport } from './transports.js';

const num = (ip) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0);
export const validAddress = (s) => /^(\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split('.').every((x) => Number(x) < 256);
export const MEDIA = { usb: 'Câble USB', wifi: 'Wi-Fi', bluetooth: 'Bluetooth' };
const RANK = { usb: 0, wifi: 1, bluetooth: 2 };

class Finder {
  constructor() { this.found = new Map(); this.nets = []; this.paired = []; this.bluetooth = 'ok'; this.cable = false; this.change = () => {}; this.nonce = 0; }

  begin() {
    native.on('net', (json) => { if (json === this.shown) return; this.shown = json; this.nets = JSON.parse(json); this.change(); });
    native.on('bt-list', (json, state) => { if (json === this.listed && state === this.bluetooth) return; this.listed = json; this.paired = JSON.parse(json); this.bluetooth = state; this.change(); });
    native.on('usb-open', () => { this.cable = true; this.change(); });
    native.on('usb-close', () => { this.cable = false; this.change(); });
    native.on('udp', (from, port, b) => {
      const m = P.read(b); if (m?.type !== 'announce') return;
      const medium = this.mediumOf(from), id = m.pc + medium, before = this.found.get(id);
      this.found.set(id, { id, pc: m.pc, name: m.name, address: from, port: m.udp, medium, ready: m.ready, seen: performance.now() });
      if (!before || before.address !== from || before.ready !== m.ready) this.change();
      this.waiting?.(this.found.get(id));
    });
  }

  /** Le réseau du téléphone qui contient cette adresse dit par où passe le PC. */
  mediumOf(ip) { const k = this.roadOf(ip); return k === 'usb' || k === 'bluetooth' ? k : 'wifi'; }
  roadOf(ip) {
    const n = num(ip); let best = null;
    for (const x of this.nets) { const size = 2 ** (32 - x.prefix); if (Math.floor(num(x.address) / size) === Math.floor(n / size) && (!best || x.prefix > best.prefix)) best = x; }
    return best?.kind ?? 'wifi';
  }

  scan() { if (!native.app) return; native.networks(); if (native.info.bluetooth === 'direct') native.bluetoothList(); native.udpScan(P.UDP_PORT, P.discover(this.nonce = (this.nonce + 1) >>> 0)); }
  /** Cherche sans arrêt pendant que l'écran de connexion est ouvert. */
  watch(on) { clearInterval(this.timer); if (on) { this.scan(); this.timer = setInterval(() => { const now = performance.now(); for (const [k, v] of this.found) if (now - v.seen > 9000) { this.found.delete(k); this.change(); } this.scan(); }, 2000); } }

  get list() { return [...this.found.values()].sort((a, b) => RANK[a.medium] - RANK[b.medium]); }

  transport(pc) {
    if (pc.medium === 'bluetooth' && pc.stream) return new StreamTransport('bt', pc.address, pc.name);
    if (pc.medium === 'usb' && pc.stream) return new StreamTransport('usb', '', pc.name);
    return new UdpTransport(pc.address, pc.port ?? P.UDP_PORT, pc.medium);
  }

  /** Au lancement : le câble d'abord, puis le dernier PC connu, puis le seul PC trouvé. Rend null s'il faut choisir. */
  async automatic(ms = 1600) {
    if (!native.app) return { transport: new SocketTransport(location.host), pc: null };
    if (this.cable) return { transport: new StreamTransport('usb'), pc: null };
    if (store.last?.stream) return { transport: this.transport(store.last), pc: store.last };
    const known = new Set(store.pcs.map((p) => p.pc));
    const pc = await new Promise((ok) => {
      this.waiting = (p) => { if (known.has(p.pc)) ok(p); };
      this.scan(); const again = setTimeout(() => this.scan(), 500);
      setTimeout(() => { clearTimeout(again); ok(this.list.length === 1 ? this.list[0] : null); }, ms);
    });
    this.waiting = null;
    return pc ? { transport: this.transport(pc), pc } : null;
  }
}
export const finder = new Finder();
