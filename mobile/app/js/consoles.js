// Les consoles : celles du réseau, celles déjà associées, et le numéro de compte que l'association demande.
import { native } from './native.js';
import { finder } from './finder.js';
import { save, store } from './store.js';
import { TARGET } from './console/ciphers.js';
import { accountId, pair } from './console/pairing.js';
import { Search } from './console/search.js';
import { Sockets } from './console/sockets.js';

export const ROADS = { wifi: 'Wi-Fi', partage: 'point d’accès', usb: 'câble USB', ethernet: 'câble réseau', bluetooth: 'Bluetooth' };
export const isCable = (kind) => kind === 'usb' || kind === 'ethernet';
const wait = (name, ms) => new Promise((ok) => { const end = (v) => { clearTimeout(t); off(); ok(v); }, off = native.on(name, end), t = setTimeout(() => end(null), ms); });

class Consoles {
  constructor() { this.change = () => {}; this.moved = () => {}; this.manual = new Set(); this.search = new Search({ scan: (port, b) => native.udpScan(port, b), send: (a, port, b) => native.udpSend(a, port, b) }, (c) => { this.moved(c); this.change(); }, (id, a) => this.manual.has(a) || this.known(id)?.address === a); }
  begin() { this.net = new Sockets(native); native.on('udp', (from, port, b) => { if (b[0] === 72) this.search.receive(from, b); }); }

  watch(on) { if (on === !!this.on) return; this.on = on; this.search.watch(on, () => { native.networks(); return [...this.manual, ...store.consoles.map((c) => c.address)]; }); }
  known(id) { return store.consoles.find((c) => c.id === id); }
  /** Celles qui répondent d'abord, puis les consoles associées restées muettes. */
  get list() {
    const found = this.search.list.map((c) => ({ ...c, road: finder.roadOf(c.address), paired: !!this.known(c.id) }));
    return [...found, ...store.consoles.filter((c) => !found.some((f) => f.id === c.id)).map((c) => ({ ...c, road: finder.roadOf(c.address), paired: true, away: true }))];
  }

  /** Garde l'adresse et la version à jour, et rend de quoi se connecter. */
  use(c) { const k = this.known(c.id); if (!c.away) Object.assign(k, { address: c.address, target: c.target, name: c.name }); store.last_console = k.id; save(); return { ...k, medium: finder.roadOf(k.address) }; }
  forget(id) { store.consoles = store.consoles.filter((c) => c.id !== id); if (store.last_console === id) store.last_console = null; save(); }

  /** Au lancement : la dernière console, seulement si elle est déjà allumée. */
  async automatic(ms = 1800) {
    const id = store.last_console, k = this.known(id); if (!k) return null; const here = () => this.search.list.find((c) => c.id === id && c.ready), ask = () => { native.networks(); this.search.ask(); this.search.ask(k.address); };
    ask(); for (let t = 0; t < ms && !here(); t += 60) { if (t === 600) ask(); await new Promise((r) => setTimeout(r, 60)); } return here() ?? null;
  }

  /** Une PS4 d'avant la version 7 se contente du pseudo. */
  needsNumber(c) { return c.target !== 'ps4_8'; }
  /** Rend { id } ou { problem: 'service' | 'absent' }. */
  async account(name) {
    const got = wait('account', 21000); native.account(name); const text = await got; let o = null; try { o = JSON.parse(text); } catch { /* le service est en panne */ }
    const id = o && accountId(String(o.encoded_id ?? '')); return id ? { id } : { problem: o ? 'absent' : 'service' };
  }
  async pasted() { const got = wait('paste', 4000); native.paste(); const t = (await got) ?? ''; return accountId(t) ?? accountId(/[\w+/-]{11}=|\b\d{17,20}\b/.exec(t)?.[0] ?? ''); }

  async pair(c, account, pin) {
    const k = await pair(this.net, { address: c.address, target: c.target, account, pin: Number(pin) }), id = c.id && c.id !== c.address ? c.id : k.mac || c.address;
    const saved = { id, name: c.name || k.name, address: c.address, target: k.target, key: k.key, secret: k.secret, ps5: TARGET[k.target].ps5 }; store.consoles = [saved, ...store.consoles.filter((x) => x.id !== id)].slice(0, 6); save(); return { ...saved, ready: true };
  }
}
export const consoles = new Consoles();
