import { describe, expect, it } from 'vitest';
import { SHARD } from '../../src/game/config';
import { Multiplier, Shard } from '../../src/game/shards';

describe('Multiplier', () => {
  /** Shards collected until the multiplier next goes up. */
  const shardsForStep = (m: Multiplier) => {
    let n = 1;
    while (!m.add()) n += 1;
    return n;
  };

  it('goes up a step at a time, each costing more than the last', () => {
    const m = new Multiplier();
    expect(shardsForStep(m)).toBe(SHARD.firstStep);
    expect(m.value).toBe(2);
    expect(shardsForStep(m)).toBe(SHARD.firstStep + SHARD.stepGrowth);
    expect(m.value).toBe(3);
  });

  it('stops at the maximum', () => {
    const m = new Multiplier();
    while (m.value < SHARD.maxMultiplier) m.add();
    expect(m.add()).toBe(false);
    expect(m.value).toBe(SHARD.maxMultiplier);
    expect(m.progress).toBe(1);
  });

  it('loses partial progress on reset too', () => {
    const m = new Multiplier();
    shardsForStep(m);
    m.add();
    m.reset();
    expect(m.value).toBe(1);
    expect(m.progress).toBe(0);
  });
});

describe('Shard', () => {
  const far = { x: 1200, y: 700 };

  it('fades away if nobody collects it', () => {
    const s = new Shard(100, 100);
    expect(s.update(SHARD.life - 0.1, 0, far, SHARD.magnetRadius)).toBe(true);
    expect(s.update(0.2, 0, far, SHARD.magnetRadius)).toBe(false);
  });

  it('flies to a ship within reach', () => {
    const s = new Shard(100, 100);
    const ship = { x: 150, y: 100 };
    for (let i = 0; i < 60; i++) s.update(1 / 60, 0, ship, SHARD.magnetRadius);
    expect(s.x).toBeCloseTo(ship.x);
    expect(s.y).toBeCloseTo(ship.y);
  });
});
