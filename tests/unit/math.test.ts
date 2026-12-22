import { describe, expect, it } from 'vitest';
import { circlesHit, clamp, pathHit } from '../../src/math';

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
