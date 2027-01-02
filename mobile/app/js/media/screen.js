// L'écran de la console, vu de la page : ouvre le décodage à part, donne les clés, rend les mesures.
// SPDX-License-Identifier: AGPL-3.0-only
import { encode } from '../console/protobuf.js';

const MESSAGE = { CORRUPT: 5, WHOLE: 25 }, CHANNEL = 2;
/** Tailles proposées : largeur, hauteur, débit conseillé en kbit/s. */
export const SIZES = { 360: [640, 360, 2000], 540: [960, 540, 6000], 720: [1280, 720, 10000], 1080: [1920, 1080, 15000] };

export class Screen {
  /** Ce qui manque à cet appareil pour montrer l'image, ou null. */
  static missing() { return typeof VideoDecoder === 'undefined' ? 'decodeur' : typeof OffscreenCanvas === 'undefined' || !HTMLCanvasElement.prototype.transferControlToOffscreen ? 'affichage' : null; }
  /** Le décodeur sait-il lire ce format à cette taille ? Rend 'puce', 'processeur' ou null. */
  static async can(kind, [width, height]) { const codec = kind === 'h264' ? 'avc1.4d4032' : 'hev1.1.6.L153.B0'; for (const [h, name] of [['prefer-hardware', 'puce'], ['no-preference', 'processeur']]) if ((await VideoDecoder.isConfigSupported({ codec, codedWidth: width, codedHeight: height, hardwareAcceleration: h }).catch(() => null))?.supported) return name; return null; }

  /**
   * @param url liaison locale qui apporte les paquets, ou null ; @param pull sinon, rend les paquets en attente, chacun précédé de sa longueur
   * @param on { stats(mesures), shape(largeur, hauteur), started(détails), problem(nom), note(texte) }
   */
  constructor(canvas, url, on, pull = null) { this.on = on; this.pull = pull; this.stream = null; this.kind = 'h264'; this.lost = [0, 0]; this.stats = null; this.sound = { level: 0, holes: 0 }; this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); this.worker.onmessage = ({ data }) => this.hear(data); this.worker.onerror = (e) => on.problem('interne', e.message); const off = canvas.transferControlToOffscreen(); this.worker.postMessage({ canvas: off, url }, [off]); if (!url) this.fetch(); }
  /** Le second chemin : la page demande elle-même les paquets, toutes les quatre millisecondes. */
  fetch() { if (!this.pull || this.timer) return; this.on.note('image reçue par le pont'); this.timer = setInterval(() => { const s = this.pull(); if (!s) return; const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); this.worker.postMessage({ packets: b }, [b.buffer]); }, 4); }

  /** Le navigateur n'autorise le son qu'après un geste : à appeler depuis un toucher ou un clic. */
  async unlock({ volume = 1, reserve = 45 } = {}) {
    if (!this.audio) {
      const a = this.audio = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); this.gain = a.createGain(); this.gain.gain.value = volume; this.gain.connect(a.destination);
      try { await a.audioWorklet.addModule(new URL('./speaker.js', import.meta.url)); const c = new MessageChannel(), n = this.node = new AudioWorkletNode(a, 'g-play-son', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { reserve } }); n.port.onmessage = ({ data }) => { this.sound = data; }; n.port.postMessage({ from: c.port1 }, [c.port1]); this.worker.postMessage({ speaker: c.port2 }, [c.port2]); n.connect(this.gain); } catch (e) { this.on.problem('son', e.message); }
    }
    if (this.audio.state !== 'running') await this.audio.resume().catch(() => {});
  }
  volume(v) { if (this.gain) this.gain.gain.setTargetAtTime(v, this.audio.currentTime, 0.02); }
  reserve(ms) { this.node?.port.postMessage({ reserve: ms }); }
  /** Retard du son ajouté ici, en ms : réserve et sortie de l'appareil. */
  get delay() { return this.sound.level + ((this.audio?.baseLatency ?? 0) + (this.audio?.outputLatency ?? 0)) * 1000; }

  // Appelés par la liaison (console/link.js)
  secure(handshake, secret, ps5) { this.lost = [0, 0]; this.worker.postMessage({ secure: { handshake, secret, ps5, kind: this.kind } }); }
  describe(b) { this.worker.postMessage({ describe: b }); }
  attach(stream) { this.stream = stream; }
  /** Paquets arrivés et perdus depuis la dernière question. */
  loss() { const l = this.lost; this.lost = [0, 0]; return l; }
  rest() { this.stream = null; this.worker.postMessage({ rest: true }); }
  end() { clearInterval(this.timer); this.worker.postMessage({ end: true }); this.audio?.close(); }

  hear(m) {
    if (m.unreachable) this.fetch();
    if (m.traffic) { this.lost[0] += m.traffic[0]; this.lost[1] += m.traffic[1]; } if (m.stats) { this.stats = m.stats; this.on.stats(m.stats); }
    if (m.broken) this.stream?.send(CHANNEL, encode([1, MESSAGE.CORRUPT], [6, encode([1, m.broken[0]], [2, m.broken[1]])])); if (m.stuck) { this.stream?.send(CHANNEL, encode([1, MESSAGE.WHOLE])); this.on.note('image complète demandée'); }
    if (m.shape) this.on.shape(...m.shape); if (m.started) this.on.started(m.started); if (m.problem) this.on.problem(m.problem, m.codec); if (m.note) this.on.note(m.note);
  }
}
