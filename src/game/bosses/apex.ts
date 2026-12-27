import { Graphics } from 'pixi.js';
import { SHOT } from '../config';
import { FIELD, type Insets } from '../field';
import type { Vec } from '../math';
import {
  CoreBoss,
  outline,
  polygon,
  turnToward,
  type BossActions,
  type Part,
  type PartShape,
} from './boss';

const CORNER_COLOR = 0xffe14d;
const CORE_COLOR = 0xff2d6f;
const CORNER_RADIUS = 28;
const CORNER_ORBIT = 66;
const CORE_RADIUS = 32;
const CHARGE_SPEED = 1000;
const AIM_TIME = 0.95;
/** It stops turning this long before a charge, so the line can be dodged. */
const LOCK = 0.35;

const CORNER: PartShape = {
  r: CORNER_RADIUS,
  contact: CORNER_RADIUS * 0.9,
  color: CORNER_COLOR,
  draw: () =>
    outline(new Graphics(), polygon(3, CORNER_RADIUS * 1.7), CORNER_COLOR)
      .poly(polygon(3, CORNER_RADIUS * 0.7), true)
      .stroke({ width: 2, color: CORNER_COLOR }),
};
const CORE: PartShape = {
  r: CORE_RADIUS,
  contact: CORE_RADIUS * 0.8,
  color: CORE_COLOR,
  draw() {
    const r = CORE_RADIUS;
    // The player's ship, larger and in red.
    const points = [r * 1.4, 0, -r, r * 0.8, -r * 0.55, 0, -r, -r * 0.8];
    return outline(new Graphics(), points, CORE_COLOR).circle(0, 0, 6).fill(0xffffff);
  },
};
export const APEX_SHAPES = [CORNER, CORE];

/** Ways the walls close in, taken in turn. */
const SQUEEZES: Partial<Insets>[] = [
  { left: 230, right: 230 },
  { top: 130, bottom: 130 },
  { left: 150, right: 150, top: 90, bottom: 90 },
];
/** Once exposed, the walls close in for good. */
const LAST_STAND: Insets = { left: 210, right: 210, top: 110, bottom: 110 };

/**
 * Level 5. A great triangle built from triangles: the player's own shape,
 * turned enemy. It lines up and charges across the arena as the player does,
 * and closes the walls in. Losing its three corners frees a small, fast core
 * that charges twice in a row.
 */
export class Apex extends CoreBoss {
  protected readonly core: Part;
  private readonly corners: Part[] = [];
  private phase: 'hunt' | 'aim' | 'charge' | 'rest' = 'hunt';
  private timer = 2;
  private angle = Math.PI / 2;
  private charges = 0;
  private fanTimer = 1.5;
  private wallTimer = 4;
  private wallsIn = false;
  private squeeze = 0;
  private summonTimer = 8;
  private lastStand = false;

  constructor(level: number, name: string, toughness?: number) {
    super(level, name, toughness);
    const cornerHp = Math.round((this.budget * 0.5) / 3);
    for (let i = 0; i < 3; i++) this.corners.push(this.addPart(CORNER, cornerHp, 750));
    this.core = this.addPart(CORE, this.budget - cornerHp * 3, 5000 * level);
    this.maxHp = this.hp;
  }

  /** Distance to keep from the walls. */
  private get margin(): number {
    return this.exposed ? CORE_RADIUS + 8 : CORNER_ORBIT + 40;
  }

  protected act(dt: number, player: Vec, act: BossActions): void {
    if (this.exposed && !this.lastStand) {
      this.lastStand = true;
      FIELD.close(LAST_STAND);
      act.sound('slam');
      this.enter('hunt');
    }
    this.moveWalls(dt, act);

    const toPlayer = Math.atan2(player.y - this.y, player.x - this.x);
    this.timer -= dt;
    switch (this.phase) {
      case 'hunt': {
        this.angle = turnToward(this.angle, toPlayer, 2.5 * dt);
        const speed = (this.exposed ? 130 : 75) * this.tempo;
        this.moveBy(Math.cos(toPlayer) * speed * dt, Math.sin(toPlayer) * speed * dt);
        this.shootTips(dt, act);
        if (this.timer <= 0) {
          this.charges = this.exposed ? 2 : 1;
          this.enter('aim');
          act.sound('charge');
        }
        break;
      }
      case 'aim':
        if (this.timer > LOCK) this.angle = turnToward(this.angle, toPlayer, 6 * dt);
        if (this.timer <= 0) {
          this.enter('charge');
          act.sound('laser');
        }
        break;
      case 'charge': {
        const step = CHARGE_SPEED * dt;
        act.sparks(this.x, this.y, CORE_COLOR, 3);
        const blocked = this.moveBy(Math.cos(this.angle) * step, Math.sin(this.angle) * step);
        if (!blocked && this.timer > 0) break;
        if (blocked) {
          // Slamming into a wall throws a ring of orbs back.
          this.ring(act, this, 12 + 2 * this.tier, this.angle, 200);
          act.sparks(this.x, this.y, CORNER_COLOR, 40);
          act.sound('slam');
          act.shake(0.45);
        }
        this.charges -= 1;
        this.enter(this.charges > 0 ? 'aim' : 'rest');
        break;
      }
      case 'rest':
        if (this.timer <= 0) this.enter('hunt');
        break;
    }

    this.summonTimer -= dt;
    if (this.summonTimer <= 0) {
      this.summonTimer = 9 / this.tempo;
      act.summon(FIELD.left + 60, FIELD.top + 60);
      act.summon(FIELD.right - 60, FIELD.top + 60);
    }
  }

  private enter(phase: Apex['phase']): void {
    this.phase = phase;
    const time = {
      hunt: (this.exposed ? 2 : 3.2) / this.tempo,
      aim: this.charges === 1 && this.exposed ? AIM_TIME * 0.8 : AIM_TIME,
      charge: 0.9,
      rest: 0.9 / this.tempo,
    };
    this.timer = time[phase];
  }

  /** Move, staying inside the walls. Returns true if a wall was in the way. */
  private moveBy(dx: number, dy: number): boolean {
    const x = this.x + dx;
    const y = this.y + dy;
    this.x = FIELD.clampX(x, this.margin);
    this.y = FIELD.clampY(y, this.margin);
    return this.x !== x || this.y !== y;
  }

  /** Orbs from every remaining corner, or a fan like the player's Spread. */
  private shootTips(dt: number, act: BossActions): void {
    this.fanTimer -= dt;
    if (this.fanTimer > 0) return;
    this.fanTimer = (this.exposed ? 0.7 : 1.2) / this.tempo;
    if (this.exposed) {
      this.fan(act, this, this.angle, 1, SHOT.speed * 1.5);
      return;
    }
    for (const c of this.guards) {
      this.fan(act, c, Math.atan2(c.y - this.y, c.x - this.x), 1, SHOT.speed);
    }
  }

  private moveWalls(dt: number, act: BossActions): void {
    if (this.lastStand) return;
    this.wallTimer -= dt;
    if (this.wallTimer > 0) return;
    this.wallsIn = !this.wallsIn;
    if (this.wallsIn) {
      FIELD.close(SQUEEZES[this.squeeze++ % SQUEEZES.length]);
      this.wallTimer = 9;
      act.sound('charge');
    } else {
      FIELD.open();
      this.wallTimer = 5 / this.tempo;
    }
  }

  protected pose(): void {
    // The walls may have moved in on it.
    if (!this.entering) this.moveBy(0, 0);
    this.corners.forEach((c, i) => {
      const a = this.angle + (i / 3) * Math.PI * 2;
      c.x = this.x + Math.cos(a) * CORNER_ORBIT;
      c.y = this.y + Math.sin(a) * CORNER_ORBIT;
      c.gfx.rotation = a;
    });
    this.core.x = this.x;
    this.core.y = this.y;
    this.core.gfx.rotation = this.angle;
    this.core.gfx.alpha = this.exposed ? 1 : 0.55;
    this.beams = this.phase === 'aim' ? [this.beam(this, this.angle, 0, false)] : [];
  }
}
