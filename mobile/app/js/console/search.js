// Cherche les consoles sur tous les réseaux du téléphone, et les réveille.
// SPDX-License-Identifier: AGPL-3.0-only
import { bytes, text, unhex } from './crypto.js';
import { targetOf } from './ciphers.js';
const KIND = [{ ps5: true, port: 9302, version: '00030010' }, { ps5: false, port: 987, version: '00020020' }];

/** Lit la réponse d'une console, ou null. */
export function read(b) {
  const lines = text(b).split(/\r?\n/), status = Number(/^HTTP\/1\.1 (\d+)/.exec(lines[0])?.[1]); if (!status) return null;
  const h = {}; for (const l of lines.slice(1)) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); } if (!h['host-type']) return null;
  const ps5 = h['host-type'] === 'PS5' || h['device-discovery-protocol-version'] === KIND[0].version; let name = h['host-name'] ?? ''; try { name = decodeURIComponent(escape(name)); } catch { /* déjà lisible */ }
  return { id: (h['host-id'] ?? '').toLowerCase(), name: name || (ps5 ? 'PS5' : 'PS4'), ps5, ready: status === 200, target: targetOf(ps5, h['system-version'] ?? ''), game: h['running-app-name'] ?? '' };
}

export class Search {
  /**
   * @param air { scan(port, octets), send(adresse, port, octets) }
   * @param sure (id, adresse) → vrai pour une adresse tapée à la main ou qui a déjà marché
   */
  constructor(air, change, sure = () => false) { this.air = air; this.change = change; this.sure = sure; this.found = new Map(); }
  receive(from, b) {
    const m = read(b); if (!m) return; const id = m.id || from, before = this.found.get(id);
    // Une même console peut répondre à deux adresses, et l'autre ne mène pas forcément à la manette : une adresse sûre d'abord, sinon la première tant qu'elle parle
    if (before && before.address !== from && performance.now() - before.seen < 7000 && (this.sure(id, before.address) || !this.sure(id, from))) return;
    const now = { ...m, id, address: from, seen: performance.now() }; this.found.set(id, now);
    if (!before || before.address !== from || before.ready !== m.ready || before.name !== m.name) this.change(now);
  }
  ask(address = null) { for (const k of KIND) { const b = bytes(`SRCH * HTTP/1.1\ndevice-discovery-protocol-version:${k.version}\n`); if (address) this.air.send(address, k.port, b); else this.air.scan(k.port, b); } }
  watch(on, also = () => []) {
    clearInterval(this.timer); this.timer = 0; if (!on) return; const turn = () => { const now = performance.now(); for (const [k, v] of this.found) if (now - v.seen > 9000) { this.found.delete(k); this.change(v); } this.ask(); for (const a of also()) this.ask(a); }; turn(); this.timer = setInterval(turn, 2000);
  }
  get list() { return [...this.found.values()].sort((a, b) => a.name.localeCompare(b.name)); }
  /** Le mot de passe du réveil est la clé reçue à l'association. */
  wake(c) { const k = KIND.find((x) => x.ps5 === c.ps5), n = BigInt('0x' + (text(unhex(c.key)).match(/^[0-9a-f]+/i)?.[0] ?? '0')); this.air.send(c.address, k.port, bytes(`WAKEUP * HTTP/1.1\nclient-type:vr\nauth-type:R\nmodel:w\napp-type:r\nuser-credential:${n}\ndevice-discovery-protocol-version:${k.version}\n`)); }
}
