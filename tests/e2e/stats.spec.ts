import { expect, startRun, test } from './peril';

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
});

test('the title screen says what is counted', async ({ page }) => {
  await page.goto('./');
  await page.getByText('Privacy').click();
  await expect(page.getByText('random ID saved in your browser')).toBeVisible();
});
