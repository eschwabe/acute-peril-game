import type { Graphics } from 'pixi.js';
import { BOSS_SHAPES, type PartShape } from '../game/bosses';
import { POWERUP, SHARD, SHOT, WELL } from '../game/config';
import { ENEMIES, ENEMY_KINDS, drawEnemy, type EnemyKind } from '../game/enemies';
import { drawEnemyShot } from '../game/entities';
import type { Sprite } from './frame';
import { POWER_COLORS, POWER_KINDS, drawPowerUp, type PowerKind } from '../game/powerups';
import { drawShard } from '../game/shards';

/** A kind of thing that the host moves, and how the guest draws it. */
export interface SpriteKind {
  /** `well` has no `draw`: a GravityWell animates itself. */
  /** The kind of enemy or power-up, or the boss part's shape. */
  of: EnemyKind | PowerKind | PartShape | 'well' | 'shot' | 'shard';
  type: 'enemy' | 'part' | 'shot' | 'pickup' | 'shard' | 'well';
  radius: number;
  color: number;
  draw?(): Graphics;
  /** For boss parts. */
  shape?: PartShape;
}

/** Both browsers run the same build, so a place in this list names a kind. */
export const SPRITE_KINDS: SpriteKind[] = [
  { of: 'well', type: 'well', radius: WELL.coreRadius, color: WELL.color },
  { of: 'shot', type: 'shot', radius: SHOT.radius, color: SHOT.color, draw: drawEnemyShot },
  { of: 'shard', type: 'shard', radius: SHARD.radius, color: 0, draw: drawShard },
  ...POWER_KINDS.map((kind): SpriteKind => ({
    of: kind,
    type: 'pickup',
    radius: POWERUP.radius,
    color: POWER_COLORS[kind],
    draw: () => drawPowerUp(kind),
  })),
  ...ENEMY_KINDS.map((kind): SpriteKind => ({
    of: kind,
    type: 'enemy',
    radius: ENEMIES[kind].radius,
    color: ENEMIES[kind].color,
    draw: () => drawEnemy(kind),
  })),
  ...BOSS_SHAPES.map((shape): SpriteKind => ({
    of: shape,
    type: 'part',
    radius: shape.r,
    color: shape.color,
    draw: shape.draw,
    shape,
  })),
];

/** Where each kind is in the list. */
const PLACES = new Map(SPRITE_KINDS.map((k, i) => [k.of, i]));

interface Drawn {
  id: number;
  x: number;
  y: number;
  gfx: { rotation: number; alpha: number; scale: { x: number; y: number } };
}

/** Everything loose in the host's arena. */
export interface Scene {
  wells: readonly (Drawn & { open: boolean })[];
  shots: readonly Drawn[];
  shards: readonly Drawn[];
  pickups: readonly (Drawn & { kind: PowerKind })[];
  enemies: readonly (Drawn & { kind: EnemyKind; hp: number; active: boolean })[];
  parts: readonly (Drawn & { shape: PartShape; hp: number })[];
}

const sprite = ({ id, x, y, gfx }: Drawn, of: SpriteKind['of'], hp = 1, active = true): Sprite => ({
  id,
  kind: PLACES.get(of)!,
  x,
  y,
  rotation: gfx.rotation,
  alpha: gfx.alpha,
  scaleX: gfx.scale.x,
  scaleY: gfx.scale.y,
  hp,
  active,
});

/** List the scene for the guest, bottom to top. */
export function spritesOf(s: Scene): Sprite[] {
  return [
    ...s.wells.map((w) => sprite(w, 'well', 1, w.open)),
    ...s.pickups.map((p) => sprite(p, p.kind)),
    ...s.shards.map((o) => sprite(o, 'shard')),
    ...s.enemies.map((e) => sprite(e, e.kind, e.hp, e.active)),
    ...s.parts.map((p) => sprite(p, p.shape, p.hp)),
    ...s.shots.map((o) => sprite(o, 'shot')),
  ];
}
