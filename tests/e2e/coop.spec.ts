import type { BrowserContext, Page } from '@playwright/test';
import { expect, info, reportsOf, test, until } from './peril';

const ONLINE = 'http://localhost:8787';

type Wires = Window & { sockets: WebSocket[]; offline: boolean };

/** Break a page's connection. It can't come back until `reconnect`, if `stay` is set. */
const cut = (page: Page, stay = false): Promise<void> =>
  page.evaluate((offline) => {
    const wires = window as unknown as Wires;
    wires.offline = offline;
    wires.sockets.at(-1)!.close();
  }, stay);

const reconnect = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as Wires).offline = false;
  });

async function open(page: Page, query = ''): Promise<void> {
  await page.addInitScript(() => {
    const wires = window as unknown as Wires;
    wires.sockets = [];
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL) {
        // Nothing listens on this port. It can't be one that browsers block, such
        // as 1: WebKit then never says that the connection closed.
        super(wires.offline ? 'ws://localhost:65000' : url);
        wires.sockets.push(this);
      }
    };
  });
  await page.goto(`${ONLINE}/${query}`);
  await page.waitForFunction(() => !!window.__peril);
}

/** Start a room from the title screen and return its code. */
async function host(page: Page, query = ''): Promise<string> {
  await open(page, query);
  await page.getByRole('button', { name: 'Play with a friend' }).click();
  await page.getByRole('button', { name: 'Start a room' }).click();
  await expect(page.getByText('Your room is ready')).toBeVisible();
  return (await info(page)).net!.code;
}

/** Two players in a run together. */
async function together(page: Page, context: BrowserContext): Promise<Page> {
  const code = await host(page);
  const guest = await context.newPage();
  await open(guest, `?room=${code}`);
  for (const p of [page, guest]) {
    // Small windows, as two pages share one slow renderer.
    await p.setViewportSize({ width: 400, height: 250 });
    await until(p, 'the run starts', (i) => i.state === 'playing');
  }
  return guest;
}

test('two players join by code, see each other fly, and part', async ({ page, context }) => {
  const code = await host(page);
  const guest = await context.newPage();
  await open(guest);
  await guest.getByRole('button', { name: 'Play with a friend' }).click();
  await guest.getByLabel('Room code').fill(code.toLowerCase());
  await guest.getByRole('button', { name: 'Join' }).click();
  for (const p of [page, guest]) {
    await until(p, 'both are in a run', (i) => i.state === 'playing' && i.crew.length === 2);
    await until(p, 'lag is measured', (i) => i.net!.lag !== null);
  }

  // The guest flies to the right-hand wall; the host sees the ship get there.
  await guest.keyboard.down('KeyD');
  await until(page, "the guest's ship moves", (i) => i.crew[1].x > 1200);
  await guest.keyboard.up('KeyD');

  // The guest leaves, and the same room takes another into the run.
  await guest.close();
  await until(page, 'the run waits', (i) => i.state === 'paused' && i.net!.state === 'waiting');
  const second = await context.newPage();
  await open(second, `?room=${code}`);
  await until(second, 'a second friend joins', (i) => i.state === 'paused');

  // A third player is turned away.
  const third = await context.newPage();
  await open(third, `?room=${code}`);
  await expect(third.getByText('already has two players')).toBeVisible();

  // The host quitting ends it for the guest.
  await page.keyboard.press('KeyQ');
  await until(page, 'the host is on the title screen', (i) => i.state === 'title');
  await expect(second.getByText('Your friend left')).toBeVisible();
});

test("the guest fights in the host's arena", async ({ page, context }) => {
  const guest = await together(page, context);

  // Both see the same enemies, and the guest's shots destroy them.
  await guest.mouse.move(395, 125);
  const { score } = await info(page);
  const at = (await info(page)).crew[1];
  await page.evaluate(({ x, y }) => window.__peril.spawn('splitter', x + 200, y), at);
  await until(guest, 'the guest sees the enemy', (i) => (i.sights.enemy ?? 0) > 0);
  await guest.mouse.down();
  await until(page, "the guest's shots score", (i) => i.score > score);
  await guest.mouse.up();

  // The guest's bomb goes off for both, and only the guest's is used up.
  await guest.keyboard.press('Space');
  for (const [p, me] of [
    [page, 0],
    [guest, 1],
  ] as const) {
    await until(
      p,
      'one bomb is spent',
      (i) => i.crew[1 - me].bombs === 0 && i.crew[me].bombs === 1,
    );
  }
});

test('either player pauses, and each picks an upgrade after a boss', async ({ page, context }) => {
  const guest = await together(page, context);
  await guest.keyboard.press('KeyP');
  for (const p of [page, guest]) await until(p, 'the guest pauses', (i) => i.state === 'paused');
  await page.keyboard.press('KeyP');
  for (const p of [page, guest]) await until(p, 'the host resumes', (i) => i.state === 'playing');

  // A new run, straight at the Orrery: the guest gets its armor, moons and sun.
  await page.evaluate(() => window.__peril.goTo(4));
  await until(guest, 'the boss appears', (i) => i.level === 4 && i.sights.part === 5);
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          if (window.__peril.info().boss) window.__peril.hurtBoss(100);
          return window.__peril.info().state;
        }),
      { message: 'the boss falls' },
    )
    .toBe('pick');
  await until(guest, 'the guest picks too', (i) => i.state === 'pick');

  const before = (await info(page)).crew[1].upgrades;
  // Cards can only be picked once the screen has been up for a moment.
  const pick = (p: Page) => p.keyboard.press('Digit1');
  await expect
    .poll(async () => {
      await pick(guest);
      await pick(page);
      return (await info(page)).state;
    })
    .toBe('playing');
  await until(
    guest,
    'the next level starts for both',
    (i) => i.state === 'playing' && i.level === 5,
  );
  const [h, g] = [await info(page), await info(guest)];
  expect(g.crew[0].upgrades).toEqual(h.crew[1].upgrades);
  expect(g.crew[1].upgrades).toEqual(h.crew[0].upgrades);
  expect(h.crew[1].upgrades).not.toEqual(before);
});

test('a guest who drops out gets back into the run', async ({ page, context }) => {
  const guest = await together(page, context);
  await page.evaluate(() => window.__peril.upgradeFriend('wingman'));
  await until(guest, 'the guest has a wingman', (i) => i.crew[0].wingmen === 1);
  await cut(guest, true);
  for (const p of [page, guest]) await until(p, 'the run waits', (i) => i.state === 'paused');

  // The host goes on alone.
  await page.keyboard.press('KeyP');
  await until(page, 'the host is alone', (i) => i.state === 'playing' && i.crew.length === 1);
  await page.evaluate(() => window.__peril.spawn('seeker', 60, 60));
  await page.evaluate(() => window.__peril.killAll());
  const { score } = await info(page);
  expect(score).toBeGreaterThan(0);

  // Back again after at least one failed try, with the same score and upgrades.
  await guest.waitForFunction(() => (window as unknown as Wires).sockets.length > 1);
  await reconnect(guest);
  for (const [p, me] of [
    [page, 0],
    [guest, 1],
  ] as const) {
    await until(
      p,
      'both are in the run',
      (i) => i.state === 'playing' && i.score >= score && i.crew[1 - me]?.wingmen === 1,
    );
  }
});

test("the guest's stats follow the host's runs", async ({ page, context }) => {
  const code = await host(page);
  const guest = await context.newPage();
  const reports = reportsOf(guest);
  const runs = () => new Set(reports.flatMap((r) => r.run?.id ?? [])).size;
  await open(guest, `?room=${code}`);
  await until(guest, 'the run starts', (i) => i.state === 'playing');
  expect(runs()).toBe(1);

  // Back into the same run.
  await cut(guest);
  await until(guest, 'the run waits', (i) => i.state === 'paused');
  await page.keyboard.press('KeyP');
  await until(guest, 'the guest is back', (i) => i.state === 'playing');
  expect(runs()).toBe(1);

  // The host starts over while the guest is away, so this is another run.
  await cut(guest, true);
  await until(page, 'the run waits', (i) => i.state === 'paused');
  await page.evaluate(() => window.__peril.goTo(1, 1));
  await reconnect(guest);
  await until(guest, 'the guest is in the new run', (i) => i.state === 'playing');
  await expect.poll(runs).toBe(2);
  expect(reports.at(-2)?.run?.ending).toBe('quit');
});

test('a co-op run that starts further on is not counted', async ({ page, context }) => {
  const reports = reportsOf(page);
  const code = await host(page, '?level=3');
  const guest = await context.newPage();
  const theirs = reportsOf(guest);
  await open(guest, `?room=${code}`);
  await until(guest, 'the run starts', (i) => i.state === 'playing' && i.level === 3);
  await page.keyboard.press('KeyP');
  await until(page, 'the game pauses', (i) => i.state === 'paused');
  await page.keyboard.press('KeyQ');
  await expect(guest.getByText('Your friend left')).toBeVisible();
  expect(theirs.length).toBeGreaterThan(0);
  expect([...reports, ...theirs].filter((r) => r.run)).toEqual([]);
});

test('a host who drops out keeps the run and the guest', async ({ page, context }) => {
  const guest = await together(page, context);
  const { code } = (await info(page)).net!;
  await page.evaluate(() => window.__peril.goTo(2));
  await until(guest, 'the guest is there', (i) => i.level === 2);
  await cut(page);
  await until(guest, 'the guest waits', (i) => i.state === 'paused');
  await until(page, 'the host is back', (i) => i.net!.state === 'together');
  expect((await info(page)).net!.code).toBe(code);
  await expect
    .poll(async () => {
      if ((await info(guest)).state === 'paused') await guest.keyboard.press('KeyP');
      return (await info(guest)).state;
    })
    .toBe('playing');
  for (const p of [page, guest]) {
    await until(p, 'the run goes on', (i) => i.level === 2 && i.crew.length === 2);
  }
});

test("nobody can take a seat that is someone else's", async ({ page, context }) => {
  await together(page, context);
  const { code } = (await info(page)).net!;
  const refused = await page.evaluate(
    (room) =>
      Promise.all(
        ['host', 'guest'].map(
          (role) =>
            new Promise<number>((resolve) => {
              const ws = new WebSocket(
                `ws://${location.host}/api/rooms/${room}?role=${role}&key=wrong`,
              );
              ws.onclose = (e) => resolve(e.code);
            }),
        ),
      ),
    code,
  );
  expect(refused).toEqual([4003, 4002]);
  expect((await info(page)).net!.state).toBe('together');
});

test('the crew loses its shared lives, then plays again', async ({ page, context }) => {
  const guest = await together(page, context);
  expect((await info(page)).lives).toBe(5);
  // Enemies on top of the guest, whose own browser says when it is hit.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const { crew, state } = window.__peril.info();
          if (state === 'playing') window.__peril.spawn('drifter', crew[1].x, crew[1].y);
          return state;
        }),
      { message: 'the run ends' },
    )
    .toBe('over');
  await until(guest, 'it ends for the guest', (i) => i.state === 'over' && i.lives === 0);

  await expect
    .poll(async () => {
      await guest.keyboard.press('Enter');
      return (await info(page)).state;
    })
    .toBe('playing');
  await until(guest, 'both play again', (i) => i.state === 'playing' && i.lives === 5);
});

test('a wrong code is explained, and leads back to the title', async ({ page }) => {
  await open(page, '?room=ZZZZZ');
  await expect(page.getByText('No room has that code')).toBeVisible();
  await page.getByLabel('Room code').fill('AB');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('A room code has 5')).toBeVisible();
  // Typing a code doesn't start a run behind the panel.
  await page.getByLabel('Room code').press('Space');
  expect((await info(page)).state).toBe('lobby');
  await page.getByRole('button', { name: 'Back' }).click();
  await until(page, 'the title is back', (i) => i.state === 'title');
});

test('a room drops a player who floods it', async ({ page }) => {
  await open(page);
  const closed = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://${location.host}/api/rooms/FFFFF?role=host`);
        ws.onopen = () => {
          for (let i = 0; i < 500; i++) ws.send(new Uint8Array(1));
        };
        ws.onclose = (e) => resolve(e.code);
      }),
  );
  expect(closed).toBe(4005);
});

test("other sites can't use the rooms", async ({ request }) => {
  const res = await request.get(`${ONLINE}/api/rooms/ABCDE?role=host`, {
    headers: { Upgrade: 'websocket', Connection: 'Upgrade', Origin: 'https://example.com' },
  });
  expect(res.status()).toBe(403);
});
