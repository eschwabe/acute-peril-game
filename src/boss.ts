import { Container, Graphics } from 'pixi.js';
import { ARENA, SHOT } from './config';
import { circlesHit, clamp, pathHit, type Vec } from './math';

const CORE_COLOR = 0xff2d6f;
const SHIELD_COLOR = 0xffb02e;
const CORE_RADIUS = 42;
const SHIELD_RADIUS = 18;
const SHIELD_COUNT = 6;
const SHIELD_ORBIT = 88;

interface Shield {
  gfx: Graphics;
  hp: number;
  angle: number;
  x: number;
  y: number;
  flash: number;
}

export interface BossHit {
  hit: boolean;
  /** Set when a part was destroyed. */
  destroyed?: { x: number; y: number; color: number; score: number; core: boolean };
}

/** What the boss can ask the game to do. */
export interface BossActions {
  shoot(x: number, y: number, vx: number, vy: number): void;
  summon(x: number, y: number): void;
}

/**
 * The Hexarch: a hexagon core guarded by a ring of square shields. The core
 * can only be hurt once every shield is gone. It fires rings of orbs, and
 * gets faster and angrier once exposed. Each level's Hexarch has more health,
 * fires denser and quicker patterns, and from level 3 aims a five-shot fan.
 */
export class Boss {
  readonly gfx = new Container();
  readonly maxHp: number;
  x = ARENA.width / 2;
  y = -80;
  coreHp: number;
  private vx = 0;
  private vy = 0;
  private readonly core = new Graphics();
  private readonly shields: Shield[] = [];
  private readonly shieldHp: number;
  private ringAngle = 0;
  private ringTimer = 2.5;
  private aimTimer = 4;
  private summonTimer = 6;
  private flash = 0;
  private entering = true;
  /** Pattern speed for this level: timers run this much faster. */
  private readonly tempo: number;

  constructor(public readonly level: number) {
    this.coreHp = 40 + level * 15;
    this.shieldHp = 6 + level * 2;
    this.maxHp = this.coreHp + this.shieldHp * SHIELD_COUNT;
    this.tempo = Math.min(1.6, 1 + 0.12 * (level - 1));

    this.core
      .poly(hexagon(CORE_RADIUS), true)
      .fill({ color: CORE_COLOR, alpha: 0.15 })
      .stroke({ width: 4, color: CORE_COLOR, join: 'round' })
      .poly(hexagon(CORE_RADIUS * 0.55, Math.PI / 6), true)
      .stroke({ width: 3, color: CORE_COLOR })
      .circle(0, 0, 8)
      .fill(0xffffff);
    this.gfx.addChild(this.core);

    for (let i = 0; i < SHIELD_COUNT; i++) {
      const g = new Graphics()
        .rect(-SHIELD_RADIUS, -SHIELD_RADIUS, SHIELD_RADIUS * 2, SHIELD_RADIUS * 2)
        .fill({ color: SHIELD_COLOR, alpha: 0.15 })
        .stroke({ width: 3, color: SHIELD_COLOR })
        .moveTo(-SHIELD_RADIUS, 0)
        .lineTo(SHIELD_RADIUS, 0)
        .stroke({ width: 2, color: SHIELD_COLOR });
      const s = {
        gfx: g,
        hp: this.shieldHp,
        angle: (i / SHIELD_COUNT) * Math.PI * 2,
        x: 0,
        y: 0,
        flash: 0,
      };
      this.shields.push(s);
      this.gfx.addChild(g);
    }
  }

  /** Display name: HEXARCH, then HEXARCH MK II, MK III and so on. */
  get name(): string {
    if (this.level <= 1) return 'HEXARCH';
    const roman = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    return `HEXARCH MK ${roman[this.level] ?? this.level}`;
  }

  get hp(): number {
    return this.coreHp + this.shields.reduce((n, s) => n + Math.max(0, s.hp), 0);
  }

  get exposed(): boolean {
    return this.shields.every((s) => s.hp <= 0);
  }

  get dead(): boolean {
    return this.coreHp <= 0;
  }

  /** Points the boss's parts occupy, for player collisions and bombs. */
  parts(): { x: number; y: number; r: number }[] {
    const list = [{ x: this.x, y: this.y, r: CORE_RADIUS * 0.85 }];
    for (const s of this.shields) if (s.hp > 0) list.push({ x: s.x, y: s.y, r: SHIELD_RADIUS });
    return list;
  }

  update(dt: number, player: Vec, act: BossActions): void {
    const rage = this.exposed ? 1.6 : 1;
    const pace = rage * this.tempo;
    this.flash = Math.max(0, this.flash - dt);

    if (this.entering) {
      this.y += 90 * dt;
      if (this.y >= 180) this.entering = false;
    } else {
      // Drift toward the player, slowly.
      const a = Math.atan2(player.y - this.y, player.x - this.x);
      const speed = 45 * rage * (1 + 0.05 * (this.level - 1));
      const k = 1 - Math.exp(-0.8 * dt);
      this.vx += (Math.cos(a) * speed - this.vx) * k;
      this.vy += (Math.sin(a) * speed - this.vy) * k;
      this.x = clamp(this.x + this.vx * dt, 120, ARENA.width - 120);
      this.y = clamp(this.y + this.vy * dt, 120, ARENA.height - 120);

      this.ringTimer -= dt;
      if (this.ringTimer <= 0) {
        this.ringTimer = 2.6 / pace;
        const n = Math.min(22, 14 + 2 * (this.level - 1)) + (this.exposed ? 6 : 0);
        for (let i = 0; i < n; i++) {
          const ang = this.ringAngle + (i / n) * Math.PI * 2;
          act.shoot(this.x, this.y, Math.cos(ang) * SHOT.speed, Math.sin(ang) * SHOT.speed);
        }
        this.ringAngle += 0.2;
      }

      this.aimTimer -= dt;
      if (this.aimTimer <= 0) {
        this.aimTimer = 3.5 / pace;
        const fan = this.level >= 3 ? 2 : 1;
        for (let i = -fan; i <= fan; i++) {
          const ang = a + i * 0.15;
          const s = SHOT.speed * 1.5;
          act.shoot(this.x, this.y, Math.cos(ang) * s, Math.sin(ang) * s);
        }
      }

      this.summonTimer -= dt;
      if (this.summonTimer <= 0) {
        this.summonTimer = 7 / pace;
        act.summon(this.x - 100, this.y);
        act.summon(this.x + 100, this.y);
      }
    }

    const spin = 0.9 * pace;
    for (const s of this.shields) {
      s.angle += spin * dt;
      s.x = this.x + Math.cos(s.angle) * SHIELD_ORBIT;
      s.y = this.y + Math.sin(s.angle) * SHIELD_ORBIT;
      s.gfx.position.set(s.x - this.x, s.y - this.y);
      s.gfx.rotation = s.angle;
      s.flash = Math.max(0, s.flash - dt);
      s.gfx.scale.set(s.flash > 0 ? 1.2 : 1);
    }
    this.core.rotation -= dt * 0.7 * rage;
    this.core.scale.set(this.flash > 0 ? 1.08 : 1);
    this.core.alpha = this.exposed ? 1 : 0.55;
    this.gfx.position.set(this.x, this.y);
  }

  /** Test a bullet against the boss. Shields block shots aimed at the core. */
  hitTest(p: Vec, radius: number, damage = 1): BossHit {
    for (const s of this.shields) {
      if (s.hp > 0 && circlesHit(p, radius, s, SHIELD_RADIUS)) return this.hitShield(s, damage);
    }
    if (circlesHit(p, radius, this, CORE_RADIUS)) return this.hitCore(damage);
    return { hit: false };
  }

  /**
   * Damage everything along the ship's path. Parts in `already` are skipped,
   * and parts hit are added to it, so one dash hits each part once.
   */
  ram(from: Vec, to: Vec, radius: number, damage: number, already: Set<object>): BossHit[] {
    const results: BossHit[] = [];
    for (const s of this.shields) {
      if (s.hp <= 0 || already.has(s) || !pathHit(from, to, radius, s, SHIELD_RADIUS)) continue;
      already.add(s);
      results.push(this.hitShield(s, damage));
    }
    if (!already.has(this) && pathHit(from, to, radius, this, CORE_RADIUS)) {
      already.add(this);
      results.push(this.hitCore(damage));
    }
    return results;
  }

  private hitShield(s: Shield, damage: number): BossHit {
    s.hp -= damage;
    s.flash = 0.06;
    if (s.hp > 0) return { hit: true };
    s.gfx.visible = false;
    return {
      hit: true,
      destroyed: { x: s.x, y: s.y, color: SHIELD_COLOR, score: 250, core: false },
    };
  }

  private hitCore(damage: number): BossHit {
    if (!this.exposed || this.entering) return { hit: true }; // absorbed
    this.coreHp -= damage;
    this.flash = 0.06;
    if (this.coreHp > 0) return { hit: true };
    return {
      hit: true,
      destroyed: { x: this.x, y: this.y, color: CORE_COLOR, score: 5000 * this.level, core: true },
    };
  }

  /** Bomb damage: hits every shield, then the core. */
  bomb(damage: number): BossHit[] {
    const results: BossHit[] = [];
    for (const s of this.shields) {
      if (s.hp > 0) results.push(this.hitTest(s, 1, damage));
    }
    if (this.exposed) results.push(this.hitTest(this, 1, damage));
    return results;
  }
}

function hexagon(r: number, rotation = 0): number[] {
  const pts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = rotation + (i / 6) * Math.PI * 2;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}
