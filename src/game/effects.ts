export type SoundName =
  | 'alarm'
  | 'bossCharge'
  | 'bossLaser'
  | 'dash'
  | 'dashReady'
  | 'explode'
  | 'gameOver'
  | 'multiplierUp'
  | 'shard'
  | 'shoot'
  | 'spawn'
  | 'start'
  | 'upgrade'
  | 'well';

export interface BurstOptions {
  speed?: number;
  life?: number;
  length?: number;
  angle?: number;
  spread?: number;
}

/**
 * Something seen or heard once. In co-op the host sends these to the guest,
 * so they are plain data.
 */
export type Effect =
  | ['burst', x: number, y: number, color: number, count: number, options?: BurstOptions]
  /** Push the background grid away from a spot. */
  | ['push', x: number, y: number, radius: number, strength: number]
  | ['shake', amount: number]
  | ['flash', alpha: number]
  | ['sound', name: SoundName, value?: number]
  /** Music: 0 calm, 1 normal play, 2 boss fight. */
  | ['mood', level: number]
  | ['banner', text: string, color: number, sub: string, major: boolean]
  /** An enemy destroyed. */
  | ['boom', id: number, x: number, y: number, color: number, quiet: boolean]
  /** A player's ship destroyed. */
  | ['crash', x: number, y: number, color: number]
  /** The score multiplier changed. */
  | ['multiplier', value: number, up: boolean];

/** Where the game's effects go. */
export interface Cues {
  /** Show or play something for this player only. */
  play(e: Effect): void;
  /** Show or play something for a friend this browser hosts, and nobody else. */
  send(e: Effect): void;
  /** Show or play something for both players. */
  show(e: Effect): void;
}

/** Effects of something a pilot did. A friend has already seen their own. */
export function tell(cues: Cues, pilot: { remote: boolean }, ...effects: Effect[]): void {
  for (const e of effects) {
    if (pilot.remote) cues.play(e);
    else cues.show(e);
  }
}
