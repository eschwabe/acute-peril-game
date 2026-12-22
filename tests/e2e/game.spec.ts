import { expect, info, openGame, startRun, test, until } from './peril';

test('a click starts a run at level 1', async ({ page }) => {
  await startRun(page);
  expect(await info(page)).toMatchObject({ level: 1, lives: 3, score: 0, upgrades: [] });
  await until(page, 'the first wave arrives', (i) => i.wave === 1 && i.enemies > 0);
});

test('the ship moves, shoots enemies for points and dashes', async ({ page }) => {
  await startRun(page);
  const { x } = (await info(page)).player;
  await page.keyboard.down('KeyD');
  await until(page, 'the ship moves right', (i) => i.player.x > x + 40);
  await page.keyboard.up('KeyD');

  // A splitter comes straight at the ship, so firing at it is sure to hit.
  await page.mouse.move(780, 250);
  await page.mouse.down();
  await until(page, 'shots fly', (i) => i.bullets > 0);
  await page.evaluate(() => {
    const { player } = window.__peril.info();
    window.__peril.spawn('splitter', player.x + 200, player.y);
  });
  await until(page, 'the kill scores', (i) => i.score > 0);
  await page.mouse.up();

  await until(page, 'the dash is ready', (i) => i.dashCharge === 1);
  await page.keyboard.press('ShiftLeft');
  await until(page, 'the dash is used', (i) => i.dashCharge < 1);
});

test('a bomb clears the arena', async ({ page }) => {
  await startRun(page);
  await page.evaluate(() => {
    for (let i = 0; i < 6; i++) window.__peril.spawn('drifter', 100 + i * 50, 100);
  });
  const { bombs } = await info(page);
  await page.keyboard.press('Space');
  await until(page, 'the bomb is used', (i) => i.bombs === bombs - 1);
  expect((await info(page)).score).toBeGreaterThan(0);
});

test('pause, resume and quit to the title', async ({ page }) => {
  await startRun(page);
  await page.keyboard.press('KeyP');
  await until(page, 'the game pauses', (i) => i.state === 'paused');
  await page.keyboard.press('KeyP');
  await until(page, 'the game resumes', (i) => i.state === 'playing');
  await page.keyboard.press('KeyP');
  await until(page, 'the game pauses again', (i) => i.state === 'paused');
  await page.keyboard.press('KeyQ');
  await until(page, 'the title shows', (i) => i.state === 'title');
});

test('beating the boss offers an upgrade, then starts the next level', async ({ page }) => {
  await startRun(page, '?level=1&wave=5');
  await until(page, 'the boss arrives', (i) => i.boss !== null);
  // Hit it until it's gone, in case it takes more than one go.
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
  // The cards can't be picked for the first moment, so keep pressing.
  await expect
    .poll(
      async () => {
        await page.keyboard.press('Digit1');
        return (await info(page)).state;
      },
      { message: 'an upgrade is picked' },
    )
    .toBe('playing');
  expect((await info(page)).upgrades).toHaveLength(1);
  await until(page, 'level 2 starts', (i) => i.level === 2 && i.wave === 1);
});

for (const [level, name] of [
  [2, 'CROSSBEAM'],
  [3, 'SHATTERGON'],
  [4, 'ORRERY'],
  [5, 'APEX'],
] as const) {
  test(`level ${level} ends with the ${name}, which can be beaten`, async ({ page }) => {
    await startRun(page);
    await page.evaluate((n) => window.__peril.goTo(n), level);
    await until(page, 'the boss arrives', (i) => i.boss?.name === name);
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
  });
}

test('hazards join their waves and end with them', async ({ page }) => {
  await startRun(page);
  // Step the game by hand, clearing enemies so the ship lives. `seen` is true
  // once the hazard turned up, and `left` if any was still there afterwards.
  const play = (level: number) =>
    page.evaluate((n) => {
      const p = window.__peril;
      const hazard = () => {
        const { wells, field: f } = p.info();
        const narrowed = f.left > 0 || f.top > 0 || f.right < 1280 || f.bottom < 800;
        return { well: wells.some((w) => w.active), walls: narrowed };
      };
      const run = (seconds: number, done: () => boolean, hold = false) => {
        for (let i = 0; i < seconds * 10 && !done(); i++) {
          p.killAll();
          // Three far-off enemies stop a short wave from ending too soon.
          if (hold) for (const y of [40, 60, 80]) p.spawn('drifter', 40, y);
          p.step(6);
        }
        return done();
      };
      p.goTo(n, 2);
      const seen = run(8, () => (n === 2 ? hazard().well : hazard().walls), true);
      const next = run(60, () => p.info().wave === 3);
      return { seen, next, after: hazard() };
    }, level);
  const gone = { well: false, walls: false };
  expect(await play(2)).toEqual({ seen: true, next: true, after: gone });
  expect(await play(3)).toEqual({ seen: true, next: true, after: gone });
});

test('game over saves a high score that survives a reload', async ({ page }) => {
  await startRun(page);
  // Score something, then ram the ship until it runs out of lives.
  await page.evaluate(() => {
    window.__peril.spawn('drifter', 100, 100);
    window.__peril.killAll();
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { state, player } = window.__peril.info();
          if (state === 'playing') window.__peril.spawn('seeker', player.x, player.y);
          return state;
        }),
      { message: 'the run ends', timeout: 120_000 },
    )
    .toBe('over');
  const { score } = await info(page);
  expect(score).toBeGreaterThan(0);
  await openGame(page);
  const saved = await page.evaluate(() => localStorage.getItem('acute-peril.scores.v1'));
  expect(JSON.parse(saved ?? '[]')).toMatchObject([{ score, level: 1 }]);
});
