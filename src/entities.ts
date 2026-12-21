import { Container, Graphics } from 'pixi.js';
import { ARENA, BULLET, COLORS, PLAYER, SHOT } from './config';
import { clamp, type Vec } from './math';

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
  shield = false;
  readonly gfx = new Container();
  private readonly ship = new Graphics();
  private readonly shieldGfx = new Graphics();

  constructor() {
    const r = PLAYER.radius;
    this.shieldGfx
      .circle(0, 0, r * 2)
      .fill({ color: COLORS.shield, alpha: 0.08 })
      .stroke({ width: 2, color: COLORS.shield, alpha: 0.9 });
    this.shieldGfx.visible = false;
    this.gfx.addChild(this.shieldGfx, this.ship);
    this.ship
      .poly([r * 1.4, 0, -r, r * 0.8, -r * 0.55, 0, -r, -r * 0.8], true)
      .fill({ color: COLORS.player, alpha: 0.15 })
      .stroke({ width: SHAPE_STROKE, color: COLORS.player, join: 'round' });
  }

  reset(): void {
    this.x = ARENA.width / 2;
    this.y = ARENA.height / 2;
    this.vx = this.vy = 0;
    this.invuln = PLAYER.invulnTime;
    this.shield = false;
  }

  update(dt: number, moveX: number, moveY: number, aim: Vec): void {
    // Full-strength diagonals for keys; analog sticks keep their partial push.
    const len = Math.max(1, Math.hypot(moveX, moveY));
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
    this.ship.rotation = this.angle;
    this.shieldGfx.visible = this.shield;
    this.shieldGfx.scale.set(1 + 0.06 * Math.sin(time * 6));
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

/** A slow glowing orb fired by the boss. */
export class EnemyShot {
  life = SHOT.life;
  readonly radius = SHOT.radius;
  readonly gfx = new Graphics();

  constructor(
    public x: number,
    public y: number,
    public vx: number,
    public vy: number,
  ) {
    this.gfx
      .circle(0, 0, SHOT.radius)
      .fill({ color: SHOT.color, alpha: 0.35 })
      .stroke({ width: 2, color: SHOT.color })
      .circle(0, 0, SHOT.radius * 0.35)
      .fill(0xffffff);
    this.gfx.position.set(x, y);
  }

  update(dt: number): boolean {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    this.gfx.position.set(this.x, this.y);
    const m = this.radius;
    return (
      this.life > 0 &&
      this.x > -m &&
      this.x < ARENA.width + m &&
      this.y > -m &&
      this.y < ARENA.height + m
    );
  }
}
