// Sound effects synthesized with the Web Audio API, so the game ships with no
// audio files. The context starts on the first click, as browsers require.

import type { SoundName } from '../game/effects';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastShot = 0;
  private lastShard = 0;
  private music: Music | null = null;
  muted = false;
  musicOn = true;

  /**
   * Start or resume audio. Must run inside a user gesture's event handler
   * (see listenForGestures); calling it from the game loop is not enough in
   * Safari.
   */
  unlock(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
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
      this.music = new Music(ctx, this.master, this.noise);
      this.music.setOn(this.musicOn);
    }
    // Safari only lets audio start inside the gesture's own event handler, and
    // can leave the context 'interrupted' after the tab sleeps, so resume on
    // any state that isn't running and play one silent sample to wake it.
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => undefined);
      const src = this.ctx.createBufferSource();
      src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      src.connect(this.ctx.destination);
      src.start();
    }
  }

  /** Unlock audio from real user gestures anywhere on the page. */
  listenForGestures(): void {
    const unlock = (e: Event) => {
      // A touch only counts as a user gesture when it ends (touchend or
      // pointerup), and iOS needs touchend in particular, so skip touch
      // pointerdown rather than create the context too early.
      if (e.type === 'pointerdown' && (e as PointerEvent).pointerType === 'touch') return;
      this.unlock();
    };
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown', 'touchend']) {
      window.addEventListener(type, unlock, { capture: true });
    }
  }

  toggleMusic(): void {
    this.musicOn = !this.musicOn;
    this.music?.setOn(this.musicOn);
  }

  /** 0 = calm (menus), 1 = normal play, 2 = boss fight. */
  setIntensity(level: number): void {
    this.music?.setIntensity(level);
  }

  toggleMute(): void {
    this.muted = !this.muted;
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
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

  dash(): void {
    this.burstNoise(0.25, 0.4, 900, 6000);
    this.tone('sawtooth', 180, 720, 0.18, 0.06);
  }

  /** A rising whine: a boss is about to fire or charge. */
  bossCharge(): void {
    this.tone('sawtooth', 110, 660, 0.8, 0.07);
  }

  bossLaser(): void {
    this.tone('sawtooth', 900, 90, 0.5, 0.12);
    this.burstNoise(0.4, 0.3, 6000, 500);
  }

  /** A quiet blip when the dash has recharged. */
  dashReady(): void {
    this.tone('sine', 660, 990, 0.09, 0.06);
  }

  /** A soft tick; its pitch climbs with progress (0 to 1) to the next step. */
  shard(progress: number): void {
    const ctx = this.ready();
    if (!ctx || ctx.currentTime - this.lastShard < 0.04) return;
    this.lastShard = ctx.currentTime;
    const f = 880 * 2 ** progress;
    this.tone('triangle', f, f * 1.2, 0.08, 0.07);
  }

  multiplierUp(): void {
    [988, 1319, 1760].forEach((f, i) => this.tone('triangle', f, f, 0.12, 0.1, i * 0.05));
  }

  /** A bright climbing arpeggio for picking an upgrade. */
  upgrade(): void {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.2, 0.12, i * 0.06));
  }

  /** A deep swell as a gravity well opens. */
  well(): void {
    this.tone('sine', 45, 130, 1.3, 0.3);
    this.tone('triangle', 520, 90, 1.2, 0.07);
  }

  /** Two falling hoots as the walls get ready to move. */
  alarm(): void {
    for (const at of [0, 0.35]) this.tone('square', 520, 390, 0.25, 0.05, at);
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

const BPM = 128;
const STEP = 60 / BPM / 4; // sixteenth notes
// A minor progression, as semitones above A1 (55 Hz): Am, F, C, G.
const CHORDS = [
  [0, 3, 7],
  [-4, 0, 3],
  [3, 7, 10],
  [-2, 2, 5],
];
const ARP = [0, 1, 2, 1, 0, 2, 1, 2];

const hz = (semi: number, base = 55) => base * 2 ** (semi / 12);

/**
 * A synthesized background loop, scheduled slightly ahead of time with the
 * Web Audio clock so it stays in time even when frames drop.
 */
class Music {
  private readonly out: GainNode;
  private step = 0;
  private nextTime = 0;
  private intensity = 0;
  private on = true;
  /** When music that was turned off has faded out, so its notes can be skipped. */
  private silentAt = Infinity;

  constructor(
    private readonly ctx: AudioContext,
    master: GainNode,
    private readonly noise: AudioBuffer,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(master);
    this.nextTime = ctx.currentTime + 0.1;
    window.setInterval(() => this.schedule(), 50);
  }

  setOn(on: boolean): void {
    this.on = on;
    this.silentAt = on ? Infinity : this.ctx.currentTime + 2;
    this.fade();
  }

  setIntensity(level: number): void {
    if (level === this.intensity) return;
    this.intensity = level;
    this.fade();
  }

  private fade(): void {
    const target = this.on ? ([0.22, 0.32, 0.38][this.intensity] ?? 0.3) : 0;
    this.out.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  private schedule(): void {
    if (this.ctx.state !== 'running') {
      this.nextTime = this.ctx.currentTime + 0.1;
      return;
    }
    // Don't pile up notes if the tab was asleep.
    if (this.nextTime < this.ctx.currentTime - 0.2) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      if (this.nextTime < this.silentAt) this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 64;
      this.nextTime += STEP;
    }
  }

  private playStep(step: number, t: number): void {
    const chord = CHORDS[Math.floor(step / 16) % CHORDS.length];
    const beat = step % 16;
    const lvl = this.intensity;

    // Bass on every eighth note, root and octave.
    if (beat % 2 === 0) {
      const semi = chord[0] + (beat % 4 === 2 ? 12 : 0);
      this.note('sawtooth', hz(semi), t, STEP * 1.6, 0.16, 500);
    }
    // Arpeggio (from intensity 1).
    if (lvl >= 1) {
      const semi = chord[ARP[beat % 8]] + 24;
      this.note('square', hz(semi), t, STEP * 0.9, 0.05, 2200);
    }
    // Pad: the chord, held across the bar, quietly.
    if (beat === 0) {
      for (const semi of chord) this.note('triangle', hz(semi + 12), t, STEP * 16, 0.045, 1200);
    }
    // Kick on beats, hats on off-beats.
    if (beat % 4 === 0) this.kick(t);
    if (lvl >= 1 && beat % 2 === 1) this.hat(t, beat % 4 === 3 ? 0.06 : 0.03);
    // Boss: a pulsing high lead an octave up.
    if (lvl >= 2 && beat % 4 === 0) {
      const semi = chord[(step >> 2) % 3] + 36;
      this.note('sawtooth', hz(semi), t, STEP * 3, 0.04, 3000);
    }
  }

  private note(
    type: OscillatorType,
    freq: number,
    t: number,
    dur: number,
    vol: number,
    cutoff: number,
  ): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter).connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private kick(t: number): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  private hat(t: number, vol: number): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.05);
  }
}

export function playSound(sfx: Sfx, name: SoundName, value = 0): void {
  if (name === 'explode') sfx.explode(value > 0);
  else if (name === 'shard') sfx.shard(value);
  else sfx[name]();
}
