// Top scores, kept in the browser's localStorage so they survive reloads.

export interface ScoreEntry {
  score: number;
  /** Level reached. Missing in scores saved before levels existed. */
  level?: number;
  /** Overall wave count (boss fights included), kept for older saves. */
  wave: number;
  date: string; // YYYY-MM-DD
}

/** Level reached; older saves only have a wave, with a boss every 5th. */
export function levelOf(e: ScoreEntry): number {
  if (typeof e.level === 'number') return e.level;
  return typeof e.wave === 'number' ? Math.max(1, Math.ceil(e.wave / 5)) : 1;
}

/** Playing alone and with a friend each have their own table. */
const KEYS = { solo: 'acute-peril.scores.v1', coop: 'acute-peril.scores.coop.v1' };
export type ScoreTable = keyof typeof KEYS;
const MAX = 5;

export function loadScores(table: ScoreTable = 'solo'): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(KEYS[table]);
    const list = raw ? (JSON.parse(raw) as ScoreEntry[]) : [];
    return Array.isArray(list)
      ? list.filter((e) => typeof e?.score === 'number').slice(0, MAX)
      : [];
  } catch {
    return []; // storage blocked or corrupt
  }
}

/** Record a finished run. Returns its rank (0 = best), or -1 if it didn't place. */
export function addScore(
  score: number,
  level: number,
  wave: number,
  table: ScoreTable = 'solo',
): number {
  if (score <= 0) return -1;
  const list = loadScores(table);
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const entry: ScoreEntry = { score, level, wave, date };
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  const rank = list.indexOf(entry);
  if (rank >= MAX) return -1;
  try {
    localStorage.setItem(KEYS[table], JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Ignore: scores just won't persist.
  }
  return rank;
}

export function formatScores(list: ScoreEntry[], highlight = -1): string {
  if (list.length === 0) return 'No high scores yet';
  return list
    .map((e, i) => {
      const line = `${i + 1}.  ${e.score.toString().padStart(8, ' ')}   LEVEL ${levelOf(e)
        .toString()
        .padEnd(3, ' ')}  ${e.date ?? ''}`;
      return i === highlight ? `> ${line} <` : `  ${line}  `;
    })
    .join('\n');
}
