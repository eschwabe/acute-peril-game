import { Apex, APEX_SHAPES } from './apex';
import type { Boss, PartShape } from './boss';
import { Crossbeam, CROSSBEAM_SHAPES } from './crossbeam';
import { Hexarch, HEXARCH_SHAPES } from './hexarch';
import { Orrery, ORRERY_SHAPES } from './orrery';
import { Shattergon, SHATTERGON_SHAPES } from './shattergon';

export { beamHits, drawBeams, partHit } from './boss';
export type { Beam, Boss, BossHit, BossPart, BossSound, PartShape } from './boss';
export { drawOrbits } from './orrery';

/** Every shape that a boss can be built from. */
export const BOSS_SHAPES: PartShape[] = [
  ...HEXARCH_SHAPES,
  ...CROSSBEAM_SHAPES,
  ...SHATTERGON_SHAPES,
  ...ORRERY_SHAPES,
  ...APEX_SHAPES,
];

interface BossSpec {
  name: string;
  /** Shape and color of its icon on the level meter; 0 sides is a circle. */
  sides: number;
  color: number;
  create: new (level: number, name: string, toughness?: number) => Boss;
}

/** One boss per authored level. Overdrive levels go through them again. */
const BOSSES: BossSpec[] = [
  { name: 'HEXARCH', sides: 6, color: 0xff2d6f, create: Hexarch },
  { name: 'CROSSBEAM', sides: 4, color: 0x5dff6a, create: Crossbeam },
  { name: 'SHATTERGON', sides: 5, color: 0xff9a2e, create: Shattergon },
  { name: 'ORRERY', sides: 0, color: 0xffd23d, create: Orrery },
  { name: 'APEX', sides: 3, color: 0xff2d6f, create: Apex },
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function bossSpec(level: number): BossSpec {
  return BOSSES[(level - 1) % BOSSES.length];
}

/** The boss's name, with MK II, MK III and so on each time it returns. */
export function bossName(level: number): string {
  const mark = Math.floor((level - 1) / BOSSES.length);
  const { name } = bossSpec(level);
  return mark ? `${name} MK ${ROMAN[mark] ?? mark + 1}` : name;
}

/** The level's boss, with its health multiplied by `toughness`. */
export function createBoss(level: number, toughness = 1): Boss {
  return new (bossSpec(level).create)(level, bossName(level), toughness);
}
