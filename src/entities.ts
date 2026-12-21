import { Graphics } from 'pixi.js';
import { ARENA, BULLET, COLORS, ENEMY, PLAYER } from './config';
import { clamp, rand, type Vec } from './math';

const SHAPE_STROKE = 3;

/** The player's ship: an acute triangle pointing toward the cursor. */
export class Player {
  x = ARENA.width / 2;
  y = ARENA.height / 2;
  vx = 0;
  vy = 0;
  angle = 0;
  radius = PLAYER.radius;
  invuln = 0;
  readonly gfx = new Graphics();

  constructor() {
    const r = PLAYER.radius;
    this.gfx
      .poly([r * 1.4, 0, -r, r * 0.8, -r * 0.55, 0, -r, -r * 0.8], true)
      .fill({ color: COLORS.player, alpha: 0.15 })
      .stroke({ width: SHAPE_STROKE, color: COLORS.player, join: 'round' });
  }

  reset(): void {
    this.x = ARENA.width / 2;
    this.y = ARENA.height / 2;
    this.vx = this.vy = 0;
    this.invuln = PLAYER.invulnTime;
  }

  update(dt: number, moveX: number, moveY: number, aim: Vec): void {
    const len = Math.hypot(moveX, moveY) || 1;
    this.vx += (moveX / len) * PLAYER.accel * dt;
    this.vy += (moveY / len) * PLAYER.accel * dt;
    const damping = Math.exp(-PLAYER.drag * dt);
    this.vx *= damping;
    this.vy *= damping;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > PLAYER.maxSpeed) {
      this.vx *= PLAYER.maxSpeed / speed;
      this.vy *= PLAYER.maxSpeed / speed;
    }
    this.x = clamp(this.x + this.vx * dt, this.radius, ARENA.width - this.radius);
    this.y = clamp(this.y + this.vy * dt, this.radius, ARENA.height - this.radius);
    this.angle = Math.atan2(aim.y - this.y, aim.x - this.x);
    this.invuln = Math.max(0, this.invuln - dt);
  }

  sync(time: number): void {
    this.gfx.position.set(this.x, this.y);
    this.gfx.rotation = this.angle;
    // Blink while invulnerable.
    this.gfx.alpha = this.invuln > 0 ? (Math.floor(time * 12) % 2 ? 0.25 : 1) : 1;
  }
}

export class Bullet {
  life = BULLET.life;
  radius = BULLET.radius;
  /** Set when the bullet left the arena this frame. */
  hitWall = false;
  readonly gfx = new Graphics();

  constructor(
    public x: number,
    public y: number,
    public vx: number,
    public vy: number,
  ) {
    this.gfx.moveTo(-8, 0).lineTo(8, 0).stroke({ width: 3, color: COLORS.bullet, cap: 'round' });
    this.gfx.rotation = Math.atan2(vy, vx);
  }

  /** Returns false once the bullet should be removed. */
  update(dt: number): boolean {
    this.hitWall = false;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    this.gfx.position.set(this.x, this.y);
    const inside = this.x > 0 && this.x < ARENA.width && this.y > 0 && this.y < ARENA.height;
    this.hitWall = !inside;
    return this.life > 0 && inside;
  }
}

export type EnemyKind = 'drifter' | 'seeker';

export class Enemy {
  vx = 0;
  vy = 0;
  spin = 0;
  spawnTimer = ENEMY.spawnTime;
  readonly radius: number;
  readonly score: number;
  readonly color: number;
  readonly gfx = new Graphics();

  constructor(
    public readonly kind: EnemyKind,
    public x: number,
    public y: number,
  ) {
    const spec = ENEMY[kind];
    this.radius = spec.radius;
    this.score = spec.score;
    this.color = kind === 'drifter' ? COLORS.drifter : COLORS.seeker;
    const r = this.radius;
    if (kind === 'drifter') {
      // Square that wanders and bounces off walls.
      const a = rand(0, Math.PI * 2);
      this.vx = Math.cos(a) * spec.speed;
      this.vy = Math.sin(a) * spec.speed;
      this.spin = rand(-2, 2);
      this.gfx
        .rect(-r, -r, r * 2, r * 2)
        .fill({ color: COLORS.drifter, alpha: 0.12 })
        .stroke({ width: SHAPE_STROKE, color: COLORS.drifter })
        .rect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9)
        .stroke({ width: 2, color: COLORS.drifter });
    } else {
      // Diamond that homes in on the player.
      this.gfx
        .poly([0, -r * 1.3, r, 0, 0, r * 1.3, -r, 0], true)
        .fill({ color: COLORS.seeker, alpha: 0.12 })
        .stroke({ width: SHAPE_STROKE, color: COLORS.seeker, join: 'round' });
    }
    this.gfx.position.set(x, y);
  }

  /** Enemies are harmless and can't be hit while fading in. */
  get active(): boolean {
    return this.spawnTimer <= 0;
  }

  update(dt: number, target: Vec, time: number): void {
    const spawning = this.spawnTimer > 0;
    this.spawnTimer -= dt;
    if (spawning) {
      const t = 1 - Math.max(0, this.spawnTimer) / ENEMY.spawnTime;
      this.gfx.alpha = 0.2 + 0.6 * t * (0.5 + 0.5 * Math.sin(time * 30));
      this.gfx.scale.set(1.8 - 0.8 * t);
      return;
    }
    this.gfx.alpha = 1;
    this.gfx.scale.set(1);

    if (this.kind === 'drifter') {
      this.gfx.rotation += this.spin * dt;
    } else {
      const speed = ENEMY.seeker.speed;
      const a = Math.atan2(target.y - this.y, target.x - this.x);
      // Steer smoothly toward the player.
      const steer = 1 - Math.exp(-3 * dt);
      this.vx += (Math.cos(a) * speed - this.vx) * steer;
      this.vy += (Math.sin(a) * speed - this.vy) * steer;
      this.gfx.scale.set(1 + 0.08 * Math.sin(time * 8), 1 - 0.08 * Math.sin(time * 8));
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const r = this.radius;
    if (this.x < r || this.x > ARENA.width - r) {
      this.vx = -this.vx;
      this.x = clamp(this.x, r, ARENA.width - r);
    }
    if (this.y < r || this.y > ARENA.height - r) {
      this.vy = -this.vy;
      this.y = clamp(this.y, r, ARENA.height - r);
    }
    this.gfx.position.set(this.x, this.y);
  }
}
