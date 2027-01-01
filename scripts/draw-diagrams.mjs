// Draw docs/architecture/*.d2 as SVG, and make the lines glow like the game's.
// GitHub doesn't draw D2, so the pictures are committed too. D2 comes through
// uv (https://docs.astral.sh/uv/), which downloads it the first time.

import { spawnSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FOLDER = fileURLToPath(new URL('../docs/architecture/', import.meta.url));
/** Colors and classes that the diagrams import. */
const SHARED = 'style.d2';

function draw(file) {
  const options = ['--scale', '1', '--omit-version', file, '-'];
  const { status, error, stdout } = spawnSync('uvx', ['d2lang@0.12.2', ...options], {
    cwd: FOLDER,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (error) throw error;
  if (status) process.exit(status);
  return stdout;
}

/** Each line gets a soft shadow in its own color, except the quiet frames (N3). */
function glow(svg) {
  const colors = new Set(Array.from(svg.matchAll(/ stroke="(#[0-9a-f]{6})"/gi), (m) => m[1]));
  const rules = Array.from(
    colors,
    (c) =>
      `[stroke="${c}"]:not(.stroke-N3){filter:drop-shadow(0 0 2px ${c}) drop-shadow(0 0 7px ${c}90)}`,
  );
  // The lid of a cylinder is a second path. Its fill would glow too, and show a seam.
  rules.push('.shape path+path{fill:none}');
  return svg.replace('</title>', `</title><style>${rules.join('')}</style>`);
}

for (const file of readdirSync(FOLDER)) {
  if (!file.endsWith('.d2') || file === SHARED) continue;
  writeFileSync(FOLDER + file.replace('.d2', '.svg'), glow(draw(file)));
}
