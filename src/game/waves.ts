import { LEVELS } from './config';
import { ENEMIES, type EnemyKind } from './enemies';
import { clamp, pick } from './math';

const ALL: EnemyKind[] = ['drifter', 'seeker', 'dodger', 'lancer', 'splitter', 'orbiter'];

export interface LevelSpec {
  name: string;
  /** Enemy kinds that can appear in this level's waves. */
  roster: EnemyKind[];
  /** New kinds, each introduced with its own group in the given wave (1-based). */
  intro: { kind: EnemyKind; wave: number }[];
  /** Multiplier on enemy speed. */
  speed: number;
  /** Waves in which gravity wells open, and in which the arena's walls close in. */
  wells: number[];
  walls: number[];
}

/**
 * The authored levels. Each adds new enemies; past the last one the game keeps
 * going with every enemy, more of them, and a little more speed each level.
 * Wells arrive in level 2 and closing walls in level 3; from level 5 most waves
 * have one, and the last wave has both.
 */
const AUTHORED: LevelSpec[] = [
  {
    name: 'FIRST CONTACT',
    roster: ['drifter', 'seeker'],
    intro: [{ kind: 'seeker', wave: 2 }],
    speed: 1,
    wells: [],
    walls: [],
  },
  {
    name: 'CROSSFIRE',
    roster: ['drifter', 'seeker', 'dodger', 'lancer'],
    intro: [
      { kind: 'dodger', wave: 1 },
      { kind: 'lancer', wave: 3 },
    ],
    speed: 1,
    wells: [2, 4],
    walls: [],
  },
  {
    name: 'FRACTURE',
    roster: ['drifter', 'seeker', 'dodger', 'lancer', 'splitter'],
    intro: [{ kind: 'splitter', wave: 1 }],
    speed: 1.05,
    wells: [],
    walls: [2, 4],
  },
  {
    name: 'ORBIT',
    roster: ALL,
    intro: [{ kind: 'orbiter', wave: 1 }],
    speed: 1.1,
    wells: [2, 4],
    walls: [3],
  },
  {
    name: 'ACUTE PERIL',
    roster: ALL,
    intro: [],
    speed: 1.15,
    wells: [1, 3, 4],
    walls: [2, 4],
  },
];

export const AUTHORED_LEVELS = AUTHORED.length;

export function levelSpec(n: number): LevelSpec {
  const authored = AUTHORED[n - 1];
  if (authored) return authored;
  const last = AUTHORED[AUTHORED.length - 1];
  const extra = n - AUTHORED.length;
  return {
    ...last,
    name: `OVERDRIVE ${extra}`,
    speed: Math.min(LEVELS.maxSpeed, last.speed + extra * 0.04),
  };
}

export type Formation = 'scatter' | 'corners' | 'ring' | 'line';

export interface SpawnGroup {
  kind: EnemyKind;
  count: number;
  formation: Formation;
}

export interface WavePlan {
  /** 1 to LEVELS.waves for normal waves; LEVELS.waves + 1 is the boss fight. */
  index: number;
  boss: boolean;
  groups: SpawnGroup[];
  /** Seconds between groups. */
  interval: number;
  /** Enemies the wave plans to spawn, for the progress meter. */
  total: number;
  /** Gravity wells open at a time (0 for none). */
  wells: number;
  /** Whether the arena's walls close in from time to time. */
  walls: boolean;
}

/** Overall difficulty step: counts every wave and boss fight so far, from 1. */
export function stageOf(level: number, index: number): number {
  return (level - 1) * (LEVELS.waves + 1) + index;
}

/** Map an old-style global wave number (boss every 5th) to a level and wave. */
export function fromStage(stage: number): { level: number; index: number } {
  const per = LEVELS.waves + 1;
  const s = Math.max(1, Math.floor(stage));
  return { level: Math.ceil(s / per), index: ((s - 1) % per) + 1 };
}

/**
 * Build one wave of a level: a budget that grows with difficulty, split into
 * groups. `scale` multiplies the budget, as for two players.
 */
export function planWave(level: number, index: number, scale = 1): WavePlan {
  const spec = levelSpec(level);
  if (index > LEVELS.waves) {
    // A light escort so the arena isn't empty while the boss enters.
    const count = 4 + Math.min(4, level - 1);
    return {
      index,
      boss: true,
      groups: [{ kind: level >= 3 ? 'seeker' : 'drifter', count, formation: 'corners' }],
      interval: 1,
      total: count,
      wells: 0,
      walls: false,
    };
  }
  const stage = stageOf(level, index);
  let budget = (8 + stage * 3.5) * scale;
  const groups: SpawnGroup[] = [];
  for (const intro of spec.intro) {
    if (intro.wave !== index) continue;
    groups.push({ kind: intro.kind, count: 3, formation: 'scatter' });
    budget -= ENEMIES[intro.kind].cost * 3;
  }
  // Kinds still waiting for their introduction stay out until then.
  const available = spec.roster.filter(
    (k) => !spec.intro.some((i) => i.kind === k && i.wave > index),
  );
  while (budget > 0) {
    const kind = pick(available);
    const count = clamp(Math.round(Math.random() * (2 + stage / 3)) + 1, 1, 8);
    const roll = Math.random();
    const formation: Formation =
      count >= 4 && roll < 0.25
        ? 'ring'
        : count === 4 && roll < 0.5
          ? 'corners'
          : count >= 3 && roll < 0.65
            ? 'line'
            : 'scatter';
    groups.push({ kind, count, formation });
    budget -= ENEMIES[kind].cost * count;
  }
  return {
    index,
    boss: false,
    groups,
    interval: Math.max(0.6, 2.2 - stage * 0.12),
    total: groups.reduce((n, g) => n + g.count, 0),
    wells: spec.wells.includes(index) ? (level > AUTHORED_LEVELS ? 2 : 1) : 0,
    walls: spec.walls.includes(index),
  };
}
