// Play stats: visits and runs, kept in a D1 database. The game works the same
// without the database, so nothing here may get in its way.

import type { D1Database } from '@cloudflare/workers-types';
import { MAX_REPORT, parseReport, type Report } from '../src/net/report';

export interface StatsEnv {
  /** Missing until the database is set up; see the README. */
  DB?: D1Database;
  /** The stats page's password, kept as a secret. */
  STATS_KEY?: string;
}

// Times are in milliseconds since 1970. Without row IDs or extra indexes,
// each write counts once toward the free daily limit.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    player TEXT NOT NULL,
    started INTEGER NOT NULL,
    seen INTEGER NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    player TEXT NOT NULL,
    session TEXT NOT NULL,
    mode TEXT NOT NULL,
    started INTEGER NOT NULL,
    ended INTEGER,
    ending TEXT,
    played INTEGER NOT NULL,
    score INTEGER NOT NULL,
    level INTEGER NOT NULL
  ) WITHOUT ROWID`,
  // Where each visit came from. A table of its own, as the others already
  // exist.
  `CREATE TABLE IF NOT EXISTS places (
    session TEXT PRIMARY KEY,
    ip TEXT,
    country TEXT,
    region TEXT,
    city TEXT,
    network TEXT
  ) WITHOUT ROWID`,
];

/** A player's IP address, and what Cloudflare knows about it. */
export interface Place {
  ip: string | null;
  /** Two letters, such as "US". */
  country: string | null;
  region: string | null;
  city: string | null;
  /** Usually the internet provider. */
  network: string | null;
}

/** Cloudflare looks up the address itself, and adds what it finds to each request. */
export function placeOf(request: Request): Place {
  const { cf } = request as { cf?: Record<string, unknown> };
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
  return {
    ip: text(request.headers.get('CF-Connecting-IP')),
    country: text(cf?.country),
    region: text(cf?.region),
    city: text(cf?.city),
    network: text(cf?.asOrganization),
  };
}

/** Make a query, creating the tables first if this is a new database. */
async function withTables<T>(db: D1Database, query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (!String(error).includes('no such table')) throw error;
    await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
    return query();
  }
}

export async function saveReport(
  db: D1Database,
  r: Report,
  place: Place,
  now: number,
): Promise<void> {
  const { run } = r;
  const writes = [
    db
      .prepare(
        `INSERT INTO sessions (id, player, started, seen) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (id) DO UPDATE SET seen = max(seen, excluded.seen)`,
      )
      .bind(r.session, r.player, now - r.age * 1000, now),
    // Only the first report of a visit writes this.
    db
      .prepare(
        `INSERT INTO places (session, ip, country, region, city, network)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (session) DO NOTHING`,
      )
      .bind(r.session, place.ip, place.country, place.region, place.city, place.network),
  ];
  if (run) {
    writes.push(
      db
        .prepare(
          // Reports can overtake each other, and nothing comes after the end.
          `INSERT INTO runs (id, player, session, mode, started, ended, ending, played, score, level)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
           ON CONFLICT (id) DO UPDATE SET
             ended = excluded.ended, ending = excluded.ending,
             played = max(played, excluded.played),
             score = max(score, excluded.score),
             level = max(level, excluded.level)
           WHERE runs.ended IS NULL`,
        )
        .bind(
          run.id,
          r.player,
          r.session,
          run.mode,
          now - run.age * 1000,
          run.ending && now,
          run.ending,
          run.played,
          run.score,
          run.level,
        ),
    );
  }
  await withTables(db, () => db.batch(writes));
}

/** Days that an IP address is kept. The game's privacy note and the README name it too. */
const KEEP_IP = 90;

/** Delete the IP addresses of old visits. Their places stay. */
export async function forgetAddresses(db: D1Database, now: number): Promise<void> {
  await withTables(db, () =>
    db
      .prepare(
        `UPDATE places SET ip = NULL WHERE ip IS NOT NULL
         AND session IN (SELECT id FROM sessions WHERE started < ?1)`,
      )
      .bind(now - KEEP_IP * 86_400_000)
      .run(),
  );
}

/** Take a report from the game. It is told that all is well even if it isn't. */
export async function receiveReport(request: Request, env: StatsEnv): Promise<Response> {
  const done = new Response(null, { status: 204 });
  if (!env.DB) return done;
  try {
    const report = parseReport(await readText(request, MAX_REPORT));
    if (report) await saveReport(env.DB, report, placeOf(request), Date.now());
  } catch (error) {
    // Most likely the free daily limit, or a player who left mid-report.
    console.error('Stats not saved:', error);
  }
  return done;
}

/** Read a request's text, or nothing if it is longer than `max` bytes. */
async function readText(request: Request, max: number): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return '';
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** How many runs, visits and places the stats page lists. */
const RECENT = 50;

/**
 * Everything on the stats page, for what started since `since`. `offset` is
 * the viewer's time zone in minutes ahead of UTC, to tell which day it was.
 * A co-op run counts once, by its host, but each player's time counts.
 */
export async function readStats(db: D1Database, since: number, offset: number, monthly: boolean) {
  const day = `strftime('${monthly ? '%Y-%m' : '%Y-%m-%d'}', started / 1000 + ?2 * 60, 'unixepoch')`;
  const [visits, runs, visitDays, runDays, recentRuns, recentVisits, places] = await withTables(
    db,
    () =>
      db.batch<Record<string, string | number | null>>([
        db
          .prepare(
            `SELECT count(*) AS sessions, count(DISTINCT player) AS players
           FROM sessions WHERE started >= ?1`,
          )
          .bind(since),
        db
          .prepare(
            `SELECT coalesce(sum(mode != 'guest'), 0) AS runs, coalesce(sum(mode = 'host'), 0) AS coop,
             coalesce(sum(played), 0) AS played, max(score) AS best,
             avg(CASE WHEN ended IS NOT NULL AND mode != 'guest' THEN score END) AS average,
             max(level) AS level
           FROM runs WHERE started >= ?1`,
          )
          .bind(since),
        db
          .prepare(
            `SELECT ${day} AS day, count(*) AS sessions, count(DISTINCT player) AS players
           FROM sessions WHERE started >= ?1 GROUP BY day ORDER BY day`,
          )
          .bind(since, offset),
        db
          .prepare(
            `SELECT ${day} AS day, sum(mode != 'guest') AS runs, sum(played) AS played, max(score) AS best
           FROM runs WHERE started >= ?1 GROUP BY day ORDER BY day`,
          )
          .bind(since, offset),
        db
          .prepare(
            `SELECT substr(player, 1, 6) AS player, mode, started, ended, ending, played, score, level
           FROM runs WHERE started >= ?1 ORDER BY started DESC LIMIT ${RECENT}`,
          )
          .bind(since),
        db
          .prepare(
            `SELECT substr(player, 1, 6) AS player, started, seen, ip, country, region, city, network
           FROM sessions LEFT JOIN places ON places.session = sessions.id
           WHERE started >= ?1 ORDER BY started DESC LIMIT ${RECENT}`,
          )
          .bind(since),
        db
          .prepare(
            `SELECT country, region, city, count(DISTINCT player) AS players, count(*) AS sessions
           FROM sessions LEFT JOIN places ON places.session = sessions.id
           WHERE started >= ?1 GROUP BY country, region, city
           ORDER BY players DESC, sessions DESC LIMIT ${RECENT}`,
          )
          .bind(since),
      ]),
  );
  return {
    totals: { ...visits.results[0], ...runs.results[0] },
    visitDays: visitDays.results,
    runDays: runDays.results,
    recentRuns: recentRuns.results,
    recentVisits: recentVisits.results,
    places: places.results,
  };
}

/** Send the stats to the page, if it knows the password. */
export async function sendStats(request: Request, env: StatsEnv): Promise<Response> {
  if (!env.STATS_KEY) return problem(503, 'Set the STATS_KEY secret to turn on this page.');
  const key = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  if (!(await sameText(key, encodeURIComponent(env.STATS_KEY))))
    return problem(401, 'Wrong password.');
  if (!env.DB) return problem(503, 'The stats database is not connected yet.');

  const query = new URL(request.url).searchParams;
  const days = Number(query.get('days')) || 0;
  const offset = Math.min(Math.max(Number(query.get('offset')) || 0, -900), 900);
  // Whole days in the viewer's time zone, today included.
  const DAY = 86_400_000;
  const shift = offset * 60_000;
  const today = Math.floor((Date.now() + shift) / DAY) * DAY - shift;
  const since = days > 0 ? today - (days - 1) * DAY : 0;
  try {
    return json(200, await readStats(env.DB, since, offset, days <= 0));
  } catch (error) {
    console.error('Stats not read:', error);
    return problem(503, `The database didn't answer. ${String(error)}`);
  }
}

/** Compare hashes, so the time it takes says nothing about the password. */
async function sameText(a: string, b: string): Promise<boolean> {
  const hash = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).join();
  return (await hash(a)) === (await hash(b));
}

function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const problem = (status: number, text: string) => json(status, { problem: text });
