import { Container, Graphics } from 'pixi.js';
import { ARENA, WELL } from './config';
import { nextId } from './ids';
import { circlesHit, dist2, rand, type Vec } from './math';

/** Radius of a well's falling ring at its widest. */
const RING = 200;

/** Something a well can swing around by changing its velocity. */
interface Flying extends Vec {
  vx: number;
  vy: number;
}

/**
 * A gravity well: it pulls on the ship, enemies and shards, and bends shots.
 * Whatever reaches its core is swallowed. It fades in harmlessly first.
 */
export class GravityWell {
  readonly gfx = new Container();
  private readonly core = new Graphics();
  private readonly swirl = new Graphics();
  /** A ring that keeps falling inward, to show the pull. */
  private readonly ring = new Graphics();
  private ringTime = 0;
  private warm = WELL.warnTime;
  private left = WELL.life;
  private fade = 1;

  constructor(
    public readonly x: number,
    public readonly y: number,
    /** Given only for a copy of the host's well. */
    readonly id = nextId(),
  ) {
    const r = WELL.coreRadius;
    const color = WELL.color;
    this.core
      .circle(0, 0, r)
      .fill(0x000000)
      .stroke({ width: 4, color })
      .circle(0, 0, r * 0.35)
      .fill(0xffffff);
    // Three trailing arms that wind in toward the core.
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const a = (arm / 3) * Math.PI * 2 + t * 2.2;
        const d = r * (3 - 1.9 * t);
        if (i === 0) this.swirl.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        else this.swirl.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
    }
    this.swirl.stroke({ width: 2.5, color, alpha: 0.8, cap: 'round', join: 'round' });
    this.ring.circle(0, 0, RING).stroke({ width: 3, color });
    this.gfx.addChild(this.ring, this.swirl, this.core);
    this.gfx.position.set(x, y);
    this.gfx.alpha = 0;
  }

  /** True while it pulls and its core is dangerous. */
  get active(): boolean {
    return this.warm <= 0 && this.left > 0;
  }

  /** True until it starts to fade out. */
  get open(): boolean {
    return this.left > 0;
  }

  /** Start fading out. */
  close(): void {
    this.left = 0;
  }

  /** Returns false once it has faded away. */
  update(dt: number, time: number): boolean {
    if (this.left <= 0) {
      this.fade -= dt / 0.5;
      this.gfx.alpha = Math.max(0, this.fade);
      this.core.scale.set(Math.max(0, this.fade));
      this.swirl.scale.set(Math.max(0, this.fade));
      return this.fade > 0;
    }
    if (this.warm > 0) {
      this.warm -= dt;
      const t = 1 - Math.max(0, this.warm) / WELL.warnTime;
      this.gfx.alpha = 0.25 + 0.5 * t * (0.5 + 0.5 * Math.sin(time * 24));
      this.core.scale.set(0.3 + 0.7 * t);
      this.swirl.scale.set(2 - t);
    } else {
      this.left -= dt;
      this.gfx.alpha = 1;
      this.core.scale.set(1 + 0.05 * Math.sin(time * 7));
      this.swirl.scale.set(1);
    }
    this.swirl.rotation += dt * 3;
    this.ringTime = (this.ringTime + dt / 1.6) % 1;
    this.ring.scale.set(0.95 * (1 - this.ringTime) ** 1.5 + 0.1);
    this.ring.alpha = 0.6 * Math.sin(this.ringTime * Math.PI);
    return true;
  }

  /** Is a circle touching the core? */
  swallows(p: Vec, radius: number): boolean {
    return this.active && circlesHit(p, radius, this, WELL.coreRadius);
  }

  /** The pull at a spot, up to `strength` at the core and nothing at the edge. */
  pull(p: Vec, strength: number): Vec {
    const dx = this.x - p.x;
    const dy = this.y - p.y;
    const d = Math.hypot(dx, dy);
    if (!this.active || d >= WELL.reach || d < 1) return { x: 0, y: 0 };
    const f = (strength * (1 - d / WELL.reach)) / d;
    return { x: dx * f, y: dy * f };
  }

  /** Turn a shot toward the well without changing how fast it flies. */
  bend(b: Flying, strength: number, dt: number): boolean {
    const g = this.pull(b, strength);
    if (!g.x && !g.y) return false;
    const speed = Math.hypot(b.vx, b.vy);
    b.vx += g.x * dt;
    b.vy += g.y * dt;
    const k = speed / (Math.hypot(b.vx, b.vy) || 1);
    b.vx *= k;
    b.vy *= k;
    return true;
  }
}

/** A spot for a well: away from the edges, and from the ships and wells in `others`. */
export function wellSpot(others: readonly Vec[]): Vec {
  const { edgeX, edgeY } = WELL;
  let best: Vec = { x: ARENA.width / 2, y: ARENA.height / 2 };
  let bestGap = -1;
  for (let i = 0; i < 16; i++) {
    const p = { x: rand(edgeX, ARENA.width - edgeX), y: rand(edgeY, ARENA.height - edgeY) };
    const gap = Math.min(...others.map((o) => Math.sqrt(dist2(p, o))));
    if (gap >= WELL.clearance) return p;
    if (gap > bestGap) [best, bestGap] = [p, gap];
  }
  return best;
}
