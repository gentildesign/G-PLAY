// Joue le son sans à-coups : une petite réserve absorbe les retards du réseau, et la vitesse s'ajuste d'un demi pour cent
// au plus pour que la réserve ne déborde ni ne se vide. Ce fichier tourne dans le moteur audio du navigateur.
// SPDX-License-Identifier: AGPL-3.0-only
const SIZE = 48000;   // une seconde
class Speaker extends AudioWorkletProcessor {
  constructor(o) {
    super(); this.left = new Float32Array(SIZE); this.right = new Float32Array(SIZE); this.write = 0; this.read = 0; this.playing = false; this.holes = 0; this.cuts = 0; this.gain = 0; this.n = 0; this.target = (o.processorOptions?.reserve ?? 45) * 48; this.low = Infinity;
    this.port.onmessage = ({ data: m }) => { if (m.from) m.from.onmessage = (e) => this.take(e.data); if (m.reserve) this.target = m.reserve * 48; };
  }
  get level() { return this.write - this.read; }
  take(m) {
    if (m.empty) { this.write = this.read = 0; this.playing = false; return; } const gap = m.gap ?? 0, n = gap || m.length / 2;
    for (let i = 0; i < n; i++) { const k = (this.write + i) % SIZE; this.left[k] = gap ? 0 : m[i]; this.right[k] = gap ? 0 : m[n + i]; } this.write += n;
    // Trop d'avance (réseau revenu d'un coup) : on rejoint le direct au lieu de garder ce retard
    if (this.level > this.target + 5760) { this.read = this.write - this.target; this.gain = 0; this.cuts++; }
  }
  process(_, [out]) {
    const [l, r = l] = out, n = l.length; if (!this.playing && this.level >= this.target) { this.playing = true; this.gain = 0; }
    if (this.playing) {
      const pace = 1 + Math.max(-0.005, Math.min(0.005, (this.level - this.target) / this.target * 0.004)); this.low = Math.min(this.low, this.level);
      for (let i = 0; i < n; i++) {
        if (this.level < 2) { this.playing = false; this.holes++; break; } const k = Math.floor(this.read), f = this.read - k, a = k % SIZE, b = (k + 1) % SIZE;
        // Le son revient en deux millisecondes, et s'efface quand la réserve touche à sa fin : pas de claquement
        this.gain = Math.min(1, this.gain + 0.01, this.level / 96); l[i] = (this.left[a] * (1 - f) + this.left[b] * f) * this.gain; r[i] = (this.right[a] * (1 - f) + this.right[b] * f) * this.gain; this.read += pace;
      }
    }
    if (++this.n % 190 === 0) { this.port.postMessage({ level: this.level / 48, holes: this.holes, cuts: this.cuts, playing: this.playing }); if (this.read > SIZE * 1000) { const k = Math.floor(this.read / SIZE) * SIZE; this.read -= k; this.write -= k; } } return true;
  }
}
registerProcessor('g-play-son', Speaker);
