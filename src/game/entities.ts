import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { ARENA, BULLET, COLORS, DASH, PLAYER, SHOT, UPGRADE } from './config';
import { FIELD } from './field';
import { nextId } from './ids';
import type { Vec } from './math';

const SHAPE_STROKE = 3;

const shipShapes = new Map<number, GraphicsContext>();

/** A ship's outline, shared by the ship, its wingmen and the echoes a dash leaves. */
function shipShape(color: number): GraphicsContext {
  let shape = shipShapes.get(color);
  if (!shape) shipShapes.set(color, (shape = drawShip(color)));
  return shape;
}

function drawShip(color: number): GraphicsContext {
  return new GraphicsContext()
    .poly(
      [
        PLAYER.radius * 1.4,
        0,
        -PLAYER.radius,
        PLAYER.radius * 0.8,
        -PLAYER.radius * 0.55,
        0,
        -PLAYER.radius,
        -PLAYER.radius * 0.8,
      ],
      true,
    )
    .fill({ color, alpha: 0.15 })
    .stroke({ width: SHAPE_STROKE, color, join: 'round' });
}

/** Radius of the arc around the ship that shows the dash recharging. */
const RECHARGE_RADIUS = PLAYER.radius * 1.7;

/** A ship as the other player's browser sees it. */
export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  dashing: boolean;
  firing: boolean;
  /** Blinking, because nothing can hurt it for now. */
  safe: boolean;
}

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
  /** Changed by upgrades: a multiplier on flying speed, and the dash's recharge time. */
  speed = 1;
  dashRecharge: number = DASH.cooldown;
  /** Where the ship was before the latest update, for sweeping its path. */
  readonly from: Vec = { x: 0, y: 0 };
  /** True if any of the latest update was spent dashing. */
  dashed = false;
  private dashTime = 0;
  private dashCooldown = 0;
  private dashGrace = 0;
  private dashX = 1;
  private dashY = 0;
  readonly gfx = new Container();
  private readonly ship: Graphics;
  private readonly recharge = new Graphics();
  private readonly shieldGfx = new Graphics();

  constructor(readonly color: number = COLORS.player) {
    this.ship = new Graphics(shipShape(color));
    const r = PLAYER.radius;
    this.shieldGfx
      .circle(0, 0, r * 2)
      .fill({ color: COLORS.shield, alpha: 0.08 })
      .stroke({ width: 2, color: COLORS.shield, alpha: 0.9 });
    this.shieldGfx.visible = false;
    this.gfx.addChild(this.shieldGfx, this.recharge, this.ship);
  }

  reset(): void {
    this.x = ARENA.width / 2;
    this.y = ARENA.height / 2;
    this.vx = this.vy = 0;
    this.invuln = PLAYER.invulnTime;
    this.shield = false;
    this.dashed = false;
    this.dashTime = this.dashCooldown = this.dashGrace = 0;
  }

  get dashing(): boolean {
    return this.dashTime > 0;
  }

  /** How far the dash has recharged, 0 to 1. */
  get dashCharge(): number {
    return this.dashing ? 0 : 1 - this.dashCooldown / this.dashRecharge;
  }

  /** Nothing can hurt the ship while it blinks, dashes or has just dashed. */
  get safe(): boolean {
    return this.invuln > 0 || this.dashed || this.dashGrace > 0;
  }

  /** Dash along a direction, or straight ahead if it's zero. */
  dash(x: number, y: number): boolean {
    if (this.dashCharge < 1) return false;
    const len = Math.hypot(x, y);
    this.dashX = len > 0 ? x / len : Math.cos(this.angle);
    this.dashY = len > 0 ? y / len : Math.sin(this.angle);
    this.dashTime = DASH.time;
    this.dashCooldown = this.dashRecharge;
    this.dashGrace = DASH.grace;
    return true;
  }

  update(dt: number, moveX: number, moveY: number, aim: Vec): void {
    this.from.x = this.x;
    this.from.y = this.y;
    this.invuln = Math.max(0, this.invuln - dt);
    // Dash for exactly its length whatever the frame rate, then fly normally
    // for the rest of the frame.
    const dashDt = Math.min(dt, this.dashTime);
    this.dashed = dashDt > 0;
    if (this.dashed) {
      this.dashTime -= dashDt;
      dt -= dashDt;
      this.moveBy(this.dashX * DASH.speed * dashDt, this.dashY * DASH.speed * dashDt);
      // Come out of it at full speed.
      this.vx = this.dashX * PLAYER.maxSpeed * this.speed;
      this.vy = this.dashY * PLAYER.maxSpeed * this.speed;
    }
    if (!this.dashing) {
      this.fly(dt, moveX, moveY);
      this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      this.dashGrace = Math.max(0, this.dashGrace - dt);
    }
    this.angle = Math.atan2(aim.y - this.y, aim.x - this.x);
  }

  /** Go where the friend's browser says this ship is. */
  follow(s: ShipState): void {
    this.from.x = this.x;
    this.from.y = this.y;
    this.x = s.x;
    this.y = s.y;
    this.vx = s.vx;
    this.vy = s.vy;
    this.angle = s.angle;
    this.dashed = s.dashing;
    this.invuln = s.safe ? 1 : 0;
  }

  private fly(dt: number, moveX: number, moveY: number): void {
    // Full-strength diagonals for keys; analog sticks keep their partial push.
    const len = Math.max(1, Math.hypot(moveX, moveY));
    const accel = PLAYER.accel * this.speed;
    const maxSpeed = PLAYER.maxSpeed * this.speed;
    this.vx += (moveX / len) * accel * dt;
    this.vy += (moveY / len) * accel * dt;
    const damping = Math.exp(-PLAYER.drag * dt);
    this.vx *= damping;
    this.vy *= damping;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed > maxSpeed) {
      this.vx *= maxSpeed / speed;
      this.vy *= maxSpeed / speed;
    }
    this.moveBy(this.vx * dt, this.vy * dt);
  }

  private moveBy(dx: number, dy: number): void {
    this.x = FIELD.clampX(this.x + dx, this.radius);
    this.y = FIELD.clampY(this.y + dy, this.radius);
  }

  sync(time: number): void {
    this.gfx.position.set(this.x, this.y);
    this.ship.rotation = this.angle;
    this.shieldGfx.visible = this.shield;
    this.shieldGfx.scale.set(1 + 0.06 * Math.sin(time * 6));
    this.recharge.clear();
    if (this.dashCharge < 1) {
      const start = -Math.PI / 2;
      this.recharge
        .arc(0, 0, RECHARGE_RADIUS, start, start + Math.PI * 2 * this.dashCharge)
        .stroke({ width: 2, color: COLORS.dash, alpha: 0.7 });
    }
    // Blink while invulnerable.
    this.gfx.alpha = this.invuln > 0 ? (Math.floor(time * 12) % 2 ? 0.25 : 1) : 1;
  }
}

/** A fading copy of the ship, left along a dash. */
export class Echo {
  private life = 0.3;
  readonly gfx: Graphics;

  constructor(x: number, y: number, angle: number, color: number = COLORS.player) {
    this.gfx = new Graphics(shipShape(color));
    this.gfx.position.set(x, y);
    this.gfx.rotation = angle;
  }

  /** Returns false once the echo has faded away. */
  update(dt: number): boolean {
    this.life -= dt;
    this.gfx.alpha = Math.max(0, this.life / 0.3) * 0.6;
    return this.life > 0;
  }
}

/** A small ship from the Wingman upgrade. It keeps station beside the player. */
export class Wingman {
  x: number;
  y: number;
  readonly gfx: Graphics;

  /** `side` is 1 or -1: which side of the ship it flies on. */
  constructor(
    player: Player,
    private readonly side: number,
  ) {
    this.x = player.x;
    this.y = player.y;
    this.gfx = new Graphics(shipShape(player.color));
    this.gfx.scale.set(0.6);
  }

  update(dt: number, p: Player): void {
    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);
    const back = -14;
    const out = 38 * this.side;
    const k = 1 - Math.exp(-12 * dt);
    const m = 10;
    this.x += (FIELD.clampX(p.x + cos * back - sin * out, m) - this.x) * k;
    this.y += (FIELD.clampY(p.y + sin * back + cos * out, m) - this.y) * k;
    this.gfx.position.set(this.x, this.y);
    this.gfx.rotation = p.angle;
  }
}

export class Bullet {
  life = BULLET.life;
  radius = BULLET.radius;
  /** A friend's shot. Their browser decides what it hits, so here it's only for show. */
  ghost = false;
  /** Wall bounces and extra enemies this shot has left, from upgrades. */
  bounces = 0;
  pierce = 0;
  /** Enemies already hit, so a piercing shot damages each one once. */
  readonly struck = new Set<object>();
  /** Set when the bullet hit the arena's edge this frame. */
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
    let inside = FIELD.contains(this);
    this.hitWall = !inside;
    if (!inside && this.bounces > 0) {
      this.bounces -= 1;
      this.bounce();
      inside = true;
    }
    this.gfx.position.set(this.x, this.y);
    return this.life > 0 && inside;
  }
  /** Turn back into the arena off whichever wall was crossed. */
  private bounce(): void {
    if (this.x <= FIELD.left) this.vx = Math.abs(this.vx);
    if (this.x >= FIELD.right) this.vx = -Math.abs(this.vx);
    if (this.y <= FIELD.top) this.vy = Math.abs(this.vy);
    if (this.y >= FIELD.bottom) this.vy = -Math.abs(this.vy);
    this.x = FIELD.clampX(this.x, 1);
    this.y = FIELD.clampY(this.y, 1);
    this.life = Math.max(this.life, UPGRADE.bounceLife);
    // It can hit the same enemy again on the way back.
    this.struck.clear();
    this.gfx.rotation = Math.atan2(this.vy, this.vx);
  }
}

export function drawEnemyShot(): Graphics {
  return new Graphics()
    .circle(0, 0, SHOT.radius)
    .fill({ color: SHOT.color, alpha: 0.35 })
    .stroke({ width: 2, color: SHOT.color })
    .circle(0, 0, SHOT.radius * 0.35)
    .fill(0xffffff);
}

/** A slow glowing orb fired by the boss. */
export class EnemyShot {
  readonly id = nextId();
  life = SHOT.life;
  readonly radius = SHOT.radius;
  readonly gfx = drawEnemyShot();

  constructor(
    public x: number,
    public y: number,
    public vx: number,
    public vy: number,
  ) {
    this.gfx.position.set(x, y);
  }

  update(dt: number): boolean {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    this.gfx.position.set(this.x, this.y);
    return this.life > 0 && FIELD.contains(this, this.radius);
  }
}
