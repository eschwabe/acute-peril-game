import { beforeEach, describe, expect, it } from 'vitest';
import { bossName, createBoss, partHit, type Boss, type BossHit } from '../../src/game/bosses';
import { ARENA } from '../../src/game/config';
import { FIELD } from '../../src/game/field';
import type { Vec } from '../../src/game/math';

const levels = Array.from({ length: 10 }, (_, i) => i + 1);
const player = { x: 300, y: 650 };

/** Stands in for the game, and counts what the boss asks for. */
const recorder = () => {
  const seen = { shots: 0, summons: 0 };
  return {
    seen,
    shoot: () => {
      seen.shots++;
    },
    summon: () => {
      seen.summons++;
    },
    sparks: () => {},
    sound: () => {},
    shake: () => {},
  };
};

/** Run a boss for a while, calling `each` after every frame. */
const run = (b: Boss, seconds: number, each = () => {}, act = recorder()) => {
  for (let i = 0; i < seconds * 60 && !b.dead; i++) {
    FIELD.update(1 / 60);
    b.update(1 / 60, player, act);
    each();
  }
  return act.seen;
};

const arrived = (level: number) => {
  const b = createBoss(level);
  run(b, 3.5);
  return b;
};

/** Fire one shot at a spot. */
const shoot = (b: Boss, at: Vec) => {
  const p = partHit(b.standing, at, 4);
  if (p) b.strike(p.id, 1);
};

/** Bomb it until it falls. Returns every part it lost. */
const destroy = (b: Boss) => {
  const lost: NonNullable<BossHit['destroyed']>[] = [];
  for (let i = 0; i < 100 && !b.dead; i++) {
    for (const hit of b.bomb(12)) if (hit.destroyed) lost.push(hit.destroyed);
    run(b, 0.5);
  }
  return lost;
};

beforeEach(() => FIELD.reset());

describe('bosses', () => {
  it('gives each of the five levels its own, then brings them back tougher', () => {
    expect(new Set(levels.slice(0, 5).map(bossName)).size).toBe(5);
    for (const level of levels.slice(0, 5)) {
      expect(bossName(level + 5)).toBe(`${bossName(level)} MK II`);
      expect(bossName(level + 10)).toBe(`${bossName(level)} MK III`);
    }
    for (const level of levels.slice(1)) {
      expect(createBoss(level).maxHp).toBeGreaterThan(createBoss(level - 1).maxHp);
    }
  });

  it('has more health for two players', () => {
    for (const level of levels.slice(0, 5)) {
      const ratio = createBoss(level, 1.6).maxHp / createBoss(level).maxHp;
      expect(ratio).toBeGreaterThan(1.5);
      expect(ratio).toBeLessThan(1.7);
    }
  });

  describe.each(levels)('level %i', (level) => {
    it('starts at full health, attacks, and stays in the arena', () => {
      const b = createBoss(level);
      expect(b.hp).toBe(b.maxHp);
      run(b, 3.5);
      const seen = run(b, 40, () => {
        for (const h of b.standing) {
          expect(h.x).toBeGreaterThan(-60);
          expect(h.x).toBeLessThan(ARENA.width + 60);
          expect(h.y).toBeGreaterThan(-60);
          expect(h.y).toBeLessThan(ARENA.height + 60);
        }
      });
      expect(seen.shots).toBeGreaterThan(20);
      expect(seen.summons).toBeGreaterThan(0);
      expect(b.hp).toBe(b.maxHp);
    });

    it('can be destroyed, ending on exactly one final blow', () => {
      const b = arrived(level);
      const lost = destroy(b);
      expect(b.dead).toBe(true);
      expect(b.hp).toBe(0);
      expect(lost.filter((d) => d.final)).toHaveLength(1);
      expect(lost.at(-1)?.final).toBe(true);
    });
  });
});

describe('Crossbeam', () => {
  it('warns before its beams go live, and loses one with each emitter', () => {
    const b = createBoss(2);
    let warned = false;
    let live = 0;
    const watch = () => {
      if (b.beams.some((x) => !x.live)) warned = true;
      if (b.beams.some((x) => x.live)) {
        expect(warned).toBe(true);
        live = b.beams.length;
      }
    };
    run(b, 7, watch);
    expect(live).toBe(4);
    const [emitter] = b.standing;
    while (b.standing.length === 5) shoot(b, emitter);
    run(b, 0.1);
    expect(b.beams.length).toBeLessThanOrEqual(3);
  });
});

describe('Shattergon', () => {
  it('breaks into two halves, then four shards', () => {
    const b = arrived(3);
    const counts = [b.standing.length];
    let last = b.hp;
    while (!b.exposed) {
      b.bomb(12);
      run(b, 0.5);
      expect(b.hp).toBeLessThanOrEqual(last);
      last = b.hp;
      if (b.standing.length !== counts.at(-1)) counts.push(b.standing.length);
    }
    expect(counts).toEqual([1, 2, 4]);
  });
});

describe('Orrery', () => {
  it('has armor that stops shots except through the gaps', () => {
    const b = arrived(4);
    let blocked = 0;
    let through = 0;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const before = b.hp;
      shoot(b, { x: b.x + Math.cos(a) * 40, y: b.y + Math.sin(a) * 40 });
      if (b.hp < before) through += 1;
      else blocked += 1;
    }
    expect(through).toBeGreaterThan(10);
    expect(blocked).toBeGreaterThan(through);
  });
});

describe('Apex', () => {
  it('closes the walls in, and for good once its corners are gone', () => {
    const b = arrived(5);
    let closed = false;
    run(b, 12, () => {
      closed ||= FIELD.closed;
    });
    expect(closed).toBe(true);
    while (!b.exposed) b.bomb(1);
    run(b, 20);
    expect(FIELD.closed).toBe(true);
    expect(FIELD.closingTo).toBeNull();
  });
});
