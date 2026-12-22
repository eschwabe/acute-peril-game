import type { Page } from '@playwright/test';
import { info, openGame, test, until } from './peril';

/** Send one finger's event to the game. */
const finger = (page: Page, type: string, id: number, x: number, y: number) =>
  page.evaluate(
    ([type, id, x, y]) =>
      document.querySelector('canvas')!.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      ),
    [type, id, x, y] as const,
  );

for (const [name, w, h] of [
  ['portrait', 393, 659],
  ['landscape', 734, 343],
] as const) {
  test(`tap to start, then steer and fire with two thumbs (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await openGame(page);
    await page.touchscreen.tap(w / 2, h / 2);
    await until(page, 'the run starts', (i) => i.state === 'playing');
    const from = (await info(page)).player;

    // Left thumb pushes the move stick, right thumb holds the aim stick.
    await finger(page, 'pointerdown', 11, w * 0.25, h * 0.6);
    await finger(page, 'pointermove', 11, w * 0.25 + 60, h * 0.6);
    await until(
      page,
      'the ship moves',
      (i) => Math.hypot(i.player.x - from.x, i.player.y - from.y) > 40,
    );
    await finger(page, 'pointerdown', 12, w * 0.7, h * 0.6);
    await finger(page, 'pointermove', 12, w * 0.7, h * 0.6 - 50);
    await until(page, 'shots fly', (i) => i.bullets > 0);
    await finger(page, 'pointerup', 11, w * 0.25 + 60, h * 0.6);
    await finger(page, 'pointerup', 12, w * 0.7, h * 0.6 - 50);
  });
}
