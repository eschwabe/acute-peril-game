// The rules of a run: what scores, what costs a life and what pickups do. The
// clock is stopped and the game stepped by hand, so these run fast and don't
// depend on the frame rate.

import type { Page } from '@playwright/test';
import { expect, openGame, test } from './peril';

/** Start a run, and wait until the ship can be hurt with the arena clear around it. */
async function startSteady(page: Page, friend = false): Promise<void> {
  await openGame(page);
  await page.evaluate((withFriend) => {
    const p = window.__peril;
    if (withFriend) p.startWithFriend();
    else p.goTo(1, 1);
    for (let i = 0; i < 160; i++) {
      p.killAll();
      p.step(1);
    }
    p.killAll();
  }, friend);
}

test('a shield pickup takes one hit, and the next costs a life', async ({ page }) => {
  await startSteady(page);
  const r = await page.evaluate(() => {
    const p = window.__peril;
    const ram = () => {
      const { player } = p.info();
      p.spawn('seeker', player.x, player.y);
      p.step(1);
      return p.info();
    };
    const { player, lives } = p.info();
    p.drop('shield', player.x, player.y);
    p.step(1);
    const shielded = p.info();
    const first = ram();
    // Wait out the moment of safety after a hit.
    for (let i = 0; i < 80; i++) {
      p.killAll();
      p.step(1);
    }
    return { lives, shielded, first, second: ram() };
  });
  expect(r.shielded.crew[0].shield).toBe(true);
  expect(r.first.pickups).toEqual([]);
  expect(r.first.crew[0].shield).toBe(false);
  expect(r.first.lives).toBe(r.lives);
  expect(r.second.lives).toBe(r.lives - 1);
});

test('shards raise the multiplier, which multiplies points until a life is lost', async ({
  page,
}) => {
  await startSteady(page);
  const r = await page.evaluate(() => {
    const p = window.__peril;
    /** Points for destroying one splitter far from the ship. */
    const worth = () => {
      p.killAll();
      const before = p.info().score;
      p.spawn('splitter', 60, 60);
      p.killAll();
      return p.info().score - before;
    };
    const plain = worth();
    // Three splitters beside the ship leave six shards; five make ×2.
    const { player } = p.info();
    for (let i = 0; i < 3; i++) p.spawn('splitter', player.x + 40, player.y);
    p.killAll();
    p.step(60);
    const { multiplier } = p.info();
    const doubled = worth();

    const { lives, score } = p.info();
    p.spawn('seeker', player.x, player.y);
    p.step(1);
    return { plain, multiplier, doubled, lives, score, hit: p.info() };
  });
  expect(r.plain).toBe(200);
  expect(r.multiplier).toBe(2);
  expect(r.doubled).toBe(400);
  expect(r.hit).toMatchObject({ lives: r.lives - 1, multiplier: 1, score: r.score });
});

for (const level of [1, 2]) {
  test(`beating level ${level}'s boss earns a life, power-ups and a bonus`, async ({ page }) => {
    await openGame(page);
    const r = await page.evaluate((n) => {
      const p = window.__peril;
      p.goTo(n);
      const until = (done: () => boolean) => {
        for (let i = 0; i < 1200 && !done(); i++) p.step(1);
      };
      until(() => p.info().boss !== null);
      // It can't be hurt until it has flown in, so keep trying.
      let before = p.info();
      let beaten = before;
      for (let i = 0; i < 600 && beaten.boss; i++) {
        p.step(1);
        before = p.info();
        p.hurtBoss(1000);
        beaten = p.info();
      }
      until(() => p.info().state === 'pick');
      return { before, beaten, end: p.info() };
    }, level);
    expect(r.beaten.boss).toBeNull();
    expect(r.beaten.lives).toBe(r.before.lives + 1);
    expect(r.beaten.pickups).toHaveLength(2);
    expect(r.end.state).toBe('pick');
    // Nothing is left to shoot, so any more points are the bonus.
    expect(r.end.score - r.beaten.score).toBe(2000 * level);
    // Level 2 starts with a random upgrade, which can fill the bombs up.
    if (level === 1) expect(r.end.bombs).toBeGreaterThan(r.before.bombs);
  });
}

test('spread triples the shots, and power-ups run out', async ({ page }) => {
  await startSteady(page, true);
  const r = await page.evaluate(() => {
    const p = window.__peril;
    const { crew } = p.info();
    /** Shots from the friend's ship in one frame. */
    const volley = () => {
      const before = p.info().bullets;
      p.steer({ aim: { x: crew[1].x + 500, y: crew[1].y }, fire: true });
      p.step(1);
      p.steer({ fire: false });
      return p.info().bullets - before;
    };
    const single = volley();
    p.drop('spread', crew[1].x, crew[1].y);
    p.drop('rapid', crew[1].x, crew[1].y);
    // Long enough for the guns to be ready again.
    p.step(12);
    const { crew: powered } = p.info();
    const triple = volley();
    for (let i = 0; i < 620; i++) {
      p.killAll();
      p.step(1);
    }
    return { single, triple, powered, end: p.info().crew };
  });
  expect(r.single).toBe(1);
  expect(r.triple).toBe(3);
  for (const power of ['spread', 'rapid'] as const) {
    expect(r.powered[0].powers[power]).toBe(0);
    expect(r.powered[1].powers[power]).toBeGreaterThan(9);
    expect(r.end[1].powers[power]).toBe(0);
  }
});

test('bombs and lives add up, within their limits', async ({ page }) => {
  await startSteady(page);
  const r = await page.evaluate(() => {
    const p = window.__peril;
    const { player, lives } = p.info();
    const bombs = [p.info().bombs];
    for (let i = 0; i < 3; i++) {
      p.drop('bomb', player.x, player.y);
      p.step(1);
      bombs.push(p.info().bombs);
    }
    p.upgrade('bombBay');
    bombs.push(p.info().bombs);
    p.upgrade('spareShip');
    return { bombs, extraLives: p.info().lives - lives };
  });
  expect(r).toEqual({ bombs: [1, 2, 3, 3, 4], extraLives: 1 });
});
