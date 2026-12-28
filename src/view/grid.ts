import { Graphics } from 'pixi.js';
import { ARENA, COLORS } from '../game/config';
import { FIELD } from '../game/field';
import { clamp } from '../game/math';

const SPACING = 40;
const STIFFNESS = 28; // pull back toward rest position
const COUPLING = 90; // pull toward neighbors, so waves spread
const DAMPING = 5;
const MAX_OFFSET = 60;

/**
 * Background grid made of springy points. Forces push the points around and
 * springs pull them back, so explosions send ripples across the arena.
 */
export class WarpGrid {
  readonly gfx = new Graphics();
  private readonly cols = Math.round(ARENA.width / SPACING) + 1;
  private readonly rows = Math.round(ARENA.height / SPACING) + 1;
  private readonly dx: Float32Array;
  private readonly dy: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly ax: Float32Array;
  private readonly ay: Float32Array;

  constructor() {
    const n = this.cols * this.rows;
    this.dx = new Float32Array(n);
    this.dy = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.ax = new Float32Array(n);
    this.ay = new Float32Array(n);
  }

  /**
   * Push points away from (strength > 0) or toward (strength < 0) a spot.
   * Strength is a velocity in arena units per second at the center.
   */
  impulse(x: number, y: number, radius: number, strength: number): void {
    const c0 = Math.max(1, Math.floor((x - radius) / SPACING));
    const c1 = Math.min(this.cols - 2, Math.ceil((x + radius) / SPACING));
    const r0 = Math.max(1, Math.floor((y - radius) / SPACING));
    const r1 = Math.min(this.rows - 2, Math.ceil((y + radius) / SPACING));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * this.cols + c;
        const px = c * SPACING + this.dx[i] - x;
        const py = r * SPACING + this.dy[i] - y;
        const d = Math.hypot(px, py);
        if (d >= radius || d < 0.001) continue;
        const f = strength * (1 - d / radius) ** 2;
        this.vx[i] += (px / d) * f;
        this.vy[i] += (py / d) * f;
      }
    }
  }

  update(dt: number): void {
    // Fixed substeps keep the springs stable at any frame rate.
    const steps = Math.ceil(dt / (1 / 120));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) this.step(h);
  }

  private step(h: number): void {
    const { cols, rows, dx, dy, vx, vy, ax, ay } = this;
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const i = r * cols + c;
        const lx = dx[i - 1] + dx[i + 1] + dx[i - cols] + dx[i + cols] - 4 * dx[i];
        const ly = dy[i - 1] + dy[i + 1] + dy[i - cols] + dy[i + cols] - 4 * dy[i];
        ax[i] = -STIFFNESS * dx[i] + COUPLING * lx - DAMPING * vx[i];
        ay[i] = -STIFFNESS * dy[i] + COUPLING * ly - DAMPING * vy[i];
      }
    }
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const i = r * cols + c;
        vx[i] += ax[i] * h;
        vy[i] += ay[i] * h;
        dx[i] = clamp(dx[i] + vx[i] * h, -MAX_OFFSET, MAX_OFFSET);
        dy[i] = clamp(dy[i] + vy[i] * h, -MAX_OFFSET, MAX_OFFSET);
      }
    }
  }

  draw(time: number): void {
    const { cols, rows, dx, dy, gfx } = this;
    gfx.clear();
    // Every fourth line is brighter, like graph paper.
    for (const major of [false, true]) {
      for (let r = 1; r < rows - 1; r++) {
        if ((r % 4 === 0) !== major) continue;
        gfx.moveTo(0, r * SPACING);
        for (let c = 1; c < cols; c++) {
          const i = r * cols + c;
          gfx.lineTo(c * SPACING + dx[i], r * SPACING + dy[i]);
        }
      }
      for (let c = 1; c < cols - 1; c++) {
        if ((c % 4 === 0) !== major) continue;
        gfx.moveTo(c * SPACING, 0);
        for (let r = 1; r < rows; r++) {
          const i = r * cols + c;
          gfx.lineTo(c * SPACING + dx[i], r * SPACING + dy[i]);
        }
      }
      gfx.stroke({ width: major ? 1.5 : 1, color: COLORS.arena, alpha: major ? 0.55 : 0.28 });
    }
    this.drawWalls(time);
  }

  /** The border, with the space behind any closed-in walls blacked out. */
  private drawWalls(time: number): void {
    const { gfx } = this;
    const { left, top, right, bottom } = FIELD;
    const w = ARENA.width;
    const h = ARENA.height;
    if (FIELD.closed) {
      for (const [x, y, rw, rh] of [
        [0, 0, left, h],
        [right, 0, w - right, h],
        [left, 0, right - left, top],
        [left, bottom, right - left, h - bottom],
      ]) {
        if (rw > 0 && rh > 0) gfx.rect(x, y, rw, rh);
      }
      gfx.fill({ color: COLORS.background, alpha: 0.85 });
      gfx.rect(0, 0, w, h).stroke({ width: 1, color: COLORS.arenaEdge, alpha: 0.3 });
    }
    const to = FIELD.closingTo;
    if (to) {
      gfx
        .rect(to.left, to.top, w - to.left - to.right, h - to.top - to.bottom)
        .stroke({ width: 3, color: COLORS.wall, alpha: 0.5 + 0.4 * Math.sin(time * 14) });
    }
    gfx.rect(left, top, right - left, bottom - top).stroke({
      width: FIELD.closed ? 5 : 3,
      color: FIELD.closed ? COLORS.wall : COLORS.arenaEdge,
    });
  }
}
