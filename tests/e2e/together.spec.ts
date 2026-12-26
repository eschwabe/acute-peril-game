import type { Page } from '@playwright/test';
import { expect, test } from './peril';

const ONLINE = 'http://localhost:8787';

interface TogetherInfo {
  state: string;
  code: string;
  me: { x: number; y: number };
  friend: { x: number; y: number } | null;
  lag: number | null;
}

const info = (page: Page): Promise<TogetherInfo> =>
  page.evaluate(() =>
    (window as unknown as { __together: { info(): TogetherInfo } }).__together.info(),
  );

/** Open the co-op page and wait for the game to load. */
async function open(page: Page, query: string): Promise<void> {
  await page.goto(`${ONLINE}/${query}`);
  await page.waitForFunction(() => '__together' in window);
}

/** Start a room and return its code. */
async function host(page: Page): Promise<string> {
  await open(page, '?together');
  await page.getByRole('button', { name: 'Start a room' }).click();
  await expect(page.getByText('Your room is ready')).toBeVisible();
  return (await info(page)).code;
}

test('two players join by code, see each other fly, and part', async ({ page, context }) => {
  const code = await host(page);
  const guest = await context.newPage();
  await open(guest, '?together');
  await guest.getByLabel('Room code').fill(code.toLowerCase());
  await guest.getByRole('button', { name: 'Join' }).click();
  for (const p of [page, guest]) {
    await expect.poll(async () => (await info(p)).friend, { message: 'ships appear' }).not.toBeNull();
    await expect.poll(async () => (await info(p)).lag, { message: 'lag is measured' }).not.toBeNull();
  }

  // The guest flies to the right-hand wall; the host sees the ship get there.
  await guest.keyboard.down('KeyD');
  await expect.poll(async () => (await info(page)).friend!.x).toBeGreaterThan(1200);
  await guest.keyboard.up('KeyD');

  // The guest leaves, and the same room takes another.
  await guest.close();
  await expect(page.getByText('Your room is ready')).toBeVisible();
  const second = await context.newPage();
  await open(second, `?room=${code}`);
  await expect.poll(async () => (await info(second)).state).toBe('together');

  // A third player is turned away.
  const third = await context.newPage();
  await open(third, `?room=${code}`);
  await expect(third.getByText('already has two players')).toBeVisible();

  // The host leaving ends it for the guest.
  await page.close();
  await expect(second.getByText('Your friend left')).toBeVisible();
});

test('a wrong code is explained', async ({ page }) => {
  await open(page, '?room=ZZZZZ');
  await expect(page.getByText('No room has that code')).toBeVisible();
  await page.getByLabel('Room code').fill('AB');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.getByText('A room code has 5')).toBeVisible();
});

test('a room drops a player who floods it', async ({ page }) => {
  await open(page, '?together');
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
