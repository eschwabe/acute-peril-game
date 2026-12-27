import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addScore, formatScores, levelOf, loadScores } from '../../src/game/scores';

const KEY = 'acute-peril.scores.v1';
let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
});

describe('high scores', () => {
  it('ranks a new score and keeps the top five', () => {
    for (const s of [500, 300, 100, 400, 200]) addScore(s, 1, 1);
    expect(addScore(350, 2, 6)).toBe(2);
    expect(loadScores().map((e) => e.score)).toEqual([500, 400, 350, 300, 200]);
  });

  it('ignores scores that do not place', () => {
    for (const s of [500, 400, 300, 200, 100]) addScore(s, 1, 1);
    expect(addScore(50, 1, 1)).toBe(-1);
    expect(addScore(0, 1, 1)).toBe(-1);
    expect(loadScores()).toHaveLength(5);
  });

  it('keeps scores with a friend apart', () => {
    addScore(500, 1, 1);
    expect(addScore(100, 1, 1, 'coop')).toBe(0);
    expect(loadScores().map((e) => e.score)).toEqual([500]);
    expect(loadScores('coop').map((e) => e.score)).toEqual([100]);
  });

  it('survives corrupt saved data', () => {
    store.set(KEY, '{nope');
    expect(loadScores()).toEqual([]);
    store.set(KEY, '[null, {"score": "x"}, {"score": 10, "wave": 1, "date": ""}]');
    expect(loadScores().map((e) => e.score)).toEqual([10]);
  });

  it('survives blocked storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(loadScores()).toEqual([]);
    expect(addScore(100, 1, 1)).toBe(0);
  });

  it('works out the level of scores saved before levels existed', () => {
    expect(levelOf({ score: 1, wave: 5, date: '' })).toBe(1);
    expect(levelOf({ score: 1, wave: 6, date: '' })).toBe(2);
    expect(levelOf({ score: 1, wave: 6, level: 4, date: '' })).toBe(4);
  });

  it('marks the latest run in the list', () => {
    addScore(200, 1, 1);
    addScore(100, 1, 1);
    const lines = formatScores(loadScores(), 1).split('\n');
    expect(lines[0]).not.toContain('>');
    expect(lines[1]).toMatch(/^> .*100.* <$/);
  });
});
