export interface Vec {
  x: number;
  y: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const dist2 = (a: Vec, b: Vec): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export const circlesHit = (a: Vec, ra: number, b: Vec, rb: number): boolean =>
  dist2(a, b) < (ra + rb) ** 2;

export const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
