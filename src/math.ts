export interface Vec {
  x: number;
  y: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const dist2 = (a: Vec, b: Vec): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export const circlesHit = (a: Vec, ra: number, b: Vec, rb: number): boolean =>
  dist2(a, b) < (ra + rb) ** 2;

/** Does a circle touch the straight path from a to b, widened by r? */
export const pathHit = (a: Vec, b: Vec, r: number, c: Vec, rc: number): boolean => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((c.x - a.x) * dx + (c.y - a.y) * dy) / len2, 0, 1) : 0;
  return circlesHit({ x: a.x + dx * t, y: a.y + dy * t }, r, c, rc);
};

export const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);
