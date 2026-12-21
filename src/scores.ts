// Top scores, kept in the browser's localStorage so they survive reloads.

export interface ScoreEntry {
  score: number;
  wave: number;
  date: string; // YYYY-MM-DD
}

const KEY = 'acute-peril.scores.v1';
const MAX = 5;

export function loadScores(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as ScoreEntry[]) : [];
    return Array.isArray(list)
      ? list.filter((e) => typeof e?.score === 'number').slice(0, MAX)
      : [];
  } catch {
    return []; // storage blocked or corrupt
  }
}

/** Record a finished run. Returns its rank (0 = best), or -1 if it didn't place. */
export function addScore(score: number, wave: number): number {
  if (score <= 0) return -1;
  const list = loadScores();
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const entry: ScoreEntry = { score, wave, date };
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  const rank = list.indexOf(entry);
  if (rank >= MAX) return -1;
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // Ignore: scores just won't persist.
  }
  return rank;
}

export function formatScores(list: ScoreEntry[], highlight = -1): string {
  if (list.length === 0) return 'No high scores yet';
  return list
    .map((e, i) => {
      const line = `${i + 1}.  ${e.score.toString().padStart(8, ' ')}   WAVE ${e.wave
        .toString()
        .padEnd(3, ' ')}  ${e.date}`;
      return i === highlight ? `> ${line} <` : `  ${line}  `;
    })
    .join('\n');
}
