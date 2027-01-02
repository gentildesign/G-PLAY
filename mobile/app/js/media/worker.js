// Reçoit l'image et le son, les déchiffre, les décode avec la puce de l'appareil et les montre.
// Tout se passe hors de la page : les commandes ne sont jamais ralenties par l'image.
// SPDX-License-Identifier: AGPL-3.0-only
import { MediaCipher } from './cipher.js';
import { describe, MAC, parse } from './packets.js';
import { Pictures } from './pictures.js';
import { Sounds } from './sounds.js';

const HELD = 1500, CROWD = 8, FULL = 45, TIRED = 700;   // paquets gardés avant d'avoir la clé ; images en attente qui montrent un retard, celles que l'on ne dépasse jamais, et durée (ms) au-delà de laquelle l'appareil ne suit vraiment plus
const now = () => performance.now(), say = (m) => postMessage(m);
let canvas = null, pen = null, socket = null, url = null, speaker = null, cipher = null, ps5 = true, kind = 'h264', held = [], ready = false, run = 0;
let pictures = null, sounds = null, video = null, voice = null, config = null, fresh = true, beat = 0, sounded = 0, shape = null;
// L'affichage direct fait gagner une image de retard, mais sur Android il recouvre les commandes posées par-dessus le jeu
const PEN = { alpha: false, desynchronized: !/Android/.test(navigator.userAgent) };
const sent = new Map(), count = { bytes: 0, packets: 0, forged: 0, shown: 0, skipped: 0, late: 0, errors: 0 }, times = [], gaps = [], kept = []; let waiting = null, painting = false, refused = 0, lastPicture = 0, crowded = 0;

// ---------------------------------------------------------------- arrivée

function listen() {
  if (!url || socket) return; const s = socket = new WebSocket(url); s.binaryType = 'arraybuffer';
  s.onopen = () => { refused = -1e9; }; s.onmessage = (e) => { if (e.data instanceof ArrayBuffer) receive(new Uint8Array(e.data)); };
  // Jamais ouverte : la page ira chercher les paquets autrement
  s.onclose = () => { if (socket === s) socket = null; if (++refused === 2) say({ unreachable: true }); if (url) setTimeout(listen, 300); };
}

function receive(b) {
  count.bytes += b.length; count.packets++; if (!ready) { held.push(b); if (held.length > HELD) held.shift(); return; }
  const p = parse(b, ps5); if (!p) return; const at = cipher.place(p.low); if (!cipher.genuine(at, b, MAC)) { count.forged++; return; }
  cipher.open(at + 16, p.data); if (p.video) pictures.push(p); else sounds.push(p);
}

/** Nouvelle séance : la clé d'abord, la description ensuite. */
function secure(m) { rest(); cipher = new MediaCipher(m.handshake, m.secret); ps5 = m.ps5; kind = m.kind; }

async function open(b) {
  const mine = ++run, d = describe(b); if (!d.views.length || !cipher) { say({ problem: 'description' }); return; }
  pictures = new Pictures({ picture, broken: (a, z) => say({ broken: [a, z] }), stuck: () => say({ stuck: true }) }, kind); pictures.describe(d.views); sounds = new Sounds(sound);
  const v = d.views[0], codec = pictures.slices.header(v.header) ?? (kind === 'h264' ? 'avc1.4d4032' : 'hev1.1.6.L153.B0'); config = await choose(codec, v); if (mine !== run) return;
  if (!config) { say({ problem: 'decodeur', codec }); return; }
  if (d.audio) await hear(d.audio); if (mine !== run) return; begin(); say({ started: { codec, width: v.width, height: v.height, hard: config.hard, sound: !!voice } });
  ready = true; const all = held; held = []; for (const x of all) receive(x);
}

/** La puce de décodage si elle sait faire, sinon le processeur. */
async function choose(codec, v) {
  for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) { const c = { codec, codedWidth: v.width, codedHeight: v.height, hardwareAcceleration, optimizeForLatency: true }; const r = await VideoDecoder.isConfigSupported(c).catch(() => null); if (r?.supported) return { ...c, hard: hardwareAcceleration === 'prefer-hardware' }; }
  return null;
}

// ---------------------------------------------------------------- image

function begin() {
  if (video && video.state !== 'closed') video.close(); sent.clear(); fresh = true; crowded = 0; const { hard, ...c } = config;
  const mine = video = new VideoDecoder({ output: show, error: (e) => { if (mine !== video) return; count.errors++; say({ note: 'décodeur : ' + e.message }); if (count.errors === 3 && config.hard) config = { ...config, hardwareAcceleration: 'no-preference', hard: false }; begin(); pictures?.restart(); } }); mine.configure(c);
}

function picture(p) {
  const t = now(); if (lastPicture) { gaps.push(t - lastPicture); if (gaps.length > 240) gaps.shift(); } lastPicture = t;
  if (fresh && !p.key) { pictures.restart(); return; }
  // Un à-coup se rattrape tout seul, la puce décodant bien plus vite que le jeu ; un retard qui dure, non
  const queue = video.decodeQueueSize; if (queue <= CROWD) crowded = 0; else { crowded ||= t; if (queue > FULL || t - crowded > TIRED) { count.late++; begin(); pictures.restart(); return; } }
  if (p.key && config.codec !== pictures.codec && pictures.codec) { config = { ...config, codec: pictures.codec }; begin(); }
  let data = p.data; if (p.key) { data = new Uint8Array(pictures.head.length + p.data.length); data.set(pictures.head); data.set(p.data, pictures.head.length); }
  const timestamp = Math.round(t * 1000); sent.set(timestamp, t); if (sent.size > 60) sent.delete(sent.keys().next().value);
  try { video.decode(new EncodedVideoChunk({ type: p.key ? 'key' : 'delta', timestamp, data })); fresh = false; } catch (e) { count.errors++; say({ note: 'image refusée : ' + e.message }); begin(); pictures.restart(); }
}

function show(frame) {
  const t = sent.get(frame.timestamp); if (t) { sent.delete(frame.timestamp); times.push(now() - t); if (times.length > 240) times.shift(); kept.push(sent.size); if (kept.length > 240) kept.shift(); }
  if (waiting) { waiting.close(); count.skipped++; } waiting = frame; if (!painting) paint();
}

/**
 * Une image s'affiche dès qu'elle est prête, puis l'écran a le temps de la montrer. Si plusieurs arrivent entre-temps,
 * seule la plus récente compte : un écran lent perd des images, il ne prend jamais de retard sur le jeu.
 */
function paint() {
  const frame = waiting; waiting = null; if (!frame) return; painting = true; let free = false; const next = () => { if (free) return; free = true; painting = false; paint(); }; requestAnimationFrame(next); setTimeout(next, 100);
  const w = frame.displayWidth, h = frame.displayHeight; if (canvas) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; pen = canvas.getContext('2d', PEN); } pen.drawImage(frame, 0, 0, w, h); }
  if (shape !== `${w}x${h}`) { shape = `${w}x${h}`; say({ shape: [w, h] }); } frame.close(); count.shown++;
}

// ---------------------------------------------------------------- son

async function hear(a) {
  if (voice && voice.state !== 'closed') voice.close(); voice = null; shapeOfSound = a; if (typeof AudioDecoder === 'undefined') { say({ problem: 'son' }); return; }
  const c = { codec: 'opus', sampleRate: a.rate || 48000, numberOfChannels: a.channels || 2 }, r = await AudioDecoder.isConfigSupported(c).catch(() => null); if (!r?.supported) { say({ problem: 'son' }); return; }
  const mine = voice = new AudioDecoder({ output: (d) => { const n = d.numberOfFrames, b = new Float32Array(n * 2); d.copyTo(b.subarray(0, n), { planeIndex: 0, format: 'f32-planar' }); d.copyTo(b.subarray(n), { planeIndex: d.numberOfChannels > 1 ? 1 : 0, format: 'f32-planar' }); d.close(); speaker?.postMessage(b, [b.buffer]); }, error: (e) => { if (mine === voice) { say({ note: 'son : ' + e.message }); hear(a); } } }); mine.configure(c);
}
let shapeOfSound = null;
/** Un morceau perdu laisse un silence de même longueur : le son reste calé sur l'image. */
function sound(b) { if (!voice || voice.state !== 'configured') return; if (!b) { speaker?.postMessage({ gap: shapeOfSound.frame || 480 }); return; } voice.decode(new EncodedAudioChunk({ type: 'key', timestamp: sounded++ * 10000, data: b })); }

// ---------------------------------------------------------------- mesures

const middle = (a, q = 0.5) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
let was = { t: now(), bytes: 0, shown: 0, whole: 0, got: 0, lost: 0 }, told = [0, 0];
function measure() {
  const c = pictures?.count, s = sounds?.count; if (!c) return; const got = c.received, lost = c.missing; say({ traffic: [got - told[0], lost - told[1]] }); told = [got, lost]; if (++beat % 5) return;
  const t = now(), dt = (t - was.t) / 1000, g = got - was.got, l = lost - was.lost, step = middle(gaps);
  say({ stats: { received: (c.whole + c.dropped - was.whole) / dt, shown: (count.shown - was.shown) / dt, rate: (count.bytes - was.bytes) * 8 / 1000 / dt, loss: g + l > 0 ? l / (g + l) : 0, decode: middle(times), worst: middle(times, 0.95), kept: middle(kept), jitter: middle(gaps.map((x) => Math.abs(x - step)), 0.9), repaired: c.repaired, dropped: c.dropped, late: count.late, skipped: count.skipped, errors: count.errors, forged: count.forged, total: count.shown, silent: s.silent, size: shape, codec: config?.codec, hard: config?.hard } });
  was = { t, bytes: count.bytes, shown: count.shown, whole: c.whole + c.dropped, got, lost };
}
setInterval(measure, 200);

function rest() {
  run++; ready = false; cipher = null; held = []; for (const d of [video, voice]) if (d && d.state !== 'closed') d.close(); waiting?.close(); waiting = null; video = voice = pictures = sounds = null; sent.clear(); times.length = gaps.length = kept.length = 0; lastPicture = 0; told = [0, 0]; shape = null;
  Object.assign(count, { bytes: 0, packets: 0, forged: 0, shown: 0, skipped: 0, late: 0, errors: 0 }); was = { t: now(), bytes: 0, shown: 0, whole: 0, got: 0, lost: 0 }; speaker?.postMessage({ empty: true });
}

onmessage = ({ data: m }) => {
  if (m.canvas) { canvas = m.canvas; pen = canvas.getContext('2d', PEN); }
  if (m.speaker) speaker = m.speaker; if (m.url) { url = m.url; listen(); } if (m.secure) secure(m.secure); if (m.describe) open(m.describe);
  if (m.rest) rest(); if (m.packets) for (let i = 0, b = m.packets; i + 2 < b.length;) { const n = (b[i] << 8) | b[i + 1]; receive(b.slice(i + 2, i + 2 + n)); i += 2 + n; } if (m.end) { url = null; socket?.close(); rest(); close(); }
};
