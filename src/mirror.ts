import { Graphics, type Container } from 'pixi.js';
import { drawBeams, drawOrbits, type Beam, type PartShape } from './bosses';
import type { Sprite } from './net/frame';
import { mix, mixAngle, type Moment } from './net/playback';
import { SPRITE_KINDS, type SpriteKind } from './sprites';

/** The guest's copy of one thing in the host's arena. */
export interface Copy {
  readonly id: number;
  readonly kind: SpriteKind;
  readonly gfx: Graphics;
  x: number;
  y: number;
  radius: number;
  hp: number;
  active: boolean;
}

type Part = Copy & { shape: PartShape };

interface Layers {
  pickups: Container;
  enemies: Container;
  shots: Container;
}

/**
 * The guest's copy of the host's arena. The guest's own hits show at once, so
 * things can be gone here before the host has heard about it.
 */
export class Mirror {
  /** What the host's arena holds, by type and without anything destroyed here. */
  enemies: Copy[] = [];
  shots: Copy[] = [];
  parts: Part[] = [];
  beams: Beam[] = [];
  private readonly copies = new Map<number, Copy>();
  /** Destroyed here, but still in the host's updates. */
  private readonly gone = new Set<number>();
  private readonly beamGfx = new Graphics();
  private readonly orbitGfx = new Graphics();

  constructor(private readonly layers: Layers) {}

  /** Show the host's arena as it was at one moment. */
  update(sprites: readonly Sprite[], beams: Beam[], time: number): void {
    const { enemies, pickups, shots } = this.layers;
    if (!this.beamGfx.parent) enemies.addChild(this.beamGfx, this.orbitGfx);
    const present = new Set<number>();
    this.enemies = [];
    this.shots = [];
    this.parts = [];
    for (const s of sprites) {
      const kind = SPRITE_KINDS[s.kind];
      if (!kind?.draw) continue;
      present.add(s.id);
      if (this.gone.has(s.id)) continue;
      let c = this.copies.get(s.id);
      if (!c) {
        c = { ...s, kind, gfx: kind.draw(), radius: kind.radius };
        this.copies.set(s.id, c);
        const layer = {
          pickup: pickups,
          shard: pickups,
          enemy: enemies,
          part: enemies,
          shot: shots,
          well: pickups,
        };
        layer[kind.type].addChild(c.gfx);
      }
      c.x = s.x;
      c.y = s.y;
      c.active = s.active;
      // Hits made here take a while to come back in the host's count.
      c.hp = Math.min(c.hp, s.hp);
      c.gfx.position.set(s.x, s.y);
      c.gfx.rotation = s.rotation;
      c.gfx.alpha = s.alpha;
      c.gfx.scale.set(s.scaleX, s.scaleY);
      if (kind.type === 'enemy') this.enemies.push(c);
      else if (kind.type === 'shot') this.shots.push(c);
      else if (kind.shape) this.parts.push(Object.assign(c, { shape: kind.shape }));
    }
    for (const [id, c] of this.copies) if (!present.has(id)) this.drop(c);
    for (const id of this.gone) if (!present.has(id)) this.gone.delete(id);
    this.beams = beams;
    drawBeams(this.beamGfx, beams, time);
    drawOrbits(this.orbitGfx, this.parts);
  }

  /** Take something out ahead of the host. */
  destroy(c: Copy): void {
    this.gone.add(c.id);
    this.drop(c);
    this.enemies = this.enemies.filter((e) => e !== c);
    this.shots = this.shots.filter((s) => s !== c);
  }

  /** True if this was already destroyed here, before the host's word came. */
  knew(id: number): boolean {
    return this.gone.has(id);
  }

  /** How many copies there are of each type, for tests. */
  get sights(): Partial<Record<SpriteKind['type'], number>> {
    const n: Partial<Record<SpriteKind['type'], number>> = {};
    for (const { kind } of this.copies.values()) n[kind.type] = (n[kind.type] ?? 0) + 1;
    return n;
  }

  clear(): void {
    for (const c of this.copies.values()) c.gfx.destroy();
    this.copies.clear();
    this.gone.clear();
    this.beamGfx.clear();
    this.orbitGfx.clear();
    this.enemies = [];
    this.shots = [];
    this.parts = [];
    this.beams = [];
  }

  private drop(c: Copy): void {
    c.gfx.destroy();
    this.copies.delete(c.id);
  }
}

/** The boss's beams at a moment between two updates. */
export function beamsAt({ from, to, mix: k }: Moment<{ info: { beams: Beam[] } }>): Beam[] {
  const next = to.info.beams;
  return from.info.beams.map((a, i) => {
    const b = next.length === from.info.beams.length ? next[i] : a;
    return {
      ...a,
      x: mix(a.x, b.x, k),
      y: mix(a.y, b.y, k),
      angle: mixAngle(a.angle, b.angle, k),
      length: mix(a.length, b.length, k),
    };
  });
}
