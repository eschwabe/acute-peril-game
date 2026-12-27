import { Container, Graphics } from 'pixi.js';
import { ARENA, SHOT } from '../config';
import type { EnemyKind } from '../enemies';
import { FIELD } from '../field';
import { nextId } from '../ids';
import { circlesHit, pathHit, type Vec } from '../math';

/** How one kind of boss part looks, and how big it is. */
export interface PartShape {
  /** Radius that shots hit. */
  r: number;
  /** Radius that hurts the ship. */
  contact: number;
  color: number;
  draw(): Graphics;
  /**
   * For armor: whether it stops a shot at an offset from its middle. Shots
   * that it stops do no damage.
   */
  stops?(dx: number, dy: number, rotation: number, radius: number): boolean;
}

/** One shape of a boss, with its own health. Positions are in the arena. */
export interface Part {
  readonly id: number;
  readonly shape: PartShape;
  gfx: Graphics;
  x: number;
  y: number;
  /** Radius that shots hit. */
  r: number;
  /** Radius that hurts the ship. */
  contact: number;
  hp: number;
  color: number;
  /** Points for destroying it. */
  score: number;
  /** Time left of the swell that shows a hit. */
  flash: number;
}

/** A laser. It only hurts once it is live; before that it's a warning line. */
export interface Beam {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  live: boolean;
}

export interface BossHit {
  hit: boolean;
  /** Set when a part was destroyed; `final` if that beat the boss. */
  destroyed?: { x: number; y: number; color: number; score: number; final: boolean };
}

export type BossSound = 'charge' | 'laser' | 'slam';

/** What a boss can ask the game to do. */
export interface BossActions {
  shoot(x: number, y: number, vx: number, vy: number): void;
  /** Spawn a minion: the given kind, or one that suits the level. */
  summon(x: number, y: number, kind?: EnemyKind): void;
  sparks(x: number, y: number, color: number, count: number): void;
  sound(kind: BossSound): void;
  shake(amount: number): void;
}

const ENTER_Y = -80;
const ENTER_TIME = 2.9;

/**
 * What every boss shares: parts that can be shot, a slow entrance from the
 * top, lasers, and damage from shots, dashes and bombs. Each boss adds its
 * own shapes and attacks.
 */
export abstract class Boss {
  readonly gfx = new Container();
  x = ARENA.width / 2;
  y = ENTER_Y;
  beams: Beam[] = [];
  maxHp = 0;
  protected parts: Part[] = [];
  protected entering = true;
  protected time = 0;
  /** Where the entrance ends. */
  protected readonly enterY: number = 180;
  private readonly beamGfx = new Graphics();

  constructor(
    readonly level: number,
    readonly name: string,
    /** Multiplies its health, as when two players face it. */
    private readonly toughness = 1,
  ) {
    this.gfx.addChild(this.beamGfx);
  }

  /** Total health for a boss of this level, to share out among its parts. */
  protected get budget(): number {
    return this.tough(76 + 27 * this.level);
  }

  protected tough(hp: number): number {
    return Math.round(hp * this.toughness);
  }

  /** How many times this boss has come around already: 0, then 1 in Overdrive. */
  protected get tier(): number {
    return Math.floor((this.level - 1) / 5);
  }

  /** Attack speed; timers run this much faster. */
  protected get tempo(): number {
    return Math.min(1.6, 1 + 0.2 * this.tier);
  }

  get hp(): number {
    return this.parts.reduce((n, p) => n + Math.max(0, p.hp), 0);
  }

  /** True once the boss is in its last phase. */
  abstract get exposed(): boolean;

  abstract get dead(): boolean;

  /** Whether damage counts right now. Parts that aren't vulnerable absorb it. */
  protected abstract vulnerable(p: Part): boolean;

  /** Move and attack. Runs every frame once the entrance is over. */
  protected abstract act(dt: number, player: Vec, act: BossActions): void;

  /** Put the parts in place around the boss. Runs every frame. */
  protected abstract pose(dt: number): void;

  protected addPart(shape: PartShape, hp: number, score: number, at: Vec = this): Part {
    const gfx = shape.draw();
    const { r, contact, color } = shape;
    const p: Part = {
      id: nextId(),
      shape,
      gfx,
      x: at.x,
      y: at.y,
      r,
      contact,
      hp,
      color,
      score,
      flash: 0,
    };
    gfx.position.set(p.x, p.y);
    this.parts.push(p);
    this.gfx.addChild(gfx);
    return p;
  }

  update(dt: number, player: Vec, act: BossActions): void {
    this.time += dt;
    if (this.entering) {
      this.y += ((this.enterY - ENTER_Y) / ENTER_TIME) * dt;
      if (this.y >= this.enterY) this.entering = false;
    } else {
      this.act(dt, player, act);
    }
    this.pose(dt);
    for (const p of this.parts) {
      p.flash = Math.max(0, p.flash - dt);
      p.gfx.position.set(p.x, p.y);
      p.gfx.scale.set(p.flash > 0 ? 1.12 : 1);
    }
    drawBeams(this.beamGfx, this.beams, this.time);
  }

  /** What hurts the ship on contact, besides beams. */
  hazards(): { x: number; y: number; r: number }[] {
    return this.parts.filter((p) => p.hp > 0).map((p) => ({ x: p.x, y: p.y, r: p.contact }));
  }

  /** The parts still standing, armor included. */
  get standing(): readonly Part[] {
    return this.parts.filter((p) => p.hp > 0);
  }

  /** Test one of the player's shots against the boss. */
  hitTest(shot: Vec, radius: number): BossHit {
    const p = partHit(this.standing, shot, radius);
    return p ? this.damage(p, 1) : { hit: false };
  }

  /** Damage one part, as reported by the other player's browser. */
  strike(id: number, damage: number): BossHit {
    const p = this.standing.find((q) => q.id === id);
    return p ? this.damage(p, damage) : { hit: false };
  }

  /**
   * Damage everything along the ship's path. Parts in `already` are skipped,
   * and parts hit are added to it, so one dash hits each part once.
   */
  ram(from: Vec, to: Vec, radius: number, damage: number, already: Set<object>): BossHit[] {
    const hits: BossHit[] = [];
    // Copied first, so pieces that break off are spared.
    for (const p of this.parts.slice()) {
      if (p.hp <= 0 || p.shape.stops || already.has(p) || !pathHit(from, to, radius, p, p.r))
        continue;
      already.add(p);
      hits.push(this.damage(p, damage));
    }
    return hits;
  }

  /** Bomb damage to every part, in order, so the core can go last. */
  bomb(damage: number): BossHit[] {
    // Copied first, so pieces that break off are spared.
    return [...this.parts].filter((p) => p.hp > 0).map((p) => this.damage(p, damage));
  }

  protected damage(p: Part, amount: number): BossHit {
    if (!this.vulnerable(p)) return { hit: true };
    p.hp -= amount;
    p.flash = 0.06;
    if (p.hp > 0) return { hit: true };
    p.gfx.visible = false;
    this.onDestroyed(p);
    return {
      hit: true,
      destroyed: { x: p.x, y: p.y, color: p.color, score: p.score, final: this.dead },
    };
  }

  /** Called as a part breaks, before the game hears about it. */
  protected onDestroyed(_p: Part): void {}

  /** Fire a ring of evenly spaced orbs. */
  protected ring(
    act: BossActions,
    at: Vec,
    count: number,
    offset: number,
    speed = SHOT.speed,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * Math.PI * 2;
      act.shoot(at.x, at.y, Math.cos(a) * speed, Math.sin(a) * speed);
    }
  }

  /** Fire a fan of orbs, `side` of them on each side of the middle one. */
  protected fan(act: BossActions, at: Vec, angle: number, side: number, speed: number): void {
    for (let i = -side; i <= side; i++) {
      const a = angle + i * 0.15;
      act.shoot(at.x, at.y, Math.cos(a) * speed, Math.sin(a) * speed);
    }
  }

  /** A beam from a point to the wall. */
  protected beam(at: Vec, angle: number, width: number, live: boolean): Beam {
    return { x: at.x, y: at.y, angle, length: FIELD.reach(at, angle), width, live };
  }
}

const BEAM_COLOR = 0xff3b5c;

export function drawBeams(g: Graphics, beams: readonly Beam[], time: number): void {
  g.clear();
  for (const b of beams) {
    const ex = b.x + Math.cos(b.angle) * b.length;
    const ey = b.y + Math.sin(b.angle) * b.length;
    const line = (width: number, color: number, alpha: number) =>
      g.moveTo(b.x, b.y).lineTo(ex, ey).stroke({ width, color, alpha, cap: 'round' });
    if (!b.live) {
      line(2, BEAM_COLOR, 0.45 + 0.35 * Math.sin(time * 30));
      continue;
    }
    line(b.width * (1.5 + 0.2 * Math.sin(time * 50)), BEAM_COLOR, 0.25);
    line(b.width, BEAM_COLOR, 0.8);
    line(b.width * 0.35, 0xffffff, 1);
  }
}

/** Does a boss's laser touch a circle? */
export function beamHits(b: Beam, c: Vec, r: number): boolean {
  const end = { x: b.x + Math.cos(b.angle) * b.length, y: b.y + Math.sin(b.angle) * b.length };
  return pathHit(b, end, b.width / 2, c, r);
}

/** The part a shot has run into, if any. Armor comes before what it covers. */
export function partHit<T extends Vec & { shape: PartShape; gfx: { rotation: number } }>(
  parts: readonly T[],
  shot: Vec,
  radius: number,
): T | undefined {
  const armor = parts.find((p) =>
    p.shape.stops?.(shot.x - p.x, shot.y - p.y, p.gfx.rotation, radius),
  );
  return armor ?? parts.find((p) => !p.shape.stops && circlesHit(shot, radius, p, p.shape.r));
}

/**
 * A boss with a core that can only be hurt once everything guarding it is
 * gone. The core is always the last part.
 */
export abstract class CoreBoss extends Boss {
  protected abstract readonly core: Part;

  get guards(): Part[] {
    return this.parts.filter((p) => p !== this.core && p.hp > 0);
  }

  get exposed(): boolean {
    return this.guards.length === 0;
  }

  get dead(): boolean {
    return this.core.hp <= 0;
  }

  protected vulnerable(p: Part): boolean {
    return p !== this.core || (this.exposed && !this.entering);
  }
}

export function polygon(sides: number, r: number, rotation = 0): number[] {
  const pts: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * Math.PI * 2;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return pts;
}

/** A neon outline with a faint fill. */
export function outline(g: Graphics, points: number[], color: number, width = 4): Graphics {
  return g.poly(points, true).fill({ color, alpha: 0.15 }).stroke({ width, color, join: 'round' });
}

/** Turn an angle toward another by at most `step`. */
export function turnToward(from: number, to: number, step: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-step, Math.min(step, d));
}
