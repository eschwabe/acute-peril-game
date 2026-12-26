import { describe, expect, it } from 'vitest';
import { newCode, parseCode } from '../../src/net/protocol';
import { decodeShip, encodeShip, ShipPlayback, type ShipUpdate } from '../../src/net/ship';

const update = (over: Partial<ShipUpdate>): ShipUpdate => ({
  x: 0, y: 0, vx: 0, vy: 0, angle: 0, dashing: false, time: 0, echo: -1, held: 0, ...over,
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

describe('ship updates', () => {
  it('survive the trip', () => {
    const sent = update({
      x: 1279, y: 12.5, vx: -1500, vy: 420, angle: -3, dashing: true, time: 123456, echo: 99, held: 40,
    });
    const got = decodeShip(encodeShip(sent))!;
    expect(got).toMatchObject({ dashing: true, time: 123456, echo: 99, held: 40 });
    for (const key of ['x', 'y', 'vx', 'vy'] as const) expect(got[key]).toBeCloseTo(sent[key], 1);
    expect(got.angle).toBeCloseTo(-3, 3);
  });

  it('ignores messages of another size', () => {
    expect(decodeShip(new ArrayBuffer(3))).toBeNull();
  });
});

describe('ShipPlayback', () => {
  // The sender's clock is 5000 ms behind, and updates take 30 ms to arrive.
  const arrive = (p: ShipPlayback, u: Partial<ShipUpdate>, extra = 0) =>
    p.add(update(u), u.time! + 5030 + extra);

  it('draws the ship between updates, 100 ms late', () => {
    const p = new ShipPlayback();
    for (const time of [0, 50, 100, 150, 200]) arrive(p, { time, x: time });
    expect(p.at(200 + 5030)!.x).toBeCloseTo(100);
    expect(p.at(225 + 5030)!.x).toBeCloseTo(125);
  });

  it('stays smooth when an update arrives late', () => {
    const p = new ShipPlayback();
    for (const time of [0, 50, 100, 150]) arrive(p, { time, x: time });
    arrive(p, { time: 200, x: 200 }, 60);
    expect(p.at(260 + 5030)!.x).toBeCloseTo(160);
  });

  it('guesses ahead for a moment, then stops', () => {
    const p = new ShipPlayback();
    arrive(p, { time: 0, x: 100, vx: 200 });
    expect(p.at(5030 + 150)!.x).toBeCloseTo(110);
    expect(p.at(5030 + 5000)!.x).toBeCloseTo(130);
  });

  it('turns the short way round', () => {
    const p = new ShipPlayback();
    arrive(p, { time: 0, angle: 3 });
    arrive(p, { time: 50, angle: -3 });
    expect(Math.abs(p.at(5030 + 125)!.angle)).toBeCloseTo(Math.PI, 3);
  });

  it('measures the round trip without the time the friend held the update', () => {
    const p = new ShipPlayback();
    p.add(update({ time: 7, echo: 1000, held: 45 }), 1125);
    expect(p.lag).toBe(80);
  });
});
