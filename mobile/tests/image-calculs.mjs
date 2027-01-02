// L'image et le son : lecture, déchiffrement, réparation et assemblage, comparés à de vrais paquets de console.
// SPDX-License-Identifier: AGPL-3.0-only
import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import { check, finish, ROOT } from './helpers.mjs';
import { StreamCipher } from '../app/js/console/ciphers.js'; import { encode } from '../app/js/console/protobuf.js';
import { MediaCipher } from '../app/js/media/cipher.js'; import { describe, MAC, parse } from '../app/js/media/packets.js'; import { Pictures } from '../app/js/media/pictures.js'; import { repair, spare } from '../app/js/media/repair.js'; import { Slices } from '../app/js/media/slices.js'; import { Sounds } from '../app/js/media/sounds.js';
const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'mobile/tests/vrais-paquets.json'))), un = (s) => new Uint8Array(Buffer.from(s, 'base64')), hx = (s) => Uint8Array.from(s.match(/[0-9a-f]{2}/g), (x) => parseInt(x, 16)), same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

console.log('1. Vrais paquets de console');
{
  const c = new MediaCipher(un(real.main), un(real.secret)); let clear = 0, signed = 0, forged = 0;
  for (const { paquet, clair } of real.paquets) { const b = un(paquet), p = parse(b, false), at = c.place(p.low); signed += c.genuine(at, b, MAC); const bad = b.slice(); bad[30] ^= 1; forged += c.genuine(at, bad, MAC); c.open(at + 16, p.data); clear += same(p.data, un(clair)); }
  const n = real.paquets.length; check(clear === n, `${clear} paquets d’image sur ${n} déchiffrés à l’identique`); check(signed === n, `${signed} signatures reconnues`); check(!forged, 'paquet modifié en route : refusé');
  let good = 0; for (const r of real.reparations) { const stride = (r.taille + 15) & ~15, all = un(r.octets), b = new Uint8Array(stride * (r.k + r.m)); for (let i = 0; i < r.k + r.m; i++) b.set(all.subarray(i * r.taille, (i + 1) * r.taille), i * stride); for (const e of r.perdus) b.fill(0x42, e * stride, e * stride + r.taille); const ok = repair(b, r.taille, stride, r.k, r.m, (i) => !r.perdus.includes(i)); let eq = ok; for (let i = 0; i < r.k; i++) eq &&= same(b.subarray(i * stride, i * stride + r.taille), all.subarray(i * r.taille, (i + 1) * r.taille)); good += eq; }
  check(good === real.reparations.length, `${good} images abîmées sur ${real.reparations.length} réparées à l’identique`);
  check(!repair(new Uint8Array(1000), 90, 96, 5, 2, (i) => i > 2), 'trop de pertes : reconnu irréparable');
}

console.log('2. Début des images');
{
  const a = new Slices('h264'), h = hx('00000001674d4032918a01e0089f97016a020202800003e90001d4c044d0f1f1500000000168ee3c80'); check(a.header(h) === 'avc1.4d4032' && a.bits === 7, 'en-tête H.264 d’une PS5 : ' + a.codec);
  const t = a.tolerant(h), diff = [...t].map((x, i) => x ^ h[i]).filter(Boolean); check(t.length === h.length && diff.length === 1 && a.header(t) === 'avc1.4d4032', 'sauts d’images annoncés au décodeur, un seul bit changé');
  check(a.first(hx('000000016588808' + '21f0049ee0329fff8')).key, 'image complète'); check(a.first(hx('00000001419a04443f415bf465b43e1ad3a0281f83630ec2')).back === 0, 'image qui suit la précédente'); check(a.first(hx('00000001419bfd9889df00032460471a9010b32c4e45fcff')).back === 5, 'image qui suit la sixième avant elle');
  const b = new Slices('h265'), k = hx('0000000140010c01ffff016000000300b000000300000300960ac09000000001420101016000000300b00000030000030096a003c0801107cbc2b924295270 16a0202020800007d20001d4c020e5a1e3d0000000014401c0f3c04c90'.replace(/\s/g, '')); check(/^hev1\.1\.6\.L150/.test(b.header(k)) && b.bits === 4, 'en-tête HEVC d’une PS5 : ' + b.codec);
  check(b.first(hx('000000012801ac25cf83ff2354ab5cf57a067c3f319be61057e80ecfdddadb3f')).key, 'HEVC, image complète'); check(b.first(hx('000000010201d0976128232d8b806ffd2f2b11d45504901849e5bcc497bc3deb')).back === 0, 'HEVC, image précédente'); check(b.first(hx('000000010201d7856aaea611809580 0aec5edf3986e6d9074917e2625714d708'.replace(/\s/g, ''))).back === 5, 'HEVC, sixième image avant');
  check(a.first(new Uint8Array(40)) === null, 'suite de zéros : ignorée');
}

console.log('3. Vitesse et positions');
{
  const key = crypto.randomBytes(16), secret = crypto.randomBytes(32), fast = new MediaCipher(key, secret), slow = new StreamCipher(3, key, secret); let ok = true, sg = true;
  for (const at of [0, 16, 4096, 44992, 45008, 90016, 2 ** 32 - 32, 2 ** 32 + 160, 2 ** 36 * 16 + 16]) { const d = crypto.randomBytes(1 + Math.floor(Math.random() * 1400)), x = new Uint8Array(d); ok &&= same(slow.apply(at, d), fast.open(at, x)); const b = new Uint8Array(crypto.randomBytes(200)); b.fill(0, MAC, MAC + 4); b.set(slow.sign(at, b), MAC); sg &&= fast.genuine(at, b, MAC); }
  check(ok, 'calcul rapide identique au calcul d’origine, même après 4 Go'); check(sg, 'signature rapide identique');
  const b = new Uint8Array(1424); let t = performance.now(), n = 0; while (performance.now() - t < 300) { fast.open(n * 1424 - (n * 1424) % 16, b); n++; } const o = n * 1424 / 1e6 / 0.3; t = performance.now(); let m = 0; while (performance.now() - t < 300) { fast.genuine(m * 1424, b, MAC); m++; } const g = m * 1424 / 1e6 / 0.3; check(o > 40 && g > 30, `déchiffrer ${o.toFixed(0)} Mo/s, vérifier ${g.toFixed(0)} Mo/s (besoin : 2)`);
  const w = new MediaCipher(key, secret); w.seen = 2 ** 32 - 1000; check(w.place(500) === 2 ** 32 + 500 && w.place(2 ** 32 - 2000) === 2 ** 32 - 2000, 'position suivie au passage de 4 Go');
}

console.log('4. Images recomposées malgré les pertes');
{
  const header = hx('00000001674d4032918a01e0089f97016a020202800003e90001d4c044d0f1f1500000000168ee3c80');
  /** Une image découpée comme le fait la console : deux octets de remplissage en tête de chaque morceau. */
  const cut = (frame, data, { k = 6, m = 2, stream = 0 } = {}) => { const size = Math.ceil(data.length / k) + 2, units = Array.from({ length: k }, (_, i) => { const part = data.subarray(i * (size - 2), (i + 1) * (size - 2)), u = new Uint8Array(part.length + 2); const pad = size - u.length; u[0] = pad >> 8; u[1] = pad; u.set(part, 2); return u; }), full = units.map((u) => { const x = new Uint8Array(size); x.set(u); return x; }); return [...units, ...spare(full, m)].map((d, unit) => ({ video: true, frame: frame & 0xffff, unit, total: k + m, spare: m, stream, data: d })); };
  const image = (i) => { const b = new Uint8Array(3000 + Math.floor(Math.random() * 5000)); crypto.randomFillSync(b); b.set(hx(i % 60 === 0 ? '0000000165888082' : '00000001419a04443f415bf4')); return b; };
  const run = (drop, count = 240, start = 1, { swap = false } = {}) => { let t = 0; const seen = [], broken = [], stuck = [], p = new Pictures({ picture: (x) => seen.push({ ...x, data: x.data.slice() }), broken: (a, b) => broken.push([a, b]), stuck: () => stuck.push(t) }, 'h264', () => t); p.describe([{ header }]); const sent = []; for (let i = 0; i < count; i++) { const d = image(i); sent.push(d); let u = cut(start + i, d); if (swap) { [u[1], u[2]] = [u[2], u[1]]; } u.forEach((x, j) => { if (!drop(i, j)) p.push(x); }); t += 1000 / 60; } return { seen, broken, stuck, sent, p }; };
  let r = run(() => false); check(r.seen.length === 240 && r.seen.every((x, i) => same(x.data, r.sent[i])) && !r.broken.length && !r.p.count.missing, 'sans perte : 240 images sur 240, à l’identique');
  r = run((i, j) => j === i % 6 || j === (i + 3) % 8); check(r.seen.length === 240 && r.seen.every((x, i) => same(x.data, r.sent[i])) && r.p.count.repaired > 200, `deux morceaux perdus dans chaque image : ${r.seen.length} images, toutes réparées à l’identique`);
  r = run(() => false, 100, 65500); check(r.seen.length === 100, 'numéros d’image qui repassent par zéro'); r = run(() => false, 60, 1, { swap: true }); check(r.seen.length === 60, 'morceaux dans le désordre');
  r = run((i, j) => i === 30 && j < 4); check(r.broken[0]?.join() === '31,31' && r.seen.length === 59 + 180 - 29, `image irréparable signalée à la console (${r.broken[0]}), reprise à la prochaine complète`); check(r.stuck.length >= 1 && r.stuck[0] > 30 * 16.6 + 200, `image complète demandée après ${(r.stuck[0] - 30 * 16.67).toFixed(0)} ms`);
  r = run((i) => i >= 20 && i < 25); check(r.broken[0]?.join() === '21,25', 'cinq images entières perdues : signalées ' + r.broken[0]); check(r.p.count.missing === 40, `paquets perdus comptés : ${r.p.count.missing}`);
  r.p.restart(); check(r.p.waiting, 'décodeur perdu : attend une image complète');
}

console.log('5. Son');
{
  const size = 40, mk = (n, spareCount = 2, source = 1) => { const total = source + spareCount, d = new Uint8Array(size * total); for (let i = 0; i < source; i++) d.fill((n + i) & 255, i * size, (i + 1) * size); for (let i = 0; i < spareCount; i++) d.fill((n - spareCount + i) & 255, (source + i) * size, (source + i + 1) * size); return { codec: 5, size, source, spare: spareCount, total, frame: n & 0xffff, data: d, haptics: false }; };
  const run = (drop) => { const out = [], s = new Sounds((x) => out.push(x ? x[0] : null)); for (let n = 100; n < 400; n++) if (!drop(n)) s.push(mk(n)); return [out, s]; }; let [o] = run(() => false); check(o.length === 300 && o.every((x, i) => x === ((100 + i) & 255)), 'dans l’ordre, sans doublon');
  [o] = run((n) => n % 7 === 0 || n % 7 === 1); check(!o.includes(null) && o.every((x, i) => i === 0 || x === ((o[i - 1] + 1) & 255)), 'deux paquets perdus de suite, partout : aucun trou'); const [p, s] = run((n) => n >= 200 && n < 205); check(p.filter((x) => x === null).length === 3 && s.count.silent === 3, 'cinq perdus de suite : trois trous, puis reprise');
  const a = new Uint8Array(14), v = new DataView(a.buffer); a[0] = 2; a[1] = 16; v.setUint32(2, 48000); v.setUint32(6, 480); const d = describe(encode([1, encode([1, 1920], [2, 1080], [3, new Uint8Array(50)])], [1, encode([1, 1280], [2, 720], [3, new Uint8Array(40)])], [2, a])); check(d.views.length === 2 && d.views[1].height === 720 && d.audio.rate === 48000 && d.audio.channels === 2, 'description du flux : deux tailles d’image et le son');
}
finish();
