// Run the game and its co-op rooms on this computer, for every device on the
// same network. Nothing goes through Cloudflare, and no account is needed.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { networkInterfaces } from 'node:os';

// Run directly instead of through npx, so that stopping this script stops it too.
const WRANGLER = createRequire(import.meta.url)
  .resolve('wrangler/package.json')
  .replace(/package\.json$/, 'bin/wrangler.js');
const PORT = process.env.PORT || '8787';

const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  .map((a) => `http://${a.address}:${PORT}`);

function showAddresses() {
  console.log('\n  Open this on each device on the same Wi-Fi:\n');
  for (const url of addresses) console.log(`    ${url}`);
  if (!addresses.length)
    console.log(`    No network found. On this computer: http://localhost:${PORT}`);
  console.log('\n  Play stats are at /stats, with the password "local".');
  console.log('\n  Press Ctrl+C to stop.\n');
}

const options = ['--env', 'local', '--ip', '0.0.0.0', '--port', PORT];
const server = spawn(process.execPath, [WRANGLER, 'dev', ...options], {
  // Without a terminal of its own, Wrangler prints plain lines, so the
  // addresses stay on screen.
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
});
server.stdout.on('data', (data) => {
  process.stdout.write(data);
  if (String(data).includes('Ready on')) showAddresses();
});
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
