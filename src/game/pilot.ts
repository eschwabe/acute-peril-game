import { BOMB, COLORS } from './config';
import { Player, type Wingman } from './entities';
import type { Vec } from './math';
import { Upgrades } from './upgrades';

/** What the player wants the ship to do this frame, in arena directions. */
export interface Steering {
  move: Vec;
  /** The point to aim at. */
  aim: Vec;
  dash: boolean;
  /** Held down. */
  fire: boolean;
  bomb: boolean;
}

/**
 * One player's ship and everything that is theirs alone. The score, its
 * multiplier and the lives belong to the whole crew, so Game keeps those.
 */
export class Pilot {
  readonly ship: Player;
  readonly upgrades = new Upgrades();
  wingmen: Wingman[] = [];
  bombs = BOMB.start;
  /** Seconds left of each timed power-up. */
  powers = { spread: 0, rapid: 0 };
  fireCooldown = 0;
  /** True while its guns are going. */
  firing = false;
  /** Shots fired this run; wingmen join in on some of them. */
  shotCount = 0;
  /** Seconds a dash pressed too early still counts for. */
  dashBuffer = 0;
  /** Boss parts already hit by the current dash. */
  readonly dashHits = new Set<object>();
  trailTimer = 0;

  /** `remote` is for a ship flown in the friend's browser, which also says what it hits. */
  constructor(
    readonly color: number = COLORS.player,
    readonly remote = false,
  ) {
    this.ship = new Player(color);
    this.ship.gfx.visible = false;
  }

  /** Get ready for a new run. Its wingmen must be gone already. */
  reset(): void {
    this.upgrades.reset();
    this.bombs = BOMB.start;
    this.powers = { spread: 0, rapid: 0 };
    this.fireCooldown = 0;
    this.firing = false;
    this.shotCount = 0;
    this.dashBuffer = 0;
    this.dashHits.clear();
    this.ship.reset();
    this.ship.gfx.visible = true;
  }

  addBomb(): void {
    this.bombs = Math.min(this.upgrades.maxBombs, this.bombs + 1);
  }

  hide(): void {
    this.setVisible(false);
  }

  show(): void {
    this.setVisible(true);
  }

  private setVisible(visible: boolean): void {
    this.ship.gfx.visible = visible;
    for (const w of this.wingmen) w.gfx.visible = visible;
  }
}
