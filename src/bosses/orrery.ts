import { Graphics } from 'pixi.js';
import { SHOT } from '../config';
import { FIELD } from '../field';
import type { Vec } from '../math';
import { CoreBoss, type BossActions, type BossHit, type Part } from './boss';

const SUN_COLOR = 0xffd23d;
const ARMOR_COLOR = 0xa66bff;
const MOON_COLORS = [0x3fe8ff, 0xff3fd2, 0x5dff6a];
const SUN_RADIUS = 42;
const ARMOR_RADIUS = 74;
/** Half of each of the two gaps in the armor, in radians. */
const HALF_GAP = 0.5;
const MOON_RADIUS = 22;
/** Orbit size and turning speed of each moon; the middle one runs backwards. */
const ORBITS = [
  { r: 150, speed: 1.15 },
  { r: 225, speed: -0.8 },
  { r: 300, speed: 0.6 },
];

/**
 * Level 4. A sun inside a turning ring of armor, with three moons on orbits
 * that swell and shrink. Shots can slip through the two gaps in the armor,
 * and a dash goes straight through it. Destroying every moon shatters the
 * armor, and the sun comes after the player.
 */
export class Orrery extends CoreBoss {
  protected override readonly enterY = 380;
  protected readonly core: Part;
  private readonly moons: { part: Part; angle: number; orbit: number }[] = [];
  private readonly rings = new Graphics();
  private readonly armor = new Graphics();
  private armorAngle = 0;
  private spiral = 0;
  private spiralTimer = 1;
  private moonTimer = 2.5;
  private nextMoon = 0;
  private summonTimer = 7;

  constructor(level: number, name: string) {
    super(level, name);
    this.gfx.addChild(this.rings, this.armor);
    for (const start of [HALF_GAP, Math.PI + HALF_GAP]) {
      const end = start + Math.PI - HALF_GAP * 2;
      for (const r of [ARMOR_RADIUS, ARMOR_RADIUS - 10]) {
        this.armor
          .moveTo(Math.cos(start) * r, Math.sin(start) * r)
          .arc(0, 0, r, start, end)
          .stroke({ width: r === ARMOR_RADIUS ? 5 : 2, color: ARMOR_COLOR, cap: 'round' });
      }
    }
    const moonHp = Math.round((this.budget * 0.48) / 3);
    ORBITS.forEach((orbit, i) => {
      const color = MOON_COLORS[i];
      const g = new Graphics()
        .circle(0, 0, MOON_RADIUS)
        .fill({ color, alpha: 0.15 })
        .stroke({ width: 3, color })
        .circle(MOON_RADIUS * 0.35, 0, MOON_RADIUS * 0.35)
        .stroke({ width: 2, color });
      const part = this.addPart(g, {
        r: MOON_RADIUS,
        contact: MOON_RADIUS * 0.85,
        hp: moonHp,
        color,
        score: 500,
      });
      this.moons.push({ part, angle: (i * Math.PI * 2) / 3, orbit: orbit.r });
    });
    const g = new Graphics()
      .circle(0, 0, SUN_RADIUS * 0.8)
      .fill({ color: SUN_COLOR, alpha: 0.2 })
      .stroke({ width: 4, color: SUN_COLOR });
    // Triangular rays around the disc.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const at = (r: number, da: number) => [Math.cos(a + da) * r, Math.sin(a + da) * r];
      g.poly([...at(SUN_RADIUS * 0.9, -0.2), ...at(SUN_RADIUS * 1.25, 0), ...at(SUN_RADIUS * 0.9, 0.2)], true);
    }
    g.stroke({ width: 2, color: SUN_COLOR, join: 'round' }).circle(0, 0, 9).fill(0xffffff);
    this.core = this.addPart(g, {
      r: SUN_RADIUS,
      contact: SUN_RADIUS * 0.85,
      hp: this.budget - moonHp * 3,
      color: SUN_COLOR,
      score: 5000 * level,
    });
    this.maxHp = this.hp;
  }

  /** The sun can be hurt early, by shots through the gaps or by a dash. */
  protected override vulnerable(p: Part): boolean {
    return p !== this.core || !this.entering;
  }

  override hitTest(shot: Vec, radius: number): BossHit {
    if (!this.exposed) {
      const dx = shot.x - this.x;
      const dy = shot.y - this.y;
      if (Math.hypot(dx, dy) < ARMOR_RADIUS + radius) {
        // The gaps face along the ring's own x axis, at 0 and 180 degrees.
        const a = Math.atan2(dy, dx) - this.armorAngle;
        if (Math.abs(Math.sin(a)) > Math.sin(HALF_GAP)) return { hit: true };
      }
    }
    return super.hitTest(shot, radius);
  }

  override hazards(): { x: number; y: number; r: number }[] {
    const list = super.hazards();
    if (!this.exposed) list.push({ x: this.x, y: this.y, r: ARMOR_RADIUS });
    return list;
  }

  protected override onDestroyed(p: Part): void {
    if (p !== this.core && this.exposed) {
      this.armor.visible = false;
      this.rings.visible = false;
    }
  }

  protected act(dt: number, player: Vec, act: BossActions): void {
    const a = Math.atan2(player.y - this.y, player.x - this.x);
    if (this.exposed) {
      const speed = 95 * this.tempo;
      this.x = FIELD.clampX(this.x + Math.cos(a) * speed * dt, 70);
      this.y = FIELD.clampY(this.y + Math.sin(a) * speed * dt, 70);
    } else {
      // Wander around the middle, where the outer moon's orbit still fits.
      this.x = 640 + Math.sin(this.time * 0.25) * 190;
      this.y += (400 + Math.sin(this.time * 0.4) * 50 - this.y) * Math.min(1, dt);
    }

    this.spiralTimer -= dt;
    if (this.spiralTimer <= 0) {
      this.spiralTimer = (this.exposed ? 0.2 : 0.3) / this.tempo;
      this.spiral += this.exposed ? 0.33 : 0.42;
      this.ring(act, this, this.exposed ? 3 : 2, this.spiral, 200);
    }

    const alive = this.moons.filter((m) => m.part.hp > 0);
    this.moonTimer -= dt;
    if (this.moonTimer <= 0 && alive.length) {
      this.moonTimer = 1.3 / this.tempo;
      const m = alive[this.nextMoon++ % alive.length].part;
      const aim = Math.atan2(player.y - m.y, player.x - m.x);
      this.fan(act, m, aim, this.tier ? 1 : 0, SHOT.speed * 1.4);
    }

    this.summonTimer -= dt;
    if (this.summonTimer <= 0) {
      this.summonTimer = 9 / this.tempo;
      act.summon(FIELD.left + 60, FIELD.top + 60, 'orbiter');
      act.summon(FIELD.right - 60, FIELD.bottom - 60, 'orbiter');
    }
  }

  protected pose(dt: number): void {
    this.armorAngle += 0.7 * this.tempo * dt;
    this.armor.position.set(this.x, this.y);
    this.armor.rotation = this.armorAngle;
    const g = this.rings.clear();
    this.moons.forEach((m, i) => {
      const { r, speed } = ORBITS[i];
      m.angle += speed * this.tempo * dt;
      m.orbit = r + Math.sin(this.time * 0.9 + i * 2.1) * 38;
      m.part.x = this.x + Math.cos(m.angle) * m.orbit;
      m.part.y = this.y + Math.sin(m.angle) * m.orbit;
      m.part.gfx.rotation = m.angle;
      if (m.part.hp > 0) {
        g.circle(this.x, this.y, m.orbit).stroke({ width: 1.5, color: m.part.color, alpha: 0.3 });
      }
    });
    this.core.x = this.x;
    this.core.y = this.y;
    this.core.gfx.rotation += dt * (this.exposed ? 2 : 0.5);
  }
}
