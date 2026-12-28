import type { ShipState } from '../game/entities';
import { FIELD } from '../game/field';
import type { UpgradeId } from '../game/upgrades';
import { pilotState, shipState, type GuestInfo, type HostInfo, type Table } from './coop';
import type { Effect } from '../game/effects';
import type { Link } from './link';
import { Peer } from './peer';
import { spritesOf } from './sprites';

/** The host's side of co-op: this browser runs the game, and shows it to the guest. */
export class Host {
  readonly peer: Peer<GuestInfo, HostInfo>;
  /** The upgrade the guest picked on the current upgrade screen. */
  friendPick: UpgradeId | null = null;
  /** Counts runs, so late messages about the last one can be told apart. */
  private runs = 0;
  /** What the guest should see and hear, since the last message. */
  private effects: Effect[] = [];
  /** The guest's bombs and crashes dealt with this run. */
  private seen = { bombs: 0, crashes: 0 };

  constructor(
    link: Link,
    private readonly table: Table,
  ) {
    this.peer = new Peer(link);
  }

  newRun(): void {
    this.runs += 1;
    this.effects = [];
    this.seen = { bombs: 0, crashes: 0 };
  }

  /** Have the guest see or hear something with the next message. */
  tell(e: Effect): void {
    this.effects.push(e);
  }

  /** True if there is something to tell even while nothing moves. */
  get hasNews(): boolean {
    return this.effects.length > 0;
  }

  read(now: number): void {
    for (const info of this.peer.read(now)) this.obey(info);
  }

  /** Where the guest's ship is. */
  friend(now: number): ShipState | null {
    return this.peer.ship(now);
  }

  send(): void {
    const { state, run } = this.table;
    if (state === 'title' || state === 'lobby') return;
    const { arena, score, director } = run;
    const [me, friend] = arena.crew;
    const info: HostInfo = {
      run: this.runs,
      statsRun: this.table.statsRun,
      state,
      score: score.points,
      lives: score.lives,
      multiplier: [score.multiplier.value, score.multiplier.shards],
      level: director.level,
      stage: director.stage,
      label: director.label,
      meter: director.meter,
      walls: FIELD.plan,
      beams: arena.boss?.beams ?? [],
      host: pilotState(me),
      guest: pilotState(friend),
      seen: this.seen,
      effects: this.effects,
    };
    const { wells, shots, shards, pickups, enemies, boss } = arena;
    const parts = boss?.standing ?? [];
    this.peer.send(
      shipState(me),
      info,
      spritesOf({ wells, shots, shards, pickups, enemies, parts }),
    );
    this.effects = [];
  }

  /** Act on what the guest did. */
  private obey(info: GuestInfo): void {
    if (info.run !== this.runs) return;
    const { table } = this;
    const { arena, combat, flight } = table.run;
    const friend = arena.crew[1];
    this.seen.bombs += info.bombs;
    this.seen.crashes += info.crashes;
    if (table.state === 'playing' || table.state === 'paused') {
      combat.strike(info.hits);
      if (info.bombs && friend.bombs > 0) flight.bomb(friend);
      if (info.crashes) combat.crash(friend);
    }
    if (info.pick && table.state === 'pick') this.friendPick = info.pick;
    if (info.ask === 'pause' && table.state === 'playing') table.pause();
    else if (info.ask === 'resume' && table.state === 'paused') table.resume();
    else if (info.ask === 'again' && table.state === 'over') table.start();
  }
}
