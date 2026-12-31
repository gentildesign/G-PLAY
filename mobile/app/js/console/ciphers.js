// Les deux chiffrements de la console : celui de l'association et du contrôle, puis celui du flux des commandes.
// Porté en JavaScript depuis chiaki-ng (lib/src/rpcrypt.c et gkcrypt.c). Voir LICENCE.txt.
// SPDX-License-Identifier: AGPL-3.0-only
import { Aes, cfb, concat, gmac, hmac, sha256, unhex } from './crypto.js';
import * as T from './tables.js';

/** Les versions du protocole : PS4 jusqu'à 6.72, PS4 7.x, PS4 8 et plus, PS5. */
export const TARGET = {
  ps4_8: { name: '8.0', ps5: false, old: true }, ps4_9: { name: '9.0', ps5: false, old: true }, ps4_10: { name: '10.0', ps5: false, old: false }, ps5_1: { name: '1.0', ps5: true, old: false },
};
export const targetOf = (ps5, system) => { const v = parseInt(system, 10) || 0; return ps5 ? 'ps5_1' : v >= 8000000 || !v ? 'ps4_10' : v >= 7000000 ? 'ps4_9' : 'ps4_8'; };
export const targetNamed = (ps5, version) => Object.keys(TARGET).find((k) => TARGET[k].ps5 === ps5 && TARGET[k].name === version);

const SIGN = { ps5: unhex('464687b349ca8ce859c5270f5d7a69d6'), ps4: unhex('20d66f5904ea7c14e557ffc52e488ac8'), old: unhex('ac078883c83a1fe811463af39ee3e377') };
const ECHO_A = unhex('0149879b65398b394b3a8d48c30aef51'), ECHO_B = unhex('e1ec9c3addbd0885fc0e1d789032c004'), OLD_CODE = unhex('3f1cc4b6dcbb3ecc50baedef9734c7c9');
const make = (f) => Uint8Array.from({ length: 16 }, (_, i) => f(i) & 255);

export class ControlCipher {
  constructor(target, key, nonce) { this.target = target; this.key = key; this.nonce = nonce; const t = TARGET[target]; this.sign = t.ps5 ? SIGN.ps5 : t.old ? SIGN.old : SIGN.ps4; }

  /** Pendant l'association : la clé vient du code à huit chiffres affiché par la console. */
  static pairing(target, nonce, pin, offset) {
    const t = TARGET[target], code = [pin >>> 24, (pin >>> 16) & 255, (pin >>> 8) & 255, pin & 255], table = t.ps5 ? T.codeA5 : T.codeA4, at = t.old ? 0 : 12;
    const key = t.old ? OLD_CODE.slice() : make((i) => table[i * 32 + offset]); code.forEach((c, i) => { key[at + i] ^= c; }); return new ControlCipher(target, key, nonce);
  }

  /** Une fois associé : la clé vient du nombre tiré par la console et de la clé gardée sur le téléphone. */
  static session(target, nonce, secret) {
    const t = TARGET[target];
    if (t.old) return new ControlCipher(target, make((i) => ((secret[i] - i + 0x34) & 255) ^ ECHO_B[i] ^ nonce[i]), make((i) => ((nonce[i] - i - 0x27) & 255) ^ ECHO_A[i]));
    const a = t.ps5 ? T.sessionA5 : T.sessionA4, b = t.ps5 ? T.sessionB5 : T.sessionB4, ai = (nonce[0] >> 3) * 0x70, bi = (nonce[7] >> 3) * 0x70;
    return new ControlCipher(target, make((i) => (t.ps5 ? ((secret[i] + 0x18 + i) & 255) ^ nonce[i] ^ b[bi + i] : (((b[bi + i] ^ secret[i]) + 0x21 + i) & 255) ^ nonce[i])), make((i) => ((t.ps5 ? nonce[i] - 0x2d - i : nonce[i] + 0x36 + i) & 255) ^ a[ai + i]));
  }

  iv(counter) { const c = new Uint8Array(8); new DataView(c.buffer).setBigUint64(0, BigInt(counter)); return hmac(this.sign, concat(this.nonce, c)).slice(0, 16); }
  encrypt(counter, data) { return cfb(this.key, this.iv(counter), data); }
  decrypt(counter, data) { return cfb(this.key, this.iv(counter), data, true); }
}

/** Le nombre tiré par le téléphone, masqué pour voyager dans la demande d'association. */
export function mask(target, nonce, offset) {
  const t = TARGET[target], table = t.ps5 ? T.codeB5 : T.codeB4, w = t.ps5 ? -0x2d : 0x29;
  return t.old ? make((i) => ((nonce[i] - i - 0x29) & 255) ^ ECHO_B[i]) : make((i) => (nonce[i] ^ table[i * 32 + offset]) + w + i);
}

const REFRESH = 45000, STEP = 44910;
/** Ajoute n à un nombre de 16 octets rangé petit bout d'abord. */
const add = (base, n) => { const out = base.slice(); let v = n; for (let i = 0; i < 16 && v; i++) { const r = out[i] + v; out[i] = r % 256; v = Math.floor(r / 256); } return out; };

/** Le flux : un masque qui avance avec chaque octet envoyé, et une signature de quatre octets par paquet. */
export class StreamCipher {
  constructor(index, handshake, secret) {
    const k = hmac(secret, concat([1, index, 0], handshake, [1, 0])); this.base = k.slice(0, 16); this.iv = k.slice(16); this.aes = new Aes(this.base); this.first = this.signKey(0, this.base); this.signer = [0, new Aes(this.first)];
  }
  signKey(index, base) { const d = sha256(concat(base, add(this.iv, index * STEP))); return d.slice(0, 16).map((x, i) => x ^ d[16 + i]); }

  /** Chiffre ou déchiffre : c'est la même opération. */
  apply(position, data) {
    const out = new Uint8Array(data.length), skip = position % 16; let block = Math.floor(position / 16), k = this.aes.block(add(this.iv, block)), n = skip;
    for (let i = 0; i < data.length; i++) { if (n === 16) { k = this.aes.block(add(this.iv, ++block)); n = 0; } out[i] = data[i] ^ k[n++]; } return out;
  }

  sign(position, data) {
    const i = Math.floor(Math.max(0, position - 1) / REFRESH); if (this.signer[0] !== i) this.signer = [i, new Aes(i ? this.signKey(i, this.first) : this.first)];
    return gmac(this.signer[1], add(this.iv, Math.floor(position / 16)), data);
  }
}
