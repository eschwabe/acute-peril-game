import type { D1Database } from '@cloudflare/workers-types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { newId, parseReport, type Report, type RunReport } from '../../src/net/report';
import {
  forgetAddresses,
  placeOf,
  readStats,
  receiveReport,
  saveReport,
  sendStats,
  signIn,
  signOut,
  type StatsEnv,
} from '../../server/stats';

const NOW = Date.UTC(2026, 11, 27, 12);
const NOWHERE = { ip: null, country: null, region: null, city: null, network: null };
const run = (r: Partial<RunReport> = {}): RunReport => ({
  id: newId(),
  mode: 'solo',
  age: 60,
  played: 50,
  score: 1000,
  level: 2,
  ending: 'over',
  ...r,
});
const report = (r: Partial<Report> = {}): Report => ({
  player: newId(),
  session: newId(),
  age: 100,
  run: null,
  ...r,
});

describe('reading a report', () => {
  it('accepts what the game sends', () => {
    const r = report({ run: run({ ending: null }) });
    expect(parseReport(JSON.stringify(r))).toEqual(r);
  });

  it('rounds and limits numbers', () => {
    const r = parseReport(JSON.stringify(report({ age: 1e99, run: run({ score: -5, age: 1.6 }) })));
    expect(r?.age).toBe(7 * 24 * 3600);
    expect(r?.run).toMatchObject({ score: 0, age: 2 });
  });

  it('refuses anything else', () => {
    const bad = [
      '',
      'null',
      '[]',
      '{}',
      JSON.stringify(report({ player: '<script>' })),
      JSON.stringify({ ...report(), age: 'long' }),
      JSON.stringify(report({ run: { ...run(), mode: 'cheat' as 'solo' } })),
      JSON.stringify(report({ run: { ...run(), ending: 'won' as 'over' } })),
      JSON.stringify({ ...report(), extra: 'x'.repeat(2000) }),
    ];
    for (const text of bad) expect(parseReport(text), text.slice(0, 80)).toBeNull();
  });
});

describe('the stats database', () => {
  let db: D1Database;
  let dispose: () => Promise<void>;

  beforeEach(async () => {
    // A real D1 database, in memory and without tables, as when it is new.
    const proxy = await getPlatformProxy<Required<StatsEnv>>({
      environment: 'local',
      persist: false,
    });
    db = proxy.env.DB;
    dispose = proxy.dispose;
  });
  afterEach(() => dispose());

  it('is empty at first', async () => {
    const stats = await readStats(db, 0, 0, false);
    expect(stats.totals).toMatchObject({ players: 0, sessions: 0, runs: 0, played: 0 });
    expect(stats.recentRuns).toEqual([]);
  });

  it('keeps one row for each visit and run, however many reports there are', async () => {
    const first = report({ run: run({ ending: null, score: 0, played: 0, age: 0 }) });
    await saveReport(db, first, NOWHERE, NOW);
    const end = { ...first, age: 160, run: { ...first.run!, ...run({ id: first.run!.id }) } };
    await saveReport(db, end, NOWHERE, NOW + 60_000);
    // This one was overtaken by the end.
    const late = { ...end, run: { ...end.run, ending: null, score: 9999 } };
    await saveReport(db, late, NOWHERE, NOW + 61_000);

    const { totals, recentRuns, recentVisits } = await readStats(db, 0, 0, false);
    expect(totals).toMatchObject({ players: 1, sessions: 1, runs: 1, best: 1000, average: 1000 });
    expect(recentRuns).toMatchObject([
      { started: NOW, ended: NOW + 60_000, ending: 'over', score: 1000, played: 50, level: 2 },
    ]);
    expect(recentVisits).toMatchObject([{ started: NOW - 100_000, seen: NOW + 61_000 }]);
  });

  it('counts a co-op run once, and the time of both players', async () => {
    await saveReport(db, report({ run: run({ mode: 'host' }) }), NOWHERE, NOW);
    await saveReport(db, report({ run: run({ mode: 'guest' }) }), NOWHERE, NOW);
    await saveReport(db, report({ run: run() }), NOWHERE, NOW);
    const { totals } = await readStats(db, 0, 0, false);
    expect(totals).toMatchObject({ players: 3, runs: 2, coop: 1, played: 150 });
  });

  it("groups by the viewer's day, and leaves out what is too old", async () => {
    const player = newId();
    const late = Date.UTC(2026, 11, 28, 2);
    await saveReport(db, report({ player, age: 0 }), NOWHERE, late - 48 * 3_600_000);
    await saveReport(db, report({ player, age: 0, run: run({ age: 0 }) }), NOWHERE, late);
    const since = late - 3_600_000;
    const utc = await readStats(db, since, 0, false);
    expect(utc.visitDays).toEqual([{ day: '2026-12-28', sessions: 1, players: 1 }]);
    const pacific = await readStats(db, since, -480, false);
    expect(pacific.runDays).toMatchObject([{ day: '2026-12-27', runs: 1 }]);
    const all = await readStats(db, 0, 0, true);
    expect(all.visitDays).toEqual([{ day: '2026-12', sessions: 2, players: 1 }]);
  });

  it('keeps the address and place of each visit', async () => {
    const send = async (r: Report, ip: string, cf: object) => {
      const init = { method: 'POST', body: JSON.stringify(r), headers: { 'CF-Connecting-IP': ip } };
      await receiveReport(Object.assign(new Request('http://game', init), { cf }), { DB: db });
    };
    const austin = {
      country: 'US',
      region: 'Texas',
      city: 'Austin',
      asOrganization: 'Example ISP',
    };
    const visit = report();
    await send(visit, '192.0.2.1', austin);
    // The same visit, after moving to another network.
    await send(visit, '192.0.2.2', { country: 'US' });
    await send(report({ player: visit.player }), '192.0.2.1', austin);
    await send(report(), '2001:db8::1', { country: 'FR' });

    const { places, recentVisits } = await readStats(db, 0, 0, false);
    expect(places).toEqual([
      { country: 'US', region: 'Texas', city: 'Austin', players: 1, sessions: 2 },
      { country: 'FR', region: null, city: null, players: 1, sessions: 1 },
    ]);
    expect(new Set(recentVisits.map((v) => v.ip))).toEqual(new Set(['192.0.2.1', '2001:db8::1']));
    expect(recentVisits.find((v) => v.city)).toMatchObject({ network: 'Example ISP' });
  });

  it('forgets addresses after 90 days, but not places', async () => {
    const place = { ...NOWHERE, ip: '192.0.2.1', country: 'FR' };
    await forgetAddresses(db, NOW);
    await saveReport(db, report(), place, NOW - 91 * 86_400_000);
    await saveReport(db, report(), place, NOW - 89 * 86_400_000);
    await forgetAddresses(db, NOW);
    const { recentVisits } = await readStats(db, 0, 0, false);
    expect(recentVisits).toMatchObject([
      { ip: '192.0.2.1', country: 'FR' },
      { ip: null, country: 'FR' },
    ]);
  });

  it('adds places to a database from before they were kept', async () => {
    await saveReport(db, report(), NOWHERE, NOW);
    await db.prepare('DROP TABLE places').run();
    const { totals, places } = await readStats(db, 0, 0, false);
    expect(totals).toMatchObject({ sessions: 1 });
    expect(places).toMatchObject([{ country: null, players: 1 }]);
    await db.prepare('DROP TABLE places').run();
    await saveReport(db, report(), { ...NOWHERE, country: 'FR' }, NOW);
    expect((await readStats(db, 0, 0, false)).places).toHaveLength(2);
  });

  it('does without a place if Cloudflare gives none', () => {
    expect(placeOf(new Request('http://game'))).toEqual(NOWHERE);
  });

  describe('signing in', () => {
    const KEY = 'pa ss é';
    const login = (key: string, env: StatsEnv, url = 'https://game', Cookie = '') =>
      signIn(
        new Request(`${url}/api/stats/login`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${encodeURIComponent(key)}`, Cookie },
        }),
        env,
      );
    const cookieOf = (r: Response) => r.headers.get('Set-Cookie')!.split(';')[0];
    const withCookie = (Cookie: string) =>
      new Request('https://game/api/stats?days=7', { headers: { Cookie } });
    const ask = (cookie: string, env: StatsEnv) => sendStats(withCookie(cookie), env);
    afterEach(() => vi.useRealTimers());

    it('takes the right password', async () => {
      const env = { DB: db, STATS_KEY: KEY };
      await saveReport(db, report(), NOWHERE, Date.now());
      expect((await login('wrong', env)).status).toBe(401);
      expect((await login('', { DB: db })).status).toBe(503);
      expect((await login('undefined', { DB: db })).status).toBe(503);
      expect((await login(KEY, { STATS_KEY: KEY })).status).toBe(503);
      expect((await ask('', env)).status).toBe(401);
      expect((await ask('stats-login=made-up', env)).status).toBe(401);

      const answer = await ask(`other=1; ${cookieOf(await login(KEY, env))}`, env);
      expect(answer.status).toBe(200);
      expect(await answer.json()).toMatchObject({ totals: { players: 1 } });
    });

    it('keeps the cookie from scripts and other sites', async () => {
      const env = { DB: db, STATS_KEY: KEY };
      const cookie = (await login(KEY, env)).headers.get('Set-Cookie');
      expect(cookie).toMatch(/; HttpOnly; SameSite=Strict; Secure$/);
      expect(cookie).toContain('Max-Age=604800;');
      const local = await login(KEY, env, 'http://localhost');
      expect(local.headers.get('Set-Cookie')).not.toContain('Secure');
    });

    it('lasts a week, however often it is used', async () => {
      const env = { DB: db, STATS_KEY: KEY };
      vi.useFakeTimers({ toFake: ['Date'], now: NOW });
      const cookie = cookieOf(await login(KEY, env));
      vi.setSystemTime(NOW + 7 * 86_400_000 - 1);
      expect((await ask(cookie, env)).status).toBe(200);
      vi.setSystemTime(NOW + 7 * 86_400_000);
      expect((await ask(cookie, env)).status).toBe(401);
    });

    it('ends on signing out, for that browser only', async () => {
      const env = { DB: db, STATS_KEY: KEY };
      const here = cookieOf(await login(KEY, env));
      const elsewhere = cookieOf(await login(KEY, env));
      const answer = await signOut(withCookie(here), env);
      expect(answer.headers.get('Set-Cookie')).toContain('stats-login=; Max-Age=0;');
      expect((await ask(here, env)).status).toBe(401);
      expect((await ask(elsewhere, env)).status).toBe(200);
    });

    it('ends when the same browser signs in again', async () => {
      const env = { DB: db, STATS_KEY: KEY };
      const first = cookieOf(await login(KEY, env));
      const second = cookieOf(await login(KEY, env, 'https://game', first));
      expect((await ask(first, env)).status).toBe(401);
      expect((await ask(second, env)).status).toBe(200);
    });

    it('keeps database errors to the log', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const DB = {
        prepare: () => {
          throw new Error('inner details');
        },
      } as unknown as D1Database;
      const answer = await ask('stats-login=x', { DB, STATS_KEY: KEY });
      expect(answer.status).toBe(503);
      expect(await answer.text()).not.toContain('inner details');
      expect(log).toHaveBeenCalledOnce();
      log.mockRestore();
    });

    it('ends when the password changes', async () => {
      const cookie = cookieOf(await login(KEY, { DB: db, STATS_KEY: KEY }));
      expect((await ask(cookie, { DB: db, STATS_KEY: 'new' })).status).toBe(401);
    });
  });
});

describe('trouble with the database', () => {
  const send = (env: StatsEnv) =>
    receiveReport(
      new Request('http://game/api/stats', { method: 'POST', body: JSON.stringify(report()) }),
      env,
    );

  it('is no trouble for the game', async () => {
    expect((await send({})).status).toBe(204);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const full = {
      prepare: () => {
        throw new Error('daily limit exceeded');
      },
    } as unknown as D1Database;
    expect((await send({ DB: full })).status).toBe(204);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('stops reading a report that is too long', async () => {
    let chunks = 0;
    const body = new ReadableStream<Uint8Array>({
      pull: (c) => {
        chunks += 1;
        c.enqueue(new Uint8Array(600));
      },
    });
    const init = { method: 'POST', body, duplex: 'half' };
    const db = {} as D1Database;
    expect((await receiveReport(new Request('http://game', init), { DB: db })).status).toBe(204);
    expect(chunks).toBeLessThan(5);
  });
});
