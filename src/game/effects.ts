import type { Sfx } from '../view/audio';

export type SoundName =
  | 'alarm'
  | 'bossCharge'
  | 'bossLaser'
  | 'explode'
  | 'gameOver'
  | 'multiplierUp'
  | 'shard'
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

export function playSound(sfx: Sfx, name: SoundName, value = 0): void {
  if (name === 'explode') sfx.explode(value > 0);
  else if (name === 'shard') sfx.shard(value);
  else sfx[name]();
}
