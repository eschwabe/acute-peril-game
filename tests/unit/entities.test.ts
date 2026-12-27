import { describe, expect, it } from 'vitest';
import { ARENA, BULLET, DASH, PLAYER } from '../../src/game/config';
import { ENEMIES, Enemy, type EnemyKind } from '../../src/game/enemies';
import { Bullet, Player } from '../../src/game/entities';

const aim = { x: ARENA.width, y: ARENA.height / 2 };

/** Fly for a while at a given frame rate. */
const fly = (p: Player, seconds: number, x = 0, y = 0, fps = 60) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) p.update(1 / fps, x, y, aim);
};

describe('Player', () => {
  it('stays inside the arena', () => {
    const p = new Player();
    fly(p, 5, -1, -1);
    expect(p.x).toBe(PLAYER.radius);
    expect(p.y).toBe(PLAYER.radius);
  });

  it('dashes the same distance at any frame rate', () => {
    // Just after the dash, before the ship coasts any farther.
    for (const fps of [100, 200, 500]) {
      const p = new Player();
      const x = p.x;
      expect(p.dash(1, 0)).toBe(true);
      fly(p, DASH.time, 0, 0, fps);
      expect(p.x - x).toBeCloseTo(DASH.speed * DASH.time, 0);
    }
  });

  it('is safe during a dash and has to recharge after it', () => {
    const p = new Player();
    p.dash(1, 0);
    fly(p, 0.05);
    expect(p.safe).toBe(true);
    expect(p.dash(1, 0)).toBe(false);
    fly(p, DASH.time + DASH.grace + 0.1);
    expect(p.safe).toBe(false);
    expect(p.dash(1, 0)).toBe(false);
    fly(p, DASH.cooldown);
    expect(p.dash(1, 0)).toBe(true);
  });
});

describe('Bullet', () => {
  it('is spent at the wall', () => {
    const b = new Bullet(ARENA.width - 5, 100, BULLET.speed, 0);
    expect(b.update(0.02)).toBe(false);
  });

  it('bounces off the wall with Ricochet, then is spent', () => {
    const b = new Bullet(ARENA.width - 5, 100, BULLET.speed, 0);
    b.bounces = 1;
    expect(b.update(0.02)).toBe(true);
    expect(b.vx).toBe(-BULLET.speed);
    let steps = 0;
    while (b.update(0.02)) expect(++steps).toBeLessThan(200);
    expect(b.bounces).toBe(0);
  });
});

describe('Enemy', () => {
  const kinds = Object.keys(ENEMIES) as EnemyKind[];

  it.each(kinds)('%s stays inside the arena', (kind) => {
    const e = new Enemy(kind, 60, 60, 0, 1.4);
    const ctx = { players: [{ x: 20, y: 20 }], bullets: [], time: 0 };
    for (let i = 0; i < 1200; i++) {
      ctx.time += 1 / 60;
      e.update(1 / 60, ctx);
      expect(e.x).toBeGreaterThanOrEqual(e.radius);
      expect(e.x).toBeLessThanOrEqual(ARENA.width - e.radius);
      expect(e.y).toBeGreaterThanOrEqual(e.radius);
      expect(e.y).toBeLessThanOrEqual(ARENA.height - e.radius);
    }
  });

  it.each(kinds)('%s dies after its hit points run out', (kind) => {
    const e = new Enemy(kind, 60, 60, 0);
    for (let i = 1; i < ENEMIES[kind].hp; i++) expect(e.damage()).toBe(false);
    expect(e.damage()).toBe(true);
  });

  it('is harmless until it has faded in', () => {
    const e = new Enemy('drifter', 100, 100, 0.5);
    expect(e.active).toBe(false);
    e.update(0.6, { players: [{ x: 0, y: 0 }], bullets: [], time: 0 });
    expect(e.active).toBe(true);
  });
});
