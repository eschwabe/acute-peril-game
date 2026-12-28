import { Graphics } from 'pixi.js';
import { FIELD } from '../field';
import { rand, type Vec } from '../math';
import { outline, polygon } from '../shapes';
import { Boss, type BossActions, type Part, type PartShape } from './boss';

/** Whole, then two halves, then four shards. */
const SIZES = [
  { r: 72, color: 0xff9a2e, share: 0.36, speed: 60, score: 1000 },
  { r: 44, color: 0xffc04d, share: 0.17, speed: 170, score: 750 },
  { r: 25, color: 0xffe08a, share: 0.075, speed: 210, score: 500 },
];

/** A piece of each size, from the whole down to a shard. */
export const SHATTERGON_SHAPES: PartShape[] = SIZES.map(({ r, color }, size) => ({
  r,
  contact: r * 0.85,
  color,
  draw() {
    const g = outline(new Graphics(), polygon(5, r), color, size ? 3 : 4);
    // Cracks from the middle to each corner show where it will break.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.moveTo(0, 0).lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke({ width: 1.5, color, alpha: 0.7 });
    return g.poly(polygon(5, r * 0.45, Math.PI / 5), true).stroke({ width: 2, color });
  },
}));
/** Pieces can't be hurt this long after breaking off, so they get clear. */
const SPLIT_GRACE = 0.35;

interface Piece {
  part: Part;
  size: number;
  vx: number;
  vy: number;
  spin: number;
  grace: number;
}

/**
 * Level 3. A huge pentagon that breaks in two, and each half breaks in two
 * again. The whole one fires spirals, the halves carom off the walls and
 * throw orbs at each bounce, and the shards hunt the player down. It is only
 * beaten once every piece is gone.
 */
export class Shattergon extends Boss {
  private pieces: Piece[] = [];
  private spiral = 0;
  private spiralTimer = 0;
  private summonTimer = 6;

  constructor(level: number, name: string, toughness?: number) {
    super(level, name, toughness);
    this.addPiece(0, this, 0);
    // The bar covers the pieces still to come, not only what's on screen.
    this.maxHp = SIZES.reduce((n, _, size) => n + this.sizeHp(size) * 2 ** size, 0);
  }

  private sizeHp(size: number): number {
    return Math.round(this.budget * SIZES[size].share);
  }

  /** Health on screen plus what's still inside the unbroken pieces. */
  override get hp(): number {
    let total = 0;
    for (const { part, size } of this.pieces) {
      if (part.hp <= 0) continue;
      total += part.hp;
      for (let s = size + 1; s < SIZES.length; s++) total += this.sizeHp(s) * 2 ** (s - size);
    }
    return total;
  }

  get exposed(): boolean {
    return this.pieces.every((p) => p.size === SIZES.length - 1);
  }

  get dead(): boolean {
    return this.pieces.length === 0;
  }

  protected vulnerable(p: Part): boolean {
    return !this.entering && !this.pieces.some((q) => q.part === p && q.grace > 0);
  }

  private addPiece(size: number, at: Vec, direction: number): void {
    const last = size === SIZES.length - 1;
    // The usual 5000 for beating a boss is split between the four shards.
    const score = last ? 1250 * this.level : SIZES[size].score;
    const part = this.addPart(SHATTERGON_SHAPES[size], this.sizeHp(size), score, at);
    const burst = size ? 380 : 0;
    this.pieces.push({
      part,
      size,
      vx: Math.cos(direction) * burst,
      vy: Math.sin(direction) * burst,
      spin: rand(0.6, 1.2) * (Math.random() < 0.5 ? -1 : 1) * (1 + size),
      grace: size ? SPLIT_GRACE : 0,
    });
  }

  protected override onDestroyed(p: Part): void {
    const piece = this.pieces.find((q) => q.part === p);
    this.pieces = this.pieces.filter((q) => q !== piece);
    this.parts = this.parts.filter((q) => q !== p);
    if (!piece || piece.size === SIZES.length - 1) return;
    const a = rand(0, Math.PI * 2);
    this.addPiece(piece.size + 1, p, a);
    this.addPiece(piece.size + 1, p, a + Math.PI);
  }

  protected act(dt: number, player: Vec, act: BossActions): void {
    for (const q of this.pieces) {
      q.grace -= dt;
      this.move(q, dt, player, act);
    }
    if (this.pieces.some((q) => q.size === 0)) this.fireSpiral(dt, act);
    this.summonTimer -= dt;
    if (this.summonTimer <= 0 && !this.exposed) {
      this.summonTimer = 8 / this.tempo;
      act.summon(FIELD.left + 60, FIELD.top + 60);
      act.summon(FIELD.right - 60, FIELD.bottom - 60);
    }
  }

  private move(q: Piece, dt: number, player: Vec, act: BossActions): void {
    const { part, size } = q;
    const { r, color } = part.shape;
    const speed = SIZES[size].speed * this.tempo;
    const a = Math.atan2(player.y - part.y, player.x - part.x);
    if (size === 1) {
      // Halves keep their heading and only settle to their cruising speed.
      const s = Math.hypot(q.vx, q.vy) || 1;
      const k = 1 + (speed / s - 1) * (1 - Math.exp(-2 * dt));
      q.vx *= k;
      q.vy *= k;
    } else {
      const wobble = size === 2 ? Math.sin(this.time * 2.5 + q.spin * 9) * 0.8 : 0;
      const k = 1 - Math.exp(-(size ? 1.4 : 0.8) * dt);
      q.vx += (Math.cos(a + wobble) * speed - q.vx) * k;
      q.vy += (Math.sin(a + wobble) * speed - q.vy) * k;
    }
    const nx = part.x + q.vx * dt;
    const ny = part.y + q.vy * dt;
    part.x = FIELD.clampX(nx, r);
    part.y = FIELD.clampY(ny, r);
    if (part.x === nx && part.y === ny) return;
    // Turn back into the field, away from whichever wall was touched.
    if (part.x !== nx) q.vx = Math.abs(q.vx) * Math.sign(part.x - nx);
    if (part.y !== ny) q.vy = Math.abs(q.vy) * Math.sign(part.y - ny);
    if (size === 1) {
      this.ring(act, part, 8 + 2 * this.tier, a, 200);
      act.sparks(part.x, part.y, color, 14);
      act.shake(0.12);
    }
  }

  /** Five arms of orbs from the corners, in bursts with gaps to move through. */
  private fireSpiral(dt: number, act: BossActions): void {
    this.spiral += dt;
    if (this.spiral % 3.4 > 1.8) return;
    this.spiralTimer -= dt;
    if (this.spiralTimer > 0) return;
    this.spiralTimer = 0.24 / this.tempo;
    const whole = this.pieces[0].part;
    this.ring(act, whole, 5, whole.gfx.rotation, 210);
  }

  protected pose(dt: number): void {
    if (this.entering) this.pieces[0].part.y = this.y;
    for (const q of this.pieces) {
      q.part.gfx.rotation += q.spin * dt;
      q.part.gfx.alpha = q.grace > 0 ? 0.5 : 1;
    }
  }
}
