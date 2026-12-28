import { Arena, type Layers } from './arena';
import { Combat } from './combat';
import { CREW, PLAYER } from './config';
import { Director } from './director';
import type { Cues } from './effects';
import type { ShipState } from './entities';
import { Flight } from './flight';
import type { Pilot, Steering } from './pilot';
import { Score } from './score';
import type { UpgradeId } from './upgrades';

/** What a run needs from the app around it. */
export interface RunEvents extends Cues {
  /** A bomb went off, when a friend's browser runs the game. Returns false if this one does. */
  guestBomb(): boolean;
  /** A level is over, and it's time to pick upgrades. */
  levelDone(): void;
  gameOver(): void;
}

/** One game from start to finish: the parts that hold its rules, put together. */
export class Run {
  readonly arena: Arena;
  readonly score = new Score();
  readonly flight: Flight;
  readonly director: Director;
  readonly combat: Combat;

  constructor(layers: Layers, events: RunEvents) {
    this.arena = new Arena(layers);
    this.flight = new Flight(this.arena, events, () => {
      if (!events.guestBomb()) this.combat.bombBlast();
    });
    this.director = new Director(this.arena, this.score, events, () => {
      events.show(['mood', 0]);
      events.levelDone();
    });
    this.combat = new Combat(this.arena, this.score, this.flight, events, () => {
      events.show(['sound', 'gameOver']);
      events.show(['mood', 0]);
      events.gameOver();
    });
  }

  /** Get the arena and crew ready. `flipped` swaps the ships' places. */
  reset(flipped = false): void {
    const { crew } = this.arena;
    this.arena.clear();
    crew.forEach((p, i) => {
      p.reset();
      // Side by side in the middle.
      const side = (i - (crew.length - 1) / 2) * (flipped ? -1 : 1);
      p.ship.x += side * CREW.startGap;
      this.flight.syncUpgrades(p);
    });
    this.score.points = 0;
    this.score.lives = crew.length > 1 ? CREW.lives : PLAYER.lives;
    this.score.multiplier.reset();
    this.director.reset();
  }

  update(
    dt: number,
    time: number,
    steer: (p: Pilot) => Steering,
    friend: ShipState | null = null,
  ): void {
    this.flight.update(dt, time, steer, friend);
    this.arena.updateLoose(dt, time);
    this.director.update(dt);
    this.arena.updateEnemies(dt, time);
    this.director.updateBoss(dt);
    this.combat.handleCollisions();
  }

  applyUpgrade(p: Pilot, id: UpgradeId): void {
    p.upgrades.add(id);
    this.flight.syncUpgrades(p);
    if (id === 'spareShip') this.score.lives += 1;
    if (id === 'bombBay') p.bombs = p.upgrades.maxBombs;
    if (id === 'autoShield') p.ship.shield = true;
  }

  /** Empty the arena once a run is over for good. */
  end(): void {
    this.arena.clear();
    this.director.reset();
    for (const p of this.arena.crew) p.hide();
    this.arena.removeFriend();
  }
}
