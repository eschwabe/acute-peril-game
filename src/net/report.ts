// What the game tells the stats service (server/stats.ts). The server imports
// this file too, so it can't use anything from the browser.

/** Alone, or on either side of a co-op run. Both sides report theirs. */
export const MODES = ['solo', 'host', 'guest'] as const;
export type Mode = (typeof MODES)[number];

/** Lost every life, or went back to the title screen. */
export const ENDINGS = ['over', 'quit'] as const;
export type Ending = (typeof ENDINGS)[number];

export interface RunReport {
  id: string;
  mode: Mode;
  /** Seconds since it started. */
  age: number;
  /** Seconds played, without pauses and upgrade screens. */
  played: number;
  score: number;
  level: number;
  /** Null while it goes on. */
  ending: Ending | null;
}

/**
 * How things stand. Each report repeats all of it, so one that gets lost is
 * made up for by the next.
 */
export interface Report {
  /** A random ID kept in the browser. */
  player: string;
  /** One visit to the game. */
  session: string;
  /** Seconds since the visit started. */
  age: number;
  run: RunReport | null;
}

/** Biggest report the server reads, in characters. */
export const MAX_REPORT = 1000;

/** The longest age believed. A clock that jumps must not date a visit to last year. */
const MAX_AGE = 7 * 24 * 3600;

export function newId(): string {
  // Not randomUUID, which browsers only offer on https pages.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}

/** Read a report, or null if it isn't one. Anyone can send the server anything. */
export function parseReport(text: string): Report | null {
  if (text.length > MAX_REPORT) return null;
  let data: Partial<Report> | null;
  try {
    data = JSON.parse(text) as Partial<Report> | null;
  } catch {
    return null;
  }
  const age = count(data?.age, MAX_AGE);
  if (!data || !isId(data.player) || !isId(data.session) || age === null) return null;
  const { player, session } = data;
  if (!data.run) return { player, session, age, run: null };
  const run = parseRun(data.run);
  return run && { player, session, age, run };
}

function parseRun(r: Partial<RunReport>): RunReport | null {
  const age = count(r.age, MAX_AGE);
  const played = count(r.played, MAX_AGE);
  const score = count(r.score, 1e12);
  const level = count(r.level, 10_000);
  const mode = MODES.find((m) => m === r.mode);
  const ending = r.ending === null ? null : ENDINGS.find((e) => e === r.ending);
  if (!isId(r.id) || !mode || ending === undefined) return null;
  if (age === null || played === null || score === null || level === null) return null;
  return { id: r.id, mode, age, played, score, level, ending };
}

/** A whole number from 0 to `max`, or null if it isn't a number. */
function count(value: unknown, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(Math.min(Math.max(value, 0), max));
}
