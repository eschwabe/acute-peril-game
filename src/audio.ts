// Sound effects synthesized with the Web Audio API, so the game ships with no
// audio files. The context starts on the first click, as browsers require.

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastShot = 0;
  muted = false;

  /** Call from a user gesture (click or key press). */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      // Gentle compression keeps big explosions from clipping.
      const comp = ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(ctx.destination);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    return this.muted;
  }

  private ready(): AudioContext | null {
    return this.ctx && this.ctx.state === 'running' && this.master ? this.ctx : null;
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    delay = 0,
  ): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private burstNoise(dur: number, vol: number, f0: number, f1: number): void {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  shoot(): void {
    const ctx = this.ready();
    if (!ctx || ctx.currentTime - this.lastShot < 0.06) return;
    this.lastShot = ctx.currentTime;
    this.tone('square', 1300 + Math.random() * 200, 380, 0.07, 0.05);
  }

  explode(big = false): void {
    this.burstNoise(big ? 0.9 : 0.35, big ? 0.8 : 0.35, big ? 3000 : 5000, 120);
    this.tone('sine', big ? 160 : 260, 40, big ? 0.6 : 0.2, big ? 0.6 : 0.25);
  }

  spawn(): void {
    this.tone('triangle', 220, 660, 0.18, 0.04);
  }

  start(): void {
    [440, 554, 659, 880].forEach((f, i) => this.tone('square', f, f, 0.09, 0.06, i * 0.07));
  }

  gameOver(): void {
    [440, 330, 220, 110].forEach((f, i) => this.tone('sawtooth', f, f * 0.9, 0.22, 0.08, i * 0.16));
  }
}
