// Sending one ship's movement to the other browser, and drawing it smoothly
// there although updates come in only 20 times a second and unevenly.

import { ARENA } from '../config';
import { clamp } from '../math';

export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  dashing: boolean;
}

/** A ship update. Times are in milliseconds on the sender's own clock. */
export interface ShipUpdate extends ShipState {
  time: number;
  /** The `time` of the last update the sender got, or -1 before the first. */
  echo: number;
  /** How long the sender had held that update when it sent this one. */
  held: number;
}

const SIZE = 21;
const POSITION = 65535 / Math.max(ARENA.width, ARENA.height);
const VELOCITY = 10;
const ANGLE = 32767 / Math.PI;

export function encodeShip(u: ShipUpdate): ArrayBuffer {
  const buffer = new ArrayBuffer(SIZE);
  const v = new DataView(buffer);
  const int16 = (n: number) => clamp(Math.round(n), -32768, 32767);
  v.setUint32(0, u.time);
  v.setInt32(4, u.echo);
  v.setUint16(8, clamp(Math.round(u.held), 0, 65535));
  v.setUint16(10, clamp(Math.round(u.x * POSITION), 0, 65535));
  v.setUint16(12, clamp(Math.round(u.y * POSITION), 0, 65535));
  v.setInt16(14, int16(u.vx * VELOCITY));
  v.setInt16(16, int16(u.vy * VELOCITY));
  v.setInt16(18, int16(wrap(u.angle) * ANGLE));
  v.setUint8(20, u.dashing ? 1 : 0);
  return buffer;
}

/** Read an update, or null if it isn't one. */
export function decodeShip(buffer: ArrayBuffer): ShipUpdate | null {
  if (buffer.byteLength !== SIZE) return null;
  const v = new DataView(buffer);
  return {
    time: v.getUint32(0),
    echo: v.getInt32(4),
    held: v.getUint16(8),
    x: v.getUint16(10) / POSITION,
    y: v.getUint16(12) / POSITION,
    vx: v.getInt16(14) / VELOCITY,
    vy: v.getInt16(16) / VELOCITY,
    angle: v.getInt16(18) / ANGLE,
    dashing: v.getUint8(20) === 1,
  };
}

/** The same angle, from -PI to PI. */
function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** How far behind the newest possible update a ship is drawn. */
const DELAY = 100;
/** How long to guess a late ship's path before stopping it. */
const MAX_GUESS = 150;
/** Updates kept, and used to work out the clock difference. */
const KEEP = 60;

/**
 * Plays back a friend's ship a moment in the past, so there is nearly always a
 * later update to move toward. A late one is covered by guessing ahead.
 */
export class ShipPlayback {
  /** Round trip to the other browser and back in milliseconds, smoothed. */
  lag: number | null = null;
  private updates: { u: ShipUpdate; offset: number }[] = [];
  private lastAt = -1;

  /** Milliseconds since the last update. */
  silence(now: number): number {
    return this.lastAt < 0 ? 0 : now - this.lastAt;
  }

  /** The echo fields for the next update sent back. */
  reply(now: number): { echo: number; held: number } {
    const last = this.updates.at(-1);
    return last ? { echo: last.u.time, held: now - this.lastAt } : { echo: -1, held: 0 };
  }

  add(u: ShipUpdate, now: number): void {
    // A long silence means a sleeping tab, so the old timing no longer holds.
    if (this.silence(now) > 1000) this.updates = [];
    this.updates.push({ u, offset: now - u.time });
    if (this.updates.length > KEEP) this.updates.shift();
    this.lastAt = now;
    if (u.echo >= 0) {
      const lag = Math.max(0, now - u.echo - u.held);
      this.lag = this.lag === null ? lag : this.lag + (lag - this.lag) * 0.1;
    }
  }

  /** Where to draw the ship now, or null before the first update. */
  at(now: number): ShipState | null {
    if (!this.updates.length) return null;
    // The least delayed update is the best guide to the clock difference.
    const offset = Math.min(...this.updates.map((s) => s.offset));
    const time = now - offset - DELAY;
    const next = this.updates.findIndex((s) => s.u.time > time);
    if (next === 0) return this.updates[0].u;
    if (next < 0) {
      const { u } = this.updates.at(-1)!;
      const ahead = Math.min(time - u.time, MAX_GUESS) / 1000;
      return {
        ...u,
        x: clamp(u.x + u.vx * ahead, 0, ARENA.width),
        y: clamp(u.y + u.vy * ahead, 0, ARENA.height),
      };
    }
    const a = this.updates[next - 1].u;
    const b = this.updates[next].u;
    const k = (time - a.time) / (b.time - a.time);
    const mix = (from: number, to: number) => from + (to - from) * k;
    return {
      x: mix(a.x, b.x),
      y: mix(a.y, b.y),
      vx: mix(a.vx, b.vx),
      vy: mix(a.vy, b.vy),
      angle: a.angle + wrap(b.angle - a.angle) * k,
      dashing: a.dashing,
    };
  }
}
