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

test('the stats page stays signed in until you sign out', async ({ context }) => {
  // Not the usual page, as being refused is an error in its console.
  const page = await context.newPage();
  await page.goto(STATS);
  // Where the page kept the password before it had logins.
  await page.evaluate(() => localStorage.setItem('acute-peril.stats-key', 'local'));
  await page.reload();
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Show stats' }).click();
  await expect(page.getByText('Wrong password.')).toBeVisible();
  await page.getByLabel('Password').fill('local');
  await page.getByRole('button', { name: 'Show stats' }).click();
  await expect(page.getByText('Latest visits')).toBeVisible();
  await expect(page.getByText('Wrong password.')).toBeHidden();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('local');

  await page.reload();
  await expect(page.getByText('Latest visits')).toBeVisible();

  // Trouble with the service isn't the end of the login.
  await page.route('**/api/stats?*', (route) => route.abort());
  await page.getByLabel('Period').selectOption('7');
  await expect(page.getByText("Couldn't reach the stats service.")).toBeVisible();
  await expect(page.getByLabel('Password')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.unroute('**/api/stats?*');

  const other = await context.newPage();
  await other.goto(STATS);
  await expect(other.getByText('Latest visits')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByLabel('Password')).toBeVisible();
  await expect(other.getByLabel('Password')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Password')).toBeVisible();
  await expect(page.getByText('Latest visits')).toBeHidden();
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
