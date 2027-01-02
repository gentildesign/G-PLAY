// Fabrique l'image et le son de la console d'essai : ils sont SIMULÉS, et l'écran le dit en toutes lettres.
// Usage : node fabriquer-images.mjs <fichier> [largeur] [hauteur] [images/s] [kbit/s] [secondes] [h264|h265]
// Chaque image porte son numéro en carrés noirs et blancs, et un éclair blanc toutes les secondes, avec un bip au même instant.
// SPDX-License-Identifier: AGPL-3.0-only
import fs from 'node:fs'; import http from 'node:http'; import { phone } from './navigateur.mjs';
const [, , out, w = 1280, h = 720, fps = 60, rate = 2500, seconds = 2, kind = 'h264'] = process.argv.map((x) => (/^\d+$/.test(x) ? Number(x) : x));
const web = http.createServer((q, r) => r.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>x</title>')); await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const p = await phone(`http://127.0.0.1:${web.address().port}/`);
const made = await p.page.evaluate(async ({ w, h, fps, rate, seconds, kind }) => {
  const n = fps * seconds, c = new OffscreenCanvas(w, h), g = c.getContext('2d'), u = h / 720, pictures = [], sounds = [], b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }; let fail = null;
  const noise = new OffscreenCanvas(256, 256), ng = noise.getContext('2d'), nd = ng.createImageData(256, 256); for (let i = 0; i < nd.data.length; i += 4) { nd.data[i] = nd.data[i + 1] = nd.data[i + 2] = 128 + Math.random() * 60; nd.data[i + 3] = rate > 6000 ? 120 : 14; } ng.putImageData(nd, 0, 0);
  const draw = (i) => {
    const t = i / n * Math.PI * 2, sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#0b1533'); sky.addColorStop(0.55, '#27509b'); sky.addColorStop(0.56, '#16324a'); sky.addColorStop(1, '#0a1620'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9c46a'; g.beginPath(); g.arc(w / 2 + Math.cos(t) * w * 0.3, h * 0.34 + Math.sin(t) * h * 0.08, 46 * u, 0, 7); g.fill();
    for (let k = 0; k < 9; k++) { const z = ((k / 9 + i / n) % 1) ** 2, y = h * (0.56 + z * 0.44), ww = w * (0.02 + z * 0.5); g.fillStyle = `rgba(255,255,255,${0.1 + z * 0.5})`; g.fillRect(w / 2 - ww / 12, y, ww / 6, 3 * u + z * 14 * u); }
    g.fillStyle = '#d6455d'; g.fillRect(w * 0.4 + Math.sin(t * 2) * w * 0.1, h * 0.74, w * 0.2, h * 0.11); g.fillStyle = '#0c1018'; g.fillRect(w * 0.43 + Math.sin(t * 2) * w * 0.1, h * 0.69, w * 0.14, h * 0.06);
    g.drawImage(noise, Math.random() * 200 - 200, Math.random() * 200 - 200, w + 400, h + 400);
    g.fillStyle = '#fff'; g.font = `700 ${40 * u}px "Segoe UI", sans-serif`; g.textAlign = 'center'; g.fillText('IMAGE SIMULÉE', w / 2, h * 0.2); g.font = `400 ${22 * u}px "Segoe UI", sans-serif`; g.fillText(`essai ${w} × ${h}, ${fps} images/s, image ${i}`, w / 2, h * 0.25);
    for (let k = 0; k < 10; k++) { g.fillStyle = (i >> k) & 1 ? '#fff' : '#000'; g.fillRect(k * 40 * u, 0, 40 * u, 40 * u); } g.fillStyle = i % fps < 4 ? '#fff' : '#000'; g.fillRect(w - 120 * u, 0, 120 * u, 120 * u);
  };
  const v = new VideoEncoder({ output: (k) => { const b = new Uint8Array(k.byteLength); k.copyTo(b); pictures.push({ key: k.type === 'key', data: b64(b) }); }, error: (e) => { fail = String(e); } });
  const options = kind === 'h264' ? [['avc1.4d0032', 'prefer-software'], ['avc1.4d0032', 'no-preference'], ['avc1.420032', 'no-preference']] : [['hev1.1.6.L153.B0', 'no-preference']]; let used = null;
  for (const [codec, hardwareAcceleration] of options) { const o = { codec, width: w, height: h, framerate: fps, bitrate: rate * 1000, latencyMode: 'realtime', hardwareAcceleration, ...(kind === 'h264' ? { avc: { format: 'annexb' } } : { hevc: { format: 'annexb' } }) }; if ((await VideoEncoder.isConfigSupported(o).catch(() => ({}))).supported) { v.configure(o); used = codec + ' ' + hardwareAcceleration; break; } }
  if (!used) return { fail: 'aucun codeur ' + kind };
  for (let i = 0; i < n && !fail; i++) { draw(i); const f = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps) }); v.encode(f, { keyFrame: i === 0 }); f.close(); while (v.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1)); } await v.flush();
  const a = new AudioEncoder({ output: (k) => { const b = new Uint8Array(k.byteLength); k.copyTo(b); sounds.push(b64(b)); }, error: (e) => { fail = String(e); } }); a.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 96000, bitrateMode: 'constant', opus: { frameDuration: 10000, application: 'audio' } });
  for (let i = 0; i < seconds * 100; i++) { const d = new Float32Array(960); for (let k = 0; k < 480; k++) { const t = (i * 480 + k) / 48000, x = (t % 1) < 4 / 60 ? Math.sin(t * 2 * Math.PI * 1000) * 0.5 : Math.sin(t * 2 * Math.PI * 220) * 0.01; d[k] = x; d[480 + k] = x; } const s = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfChannels: 2, numberOfFrames: 480, timestamp: i * 10000, data: d }); a.encode(s); s.close(); } await a.flush();
  return { fail, used, pictures, sounds };
}, { w, h, fps, rate, seconds, kind });
await p.browser.close(); web.close(); if (made.fail) { console.log('ECHEC', made.fail); process.exit(1); }
// La console donne les en-têtes à part, une seule fois
const split = (b) => { const at = []; for (let i = 0; i + 3 < b.length; i++) if (!b[i] && !b[i + 1] && b[i + 2] === 1) { at.push(i && !b[i - 1] ? i - 1 : i); i += 2; } return at.map((s, i) => b.subarray(s, at[i + 1] ?? b.length)); }, typeOf = (u) => { const x = u[u[2] === 1 ? 3 : 4]; return kind === 'h264' ? x & 31 : (x >> 1) & 63; };
let header = Buffer.alloc(0); const frames = made.pictures.map(({ key, data }) => { const u = split(Buffer.from(data, 'base64')), isHead = (x) => (kind === 'h264' ? typeOf(x) === 7 || typeOf(x) === 8 : typeOf(x) >= 32 && typeOf(x) <= 34), body = u.filter((x) => !isHead(x) && !(kind === 'h264' ? typeOf(x) === 9 || typeOf(x) === 6 : typeOf(x) >= 35)); if (key && !header.length) header = Buffer.concat(u.filter(isHead)); return { key, data: Buffer.concat(body) }; });
const sounds = made.sounds.map((s) => Buffer.from(s, 'base64')), head = Buffer.from(JSON.stringify({ simulation: true, kind, width: w, height: h, fps, header: header.toString('base64'), frames: frames.map((f) => [f.data.length, +f.key]), sound: sounds.map((s) => s.length) })), size = Buffer.alloc(4); size.writeUInt32BE(head.length);
fs.writeFileSync(out, Buffer.concat([size, head, ...frames.map((f) => f.data), ...sounds])); console.log(`${frames.length} images, ${frames.filter((f) => f.key).length} complète(s), ${sounds.length} sons de ${[...new Set(sounds.map((s) => s.length))]} octets, ${(fs.statSync(out).size / 1024).toFixed(0)} Ko, ${made.used}`);
