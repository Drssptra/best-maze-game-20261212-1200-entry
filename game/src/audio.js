// All sound is synthesised with WebAudio: no files, no network.
// A soft dripping ambience, footsteps in shallow water, gem chimes,
// the heavy clunk of a brass door and a warden's warning bell.

export class VaultAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientTimer = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbience();
    return true;
  }
  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }
  tone(freq, dur = 0.15, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
  noise(dur = 0.12, gain = 0.12, filterFreq = 900, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }
  startAmbience() {
    // Slow drips and a low flooded hum, randomised so it never loops audibly.
    const drip = () => {
      if (!this.muted) {
        this.tone(1150 + Math.random() * 700, 0.22, 'sine', 0.045, 420);
        if (Math.random() < 0.4) this.tone(82, 2.4, 'triangle', 0.05, 76);
      }
      this.ambientTimer = setTimeout(drip, 1600 + Math.random() * 3400);
    };
    drip();
  }
  step(dash = false) { this.noise(dash ? 0.09 : 0.13, dash ? 0.1 : 0.06, dash ? 1600 : 700); }
  bump() { this.tone(96, 0.12, 'triangle', 0.16, 60); this.noise(0.08, 0.08, 400); }
  gem(combo = 0) {
    const base = 880 * Math.pow(2, Math.min(combo, 8) / 12);
    this.tone(base, 0.16, 'sine', 0.16);
    this.tone(base * 1.5, 0.22, 'sine', 0.12, null, 0.05);
  }
  coin() { this.tone(1568, 0.09, 'square', 0.05); this.tone(2093, 0.16, 'square', 0.045, null, 0.06); }
  key() { [659, 880, 1319].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.14, null, i * 0.07)); }
  door() { this.noise(0.5, 0.16, 320); this.tone(74, 0.55, 'triangle', 0.22, 52); this.tone(1175, 0.3, 'sine', 0.07, null, 0.34); }
  locked() { this.tone(196, 0.14, 'square', 0.08); this.tone(185, 0.2, 'square', 0.08, null, 0.13); }
  trap() { this.noise(0.18, 0.2, 2600); this.tone(220, 0.3, 'sawtooth', 0.12, 82); }
  hurt() { this.tone(330, 0.28, 'sawtooth', 0.14, 110); this.noise(0.2, 0.12, 900); }
  bell() { this.tone(1047, 0.7, 'sine', 0.13); this.tone(1568, 0.5, 'sine', 0.05); }
  oil() { this.tone(523, 0.2, 'sine', 0.12, 784); this.tone(784, 0.3, 'sine', 0.1, 1047, 0.12); }
  heart() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.12, null, i * 0.08)); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.16, null, i * 0.11)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, null, i * 0.16)); }
}
