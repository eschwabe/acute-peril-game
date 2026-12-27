import { describe, expect, it } from 'vitest';
import { chase, circlesHit, clamp, pathHit } from '../../src/game/math';

describe('clamp', () => {
  it('keeps values inside the range', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp(11, 0, 10)).toBe(10);
  });
});

describe('circlesHit', () => {
  it('needs the circles to overlap, not just touch', () => {
    expect(circlesHit({ x: 0, y: 0 }, 5, { x: 9, y: 0 }, 5)).toBe(true);
    expect(circlesHit({ x: 0, y: 0 }, 5, { x: 10, y: 0 }, 5)).toBe(false);
  });
});

describe('pathHit', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };

  it('catches something a fast mover jumped over', () => {
    expect(pathHit(a, b, 5, { x: 50, y: 8 }, 5)).toBe(true);
  });

  it('misses things beside or beyond the path', () => {
    expect(pathHit(a, b, 5, { x: 50, y: 11 }, 5)).toBe(false);
    expect(pathHit(a, b, 5, { x: 111, y: 0 }, 5)).toBe(false);
  });

  it('works when nothing moved', () => {
    expect(pathHit(a, a, 5, { x: 6, y: 0 }, 5)).toBe(true);
  });
});

describe('chase', () => {
  const left = { x: 0, y: 0 };
  const right = { x: 100, y: 0 };
  const ships = [left, right];

  it('goes for the nearest ship', () => {
    expect(chase({ x: 60, y: 0 }, ships, null)).toBe(right);
  });

  it('sticks with its ship until the other is clearly nearer', () => {
    expect(chase({ x: 55, y: 0 }, ships, left)).toBe(left);
    expect(chase({ x: 80, y: 0 }, ships, left)).toBe(right);
  });

  it('forgets a ship that has gone', () => {
    expect(chase({ x: 10, y: 0 }, [right], left)).toBe(right);
  });
});
