import { Graphics } from 'pixi.js';
import { SHOT } from '../config';
import { FIELD } from '../field';
import type { Vec } from '../math';
import { CoreBoss, outline, polygon, type BossActions, type Part, type PartShape } from './boss';

const CORE_COLOR = 0xff2d6f;
const SHIELD_COLOR = 0xffb02e;
const CORE_RADIUS = 42;
const SHIELD_RADIUS = 18;
const SHIELD_COUNT = 6;
const SHIELD_ORBIT = 88;

const SHIELD: PartShape = {
  r: SHIELD_RADIUS,
  contact: SHIELD_RADIUS,
  color: SHIELD_COLOR,
  draw() {
    const r = SHIELD_RADIUS;
    return outline(new Graphics(), [-r, -r, r, -r, r, r, -r, r], SHIELD_COLOR, 3)
      .moveTo(-r, 0)
      .lineTo(r, 0)
      .stroke({ width: 2, color: SHIELD_COLOR });
  },
};
const CORE: PartShape = {
  r: CORE_RADIUS,
  contact: CORE_RADIUS * 0.85,
  color: CORE_COLOR,
  draw: () =>
    outline(new Graphics(), polygon(6, CORE_RADIUS), CORE_COLOR)
      .poly(polygon(6, CORE_RADIUS * 0.55, Math.PI / 6), true)
      .stroke({ width: 3, color: CORE_COLOR })
      .circle(0, 0, 8)
      .fill(0xffffff),
};
export const HEXARCH_SHAPES = [SHIELD, CORE];

/**
 * Level 1. A hexagon core guarded by a ring of square shields. It fires rings
 * of orbs, and gets faster and angrier once exposed. In Overdrive it has more
 * health and fires denser and quicker patterns.
 */
export class Hexarch extends CoreBoss {
  protected readonly core: Part;
  private readonly shields: { part: Part; angle: number }[] = [];
  private vx = 0;
  private vy = 0;
  private ringAngle = 0;
  private ringTimer = 2.5;
  private aimTimer = 4;
  private summonTimer = 6;

  constructor(level: number, name: string, toughness?: number) {
    super(level, name, toughness);
    for (let i = 0; i < SHIELD_COUNT; i++) {
      const part = this.addPart(SHIELD, this.tough(6 + level * 2), 250);
      this.shields.push({ part, angle: (i / SHIELD_COUNT) * Math.PI * 2 });
    }
    this.core = this.addPart(CORE, this.tough(40 + level * 15), 5000 * level);
    this.maxHp = this.hp;
  }

  protected override get tempo(): number {
    return Math.min(1.6, 1 + 0.12 * (this.level - 1));
  }

  private get rage(): number {
    return this.exposed ? 1.6 : 1;
  }

  protected act(dt: number, player: Vec, act: BossActions): void {
    const pace = this.rage * this.tempo;
    // Drift toward the player, slowly.
    const a = Math.atan2(player.y - this.y, player.x - this.x);
    const speed = 45 * this.rage * (1 + 0.05 * (this.level - 1));
    const k = 1 - Math.exp(-0.8 * dt);
    this.vx += (Math.cos(a) * speed - this.vx) * k;
    this.vy += (Math.sin(a) * speed - this.vy) * k;
    this.x = FIELD.clampX(this.x + this.vx * dt, 120);
    this.y = FIELD.clampY(this.y + this.vy * dt, 120);

    this.ringTimer -= dt;
    if (this.ringTimer <= 0) {
      this.ringTimer = 2.6 / pace;
      const n = Math.min(22, 14 + 2 * (this.level - 1)) + (this.exposed ? 6 : 0);
      this.ring(act, this, n, this.ringAngle);
      this.ringAngle += 0.2;
    }

    this.aimTimer -= dt;
    if (this.aimTimer <= 0) {
      this.aimTimer = 3.5 / pace;
      this.fan(act, this, a, this.level >= 3 ? 2 : 1, SHOT.speed * 1.5);
    }

    this.summonTimer -= dt;
    if (this.summonTimer <= 0) {
      this.summonTimer = 7 / pace;
      act.summon(this.x - 100, this.y);
      act.summon(this.x + 100, this.y);
    }
  }

  protected pose(dt: number): void {
    for (const s of this.shields) {
      s.angle += 0.9 * this.rage * this.tempo * dt;
      s.part.x = this.x + Math.cos(s.angle) * SHIELD_ORBIT;
      s.part.y = this.y + Math.sin(s.angle) * SHIELD_ORBIT;
      s.part.gfx.rotation = s.angle;
    }
    this.core.x = this.x;
    this.core.y = this.y;
    this.core.gfx.rotation -= dt * 0.7 * this.rage;
    this.core.gfx.alpha = this.exposed ? 1 : 0.55;
  }
}
