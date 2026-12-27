import type { Graphics } from 'pixi.js';
import { BOSS_SHAPES, type PartShape } from './bosses';
import { POWERUP, SHARD, SHOT, WELL } from './config';
import { ENEMIES, drawEnemy, type EnemyKind } from './enemies';
import { drawEnemyShot } from './entities';
import type { Sprite } from './net/frame';
import { POWER_COLORS, POWER_KINDS, drawPowerUp, type PowerKind } from './powerups';
import { drawShard } from './shards';

/** A kind of thing that the host moves, and how the guest draws it. */
export interface SpriteKind {
  /** `well` has no `draw`: a GravityWell animates itself. */
  type: 'enemy' | 'part' | 'shot' | 'pickup' | 'shard' | 'well';
  radius: number;
  color: number;
  draw?(): Graphics;
  /** For boss parts. */
  shape?: PartShape;
}

/** Both browsers run the same build, so a place in this list names a kind. */
export const SPRITE_KINDS: SpriteKind[] = [
  { type: 'well', radius: WELL.coreRadius, color: WELL.color },
  { type: 'shot', radius: SHOT.radius, color: SHOT.color, draw: drawEnemyShot },
  { type: 'shard', radius: SHARD.radius, color: 0, draw: drawShard },
  ...POWER_KINDS.map(
    (kind): SpriteKind => ({
      type: 'pickup',
      radius: POWERUP.radius,
      color: POWER_COLORS[kind],
      draw: () => drawPowerUp(kind),
    }),
  ),
  ...(Object.keys(ENEMIES) as EnemyKind[]).map(
    (kind): SpriteKind => ({
      type: 'enemy',
      radius: ENEMIES[kind].radius,
      color: ENEMIES[kind].color,
      draw: () => drawEnemy(kind),
    }),
  ),
  ...BOSS_SHAPES.map(
    (shape): SpriteKind => ({
      type: 'part',
      radius: shape.r,
      color: shape.color,
      draw: shape.draw,
      shape,
    }),
  ),
];

const WELL_KIND = 0;
const SHOT_KIND = 1;
const SHARD_KIND = 2;
const POWER_KIND = 3;
const ENEMY_KIND = POWER_KIND + POWER_KINDS.length;
const PART_KIND = ENEMY_KIND + Object.keys(ENEMIES).length;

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

const enemyKinds = Object.keys(ENEMIES);

const sprite = ({ id, x, y, gfx }: Drawn, kind: number, hp = 1, active = true): Sprite => ({
  id,
  kind,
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
    ...s.wells.map((w) => sprite(w, WELL_KIND, 1, w.open)),
    ...s.pickups.map((p) => sprite(p, POWER_KIND + POWER_KINDS.indexOf(p.kind))),
    ...s.shards.map((o) => sprite(o, SHARD_KIND)),
    ...s.enemies.map((e) => sprite(e, ENEMY_KIND + enemyKinds.indexOf(e.kind), e.hp, e.active)),
    ...s.parts.map((p) => sprite(p, PART_KIND + BOSS_SHAPES.indexOf(p.shape), p.hp)),
    ...s.shots.map((o) => sprite(o, SHOT_KIND)),
  ];
}
