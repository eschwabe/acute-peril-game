import { expect, test as base, type Page } from '@playwright/test';
import type { Report } from '../../src/net/report';
import type { Peril } from '../../src/test-tools';

/** What `window.__peril.info()` reports. */
export type Info = ReturnType<Peril['info']>;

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

/** Hit the boss until it's gone, in case it takes more than one go, and see the upgrades open. */
export async function beatBoss(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          window.__peril.hurtBoss(1000);
          return window.__peril.info().boss;
        }),
      { message: 'the boss falls' },
    )
    .toBeNull();
  await until(page, 'the upgrade screen opens', (i) => i.state === 'pick');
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
