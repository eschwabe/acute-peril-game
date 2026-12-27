import { Graphics, GraphicsContext } from 'pixi.js';
import { COLORS, SHARD } from './config';
import { FIELD } from './field';
import { nextId } from './ids';
import { dist2, rand, type Vec } from './math';

/** Every shard draws the same sliver, so they share one shape. */
const SHAPE = new GraphicsContext()
  .poly([9, 0, -6, 4.5, -6, -4.5], true)
  .fill({ color: COLORS.shard, alpha: 0.3 })
  .stroke({ width: 2, color: COLORS.shard, join: 'round' });

export const drawShard = (): Graphics => new Graphics(SHAPE);

/** A sliver left by a destroyed enemy. Collecting it raises the multiplier. */
export class Shard {
  readonly id = nextId();
  life = SHARD.life;
  readonly radius = SHARD.radius;
  readonly gfx = drawShard();
  private vx: number;
  private vy: number;
  private readonly spin = rand(2, 5) * (Math.random() < 0.5 ? -1 : 1);
  /** Seconds spent flying to the ship; 0 until it comes within reach. */
  private pull = 0;

  constructor(
    public x: number,
    public y: number,
  ) {
    const a = rand(0, Math.PI * 2);
    const speed = rand(60, 200);
    this.vx = Math.cos(a) * speed;
    this.vy = Math.sin(a) * speed;
    this.gfx.rotation = a;
    this.gfx.position.set(x, y);
  }

  /** Shards within `reach` fly to the player. Returns false once faded away. */
  update(dt: number, time: number, player: Vec, reach: number): boolean {
    const d2 = dist2(this, player);
    if (this.pull > 0 || d2 < reach ** 2) {
      // Once caught it speeds up until it reaches the ship, and can't expire.
      this.pull += dt;
      const d = Math.sqrt(d2);
      const step = Math.min(d, (260 + 1400 * this.pull) * dt);
      if (d > 0) {
        this.x += ((player.x - this.x) / d) * step;
        this.y += ((player.y - this.y) / d) * step;
      }
      this.gfx.alpha = 1;
    } else {
      this.life -= dt;
      const drag = Math.exp(-3 * dt);
      this.vx *= drag;
      this.vy *= drag;
      const m = this.radius;
      this.x = FIELD.clampX(this.x + this.vx * dt, m);
      this.y = FIELD.clampY(this.y + this.vy * dt, m);
      // Blink before vanishing.
      this.gfx.alpha = this.life < 1.5 && Math.floor(time * 10) % 2 ? 0.25 : 1;
    }
    this.gfx.rotation += this.spin * dt;
    this.gfx.position.set(this.x, this.y);
    return this.life > 0;
  }
}

/** The score multiplier: rises a step at a time as shards are collected. */
export class Multiplier {
  value = 1;
  /** Shards collected toward the next step. */
  shards = 0;

  /** Shards needed to get from the current step to the next. */
  private get cost(): number {
    return SHARD.firstStep + SHARD.stepGrowth * (this.value - 1);
  }

  /** How far along the current step is, 0 to 1 (always 1 at the maximum). */
  get progress(): number {
    return this.value >= SHARD.maxMultiplier ? 1 : this.shards / this.cost;
  }

  /** Add one shard. Returns true if the multiplier went up. */
  add(): boolean {
    if (this.value >= SHARD.maxMultiplier) return false;
    this.shards += 1;
    if (this.shards < this.cost) return false;
    this.shards = 0;
    this.value += 1;
    return true;
  }

  reset(): void {
    this.value = 1;
    this.shards = 0;
  }
}
