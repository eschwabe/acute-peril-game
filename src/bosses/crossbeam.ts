import { Graphics } from 'pixi.js';
import { SHOT } from '../config';
import { FIELD } from '../field';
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

const CORE_COLOR = 0x5dff6a;
const EMITTER_COLOR = 0xff4d4d;
const CORE_RADIUS = 38;
const EMITTER_RADIUS = 22;
const EMITTER_ORBIT = 84;
const BEAM_WIDTH = 14;

const EMITTER: PartShape = {
  r: EMITTER_RADIUS,
  contact: EMITTER_RADIUS * 0.85,
  color: EMITTER_COLOR,
  draw: () =>
    outline(new Graphics(), polygon(3, EMITTER_RADIUS * 1.25), EMITTER_COLOR, 3)
      .circle(0, 0, 5)
      .fill(0xffffff),
};
const CORE: PartShape = {
  r: CORE_RADIUS,
  contact: CORE_RADIUS * 0.85,
  color: CORE_COLOR,
  draw: () =>
    outline(new Graphics(), polygon(4, CORE_RADIUS * 1.2), CORE_COLOR)
      .poly(polygon(4, CORE_RADIUS * 0.65, Math.PI / 4), true)
      .stroke({ width: 3, color: CORE_COLOR })
      .circle(0, 0, 7)
      .fill(0xffffff),
};
export const CROSSBEAM_SHAPES = [EMITTER, CORE];

/** Seconds of thin warning lines before the beams fire. */
const WARN = 1.1;
/** The exposed core stops turning this long before it fires. */
const LOCK = 0.35;

/**
 * Level 2. A diamond core with four triangular emitters in a cross. The
 * emitters fire lasers that sweep around the arena; each one destroyed takes
 * its beam with it. The exposed core snipes with a single wide laser instead.
 */
export class Crossbeam extends CoreBoss {
  protected readonly core: Part;
  private readonly emitters: Part[] = [];
  private phase: 'drift' | 'warn' | 'fire' = 'drift';
  private timer = 1.5;
  private angle = Math.PI / 4;
  private spin = 1;
  private aim = Math.PI / 2;
  private shotTimer = 2;
  private summonTimer = 5;
  private wasExposed = false;

  constructor(level: number, name: string, toughness?: number) {
    super(level, name, toughness);
    const emitterHp = Math.round((this.budget * 0.6) / 4);
    for (let i = 0; i < 4; i++) this.emitters.push(this.addPart(EMITTER, emitterHp, 400));
    this.core = this.addPart(CORE, this.budget - emitterHp * 4, 5000 * level);
    this.maxHp = this.hp;
  }

  protected act(dt: number, player: Vec, act: BossActions): void {
    const toPlayer = Math.atan2(player.y - this.y, player.x - this.x);
    if (this.exposed && !this.wasExposed) {
      // The last emitter just went: start over with the core's own attack.
      this.wasExposed = true;
      this.phase = 'drift';
      this.timer = 1;
    }
    this.timer -= dt;
    if (this.timer <= 0) this.nextPhase(act);

    // It holds still while its beams are out, so they can be read.
    const speed = this.phase === 'drift' ? (this.exposed ? 110 : 70) : 0;
    this.x = FIELD.clampX(this.x + Math.cos(toPlayer) * speed * dt, 130);
    this.y = FIELD.clampY(this.y + Math.sin(toPlayer) * speed * dt, 130);

    if (this.exposed) {
      if (this.phase === 'drift' || (this.phase === 'warn' && this.timer > LOCK)) {
        this.aim = turnToward(this.aim, toPlayer, 4 * dt);
      }
    } else if (this.phase !== 'warn') {
      this.angle += this.spin * (this.phase === 'fire' ? 0.38 : 0.7) * this.tempo * dt;
    }

    this.shotTimer -= dt;
    if (this.shotTimer <= 0) {
      this.shotTimer = (this.exposed ? 1.7 : 2.4) / this.tempo;
      if (this.exposed) this.ring(act, this, 10, this.time);
      else this.fan(act, this, toPlayer, 1, SHOT.speed * 1.3);
    }
    this.summonTimer -= dt;
    if (this.summonTimer <= 0) {
      this.summonTimer = 7 / this.tempo;
      act.summon(this.x, this.y - 100);
    }
  }

  private nextPhase(act: BossActions): void {
    if (this.phase === 'drift') {
      this.phase = 'warn';
      this.timer = WARN;
      act.sound('charge');
    } else if (this.phase === 'warn') {
      this.phase = 'fire';
      this.timer = this.exposed ? 0.5 : 3.2;
      act.sound('laser');
      act.shake(0.25);
    } else {
      this.phase = 'drift';
      this.timer = (this.exposed ? 0.7 : 2.4) / this.tempo;
      this.spin = -this.spin;
    }
  }

  protected pose(dt: number): void {
    const live = this.phase === 'fire';
    this.beams = [];
    this.emitters.forEach((e, i) => {
      const a = this.angle + (i * Math.PI) / 2;
      e.x = this.x + Math.cos(a) * EMITTER_ORBIT;
      e.y = this.y + Math.sin(a) * EMITTER_ORBIT;
      e.gfx.rotation = a;
      if (e.hp > 0 && this.phase !== 'drift') this.beams.push(this.beam(e, a, BEAM_WIDTH, live));
    });
    if (this.exposed && this.phase !== 'drift') {
      this.beams.push(this.beam(this, this.aim, BEAM_WIDTH * 1.8, live));
    }
    this.core.x = this.x;
    this.core.y = this.y;
    if (this.exposed) this.core.gfx.rotation = this.aim;
    else this.core.gfx.rotation -= dt * 0.8;
    this.core.gfx.alpha = this.exposed ? 1 : 0.55;
  }
}
