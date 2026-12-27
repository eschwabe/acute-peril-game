import { beforeEach, describe, expect, it } from 'vitest';
import { ARENA } from '../../src/game/config';
import { Bullet, Player } from '../../src/game/entities';
import { FIELD } from '../../src/game/field';

const run = (seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) FIELD.update(1 / 60);
};

beforeEach(() => FIELD.reset());

describe('Field', () => {
  it('fills the arena until told otherwise', () => {
    run(1);
    expect(FIELD.closed).toBe(false);
    expect([FIELD.left, FIELD.top, FIELD.right, FIELD.bottom]).toEqual([
      0,
      0,
      ARENA.width,
      ARENA.height,
    ]);
  });

  it('warns before the walls move, then stops where it said', () => {
    FIELD.close({ left: 200, bottom: 100 }, 1);
    run(0.9);
    expect(FIELD.closed).toBe(false);
    expect(FIELD.closingTo).toMatchObject({ left: 200, bottom: 100 });
    run(5);
    expect(FIELD.left).toBe(200);
    expect(FIELD.bottom).toBe(ARENA.height - 100);
    expect(FIELD.right).toBe(ARENA.width);
    expect(FIELD.closingTo).toBeNull();
  });

  it('opens again', () => {
    FIELD.close({ left: 200 }, 0);
    run(5);
    FIELD.open();
    run(5);
    expect(FIELD.closed).toBe(false);
  });

  it('pushes the ship along and stops bullets', () => {
    const p = new Player();
    p.x = 50;
    FIELD.close({ left: 200 }, 0);
    run(5);
    p.update(1 / 60, 0, 0, { x: 600, y: 400 });
    expect(p.x).toBe(200 + p.radius);
    expect(new Bullet(210, 400, -1000, 0).update(0.02)).toBe(false);
  });

  it('measures the distance to the wall in any direction', () => {
    const p = { x: 100, y: 300 };
    expect(FIELD.reach(p, 0)).toBeCloseTo(ARENA.width - 100);
    expect(FIELD.reach(p, Math.PI)).toBeCloseTo(100);
    expect(FIELD.reach(p, -Math.PI / 2)).toBeCloseTo(300);
  });
});
