import { expect, test as base, type Page } from '@playwright/test';
import type { Report } from '../../src/net/report';

/** What `window.__peril.info()` reports; see the end of Game's constructor. */
export interface Info {
  state: 'title' | 'lobby' | 'playing' | 'paused' | 'pick' | 'over';
  level: number;
  wave: number;
  boss: { hp: number; maxHp: number; name: string } | null;
  clearing: boolean;
  enemies: number;
  score: number;
  multiplier: number;
  shards: { x: number; y: number }[];
  pickups: { kind: string; x: number; y: number }[];
  player: { x: number; y: number };
  /** Every ship in the run, this browser's first. */
  crew: {
    x: number;
    y: number;
    shield: boolean;
    bombs: number;
    powers: { spread: number; rapid: number };
    upgrades: string[];
    wingmen: number;
  }[];
  dashCharge: number;
  lives: number;
  bombs: number;
  upgrades: string[];
  bullets: number;
  field: { left: number; top: number; right: number; bottom: number };
  wells: { x: number; y: number; active: boolean }[];
  /** The connection to a friend, in co-op. */
  net: { state: string; code: string; lag: number | null } | null;
  /** For a guest: how many of the host's things it shows, by type. */
  sights: { enemy?: number; part?: number; shot?: number; shard?: number };
}

interface Peril {
  info(): Info;
  killAll(): void;
  spawn(kind: string, x: number, y: number): boolean;
  /** Leave a power-up in the arena. */
  drop(kind: string, x: number, y: number): void;
  upgrade(id: string): void;
  hurtBoss(damage: number): boolean;
  /** Start a run with a second ship, which `steer` flies. */
  startWithFriend(): void;
  steer(s: {
    move?: { x: number; y: number };
    aim?: { x: number; y: number };
    dash?: boolean;
    fire?: boolean;
    bomb?: boolean;
  }): void;
  upgradeFriend(id: string): void;
  goTo(level: number, wave?: number): void;
  /** Stop the clock and run this many ticks by hand. */
  step(frames: number, dt?: number): void;
}

declare global {
  interface Window {
    __peril: Peril;
  }
}

/** Fails any test in which the page logs an error or throws. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ page, context }, use) => {
      const errors: string[] = [];
      // From every page of the test, so a friend's too.
      context.on('weberror', (e) => errors.push(String(e.error())));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await use();
      expect(errors, 'errors in the browser console').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const info = (page: Page): Promise<Info> => page.evaluate(() => window.__peril.info());

/** Wait until the game's info matches. */
export async function until(page: Page, what: string, check: (i: Info) => boolean): Promise<void> {
  await expect.poll(async () => check(await info(page)), { message: what }).toBe(true);
}

/** The stats reports a page sends from now on, oldest first. */
export function reportsOf(page: Page): Report[] {
  const reports: Report[] = [];
  page.on('request', (r) => {
    const body = r.url().endsWith('/api/stats') && r.postData();
    if (body) reports.push(JSON.parse(body) as Report);
  });
  return reports;
}

/** Open the game and wait for the title screen. */
export async function openGame(page: Page, query = ''): Promise<void> {
  await page.goto(`./${query}`);
  await page.waitForFunction(() => !!window.__peril);
  expect((await info(page)).state).toBe('title');
}

/** Open the game and start a run with a click. */
export async function startRun(page: Page, query = ''): Promise<void> {
  await openGame(page, query);
  await page.mouse.click(400, 250);
  await until(page, 'the run starts', (i) => i.state === 'playing');
}

/**
 * How many pixels on screen are the title's yellow. Catches a page that loads
 * without errors but draws nothing.
 */
export async function yellowPixels(page: Page): Promise<number> {
  const png = (await page.screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const { data: px } = ctx.getImageData(0, 0, img.width, img.height);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] > 200 && px[i + 1] > 170 && px[i + 2] < 130) n += 1;
    }
    return n;
  }, png);
}
