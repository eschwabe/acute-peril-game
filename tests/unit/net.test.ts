import { describe, expect, it } from 'vitest';
import type { ShipState } from '../../src/game/entities';
import { decodeFrame, encodeFrame, shipAt, spritesAt, type Sprite } from '../../src/net/frame';
import type { Link } from '../../src/net/link';
import { Peer } from '../../src/net/peer';
import { Playback } from '../../src/net/playback';
import { newCode, parseCode } from '../../src/net/protocol';

const ship = (over: Partial<ShipState> = {}): ShipState => ({
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  angle: 0,
  dashing: false,
  firing: false,
  safe: false,
  ...over,
});
const sprite = (over: Partial<Sprite> = {}): Sprite => ({
  id: 1,
  kind: 0,
  x: 0,
  y: 0,
  rotation: 0,
  alpha: 1,
  scaleX: 1,
  scaleY: 1,
  hp: 1,
  active: true,
  ...over,
});

describe('room codes', () => {
  it('accepts the codes it makes, however they are typed', () => {
    for (let i = 0; i < 50; i++) {
      const code = newCode();
      expect(parseCode(` ${code.toLowerCase()} `)).toBe(code);
    }
  });

  it('rejects anything else', () => {
    for (const bad of ['', 'ABCD', 'ABCDEF', 'ABCD0', 'AB/DE']) expect(parseCode(bad)).toBeNull();
  });
});

describe('frames', () => {
  it('survive the trip', () => {
    const sentShip = ship({
      x: 1279,
      y: 12.5,
      vx: -1500,
      vy: 420,
      angle: -3,
      dashing: true,
      safe: true,
    });
    const sprites = [
      sprite({ id: 65535, kind: 20, x: -80, y: 790, rotation: 7, alpha: 0.5, scaleX: 1.8, hp: 3 }),
      sprite({ id: 2, active: false, hp: 500 }),
    ];
    const info = { text: '×2 · ▲', n: 0.12345 };
    const got = decodeFrame<typeof info>(
      encodeFrame({ time: 123456, echo: -1, held: 40, ship: sentShip, info, sprites }),
    );
    expect(got).toMatchObject({
      time: 123456,
      echo: -1,
      held: 40,
      info: { text: info.text, n: 0.123 },
    });
    expect(got.ship).toMatchObject({ dashing: true, firing: false, safe: true });
    for (const key of ['x', 'y', 'vx', 'vy'] as const)
      expect(got.ship[key]).toBeCloseTo(sentShip[key], 1);
    expect(got.sprites).toHaveLength(2);
    const [a, b] = got.sprites;
    expect(a).toMatchObject({ id: 65535, kind: 20, hp: 3, active: true });
    expect(a.x).toBeCloseTo(-80, 1);
    expect(a.rotation).toBeCloseTo(7 - Math.PI * 2, 3);
    expect(a.alpha).toBeCloseTo(0.5, 2);
    expect(a.scaleX).toBeCloseTo(1.8, 1);
    expect(b).toMatchObject({ id: 2, hp: 127, active: false });
  });
});

describe('playback', () => {
  interface Update {
    time: number;
    ship: ShipState;
    sprites: Sprite[];
  }
  // The sender's clock is 5000 ms behind, and updates take 30 ms to arrive.
  const arrive = (p: Playback<Update>, time: number, u: Partial<Update>, extra = 0) =>
    p.add({ time, ship: ship(), sprites: [], ...u }, time + 5030 + extra);
  const shipOf = (p: Playback<Update>, now: number) => shipAt(p.at(now)!);

  it('draws a ship between updates, 100 ms late', () => {
    const p = new Playback<Update>();
    for (const t of [0, 50, 100, 150, 200]) arrive(p, t, { ship: ship({ x: t }) });
    expect(shipOf(p, 200 + 5030).x).toBeCloseTo(100);
    expect(shipOf(p, 225 + 5030).x).toBeCloseTo(125);
  });

  it('stays smooth when an update arrives late', () => {
    const p = new Playback<Update>();
    for (const t of [0, 50, 100, 150]) arrive(p, t, { ship: ship({ x: t }) });
    arrive(p, 200, { ship: ship({ x: 200 }) }, 60);
    expect(shipOf(p, 260 + 5030).x).toBeCloseTo(160);
  });

  it('guesses ahead for a moment, then stops', () => {
    const p = new Playback<Update>();
    arrive(p, 0, { ship: ship({ x: 100, vx: 200 }) });
    expect(shipOf(p, 5030 + 150).x).toBeCloseTo(110);
    expect(shipOf(p, 5030 + 5000).x).toBeCloseTo(130);
  });

  it('turns the short way round', () => {
    const p = new Playback<Update>();
    arrive(p, 0, { ship: ship({ angle: 3 }) });
    arrive(p, 50, { ship: ship({ angle: -3 }) });
    expect(Math.abs(shipOf(p, 5030 + 125).angle)).toBeCloseTo(Math.PI, 3);
  });

  it('moves things that are in both updates and leaves the rest where they were', () => {
    const p = new Playback<Update>();
    arrive(p, 0, { sprites: [sprite({ id: 1, x: 0 }), sprite({ id: 2, x: 7 })] });
    arrive(p, 50, { sprites: [sprite({ id: 3 }), sprite({ id: 1, x: 10 })] });
    const got = spritesAt(p.at(5030 + 125)!);
    expect(got.map(({ id, x }) => [id, x])).toEqual([
      [1, 5],
      [2, 7],
    ]);
  });
});

describe('Peer', () => {
  /** Two peers whose messages arrive at once. */
  const pair = () => {
    const a = { onMessage: (_data: ArrayBuffer) => {}, send: (d: ArrayBuffer) => b.onMessage(d) };
    const b = { onMessage: (_data: ArrayBuffer) => {}, send: (d: ArrayBuffer) => a.onMessage(d) };
    return [
      new Peer<string, string>(a as unknown as Link),
      new Peer<string, string>(b as unknown as Link),
    ] as const;
  };

  it('passes on everything said, once and in order', () => {
    const [a, b] = pair();
    for (const word of ['one', 'two', 'three']) a.send(ship(), word);
    const later = performance.now() + 500;
    expect(b.read(performance.now())).toEqual([]);
    expect(b.read(later)).toEqual(['one', 'two', 'three']);
    expect(b.read(later)).toEqual([]);
  });

  it('measures the round trip', () => {
    const [a, b] = pair();
    a.send(ship(), '');
    expect(a.lag).toBeNull();
    b.send(ship(), '');
    expect(a.lag).toBeLessThan(20);
  });

  it('is due 20 times a second in play, and less often when idle', () => {
    const [a] = pair();
    const count = (busy: boolean) => {
      let n = 0;
      for (let i = 0; i < 600; i++) if (a.due(1 / 60, busy)) n += 1;
      return n / 10;
    };
    expect(count(true)).toBeCloseTo(20, 0);
    expect(count(false)).toBeCloseTo(4, 0);
  });
});
