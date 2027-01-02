// Ouvre une séance « Lecture à distance » et tient le canal de contrôle.
// Porté en JavaScript depuis chiaki-ng (lib/src/session.c et ctrl.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { base64, bytes, concat, random, text, unbase64, unhex } from './crypto.js';
import { ControlCipher, TARGET, targetNamed } from './ciphers.js';
import { ask, ConsoleError, PORT, reasonOf } from './http.js';

const MESSAGE = { SESSION: 0x33, BEAT: 0xfe, BEAT_BACK: 0x1fe, PASSCODE: 0x4, PASSCODE_BACK: 0x8004, LOGIN: 0x5, SLEEP: 0x50, MIC: 0x36, DISPLAYS: 0x910 };
const pathOf = (target, end) => { const t = TARGET[target]; return t.old ? '/sce/rp/session' + (end === 'ctrl' ? '/ctrl' : '') : `/sie/${t.ps5 ? 'ps5' : 'ps4'}/rp/sess/${end}`; };

/** Hors de l'association, un refus d'identité veut dire que la console ne connaît plus ce téléphone. */
const forgotten = (code) => (code === 'code' || code === 'compte' ? 'oubliee' : code);

/** Demande une séance. La console rend un nombre qui sert de base au chiffrement, ou la version qu'elle attend. */
async function begin(net, c, log) {
  let { target } = c;
  for (let i = 0; i < 3; i++) {
    const r = await ask(net, c.address, [bytes(`GET ${pathOf(target, 'init')} HTTP/1.1\r\nHost: ${c.address}:${PORT}\r\nUser-Agent: remoteplay Windows\r\nConnection: close\r\nContent-Length: 0\r\nRP-Registkey: ${c.key}\r\nRp-Version: ${TARGET[target].name}\r\n\r\n`)]);
    if (r.status === 200 && r.headers['rp-nonce']) { const nonce = unbase64(r.headers['rp-nonce']); if (nonce.length !== 16) throw new ConsoleError('inconnue', 'nombre illisible'); return { target, nonce }; }
    const { code, detail } = reasonOf(r), other = targetNamed(TARGET[target].ps5, r.headers['rp-version'] ?? ''); log(`séance refusée : ${detail}`);
    if (code === 'version' && other && other !== target) { target = other; continue; }
    throw new ConsoleError(forgotten(code), detail);
  }
  throw new ConsoleError('version');
}

/**
 * @param c la console gardée : { address, target, key, secret }
 * @param on { log(texte), passcode(faux) -> promesse du code à quatre chiffres, closed(raison), view image voulue }
 */
export async function open(net, c, on) {
  const { target, nonce } = await begin(net, c, on.log), t = TARGET[target], cipher = ControlCipher.session(target, nonce, unhex(c.secret)); on.log('séance acceptée, version ' + t.name);
  let out = 0, back = 0, socket = null, rest = new Uint8Array(0), over = false, name = null, asked = false, ready, fail; const named = new Promise((ok, no) => { ready = ok; fail = no; }); named.catch(() => {});
  const seal = (b) => base64(cipher.encrypt(out++, b)), key = new Uint8Array(16); key.set(unhex(c.key));
  const lines = [`GET ${pathOf(target, 'ctrl')} HTTP/1.1`, `Host: ${c.address}:${PORT}`, 'User-Agent: remoteplay Windows', 'Connection: keep-alive', 'Content-Length: 0', `RP-Auth: ${seal(key)}`, `RP-Version: ${t.name}`,
    `RP-Did: ${seal(concat(unhex('00180000000700400080'), random(16), new Uint8Array(6)))}`, 'RP-ControllerType: 3', 'RP-ClientType: 11', `RP-OSType: ${seal(bytes('Win10.0.0\0'))}`, 'RP-ConPath: 1'];
  if (t.ps5) lines.push('RP-PadProcNo: 3'); if (!t.old) lines.push(`RP-StartBitrate: ${seal(new Uint8Array(4))}`); if (t.ps5) lines.push(`RP-StreamingType: ${seal(Uint8Array.of(on.view?.kind === 'h265' ? 2 : 1, 0, 0, 0))}`);

  const send = (type, payload = null) => { if (over) return; const h = new Uint8Array(8), v = new DataView(h.buffer); v.setUint32(0, payload?.length ?? 0); v.setUint16(4, type); socket.send(payload ? concat(h, cipher.encrypt(out++, payload)) : h); };
  const settle = (id) => {
    if (name) return; name = id; send(MESSAGE.MIC, Uint8Array.of(0, 1, 1, 89)); send(MESSAGE.MIC, Uint8Array.of(0, 1, 1, 89)); send(MESSAGE.DISPLAYS, new Uint8Array(4)); ready(id);
  };
  const receive = (type, b) => {
    if (type === MESSAGE.BEAT) send(MESSAGE.BEAT_BACK);
    else if (type === MESSAGE.SESSION) { const id = text(b.subarray(1)); settle(b[0] === 0x4a && /^[a-z0-9]{24,78}$/i.test(id) ? id : invent()); }
    else if (type === MESSAGE.PASSCODE) { on.log('la console demande son code d’accès'); const wrong = asked; asked = true; clearTimeout(patience); on.passcode(wrong).then((code) => { send(MESSAGE.PASSCODE_BACK, bytes(code)); patience = setTimeout(late, 10000); }, () => fail(new ConsoleError('prise'))); }
    else if (type === MESSAGE.LOGIN) on.log('ouverture de session : ' + (b[0] === 0 ? 'acceptée' : 'refusée'));
  };
  // Certaines consoles n'envoient pas de nom de séance : on en propose un, comme l'application officielle
  const invent = () => Math.floor(Date.now() / 1000) + base64(random(48)), late = () => { on.log('nom de séance non reçu'); settle(invent()); };
  let patience = 0;
  const more = (b) => {
    rest = concat(rest, b);
    while (rest.length >= 8) { const v = new DataView(rest.buffer, rest.byteOffset), n = v.getUint32(0), type = v.getUint16(4); if (n > 0x4000) { end('illisible'); return; } if (rest.length < 8 + n) return; const p = rest.slice(8, 8 + n); rest = rest.slice(8 + n); receive(type, n ? cipher.decrypt(back++, p) : p); }
  };
  const end = (why) => { if (over) return; over = true; clearTimeout(patience); fail(new ConsoleError('reseau', 'contrôle fermé')); socket?.close(); on.closed(why); };

  const r = await ask(net, c.address, [bytes(lines.join('\r\n') + '\r\n\r\n')], { keep: true }); socket = r.socket; if (r.status !== 200) { const w = reasonOf(r); socket.close(); throw new ConsoleError(forgotten(w.code), 'contrôle ' + w.detail); }
  const kind = r.headers['rp-server-type']; if (kind && unbase64(kind).length === 16) { const k = cipher.decrypt(back++, unbase64(kind))[0]; on.log('console : ' + (['PS4', 'PS4 Pro', 'PS5'][k] ?? 'type ' + k)); }
  patience = setTimeout(late, 10000); socket.onmore = more; socket.onend = end; if (r.body.length) more(r.body);
  return { target, cipher, name: await named, sleep: () => send(MESSAGE.SLEEP), close() { over = true; clearTimeout(patience); socket.close(); } };
}
