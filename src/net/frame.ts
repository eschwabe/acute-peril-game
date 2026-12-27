// The one kind of message the players send each other, 20 times a second: the
// sender's ship, a JSON part, and on the host's side every moving thing.

import { ARENA } from '../game/config';
import { clamp } from '../game/math';
import { mix, mixAngle, wrapAngle, type Moment } from './playback';

export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  dashing: boolean;
  firing: boolean;
  /** Blinking, because nothing can hurt it for now. */
  safe: boolean;
}

/** Something the host moves and the guest only draws. */
export interface Sprite {
  id: number;
  /** Position in the list of kinds in sprites.ts. */
  kind: number;
  x: number;
  y: number;
  rotation: number;
  alpha: number;
  scaleX: number;
  scaleY: number;
  hp: number;
  /** False while an enemy is still fading in, and harmless. */
  active: boolean;
}

/** Times are in milliseconds on the sender's own clock. */
export interface Frame<Info> {
  time: number;
  /** The `time` of the last frame the sender got, or -1 before the first. */
  echo: number;
  /** How long the sender had held that frame when it sent this one. */
  held: number;
  ship: ShipState;
  info: Info;
  sprites: Sprite[];
}

const HEAD = 23;
const SPRITE = 13;
/** Positions may lie a little outside the arena, as when a boss comes in. */
const MARGIN = 200;
const POSITION = 65535 / (Math.max(ARENA.width, ARENA.height) + MARGIN * 2);
const VELOCITY = 10;
const ANGLE = 32767 / Math.PI;
const SCALE = 80;

const place = (n: number) => clamp(Math.round((n + MARGIN) * POSITION), 0, 65535);
const unplace = (n: number) => n / POSITION - MARGIN;
const int16 = (n: number) => clamp(Math.round(n), -32768, 32767);
const byte = (n: number) => clamp(Math.round(n), 0, 255);

/** Three decimals are plenty for anything in the game. */
const shorten = (_: string, v: unknown) =>
  typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;

export function encodeFrame(f: Frame<unknown>): ArrayBuffer {
  const info = new TextEncoder().encode(JSON.stringify(f.info, shorten));
  const buffer = new ArrayBuffer(HEAD + info.length + f.sprites.length * SPRITE);
  const v = new DataView(buffer);
  const { ship } = f;
  v.setUint32(0, f.time);
  v.setInt32(4, f.echo);
  v.setUint16(8, clamp(Math.round(f.held), 0, 65535));
  v.setUint16(10, place(ship.x));
  v.setUint16(12, place(ship.y));
  v.setInt16(14, int16(ship.vx * VELOCITY));
  v.setInt16(16, int16(ship.vy * VELOCITY));
  v.setInt16(18, int16(wrapAngle(ship.angle) * ANGLE));
  v.setUint8(20, (ship.dashing ? 1 : 0) | (ship.firing ? 2 : 0) | (ship.safe ? 4 : 0));
  v.setUint16(21, info.length);
  new Uint8Array(buffer).set(info, HEAD);
  let at = HEAD + info.length;
  for (const s of f.sprites) {
    v.setUint16(at, s.id);
    v.setUint8(at + 2, s.kind);
    v.setUint16(at + 3, place(s.x));
    v.setUint16(at + 5, place(s.y));
    v.setInt16(at + 7, int16(wrapAngle(s.rotation) * ANGLE));
    v.setUint8(at + 9, byte(s.alpha * 255));
    v.setUint8(at + 10, byte(s.scaleX * SCALE));
    v.setUint8(at + 11, byte(s.scaleY * SCALE));
    v.setUint8(at + 12, (s.active ? 128 : 0) | clamp(s.hp, 0, 127));
    at += SPRITE;
  }
  return buffer;
}

export function decodeFrame<Info>(buffer: ArrayBuffer): Frame<Info> {
  const v = new DataView(buffer);
  const flags = v.getUint8(20);
  const start = HEAD + v.getUint16(21);
  const sprites: Sprite[] = [];
  for (let at = start; at < buffer.byteLength; at += SPRITE) {
    const state = v.getUint8(at + 12);
    sprites.push({
      id: v.getUint16(at),
      kind: v.getUint8(at + 2),
      x: unplace(v.getUint16(at + 3)),
      y: unplace(v.getUint16(at + 5)),
      rotation: v.getInt16(at + 7) / ANGLE,
      alpha: v.getUint8(at + 9) / 255,
      scaleX: v.getUint8(at + 10) / SCALE,
      scaleY: v.getUint8(at + 11) / SCALE,
      hp: state & 127,
      active: state >= 128,
    });
  }
  return {
    time: v.getUint32(0),
    echo: v.getInt32(4),
    held: v.getUint16(8),
    ship: {
      x: unplace(v.getUint16(10)),
      y: unplace(v.getUint16(12)),
      vx: v.getInt16(14) / VELOCITY,
      vy: v.getInt16(16) / VELOCITY,
      angle: v.getInt16(18) / ANGLE,
      dashing: !!(flags & 1),
      firing: !!(flags & 2),
      safe: !!(flags & 4),
    },
    info: JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, HEAD, start - HEAD))) as Info,
    sprites,
  };
}

/** How long to guess a late ship's path before stopping it, in milliseconds. */
const MAX_GUESS = 150;

/** The ship at a moment between two frames, or guessed from the last one. */
export function shipAt({ from, to, mix: k, late }: Moment<{ ship: ShipState }>): ShipState {
  const a = from.ship;
  const b = to.ship;
  const ahead = Math.min(late, MAX_GUESS) / 1000;
  return {
    ...a,
    x: clamp(mix(a.x, b.x, k) + a.vx * ahead, 0, ARENA.width),
    y: clamp(mix(a.y, b.y, k) + a.vy * ahead, 0, ARENA.height),
    vx: mix(a.vx, b.vx, k),
    vy: mix(a.vy, b.vy, k),
    angle: mixAngle(a.angle, b.angle, k),
  };
}

/** Everything the host moves, at a moment between two frames. */
export function spritesAt({ from, to, mix: k }: Moment<{ sprites: Sprite[] }>): Sprite[] {
  if (from === to) return from.sprites;
  const next = new Map(to.sprites.map((s) => [s.id, s]));
  return from.sprites.map((a) => {
    const b = next.get(a.id);
    if (!b) return a;
    return {
      ...a,
      x: mix(a.x, b.x, k),
      y: mix(a.y, b.y, k),
      rotation: mixAngle(a.rotation, b.rotation, k),
      alpha: mix(a.alpha, b.alpha, k),
      scaleX: mix(a.scaleX, b.scaleX, k),
      scaleY: mix(a.scaleY, b.scaleY, k),
    };
  });
}
