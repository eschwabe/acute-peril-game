import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { createBoss, partHit } from '../../src/game/bosses';
import { Enemy, ENEMIES, type EnemyKind } from '../../src/game/enemies';
import { Mirror } from '../../src/net/mirror';
import { SPRITE_KINDS, spritesOf, type Scene } from '../../src/net/sprites';

const scene = (over: Partial<Scene>): Scene => ({
  wells: [],
  shots: [],
  shards: [],
  pickups: [],
  enemies: [],
  parts: [],
  ...over,
});
const mirror = () =>
  new Mirror({ pickups: new Container(), enemies: new Container(), shots: new Container() });

describe('sprites', () => {
  it('name every enemy and boss part', () => {
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const [s] = spritesOf(scene({ enemies: [new Enemy(kind, 5, 6, 0)] }));
      expect(SPRITE_KINDS[s.kind]).toMatchObject({ type: 'enemy', color: ENEMIES[kind].color });
    }
    for (let level = 1; level <= 5; level++) {
      const parts = createBoss(level).standing;
      const sprites = spritesOf(scene({ parts }));
      expect(sprites.map((s) => SPRITE_KINDS[s.kind].shape)).toEqual(parts.map((p) => p.shape));
    }
  });
});

describe('Mirror', () => {
  it('adds, moves and drops copies along with the host', () => {
    const m = mirror();
    const e = new Enemy('seeker', 100, 100, 0);
    m.update(spritesOf(scene({ enemies: [e] })), [], 0);
    const [copy] = m.enemies;
    e.x = 140;
    m.update(spritesOf(scene({ enemies: [e] })), [], 0);
    expect(m.enemies).toEqual([copy]);
    expect(copy).toMatchObject({ x: 140, hp: 1, active: true });
    m.update([], [], 0);
    expect(m.enemies).toEqual([]);
  });

  it('keeps something destroyed here gone until the host agrees', () => {
    const m = mirror();
    const enemies = [new Enemy('seeker', 100, 100, 0)];
    m.update(spritesOf(scene({ enemies })), [], 0);
    m.destroy(m.enemies[0]);
    m.update(spritesOf(scene({ enemies })), [], 0);
    expect(m.enemies).toEqual([]);
    expect(m.knew(enemies[0].id)).toBe(true);
    m.update([], [], 0);
    expect(m.knew(enemies[0].id)).toBe(false);
  });

  it('counts a hit once, though the host reports it later', () => {
    const m = mirror();
    const e = new Enemy('splitter', 100, 100, 0);
    const update = () => m.update(spritesOf(scene({ enemies: [e] })), [], 0);
    update();
    m.enemies[0].hp -= 1;
    update();
    expect(m.enemies[0].hp).toBe(2);
    e.damage();
    update();
    expect(m.enemies[0].hp).toBe(2);
    e.damage();
    update();
    expect(m.enemies[0].hp).toBe(1);
  });

  it("stops shots at the Orrery's armor, but not in its gaps", () => {
    const m = mirror();
    const boss = createBoss(4);
    m.update(spritesOf(scene({ parts: boss.standing })), [], 0);
    const at = (dx: number, dy: number) =>
      partHit(m.parts, { x: boss.x + dx, y: boss.y + dy }, 4)?.shape;
    expect(at(0, 40)?.stops).toBeDefined();
    expect(at(40, 0)).toBeDefined();
    expect(at(40, 0)?.stops).toBeUndefined();
  });
});
