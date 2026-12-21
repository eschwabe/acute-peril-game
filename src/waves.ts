import { WAVES } from './config';
import type { EnemyKind } from './enemies';

/** Cost in wave budget, and the first wave each enemy can appear in. */
const ROSTER: { kind: EnemyKind; cost: number; from: number }[] = [
  { kind: 'drifter', cost: 1, from: 1 },
  { kind: 'seeker', cost: 1.5, from: 2 },
  { kind: 'dodger', cost: 2, from: 3 },
  { kind: 'lancer', cost: 2.5, from: 4 },
  { kind: 'splitter', cost: 3, from: 6 },
  { kind: 'orbiter', cost: 2, from: 7 },
];

export type Formation = 'scatter' | 'corners' | 'ring' | 'line';

export interface SpawnGroup {
  kind: EnemyKind;
  count: number;
  formation: Formation;
}

export interface WavePlan {
  number: number;
  boss: boolean;
  groups: SpawnGroup[];
  /** Seconds between groups. */
  interval: number;
}

export function isBossWave(n: number): boolean {
  return n % WAVES.bossEvery === 0;
}

/** Build a wave: a spending budget that grows each wave, split into groups. */
export function planWave(n: number): WavePlan {
  if (isBossWave(n)) {
    // A light escort so the arena isn't empty while the boss enters.
    return {
      number: n,
      boss: true,
      groups: [{ kind: 'drifter', count: 4, formation: 'corners' }],
      interval: 1,
    };
  }
  const available = ROSTER.filter((r) => n >= r.from);
  let budget = 8 + n * 3.5;
  const groups: SpawnGroup[] = [];
  // Introduce the newest enemy type with its own group.
  const newest = available.find((r) => r.from === n);
  if (newest) {
    groups.push({ kind: newest.kind, count: 3, formation: 'scatter' });
    budget -= newest.cost * 3;
  }
  while (budget > 0) {
    const pick = available[Math.floor(Math.random() * available.length)];
    const count = Math.max(1, Math.min(8, Math.round(Math.random() * (2 + n / 3)) + 1));
    const roll = Math.random();
    const formation: Formation =
      count >= 4 && roll < 0.25
        ? 'ring'
        : count === 4 && roll < 0.5
          ? 'corners'
          : count >= 3 && roll < 0.65
            ? 'line'
            : 'scatter';
    groups.push({ kind: pick.kind, count, formation });
    budget -= pick.cost * count;
  }
  return { number: n, boss: false, groups, interval: Math.max(0.6, 2.2 - n * 0.12) };
}
