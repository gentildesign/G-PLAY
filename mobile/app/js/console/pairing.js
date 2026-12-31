// Associe le téléphone à la console avec le code à huit chiffres qu'elle affiche. À faire une seule fois.
// Porté en JavaScript depuis chiaki-ng (lib/src/regist.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { base64, bytes, concat, hex, random, text, unbase64, unhex } from './crypto.js';
import { ControlCipher, mask, TARGET } from './ciphers.js';
import { ask, ConsoleError, PORT, reasonOf } from './http.js';

const HEAD = 0x1e0, CLIENT = 'dabfa2ec873de5839bee8d3f4c0239c4282c07c25c6077a2931afcf0adc0d34f';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Le numéro de compte PSN en base64, depuis ce que l'on a pu coller : base64, nombre ou seize chiffres hexadécimaux. Null s'il est faux. */
export function accountId(s) {
  s = s.trim(); if (/^\d{17,20}$/.test(s)) { const n = BigInt(s), b = new Uint8Array(8); if (n >> 64n) return null; new DataView(b.buffer).setBigUint64(0, n, true); return base64(b); }
  if (/^[0-9a-f]{16}$/i.test(s)) return base64(unhex(s)); return /^[\w+/-]{11}=$/.test(s) ? base64(unbase64(s.replace(/-/g, '+').replace(/_/g, '/'))) : null;
}

/** @param account numéro de compte en base64 ; le pseudo PSN pour une PS4 d'avant la version 7 */
export function request(target, nonce, account, pin) {
  const t = TARGET[target], front = new Uint8Array(HEAD).fill(0x41), online = t.old && !accountId(account);
  if (t.old) front.set(mask(target, nonce, 0), 0x11c); else { const m = mask(target, nonce, front[0] >> 3); front.set(m.subarray(8), 0xc7); front.set(m.subarray(0, 8), 0x191); }
  const cipher = ControlCipher.pairing(target, nonce, pin, front[0x18d] & 31), inside = `Client-Type: ${t.old ? 'Windows' : CLIENT}\r\n${online ? 'Np-Online-Id' : 'Np-AccountId'}: ${account}\r\n`;
  const body = concat(front, cipher.encrypt(0, bytes(inside))), path = t.old ? '/sce/rp/regist' : `/sie/${t.ps5 ? 'ps5' : 'ps4'}/rp/sess/rgst`;
  const start = `POST ${path} HTTP/1.1\r\n HTTP/1.1\r\nHOST: 10.0.2.15\r\nUser-Agent: remoteplay Windows\r\nConnection: close\r\nContent-Length: ${body.length}\r\n${target === 'ps4_8' ? '' : `RP-Version: ${t.name}\r\n`}\r\n`;
  return { cipher, body, start };
}

/** La console n'écoute l'association que pendant qu'elle affiche son code : on l'appelle jusqu'à ce qu'elle réponde. */
function knock(net, address, ps5) {
  return new Promise((ok, no) => {
    const u = net.udp(address, PORT), call = () => u.send(bytes(ps5 ? 'SRC3\0' : 'SRC2\0')), again = setInterval(call, 700), end = (f, v) => { clearInterval(again); clearTimeout(stop); u.close(); f(v); }, stop = setTimeout(() => end(no, new ConsoleError('ecran')), 4000);
    u.ondata = (b) => { if (text(b.subarray(0, 4)) === (ps5 ? 'RES3' : 'RES2')) end(ok); }; u.onclose = (why) => end(no, new ConsoleError(why ?? 'reseau')); call();
  });
}

/** Rend la console prête à être gardée : { name, key, secret, mac, target }. */
export async function pair(net, { address, target, account, pin }) {
  const { ps5 } = TARGET[target], r = request(target, random(16), account, pin); await knock(net, address, ps5); await sleep(120);
  const a = await ask(net, address, [bytes(r.start), r.body], { wait: 8000 }); if (a.status !== 200) { const w = reasonOf(a); throw new ConsoleError(w.code, w.detail); }
  const h = {}; for (const l of text(r.cipher.decrypt(0, a.body)).split('\r\n')) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  const p = ps5 ? 'PS5' : 'PS4', key = h[p + '-RegistKey'], secret = h['RP-Key'], ok = (s, n) => new RegExp(`^[0-9a-f]{${n}}$`, 'i').test(s ?? ''); if (!/^([0-9a-f]{2}){1,16}$/i.test(key ?? '') || !ok(secret, 32)) throw new ConsoleError('inconnue', 'réponse illisible');
  const nick = h[p + '-Nickname']; let name = p; try { if (nick) name = decodeURIComponent(escape(nick)); } catch { name = nick; }
  return { name, key: hex(unhex(key)).replace(/(00)+$/, ''), secret: secret.toLowerCase(), mac: (h[p + '-Mac'] ?? '').toLowerCase(), target };
}
