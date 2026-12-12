// =========================================================
//  効果音（WebAudio で合成。外部ファイル不要）
// =========================================================
export const Sfx = {
  ctx: null,
  on: localStorage.getItem('bg_sfx') !== 'off',
  beep(freq = 440, dur = 0.08, type = 'square', vol = 0.06, when = 0) {
    if (!this.on) return;
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  },
  toggle() { this.on = !this.on; localStorage.setItem('bg_sfx', this.on ? 'on' : 'off'); return this.on; },
  pop() { this.beep(880, 0.05, 'sine', 0.09); this.beep(1320, 0.06, 'sine', 0.05, 0.04); },
  select() { this.beep(660, 0.04, 'triangle', 0.08); },
  card() { this.beep(520, 0.05, 'triangle', 0.08); this.beep(780, 0.07, 'triangle', 0.06, 0.05); },
  answer() { this.beep(523, 0.08, 'sine', 0.1); this.beep(784, 0.12, 'sine', 0.08, 0.08); },
  turn() { this.beep(880, 0.1, 'sine', 0.08); this.beep(1175, 0.15, 'sine', 0.08, 0.1); },
  bad() { this.beep(240, 0.22, 'sawtooth', 0.05); this.beep(170, 0.3, 'sawtooth', 0.05, 0.14); },
  win() { [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.18, 'triangle', 0.09, i * 0.12)); },
  click() { this.beep(1200, 0.025, 'square', 0.025); },
};
