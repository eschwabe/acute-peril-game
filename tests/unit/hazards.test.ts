import { describe, expect, it } from 'vitest';
import { ARENA, PLAYER, WALLS, WELL } from '../../src/game/config';
import { GravityWell, wellSpot } from '../../src/game/hazards';
import { planWave } from '../../src/game/waves';

/** A well that has finished fading in. */
function openWell(): GravityWell {
  const w = new GravityWell(600, 400);
  w.update(WELL.warnTime + 0.01, 0);
  return w;
}

describe('GravityWell', () => {
  it('is harmless until it has faded in', () => {
    const w = new GravityWell(600, 400);
    expect(w.active).toBe(false);
    expect(w.pull({ x: 700, y: 400 }, 100)).toEqual({ x: 0, y: 0 });
    expect(w.swallows({ x: 600, y: 400 }, 10)).toBe(false);
  });

  it('pulls toward its core, harder up close and not at all out of reach', () => {
    const w = openWell();
    const near = w.pull({ x: 650, y: 400 }, 100);
    const far = w.pull({ x: 800, y: 400 }, 100);
    expect(near.x).toBeLessThan(far.x);
    expect(far.x).toBeLessThan(0);
    expect(w.pull({ x: 600 + WELL.reach, y: 400 }, 100)).toEqual({ x: 0, y: 0 });
  });

  it('never pulls harder than the ship can thrust', () => {
    expect(WELL.shipPull).toBeLessThan(PLAYER.accel);
  });

  it('bends a shot toward itself without changing its speed', () => {
    const w = openWell();
    const shot = { x: 600, y: 300, vx: 1000, vy: 0 };
    expect(w.bend(shot, WELL.shotPull, 1 / 60)).toBe(true);
    expect(shot.vy).toBeGreaterThan(0);
    expect(Math.hypot(shot.vx, shot.vy)).toBeCloseTo(1000);
  });

  it('stops pulling once closed, then fades away', () => {
    const w = openWell();
    w.close();
    expect(w.active).toBe(false);
    expect(w.update(0.1, 0)).toBe(true);
    expect(w.update(1, 0)).toBe(false);
  });
});

it('opens wells where the closing walls cannot reach them', () => {
  for (let i = 0; i < 200; i++) {
    const p = wellSpot([{ x: ARENA.width / 2, y: ARENA.height / 2 }]);
    expect(Math.min(p.x, ARENA.width - p.x)).toBeGreaterThan(WALLS.x + WELL.coreRadius);
    expect(Math.min(p.y, ARENA.height - p.y)).toBeGreaterThan(WALLS.y + WELL.coreRadius);
  }
});

it('brings hazards in level by level and never in a boss fight', () => {
  const hazards = (level: number) =>
    [1, 2, 3, 4, 5].map((i) => {
      const w = planWave(level, i);
      return `${w.wells}${w.walls ? 'w' : ''}`;
    });
  expect(hazards(1)).toEqual(['0', '0', '0', '0', '0']);
  expect(hazards(2)).toEqual(['0', '1', '0', '1', '0']);
  expect(hazards(3)).toEqual(['0', '0w', '0', '0w', '0']);
  expect(hazards(5)).toEqual(['1', '0w', '1', '1w', '0']);
  expect(hazards(8)).toEqual(['2', '0w', '2', '2w', '0']);
});
