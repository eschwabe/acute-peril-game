import { ARENA } from './config';
import { clamp, type Vec } from './math';

/** How far each wall has moved in from the arena's edge. */
export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Insets in the order of `Insets`, then the seconds before the walls move. */
export type WallPlan = [left: number, top: number, right: number, bottom: number, warn: number];

const OPEN: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
const SIDES = ['left', 'top', 'right', 'bottom'] as const;
/** Wall speed in arena units per second; well below the ship's own speed. */
const WALL_SPEED = 130;

/**
 * The part of the arena in play. It normally fills the arena, but its walls
 * can close in. They are solid: they push the ship and its enemies along.
 */
class Field {
  private readonly inset: Insets = { ...OPEN };
  private target: Insets = { ...OPEN };
  /** Seconds before the walls start moving, while their new line flashes. */
  private warn = 0;

  get left(): number {
    return this.inset.left;
  }

  get top(): number {
    return this.inset.top;
  }

  get right(): number {
    return ARENA.width - this.inset.right;
  }

  get bottom(): number {
    return ARENA.height - this.inset.bottom;
  }

  /** True while any wall is away from the arena's edge. */
  get closed(): boolean {
    return SIDES.some((s) => this.inset[s] > 0);
  }

  /** Where the walls are about to go, while they are closing in. */
  get closingTo(): Insets | null {
    return SIDES.some((s) => this.target[s] > this.inset[s]) ? this.target : null;
  }

  /** Move the walls in, after `warn` seconds of warning. */
  close(to: Partial<Insets>, warn = 1.2): void {
    this.target = { ...OPEN, ...to };
    this.warn = warn;
  }

  /** Let the walls slide back to the arena's edge. */
  open(): void {
    this.target = { ...OPEN };
    this.warn = 0;
  }

  /** Where the walls are headed, and the warning time left. */
  get plan(): WallPlan {
    const { left, top, right, bottom } = this.target;
    return [left, top, right, bottom, Math.max(0, this.warn)];
  }

  /** Head for the same place as another player's walls. */
  follow([left, top, right, bottom, warn]: WallPlan): void {
    this.target = { left, top, right, bottom };
    this.warn = warn;
  }

  /** Put the walls back at once, for a new run. */
  reset(): void {
    this.open();
    Object.assign(this.inset, OPEN);
  }

  update(dt: number): void {
    this.warn -= dt;
    if (this.warn > 0) return;
    const step = WALL_SPEED * dt;
    for (const s of SIDES) {
      this.inset[s] += clamp(this.target[s] - this.inset[s], -step, step);
    }
  }

  contains(p: Vec, margin = 0): boolean {
    return (
      p.x > this.left - margin &&
      p.x < this.right + margin &&
      p.y > this.top - margin &&
      p.y < this.bottom + margin
    );
  }

  clampX(x: number, margin: number): number {
    return clamp(x, this.left + margin, this.right - margin);
  }

  clampY(y: number, margin: number): number {
    return clamp(y, this.top + margin, this.bottom - margin);
  }

  /** Distance from a point inside the field to the wall along a direction. */
  reach(p: Vec, angle: number): number {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tx = cos > 0 ? (this.right - p.x) / cos : cos < 0 ? (this.left - p.x) / cos : Infinity;
    const ty = sin > 0 ? (this.bottom - p.y) / sin : sin < 0 ? (this.top - p.y) / sin : Infinity;
    return Math.max(0, Math.min(tx, ty));
  }
}

export const FIELD = new Field();
