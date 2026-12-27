import { expect, openGame, test } from './peril';

test('two ships fly, fire, bomb and collect on their own', async ({ page }) => {
  await openGame(page);
  const r = await page.evaluate(() => {
    const p = window.__peril;
    p.startWithFriend();
    p.step(1);
    const start = p.info();

    // Only the friend moves, and only their shots fly.
    p.steer({ move: { x: 1, y: 0 }, aim: { x: 5000, y: 400 }, fire: true });
    p.step(20);
    const flown = p.info();
    p.steer({ move: { x: 0, y: 0 }, fire: false });

    // An upgrade for one is not an upgrade for the other.
    p.upgradeFriend('wingman');
    p.upgradeFriend('autoShield');

    // One bomb clears the arena and leaves the other ship's bomb alone.
    p.spawn('drifter', 100, 100);
    p.steer({ bomb: true });
    p.step(2);
    return { start, flown, end: p.info() };
  });
  expect(r.start.crew).toHaveLength(2);
  expect(r.flown.crew[1].x).toBeGreaterThan(r.start.crew[1].x + 50);
  expect(r.flown.crew[0].x).toBeCloseTo(r.start.crew[0].x);
  expect(r.flown.bullets).toBeGreaterThan(0);
  expect(r.end.crew).toMatchObject([
    { bombs: 1, shield: false, wingmen: 0, upgrades: [] },
    { bombs: 0, shield: true, wingmen: 1, upgrades: ['WINGMAN', 'AUTO SHIELD'] },
  ]);
  expect(r.end.enemies).toBe(0);
});

test('a friend dashes through enemies, is hunted, and shares the lives', async ({ page }) => {
  await openGame(page);
  const r = await page.evaluate(() => {
    const p = window.__peril;
    p.startWithFriend();
    // Wait out the blinking at the start of a run, clear of the first wave.
    p.step(1);
    p.steer({ move: { x: 1, y: 0 } });
    for (let i = 0; i < 170; i++) {
      p.killAll();
      p.step(1);
    }
    p.steer({ move: { x: 0, y: 0 } });
    const lives = p.info().lives;

    // The dash takes the friend, and not this player, through an enemy.
    let at = p.info().crew[1];
    p.killAll();
    p.spawn('splitter', at.x - 100, at.y);
    p.steer({ move: { x: -1, y: 0 }, dash: true });
    const before = p.info().score;
    p.step(12);
    p.steer({ move: { x: 0, y: 0 } });
    const dashed = p.info();

    // A seeker next to the friend goes for the friend, and costs the crew a life.
    p.step(40);
    p.killAll();
    at = p.info().crew[1];
    p.spawn('seeker', at.x, at.y - 120);
    let frames = 0;
    while (p.info().lives === lives && frames++ < 200) p.step(1);
    return { lives, before, dashed, end: p.info() };
  });
  expect(r.dashed.score).toBeGreaterThan(r.before);
  expect(r.dashed.dashCharge).toBe(1);
  expect(r.dashed.lives).toBe(r.lives);
  expect(r.end.lives).toBe(r.lives - 1);
  expect(r.end.state).toBe('playing');
});
