import type { Graphics } from 'pixi.js';

/** The corners of a regular polygon, as a flat list of x and y. */
export function polygon(sides: number, r: number, rotation = 0): number[] {
  const pts: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * Math.PI * 2;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}

/** The corners of the player's ship, pointing along +x. */
export function shipPoints(r: number): number[] {
  return [r * 1.4, 0, -r, r * 0.8, -r * 0.55, 0, -r, -r * 0.8];
}

/** A neon outline with a faint fill. */
export function outline(g: Graphics, points: number[], color: number, width = 4): Graphics {
  return g.poly(points, true).fill({ color, alpha: 0.15 }).stroke({ width, color, join: 'round' });
}
