// Les demandes de la console ressemblent à du HTTP, mais chacune a ses écarts : on écrit et on lit les octets soi-même.
// SPDX-License-Identifier: AGPL-3.0-only
import { concat, text } from './crypto.js';

export const PORT = 9295;
/** Une erreur que l'écran sait expliquer. code : refus, attente, reseau, code, compte, occupee, plantage, version, oubliee, prise, inconnue */
export class ConsoleError extends Error { constructor(code, detail = '') { super(code + (detail && ' ' + detail)); this.code = code; this.detail = detail; } }
const REASON = { 0x80108b09: 'code', 0x80108b02: 'compte', 0x80108b10: 'occupee', 0x80108b15: 'plantage', 0x80108b11: 'version' };
export const reasonOf = (r) => { const n = parseInt(r.headers['rp-application-reason'] ?? '', 16); return { code: REASON[n] ?? 'inconnue', detail: `${r.status}${n ? ' ' + n.toString(16) : ''}` }; };

/** Lit l'en-tête d'une réponse, ou null tant qu'il est incomplet. */
export function head(b) {
  let end = -1; for (let i = 0; i + 3 < b.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) { end = i; break; } if (end < 0) return null;
  const [first, ...lines] = text(b.subarray(0, end)).split('\r\n'), headers = {}; for (const l of lines) { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
  return { status: Number(first.split(' ')[1]) || 0, headers, size: end + 4 };
}

/** Ouvre une prise, envoie, attend la réponse. keep : la prise reste ouverte et rend la suite à onmore. */
export function ask(net, address, parts, { keep = false, wait = 5000 } = {}) {
  return new Promise((ok, no) => {
    let got = new Uint8Array(0), done = false, timer = 0, h = null; const s = net.tcp(address, PORT);
    const finish = (f, v) => { if (done) return; done = true; clearTimeout(timer); if (!keep || f === no) s.close(); f(v); };
    const look = (closed) => { h ??= head(got); if (!h) return closed && finish(no, new ConsoleError('reseau', 'réponse coupée')); const n = Number(h.headers['content-length'] ?? 0); if (keep ? h.status === 200 || got.length - h.size >= n || closed : got.length - h.size >= n || closed) finish(ok, { ...h, body: got.slice(h.size), socket: s }); };
    timer = setTimeout(() => finish(no, new ConsoleError('attente')), wait);
    s.onopen = () => { for (const p of parts) s.send(p); };
    s.ondata = (b) => { if (done) { s.onmore?.(b); return; } got = concat(got, b); look(false); };
    s.onclose = (why) => { if (done) { s.onend?.(why); return; } if (got.length) look(true); else finish(no, new ConsoleError(why === 'refus' ? 'refus' : why === 'attente' ? 'attente' : 'reseau', why)); };
  });
}
