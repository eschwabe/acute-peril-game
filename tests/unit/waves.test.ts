import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/game/config';
import { AUTHORED_LEVELS, fromStage, levelSpec, planWave, stageOf } from '../../src/game/waves';

const levels = Array.from({ length: AUTHORED_LEVELS + 3 }, (_, i) => i + 1);
const waves = Array.from({ length: LEVELS.waves }, (_, i) => i + 1);

describe('stages', () => {
  it('converts a level and wave to an overall count and back', () => {
    for (const level of levels) {
      for (const index of [...waves, LEVELS.waves + 1]) {
        expect(fromStage(stageOf(level, index))).toEqual({ level, index });
      }
    }
  });

  it('starts at the beginning for nonsense values', () => {
    expect(fromStage(0)).toEqual({ level: 1, index: 1 });
    expect(fromStage(-7)).toEqual({ level: 1, index: 1 });
  });
});

describe('levelSpec', () => {
  it('keeps going past the authored levels, up to a top speed', () => {
    expect(levelSpec(AUTHORED_LEVELS + 1).name).toBe('OVERDRIVE 1');
    expect(levelSpec(500).speed).toBe(LEVELS.maxSpeed);
  });

  it('never gets slower from one level to the next', () => {
    for (const n of levels.slice(1)) {
      expect(levelSpec(n).speed).toBeGreaterThanOrEqual(levelSpec(n - 1).speed);
    }
  });
});

describe('planWave', () => {
  // Waves are random, so each check looks at many of them.
  const plans = (level: number, index: number) =>
    Array.from({ length: 50 }, () => planWave(level, index));

  it('ends each level with a boss fight', () => {
    for (const level of levels) {
      for (const index of waves) expect(planWave(level, index).boss).toBe(false);
      expect(planWave(level, LEVELS.waves + 1).boss).toBe(true);
    }
  });

  it('sends more enemies for two players', () => {
    const average = (scale: number) => {
      let n = 0;
      for (let i = 0; i < 200; i++) n += planWave(3, 4, scale).total;
      return n / 200;
    };
    expect(average(1.4) / average(1)).toBeGreaterThan(1.2);
  });

  it('counts every planned enemy for the progress meter', () => {
    for (const level of levels) {
      for (const index of [...waves, LEVELS.waves + 1]) {
        for (const plan of plans(level, index)) {
          expect(plan.total).toBeGreaterThan(0);
          expect(plan.total).toBe(plan.groups.reduce((n, g) => n + g.count, 0));
        }
      }
    }
  });

  it("only uses the level's enemies, and none before their introduction", () => {
    for (const level of levels) {
      const spec = levelSpec(level);
      for (const index of waves) {
        const early = spec.intro.filter((i) => i.wave > index).map((i) => i.kind);
        for (const g of plans(level, index).flatMap((p) => p.groups)) {
          expect(spec.roster).toContain(g.kind);
          expect(early).not.toContain(g.kind);
        }
      }
    }
  });

  it('introduces new enemies in their wave', () => {
    for (const level of levels) {
      for (const { kind, wave } of levelSpec(level).intro) {
        expect(planWave(level, wave).groups[0].kind).toBe(kind);
      }
    }
  });
});
