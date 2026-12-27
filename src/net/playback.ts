/** How far behind the newest possible update things are drawn, in milliseconds. */
const DELAY = 100;
/** Updates kept, and used to work out the clock difference. */
const KEEP = 60;

/** Two neighboring updates and how far between them the moment to draw is. */
export interface Moment<T> {
  from: T;
  to: T;
  /** 0 at `from`, 1 at `to`. */
  mix: number;
  /** Milliseconds past the last update, if the next one is late. */
  late: number;
}

/**
 * Plays back updates from the other browser a moment in the past, so there is
 * nearly always a later one to move toward although they arrive unevenly.
 * Each carries a time in milliseconds on the sender's clock.
 */
export class Playback<T extends { time: number }> {
  private updates: { u: T; offset: number }[] = [];
  private lastAt = -1;

  get last(): T | undefined {
    return this.updates.at(-1)?.u;
  }

  /** Milliseconds since the last update. */
  silence(now: number): number {
    return this.lastAt < 0 ? 0 : now - this.lastAt;
  }

  add(u: T, now: number): void {
    // A long silence means a sleeping tab, so the old timing no longer holds.
    if (this.silence(now) > 1000) this.updates = [];
    this.updates.push({ u, offset: now - u.time });
    if (this.updates.length > KEEP) this.updates.shift();
    this.lastAt = now;
  }

  /** The moment being drawn, on the sender's clock. */
  clock(now: number): number {
    // The least delayed update is the best guide to the clock difference.
    return now - Math.min(...this.updates.map((s) => s.offset)) - DELAY;
  }

  /** What to draw now, or null before the first update. */
  at(now: number): Moment<T> | null {
    if (!this.updates.length) return null;
    const time = this.clock(now);
    const next = this.updates.findIndex((s) => s.u.time > time);
    if (next <= 0) {
      const { u } = this.updates.at(next)!;
      return { from: u, to: u, mix: 0, late: next < 0 ? time - u.time : 0 };
    }
    const from = this.updates[next - 1].u;
    const to = this.updates[next].u;
    return { from, to, mix: (time - from.time) / (to.time - from.time), late: 0 };
  }
}

/** The same angle, from -PI to PI. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Blend two angles the short way round. */
export const mixAngle = (a: number, b: number, k: number): number => a + wrapAngle(b - a) * k;
