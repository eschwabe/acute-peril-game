import { expect, test, yellowPixels } from './peril';

test('the release build loads, draws the title and has no test helpers', async ({ page }) => {
  await page.goto('/release/');
  await expect(page.locator('canvas')).toBeVisible();
  await expect
    .poll(() => yellowPixels(page), { message: 'the title is drawn' })
    .toBeGreaterThan(300);
  expect(await page.evaluate(() => '__peril' in window)).toBe(false);
});
