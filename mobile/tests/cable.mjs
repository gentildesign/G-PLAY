// Câble de l'iPhone : un faux service Apple relie le récepteur à une fausse application, avec le vrai protocole.
import { Connection } from '../app/js/connection.js';
import { BIT, neutral } from '../app/js/protocol.js';
import { check, finish, key, receiver, sleep, until, watch } from './helpers.mjs';
import { appleService } from './service-apple.mjs';

const apple = await appleService(null);

class Cable {
  constructor() { this.reliable = true; this.ready = false; }
  open() { apple.app = (s) => { this.s = s; this.ready = true; let b = Buffer.alloc(0); s.on('data', (d) => { b = Buffer.concat([b, d]); while (b.length >= 2 && b.length >= 2 + b.readUInt16LE(0)) { const n = b.readUInt16LE(0); this.onmessage(new Uint8Array(b.subarray(2, 2 + n))); b = b.subarray(2 + n); } }); s.on('close', () => { this.ready = false; this.onclose?.(); }); this.onopen(); }; }
  send(m) { if (!this.ready) return; const h = Buffer.alloc(2); h.writeUInt16LE(m.length); this.s.write(Buffer.concat([h, m])); }
  close() { this.s?.end(); }
}
const r = await receiver(['--accepter-tout', '--service-apple', apple.port]);
await sleep(300); check((await r.state()).length === 0, 'application fermée : rien ne se branche');
const c = new Connection(); c.connect(new Cable(), { key: key(), layout: 1, output: 0, platform: 2, name: 'iPhone d’essai' });
check(await until(() => c.live, 6000), 'iPhone branché : connexion sans rien toucher');
check(apple.asked === 47802, 'port de l’application demandé correctement');
const s = await until(async () => (await r.state()).find((x) => x.Player >= 0)); check(s?.Medium === 'USB', 'chemin affiché : ' + s?.Medium);
const w = watch(s.Player); await until(() => w.rows.length); c.push({ ...neutral(), buttons: 1 << BIT.south, lt: 120 });
check(await until(() => w.rows.at(-1).buttons === 0x1000 && w.rows.at(-1).lt === 120, 1000), 'commandes reçues par XInput');
c.transport.s.destroy(); check(await until(() => w.rows.at(-1).buttons === 0, 1000), 'câble débranché : commandes relâchées');
w.stop(); c.close(); apple.close(); await r.stop(); finish();
