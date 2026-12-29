// Les chemins vers le PC. Chacun offre : open(), send(octets), close(), onopen, onmessage, onclose, ready, reliable.
import { UDP_PORT } from './protocol.js';
import { native } from './native.js';

/** Navigateur : WebSocket vers le PC qui a servi la page. */
export class SocketTransport {
  constructor(host) { this.host = host; this.reliable = true; this.ready = false; this.medium = 'wifi'; this.name = host; }
  open() {
    const s = this.socket = new WebSocket(`ws://${this.host}/ws`); s.binaryType = 'arraybuffer';
    s.onopen = () => { if (s !== this.socket) return; this.ready = true; this.onopen?.(); };
    s.onmessage = (e) => { if (s === this.socket) this.onmessage?.(new Uint8Array(e.data)); };
    s.onclose = () => { if (s !== this.socket) return; this.ready = false; this.onclose?.(); };
  }
  reopen() { if (this.socket && this.socket.readyState === 0) return; this.open(); }
  send(b) {
    // Réseau encombré : on n'empile pas de vieilles commandes, l'état complet repartira juste après
    if (this.ready && this.socket.readyState === 1 && this.socket.bufferedAmount < 4096) this.socket.send(b);
  }
  close() { const s = this.socket; this.socket = null; this.ready = false; s?.close(); }   // close() laisse partir ce qui attend, adieu compris
}

/** Application : UDP. Sert au Wi-Fi, au partage de connexion USB et au réseau Bluetooth. */
export class UdpTransport {
  constructor(address, port = UDP_PORT, medium = 'wifi') { this.address = address; this.port = port; this.medium = medium; this.name = address; this.reliable = false; this.ready = true; }
  open() { this.off = native.on('udp', (from, port, b) => { if (from === this.address) this.onmessage?.(b); }); queueMicrotask(() => this.onopen?.()); }
  send(b) { native.udpSend(this.address, this.port, b); }
  close() { this.off?.(); this.off = null; }
}

/** Liaison continue tenue par le système : Bluetooth d'Android, câble de l'iPhone. */
export class StreamTransport {
  /** @param kind 'bt' ou 'usb' ; @param address adresse Bluetooth de l'ordinateur */
  constructor(kind, address = '', name = '') { this.kind = kind; this.address = address; this.name = name; this.medium = kind === 'bt' ? 'bluetooth' : 'usb'; this.reliable = true; this.ready = false; this.offs = []; }
  open() {
    this.offs = [
      native.on(this.kind + '-open', () => { this.ready = true; this.onopen?.(); }),
      native.on(this.kind + '-close', () => { this.ready = false; this.onclose?.(); }),
      native.on(this.kind + '-data', (b) => this.onmessage?.(b)),
    ];
    this.reopen();
  }
  reopen() { native.streamOpen(this.kind, this.address); }
  send(b) { if (this.ready) native.streamSend(this.kind, b); }
  close() { for (const f of this.offs) f(); this.offs = []; this.ready = false; native.streamClose(this.kind); }
}
