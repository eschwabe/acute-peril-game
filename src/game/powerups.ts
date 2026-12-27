import { Graphics } from 'pixi.js';
import { POWERUP } from './config';
import { FIELD } from './field';
import { nextId } from './ids';

export type PowerKind = 'spread' | 'rapid' | 'shield' | 'bomb';

export const POWER_COLORS: Record<PowerKind, number> = {
  spread: 0x4dffb8,
  rapid: 0xffe14d,
  shield: 0x4db8ff,
  bomb: 0xff6b4d,
};

export const POWER_LABELS: Record<PowerKind, string> = {
  spread: 'SPREAD',
  rapid: 'RAPID',
  shield: 'SHIELD',
  bomb: 'BOMB',
};

export const POWER_KINDS: PowerKind[] = ['spread', 'rapid', 'shield', 'bomb'];

/** Each kind has its own icon inside a ring. */
export function drawPowerUp(kind: PowerKind): Graphics {
  const c = POWER_COLORS[kind];
  const r = POWERUP.radius;
  const g = new Graphics();
  g.circle(0, 0, r).fill({ color: c, alpha: 0.12 }).stroke({ width: 2, color: c });
  const line = { width: 2.5, color: c, cap: 'round' as const, join: 'round' as const };
  switch (kind) {
    case 'spread':
      for (const a of [-0.5, 0, 0.5]) {
        g.moveTo(-6, 0).lineTo(-6 + Math.cos(a) * 14, Math.sin(a) * 14);
      }
      g.stroke(line);
      break;
    case 'rapid':
      g.moveTo(-7, -6)
        .lineTo(-1, 0)
        .lineTo(-7, 6)
        .moveTo(1, -6)
        .lineTo(7, 0)
        .lineTo(1, 6)
        .stroke(line);
      break;
    case 'shield':
      g.circle(0, 0, r * 0.5).stroke(line);
      break;
    case 'bomb': {
      const pts: number[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const rr = i % 2 ? 4 : 10;
        pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.poly(pts, true).stroke(line);
      break;
    }
  }
  return g;
}

/** A pickup floating in the arena. */
export class PowerUp {
  readonly id = nextId();
  life = POWERUP.life;
  readonly radius = POWERUP.radius;
  readonly gfx: Graphics;

  constructor(
    public readonly kind: PowerKind,
    public x: number,
    public y: number,
  ) {
    this.gfx = drawPowerUp(kind);
    this.gfx.position.set(x, y);
  }

  static random(x: number, y: number): PowerUp {
    return new PowerUp(POWER_KINDS[Math.floor(Math.random() * POWER_KINDS.length)], x, y);
  }

  update(dt: number, time: number): boolean {
    this.life -= dt;
    // Closing walls push it along.
    this.x = FIELD.clampX(this.x, this.radius);
    this.y = FIELD.clampY(this.y, this.radius);
    this.gfx.position.set(this.x, this.y);
    this.gfx.rotation = Math.sin(time * 2) * 0.3;
    this.gfx.scale.set(1 + 0.1 * Math.sin(time * 5));
    // Blink for the last two seconds.
    this.gfx.alpha = this.life < 2 ? (Math.floor(time * 10) % 2 ? 0.3 : 1) : 1;
    return this.life > 0;
  }
}
