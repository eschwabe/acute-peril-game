import { PLAYER } from './config';
import { Multiplier } from './shards';

/** What the whole crew shares: the points, their multiplier and the lives. */
export class Score {
  points = 0;
  lives = PLAYER.lives;
  readonly multiplier = new Multiplier();

  /** Score for destroying something, times the multiplier. */
  add(base: number): void {
    this.points += base * this.multiplier.value;
  }
}
