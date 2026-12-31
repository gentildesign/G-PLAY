// Prises réseau du téléphone, rendues à la page par numéro. Les mêmes gestes que celles des essais.
// SPDX-License-Identifier: AGPL-3.0-only
export class Sockets {
  constructor(native) {
    this.native = native; this.all = new Map(); this.id = Math.floor(Math.random() * 1e6) * 1000;   // une page rouverte ne reprend pas les numéros d'avant
    native.on('net-open', (id) => this.all.get(id)?.onopen?.()); native.on('net-data', (id, b) => this.all.get(id)?.ondata?.(b));
    native.on('net-note', (t) => this.onnote?.(t));
    native.on('net-close', (id, why) => { const s = this.all.get(id); this.all.delete(id); s?.onclose?.(why); });
  }
  open(kind, address, port, quiet = false) { const id = ++this.id, s = { send: (b) => { if (this.all.has(id)) this.native.netSend(id, b); }, close: () => { if (this.all.delete(id)) this.native.netClose(id); } }; this.all.set(id, s); this.native.netOpen(id, kind, address, port, quiet); return s; }
  tcp(address, port) { return this.open('tcp', address, port); }
  udp(address, port, quiet) { return this.open('udp', address, port, quiet); }
}
