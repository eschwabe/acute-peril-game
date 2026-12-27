// What the two players' browsers tell each other in co-op, along with their
// ships. The host's runs the game. The guest's flies its own ship and decides
// what that ship and its shots hit, so neither player has to wait for the
// other's browser.

import type { Beam } from './bosses';
import type { Effect } from './effects';
import type { WallPlan } from './field';
import type { MeterView } from './meter';
import type { Pilot } from './pilot';
import type { UpgradeId } from './upgrades';

export type RunState = 'playing' | 'paused' | 'pick' | 'over';

/** The parts of a pilot that the host keeps track of. */
export interface PilotState {
  bombs: number;
  shield: boolean;
  powers: Pilot['powers'];
  upgrades: [UpgradeId, number][];
}

/** From the host, with everything in the arena. */
export interface HostInfo {
  /** Goes up by one with each new run. */
  run: number;
  state: RunState;
  score: number;
  lives: number;
  multiplier: [value: number, shards: number];
  level: number;
  /** Overall wave count, for the score table. */
  stage: number;
  label: string;
  meter: MeterView;
  walls: WallPlan;
  beams: Beam[];
  host: PilotState;
  guest: PilotState;
  /** How many of the guest's bombs and crashes the host has dealt with this run. */
  seen: { bombs: number; crashes: number };
  effects: Effect[];
}

/** From the guest: what happened since its last message. */
export interface GuestInfo {
  /** The run this is about; news from an earlier one no longer matters. */
  run: number;
  /** Enemies and boss parts hit by the guest's shots and dashes. */
  hits: [id: number, damage: number][];
  bombs: number;
  /** Times the guest's ship was hit. */
  crashes: number;
  ask?: 'pause' | 'resume' | 'again';
  pick?: UpgradeId;
}

export const noNews = (run: number): GuestInfo => ({ run, hits: [], bombs: 0, crashes: 0 });

export const isNews = (g: GuestInfo): boolean =>
  !!(g.hits.length || g.bombs || g.crashes || g.ask || g.pick);

export function pilotState({ bombs, ship, powers, upgrades }: Pilot): PilotState {
  return { bombs, shield: ship.shield, powers, upgrades: upgrades.held };
}
