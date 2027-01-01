// Draw docs/architecture/*.d2 as SVG, once in light colors and once in dark.
// GitHub doesn't draw D2, so the pictures are committed too. D2 comes through
// uv (https://docs.astral.sh/uv/), which downloads it the first time.

import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FOLDER = fileURLToPath(new URL('../docs/architecture/', import.meta.url));
/** Colors and classes that the diagrams import. */
const SHARED = ['light.d2', 'dark.d2', 'style.d2'];
const LIGHT = '...@light';

function draw(source, name) {
  const options = ['--scale', '1', '--omit-version', '-', name];
  const { status, error } = spawnSync('uvx', ['d2lang@0.12.2', ...options], {
    cwd: FOLDER,
    input: source,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (error) throw error;
  // A process that a signal ended has no status.
  if (status !== 0) process.exit(status ?? 1);
}

for (const file of readdirSync(FOLDER)) {
  if (!file.endsWith('.d2') || SHARED.includes(file)) continue;
  const source = readFileSync(FOLDER + file, 'utf8');
  if (!source.includes(LIGHT)) throw new Error(`${file} doesn't import its colors with ${LIGHT}`);
  const name = file.replace('.d2', '');
  draw(source, `${name}.svg`);
  draw(source.replace(LIGHT, '...@dark'), `${name}-dark.svg`);
}
