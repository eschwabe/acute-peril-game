import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;

// `npm run test:e2e` builds the game twice into `dist-e2e`: `release` is what
// players get, and `test` is the same game plus the `window.__peril` helpers.
const PORT = 4173;
// The rooms and stats, serving the `test` build too.
const ONLINE_PORT = 8787;

// CI machines have no GPU, so a small window keeps the frame rate usable.
const desktop = { viewport: { width: 800, height: 500 }, deviceScaleFactor: 1 };

export default defineConfig({
  testDir: 'tests/e2e',
  // The game runs in slow motion below 20 frames a second, as it does on CI
  // machines, so a few seconds of play can take much longer.
  timeout: 180_000,
  expect: { timeout: 60_000 },
  forbidOnly: CI,
  // Each page renders WebGL on the CPU; more at once only slows them all down.
  workers: 1,
  reporter: CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/test/`,
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /touch/,
      use: {
        ...devices['Desktop Chrome'],
        ...desktop,
        // Set CHROMIUM_PATH to use a browser that is already installed.
        launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
      },
    },
    // WebKit is the engine behind Safari on Mac and iPhone.
    { name: 'webkit', testIgnore: /touch/, use: { ...devices['Desktop Safari'], ...desktop } },
    {
      name: 'iphone',
      testMatch: /touch|release/,
      use: { ...devices['iPhone 15'], deviceScaleFactor: 1 },
    },
  ],
  webServer: [
    {
      command: `npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
      port: PORT,
      reuseExistingServer: !CI,
    },
    {
      command: `npx wrangler dev --env local --assets dist-e2e/test --port ${ONLINE_PORT}`,
      port: ONLINE_PORT,
      env: { WRANGLER_SEND_METRICS: 'false' },
      reuseExistingServer: !CI,
    },
  ],
});
