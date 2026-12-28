import { isId, newId, type Ending, type Mode, type Report } from './report';

/**
 * Where reports go: the server the build names, or the site the game is on if
 * the build says that it has one. A plain static site gets none.
 */
const SERVER: string =
  import.meta.env.VITE_ROOM_SERVER || (import.meta.env.VITE_STATS ? location.origin : '');

const PLAYER_KEY = 'acute-peril.player.v1';
/** Milliseconds between check-ins, as phones often close a page without a word. */
const CHECK_IN = 5 * 60_000;
/** Coming back after the page was hidden for longer than this is a new visit. */
const NEW_VISIT = 30 * 60_000;

interface CurrentRun {
  id: string;
  /** The host's ID for the run, if we are the guest. */
  hostRun: string | null;
  mode: Mode;
  startedAt: number;
  played: number;
}

/**
 * Counts visits and runs for the stats page. The game never waits for it, and
 * carries on the same if nothing gets through.
 */
export class Stats {
  private readonly player = playerId();
  private session = newId();
  private startedAt = Date.now();
  private hiddenAt = 0;
  private run: CurrentRun | null = null;

  /** `progress` says how the current run is going. */
  constructor(
    private readonly progress: () => { score: number; level: number },
    private readonly server = SERVER,
  ) {
    if (!server) return;
    // In a tab opened in the background, the visit starts when it is first seen.
    if (!document.hidden) this.report();
    setInterval(() => {
      if (!document.hidden) this.report();
    }, CHECK_IN);
    document.addEventListener('visibilitychange', () => this.visibilityChanged());
  }

  get on(): boolean {
    return this.server !== '';
  }

  /** The current run's ID, or null if there is none or it doesn't count. */
  get runId(): string | null {
    return this.run?.id ?? null;
  }

  /** Whether a guest is still in this run of the host's, as after reconnecting. */
  isIn(hostRun: string | null): boolean {
    return !!this.run && this.run.hostRun === hostRun;
  }

  startRun(mode: Mode, hostRun: string | null = null): void {
    this.run = { id: newId(), hostRun, mode, startedAt: Date.now(), played: 0 };
    this.report();
  }

  /** Count time spent playing, in seconds. */
  addTime(dt: number): void {
    if (this.run) this.run.played += dt;
  }

  /** The current run ended, if there is one. */
  endRun(ending: Ending): void {
    if (!this.run) return;
    this.report(ending);
    this.run = null;
  }

  private visibilityChanged(): void {
    const now = Date.now();
    if (document.hidden) {
      // The page may never be seen again, so this could be the last word.
      this.hiddenAt = now;
      this.report();
    } else if (now - this.hiddenAt > NEW_VISIT) {
      this.session = newId();
      this.startedAt = now;
      this.report();
    }
  }

  private report(ending: Ending | null = null): void {
    if (!this.server) return;
    const now = Date.now();
    const { player, session, run } = this;
    const report: Report = {
      player,
      session,
      age: (now - this.startedAt) / 1000,
      run: run && {
        id: run.id,
        mode: run.mode,
        age: (now - run.startedAt) / 1000,
        played: run.played,
        ...this.progress(),
        ending,
      },
    };
    fetch(new URL('/api/stats', this.server), {
      method: 'POST',
      body: JSON.stringify(report),
      // The answer doesn't matter, and other sites may not read it.
      mode: 'no-cors',
      credentials: 'omit',
      // Sent even if the page is closing.
      keepalive: true,
    }).catch(() => {
      // Offline or blocked. The next report repeats what this one said.
    });
  }
}

/** This browser's ID, or a new one each time if storage is blocked. */
function playerId(): string {
  const fresh = newId();
  try {
    const saved = localStorage.getItem(PLAYER_KEY);
    if (isId(saved)) return saved;
    if (SERVER) localStorage.setItem(PLAYER_KEY, fresh);
  } catch {
    // Counted as a new player on each visit.
  }
  return fresh;
}
