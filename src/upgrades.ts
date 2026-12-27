import type { Graphics } from 'pixi.js';
import { BOMB, COLORS, DASH, SHARD, UPGRADE } from './config';

export type UpgradeId =
  | 'ricochet'
  | 'wingman'
  | 'thrusters'
  | 'piercer'
  | 'magnet'
  | 'quickDash'
  | 'bombBay'
  | 'autoShield'
  | 'spareShip';

interface UpgradeSpec {
  name: string;
  color: number;
  /** What each level adds; the length is the highest level. */
  levels: string[];
}

export const UPGRADES: Record<UpgradeId, UpgradeSpec> = {
  ricochet: {
    name: 'RICOCHET',
    color: 0x3fe8ff,
    levels: ['Shots bounce off the walls', 'Shots bounce off walls twice'],
  },
  wingman: {
    name: 'WINGMAN',
    color: COLORS.player,
    levels: ['A small ship flies and fires beside you', 'A second wingman on your other side'],
  },
  thrusters: {
    name: 'THRUSTERS',
    color: 0xff9a3c,
    levels: ['Your ship flies 15% faster', 'Another 15% faster', 'Another 15% faster'],
  },
  piercer: {
    name: 'PIERCER',
    color: 0xff3fd2,
    levels: ['Shots pass through an enemy', 'Shots pass through two enemies'],
  },
  magnet: {
    name: 'MAGNET',
    color: COLORS.shard,
    levels: ['Shards fly to you from farther away', 'Pull in shards from even farther'],
  },
  quickDash: {
    name: 'QUICK DASH',
    color: 0xff6b4d,
    levels: ['Your dash recharges 30% faster', 'Your dash recharges faster still'],
  },
  bombBay: {
    name: 'BOMB BAY',
    color: 0xffffff,
    levels: ['Carry one more bomb, and refill now', 'Carry one more bomb, and refill now'],
  },
  autoShield: {
    name: 'AUTO SHIELD',
    color: COLORS.shield,
    levels: ['Start every wave with a shield'],
  },
  // Fills empty slots once most upgrades are maxed out, so it never runs out.
  spareShip: { name: 'SPARE SHIP', color: 0x4dffb8, levels: ['One extra life'] },
};

/** The upgrades collected this run, and the stats they change. */
export class Upgrades {
  private readonly levels = new Map<UpgradeId, number>();

  level(id: UpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  add(id: UpgradeId): void {
    // Spare ships are used up on the spot, so they have no level.
    if (id !== 'spareShip') this.levels.set(id, this.level(id) + 1);
  }

  reset(): void {
    this.levels.clear();
  }

  /** Every upgrade held, with its level. */
  get held(): [UpgradeId, number][] {
    return [...this.levels];
  }

  set held(levels: [UpgradeId, number][]) {
    this.levels.clear();
    for (const [id, n] of levels) this.levels.set(id, n);
  }

  /** Random different upgrades that can still go up a level. */
  offer(): UpgradeId[] {
    const pool = (Object.keys(UPGRADES) as UpgradeId[]).filter(
      (id) => id !== 'spareShip' && this.level(id) < UPGRADES[id].levels.length,
    );
    const out: UpgradeId[] = [];
    while (out.length < UPGRADE.choices && pool.length) {
      out.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
    }
    if (out.length < UPGRADE.choices) out.push('spareShip');
    return out;
  }

  /** Short list for the pause screen, such as "RICOCHET 2  ·  WINGMAN". */
  summary(): string[] {
    return [...this.levels].map(([id, n]) => UPGRADES[id].name + (n > 1 ? ` ${n}` : ''));
  }

  get shipSpeed(): number {
    return 1 + UPGRADE.speedStep * this.level('thrusters');
  }

  get dashCooldown(): number {
    return DASH.cooldown * UPGRADE.dashScale ** this.level('quickDash');
  }

  get magnetRadius(): number {
    return SHARD.magnetRadius * (1 + UPGRADE.magnetStep * this.level('magnet'));
  }

  get maxBombs(): number {
    return BOMB.max + this.level('bombBay');
  }
}

/** Draw an upgrade's icon around the origin, about 56 units across. */
export function drawUpgradeIcon(g: Graphics, id: UpgradeId): void {
  const color = UPGRADES[id].color;
  const line = { width: 3, color, cap: 'round', join: 'round' } as const;
  const ship = (x: number, y: number, s: number) =>
    g
      .poly([x, y - 14 * s, x + 8 * s, y + 10 * s, x, y + 5 * s, x - 8 * s, y + 10 * s], true)
      .fill({ color, alpha: 0.2 })
      .stroke(line);
  switch (id) {
    case 'ricochet':
      g.moveTo(-26, -20)
        .lineTo(26, -20)
        .stroke({ ...line, alpha: 0.5 });
      g.moveTo(-22, 22).lineTo(0, -16).lineTo(20, 18).stroke(line);
      g.moveTo(10, 13).lineTo(20, 18).lineTo(21, 7).stroke(line);
      break;
    case 'wingman':
      ship(-6, 0, 1.6);
      ship(20, 12, 0.8);
      break;
    case 'thrusters':
      ship(0, -8, 1.3);
      for (const x of [-9, 0, 9]) g.moveTo(x, 13).lineTo(x, x ? 20 : 27);
      g.stroke(line);
      break;
    case 'piercer':
      g.rect(-10, -10, 20, 20)
        .fill({ color, alpha: 0.2 })
        .stroke({ ...line, alpha: 0.6 });
      g.moveTo(-27, 0).lineTo(27, 0).moveTo(18, -8).lineTo(27, 0).lineTo(18, 8).stroke(line);
      break;
    case 'magnet':
      g.moveTo(-16, -22)
        .lineTo(-16, 2)
        .arc(0, 2, 16, Math.PI, 0, true)
        .lineTo(16, -22)
        .stroke({
          ...line,
          width: 7,
          cap: 'butt',
        });
      g.moveTo(-21, -14).lineTo(-11, -14).moveTo(11, -14).lineTo(21, -14);
      g.stroke({ width: 3, color: COLORS.background });
      break;
    case 'quickDash':
      for (const x of [-20, -4, 12])
        g.moveTo(x, -15)
          .lineTo(x + 13, 0)
          .lineTo(x, 15);
      g.stroke(line);
      break;
    case 'bombBay':
      g.poly([0, -24, 7, -7, 24, 0, 7, 7, 0, 24, -7, 7, -24, 0, -7, -7], true)
        .fill({ color, alpha: 0.2 })
        .stroke(line);
      break;
    case 'autoShield':
      g.circle(0, 0, 25).fill({ color, alpha: 0.12 }).stroke(line);
      ship(0, 0, 0.9);
      break;
    case 'spareShip':
      ship(-7, 2, 1.5);
      g.moveTo(20, -20).lineTo(20, -6).moveTo(13, -13).lineTo(27, -13).stroke(line);
      break;
  }
}
