import { Apex } from './apex';
import type { Boss } from './boss';
import { Crossbeam } from './crossbeam';
import { Hexarch } from './hexarch';
import { Orrery } from './orrery';
import { Shattergon } from './shattergon';

export type { Beam, Boss, BossHit, BossSound } from './boss';

interface BossSpec {
  name: string;
  /** Shape and color of its icon on the level meter; 0 sides is a circle. */
  sides: number;
  color: number;
  create: new (level: number, name: string) => Boss;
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

export function createBoss(level: number): Boss {
  return new (bossSpec(level).create)(level, bossName(level));
}
