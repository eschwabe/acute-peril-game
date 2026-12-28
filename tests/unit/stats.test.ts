import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseReport, type Report } from '../../src/net/report';
import { Stats } from '../../src/net/stats';

const MINUTE = 60_000;
let sent: Report[];
let page: { hidden: boolean; addEventListener: (type: string, f: () => void) => void };
let changed: () => void;
let store: Map<string, string>;
const progress = { score: 0, level: 1 };

const start = (server = 'https://game.example') => new Stats(() => progress, server);
const hide = (hidden: boolean) => {
  page.hidden = hidden;
  changed();
};

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  store = new Map();
  page = { hidden: false, addEventListener: (_, f) => (changed = f) };
  vi.stubGlobal('document', page);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  vi.stubGlobal('fetch', (_: URL, { body }: { body: string }) => {
    sent.push(parseReport(body)!);
    return Promise.reject(new Error('offline'));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('counting visits and runs', () => {
  it('reports a run from start to finish, even if nothing gets through', () => {
    const stats = start();
    stats.startRun('solo');
    vi.advanceTimersByTime(MINUTE);
    stats.addTime(45);
    Object.assign(progress, { score: 1200, level: 3 });
    stats.endRun('over');
    stats.endRun('quit');
    expect(sent).toHaveLength(3);
    expect(sent[0].run).toBeNull();
    expect(sent[1].run).toMatchObject({ mode: 'solo', ending: null, age: 0 });
    expect(sent[2].run).toEqual({
      ...sent[1].run,
      age: 60,
      played: 45,
      score: 1200,
      level: 3,
      ending: 'over',
    });
  });

  it("knows which of the host's runs a guest is in", () => {
    const stats = start();
    expect(stats.isIn(null)).toBe(false);
    stats.startRun('guest', 'first');
    expect(stats.isIn('first')).toBe(true);
    expect(stats.isIn('second')).toBe(false);
    stats.endRun('over');
    expect(stats.isIn('first')).toBe(false);
  });

  it('counts one visit for a tab opened in the background, once it is seen', () => {
    page.hidden = true;
    start();
    vi.advanceTimersByTime(6 * MINUTE);
    expect(sent).toEqual([]);
    hide(false);
    expect(sent).toMatchObject([{ age: 0 }]);
  });

  it('checks in while the page is showing, and when it is hidden', () => {
    start();
    vi.advanceTimersByTime(11 * MINUTE);
    expect(sent).toHaveLength(3);
    hide(true);
    expect(sent).toHaveLength(4);
    vi.advanceTimersByTime(20 * MINUTE);
    hide(false);
    expect(sent).toHaveLength(4);
    expect(new Set(sent.map((r) => r.session)).size).toBe(1);
  });

  it('starts a new visit after a long break, by the same player', () => {
    start();
    hide(true);
    vi.advanceTimersByTime(31 * MINUTE);
    hide(false);
    const [first, last] = [sent[0], sent.at(-1)!];
    expect(last.session).not.toBe(first.session);
    expect(last).toMatchObject({ player: first.player, age: 0 });
  });

  it('sends nothing from a site without a stats service', () => {
    const stats = start('');
    stats.startRun('solo');
    stats.endRun('over');
    vi.advanceTimersByTime(11 * MINUTE);
    expect(stats.on).toBe(false);
    expect(sent).toEqual([]);
  });
});
