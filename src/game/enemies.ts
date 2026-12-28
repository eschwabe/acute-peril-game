import { Graphics } from 'pixi.js';
import { ENEMY } from './config';
import { FIELD } from './field';
import { nextId } from './ids';
import { chase, rand, type Vec } from './math';
import { polygon } from './shapes';

export type EnemyKind =
  'drifter' | 'seeker' | 'dodger' | 'lancer' | 'splitter' | 'mite' | 'orbiter';

interface EnemySpec {
  radius: number;
  speed: number;
  score: number;
  /** Shards dropped when destroyed. */
  shards: number;
  hp: number;
  /** What it takes from a wave's budget. Tougher enemies cost more. */
  cost: number;
  color: number;
}

export const ENEMIES: Record<EnemyKind, EnemySpec> = {
  drifter: { radius: 16, speed: 110, score: 50, shards: 1, hp: 1, cost: 1, color: 0xff3fd2 },
  seeker: { radius: 15, speed: 170, score: 100, shards: 1, hp: 1, cost: 1.5, color: 0x3fe8ff },
  dodger: { radius: 16, speed: 150, score: 150, shards: 2, hp: 1, cost: 2, color: 0x5dff6a },
  lancer: { radius: 14, speed: 680, score: 200, shards: 2, hp: 2, cost: 2.5, color: 0xff4d4d },
  splitter: { radius: 22, speed: 80, score: 200, shards: 2, hp: 3, cost: 3, color: 0xff9a2e },
  mite: { radius: 8, speed: 230, score: 25, shards: 0, hp: 1, cost: 0.5, color: 0xffd23d },
  orbiter: { radius: 15, speed: 1.3, score: 150, shards: 2, hp: 1, cost: 2, color: 0xa66bff },
};

export const ENEMY_KINDS = Object.keys(ENEMIES) as EnemyKind[];

/** What an enemy can see and do each frame. */
export interface EnemyContext {
  /** The ships to go after; at least one. */
  players: readonly Vec[];
  bullets: readonly { x: number; y: number; vx: number; vy: number }[];
  time: number;
}

const STROKE = 3;

export function drawEnemy(kind: EnemyKind): Graphics {
  const g = new Graphics();
  const { radius: r, color } = ENEMIES[kind];
  const fill = { color, alpha: 0.12 };
  const line = { width: STROKE, color, join: 'round' as const };
  switch (kind) {
    case 'drifter':
      g.rect(-r, -r, r * 2, r * 2)
        .fill(fill)
        .stroke(line);
      g.rect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9).stroke({ width: 2, color });
      break;
    case 'seeker':
      g.poly([0, -r * 1.3, r, 0, 0, r * 1.3, -r, 0], true)
        .fill(fill)
        .stroke(line);
      break;
    case 'dodger':
      g.poly(polygon(6, r), true).fill(fill).stroke(line);
      g.poly(polygon(6, r * 0.45, Math.PI / 6), true).stroke({ width: 2, color });
      break;
    case 'lancer':
      // Long thin spike, pointing along +x.
      g.poly([r * 1.8, 0, -r * 0.6, r * 0.7, -r * 1.1, 0, -r * 0.6, -r * 0.7], true)
        .fill(fill)
        .stroke(line);
      break;
    case 'splitter':
      g.poly(polygon(5, r, -Math.PI / 2), true)
        .fill(fill)
        .stroke(line);
      g.poly(polygon(5, r * 0.5, Math.PI / 2), true).stroke({ width: 2, color });
      break;
    case 'mite':
      g.circle(0, 0, r).fill({ color, alpha: 0.3 }).stroke({ width: 2, color });
      break;
    case 'orbiter':
      g.circle(0, 0, r).fill(fill).stroke(line);
      g.circle(0, 0, r * 0.4).stroke({ width: 2, color });
      g.moveTo(-r * 1.5, 0)
        .lineTo(r * 1.5, 0)
        .stroke({ width: 2, color });
      break;
  }
  return g;
}

export class Enemy {
  readonly id = nextId();
  vx = 0;
  vy = 0;
  hp: number;
  spawnTimer: number;
  /** Set for enemies a wave planned, so their kills fill the level meter. */
  tally = false;
  readonly radius: number;
  readonly score: number;
  readonly shards: number;
  readonly color: number;
  readonly gfx: Graphics;
  private hitFlash = 0;
  // Per-kind state.
  private phase = 0;
  private timer = 0;
  private target: Vec | null = null;
  private orbitRadius = 0;
  private orbitAngle = 0;
  private readonly spin = rand(-2, 2);
  private readonly spec: EnemySpec;

  constructor(
    public readonly kind: EnemyKind,
    public x: number,
    public y: number,
    spawnTime = ENEMY.spawnTime,
    /** Multiplies the kind's base speed; later levels field faster enemies. */
    private readonly speedScale = 1,
  ) {
    this.spec = ENEMIES[kind];
    this.radius = this.spec.radius;
    this.score = this.spec.score;
    this.shards = this.spec.shards;
    this.color = this.spec.color;
    this.hp = this.spec.hp;
    this.spawnTimer = spawnTime;
    this.gfx = drawEnemy(kind);
    this.gfx.position.set(x, y);

    if (kind === 'drifter') {
      const a = rand(0, Math.PI * 2);
      this.vx = Math.cos(a) * this.spec.speed * speedScale;
      this.vy = Math.sin(a) * this.spec.speed * speedScale;
    } else if (kind === 'mite') {
      // Mites burst outward from the splitter before homing in.
      const a = rand(0, Math.PI * 2);
      this.vx = Math.cos(a) * 320;
      this.vy = Math.sin(a) * 320;
    } else if (kind === 'lancer') {
      this.timer = rand(0.6, 1.2);
    }
  }

  /** Enemies are harmless and can't be hit while fading in. */
  get active(): boolean {
    return this.spawnTimer <= 0;
  }

  /** Apply one hit. Returns true if the enemy died. */
  damage(amount = 1): boolean {
    this.hp -= amount;
    this.hitFlash = 0.08;
    return this.hp <= 0;
  }

  /** Start circling a target from here: on the first frame, or on turning to another ship. */
  private initOrbit(target: Vec): void {
    this.orbitRadius = Math.max(120, Math.hypot(this.x - target.x, this.y - target.y));
    this.orbitAngle = Math.atan2(this.y - target.y, this.x - target.x);
    this.phase = Math.random() < 0.5 ? -1 : 1;
  }

  update(dt: number, ctx: EnemyContext): void {
    const spawning = this.spawnTimer > 0;
    this.spawnTimer -= dt;
    if (spawning) {
      const t = 1 - Math.max(0, this.spawnTimer) / ENEMY.spawnTime;
      this.gfx.alpha = 0.2 + 0.6 * t * (0.5 + 0.5 * Math.sin(ctx.time * 30));
      this.gfx.scale.set(1.8 - 0.8 * t);
      return;
    }
    this.gfx.alpha = 1;
    this.gfx.scale.set(1);
    if (this.hitFlash > 0) {
      this.hitFlash -= dt;
      this.gfx.scale.set(1.25);
    }

    const target = chase(this, ctx.players, this.target);
    const switched = target !== this.target;
    this.target = target;
    const toPlayer = Math.atan2(target.y - this.y, target.x - this.x);
    const speed = this.spec.speed * this.speedScale;
    let bounce = true;

    switch (this.kind) {
      case 'drifter':
        this.gfx.rotation += this.spin * dt;
        break;

      case 'seeker':
        this.steer(toPlayer, speed, 3, dt);
        this.gfx.scale.set(1 + 0.08 * Math.sin(ctx.time * 8), 1 - 0.08 * Math.sin(ctx.time * 8));
        break;

      case 'dodger': {
        this.steer(toPlayer, speed, 3, dt);
        // Sidestep any bullet that is heading for us.
        for (const b of ctx.bullets) {
          const dx = this.x - b.x;
          const dy = this.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > 150 * 150) continue;
          const bs = Math.hypot(b.vx, b.vy) || 1;
          if ((dx * b.vx + dy * b.vy) / bs < 0) continue; // already past us
          const cross = (dx * b.vy - dy * b.vx) / bs;
          const side = cross >= 0 ? 1 : -1;
          this.vx += (-b.vy / bs) * side * 1400 * dt;
          this.vy += (b.vx / bs) * side * 1400 * dt;
          break;
        }
        const s = Math.hypot(this.vx, this.vy);
        if (s > speed * 1.8) {
          this.vx *= (speed * 1.8) / s;
          this.vy *= (speed * 1.8) / s;
        }
        this.gfx.rotation += dt * 1.5;
        break;
      }

      case 'lancer':
        // Aim (flashing), dash in a straight line, then rest.
        this.timer -= dt;
        if (this.phase === 0) {
          this.vx *= Math.exp(-6 * dt);
          this.vy *= Math.exp(-6 * dt);
          this.gfx.rotation = toPlayer;
          this.gfx.alpha = this.timer < 0.4 ? (Math.floor(ctx.time * 20) % 2 ? 0.4 : 1) : 1;
          if (this.timer <= 0) {
            this.phase = 1;
            this.timer = 0.7;
            this.vx = Math.cos(toPlayer) * speed;
            this.vy = Math.sin(toPlayer) * speed;
          }
        } else {
          if (this.timer <= 0) {
            this.phase = 0;
            this.timer = rand(0.8, 1.3);
          }
        }
        break;

      case 'splitter':
        this.steer(toPlayer, speed, 1, dt);
        this.gfx.rotation += dt * 0.6;
        break;

      case 'mite':
        this.steer(toPlayer + Math.sin(ctx.time * 6 + this.spin * 3) * 0.6, speed, 2.5, dt);
        break;

      case 'orbiter': {
        if (switched || this.orbitRadius === 0) this.initOrbit(target);
        // Circle the player while the ring slowly tightens.
        this.orbitRadius = Math.max(0, this.orbitRadius - 28 * dt);
        this.orbitAngle += this.phase * speed * dt * (180 / Math.max(120, this.orbitRadius));
        const gx = target.x + Math.cos(this.orbitAngle) * this.orbitRadius;
        const gy = target.y + Math.sin(this.orbitAngle) * this.orbitRadius;
        const k = 1 - Math.exp(-4 * dt);
        this.vx = ((gx - this.x) * k) / dt;
        this.vy = ((gy - this.y) * k) / dt;
        this.gfx.rotation += dt * 5 * this.phase;
        bounce = false;
        break;
      }
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const r = this.radius;
    if (this.x < FIELD.left + r || this.x > FIELD.right - r) {
      if (bounce) this.vx = Math.abs(this.vx) * (this.x < FIELD.left + r ? 1 : -1);
      this.x = FIELD.clampX(this.x, r);
    }
    if (this.y < FIELD.top + r || this.y > FIELD.bottom - r) {
      if (bounce) this.vy = Math.abs(this.vy) * (this.y < FIELD.top + r ? 1 : -1);
      this.y = FIELD.clampY(this.y, r);
    }
    this.gfx.position.set(this.x, this.y);
  }

  private steer(angle: number, speed: number, rate: number, dt: number): void {
    const k = 1 - Math.exp(-rate * dt);
    this.vx += (Math.cos(angle) * speed - this.vx) * k;
    this.vy += (Math.sin(angle) * speed - this.vy) * k;
  }
}
