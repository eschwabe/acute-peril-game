import { expect, reportsOf, startRun, test, until } from './peril';

const STATS = 'http://localhost:8787/stats';

test('a finished run shows up on the stats page', async ({ page, context }) => {
  await startRun(page);
  await page.evaluate(() => {
    window.__peril.spawn('drifter', 100, 100);
    window.__peril.killAll();
  });
  const player = await page.evaluate(() => localStorage.getItem('acute-peril.player.v1'));
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/api/stats') && !!r.request().postData()?.includes('"quit"'),
  );
  await page.keyboard.press('KeyP');
  await until(page, 'the game pauses', (i) => i.state === 'paused');
  await page.keyboard.press('KeyQ');
  await saved;

  const stats = await context.newPage();
  await stats.goto(STATS);
  await expect(stats.getByText('Latest runs')).toBeHidden();
  await stats.getByLabel('Password').fill('local');
  await stats.getByRole('button', { name: 'Show stats' }).click();
  const run = stats.locator('#runs tr', { hasText: player!.slice(0, 6) });
  await expect(run).toContainText('Solo');
  await expect(run).toContainText('Quit');
  await expect(stats.locator('#visits tr', { hasText: player!.slice(0, 6) })).toBeVisible();
  await expect(stats.locator('#places tr')).not.toHaveCount(1);
});

test('playing again starts back at level 1 in the stats', async ({ page }) => {
  const reports = reportsOf(page);
  await startRun(page);
  await page.evaluate(() => window.__peril.goTo(4, 1));
  await page.keyboard.press('KeyP');
  await until(page, 'the game pauses', (i) => i.state === 'paused');
  await page.keyboard.press('KeyQ');
  await until(page, 'the title shows', (i) => i.state === 'title');
  await page.mouse.click(400, 250);
  await until(page, 'the next run starts', (i) => i.state === 'playing');
  await expect.poll(() => reports.at(-1)?.run).toMatchObject({ level: 1, ending: null });
  expect(reports.at(-2)?.run).toMatchObject({ level: 4, ending: 'quit' });
});

test('the title screen says what is counted', async ({ page }) => {
  await page.goto('./');
  await page.getByText('Privacy').click();
  await expect(page.getByText('your IP address')).toBeVisible();
});
