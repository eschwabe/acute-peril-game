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

const percent = (share: number) => `${Math.round(share * 100)}%`;
const FASTER = percent(UPGRADE.speedStep);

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
    levels: [
      `Your ship flies ${FASTER} faster`,
      `Another ${FASTER} faster`,
      `Another ${FASTER} faster`,
    ],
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
    levels: [
      `Your dash recharges ${percent(1 - UPGRADE.dashScale)} faster`,
      'Your dash recharges faster still',
    ],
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
