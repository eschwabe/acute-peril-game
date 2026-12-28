// What the two players' browsers tell each other in co-op, along with their
// ships. The host's runs the game. The guest's flies its own ship and decides
// what that ship and its shots hit, so neither player has to wait for the
// other's browser.

import type { Beam } from '../game/bosses';
import type { Effect } from '../game/effects';
import type { WallPlan } from '../game/field';
import type { Readouts } from '../game/director';
import type { ShipState } from '../game/entities';
import type { Pilot } from '../game/pilot';
import type { Run } from '../game/run';
import type { UpgradeId } from '../game/upgrades';

export type RunState = 'playing' | 'paused' | 'pick' | 'over';
export type State = 'title' | 'lobby' | RunState;

/** The parts of a pilot that the host keeps track of. */
export interface PilotState {
  bombs: number;
  shield: boolean;
  powers: Pilot['powers'];
  upgrades: [UpgradeId, number][];
}

/** From the host, with everything in the arena. */
export interface HostInfo extends Readouts {
  /** Goes up by one with each new run. */
  run: number;
  /** The run's ID in the play stats, or null if it isn't counted. */
  statsRun: string | null;
  state: RunState;
  score: number;
  lives: number;
  multiplier: [value: number, shards: number];
  walls: WallPlan;
  beams: Beam[];
  host: PilotState;
  guest: PilotState;
  /** How many of the guest's bombs and crashes the host has dealt with this run. */
  seen: { bombs: number; crashes: number };
  effects: Effect[];
}

/** What either player can ask of the run they share. */
export type Request = 'pause' | 'resume' | 'again';

/** From the guest: what happened since its last message. */
export interface GuestInfo {
  /** The run this is about; news from an earlier one no longer matters. */
  run: number;
  /** Enemies and boss parts hit by the guest's shots and dashes. */
  hits: [id: number, damage: number][];
  bombs: number;
  /** Times the guest's ship was hit. */
  crashes: number;
  ask?: Request;
  pick?: UpgradeId;
}

export const noNews = (run: number): GuestInfo => ({ run, hits: [], bombs: 0, crashes: 0 });

export const isNews = (g: GuestInfo): boolean =>
  !!(g.hits.length || g.bombs || g.crashes || g.ask || g.pick);

export function pilotState({ bombs, ship, powers, upgrades }: Pilot): PilotState {
  return { bombs, shield: ship.shield, powers, upgrades: upgrades.held };
}

export function shipState({ ship, firing }: Pilot): ShipState {
  const { x, y, vx, vy, angle, dashed, invuln } = ship;
  return { x, y, vx, vy, angle, dashing: dashed, firing, safe: invuln > 0 };
}

/** What co-op needs from the app: the run, the screen it is on, and ways to change it. */
export interface Table {
  readonly state: State;
  readonly run: Run;
  /** The current run's ID in the play stats, or null if it isn't counted. */
  readonly statsRun: string | null;
  /** Start a run of our own. */
  start(): void;
  /** Clear the arena and show it, for a run that the host started or that we came back to. */
  begin(hostRun: string | null): void;
  pause(): void;
  resume(): void;
  /** Do this if the run is in a state for it, or as a guest ask the host to. */
  request(what: Request): void;
  gameOver(): void;
  openPicker(): void;
  closePicker(): void;
  openLobby(): void;
  /** Clear away a run and the friend in it. */
  endRun(): void;
  /** Go back to the title screen, leaving the friend if there is one. */
  toTitle(): void;
  play(e: Effect): void;
}
