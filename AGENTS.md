# AGENTS.md

Guidance for coding agents working in this repository.

## Overview

Acute Peril is a twin-stick arena shooter for the browser, built with TypeScript, PixiJS and Vite. It ships as a static site with no server code and no image or sound files: shapes are drawn in code and audio is synthesized.

## Commands

Requires Node.js 22.12 or newer; CI uses 24.

```sh
npm ci
npm run dev                  # local server
npm run build                # type check, then build to dist/
npm run typecheck:tests      # type check the tests
npm test                     # unit tests (Vitest)
npx vitest run tests/unit/waves.test.ts        # one file
npx playwright install chromium webkit         # once, before test:e2e
npm run test:e2e -- --project=chromium         # or webkit, iphone
```

## Layout

- `src/game.ts`: the main loop and game state; it ties the other modules together.
- `src/config.ts`: tuning values. Distances are in arena units, times in seconds.
- `src/waves.ts`, `src/enemies.ts`, `src/bosses/`: what each level contains. `bosses/index.ts` lists one boss per level.
- `src/hazards.ts`, `src/field.ts`: gravity wells and closing walls.
- `src/upgrades.ts`, `src/shards.ts`, `src/powerups.ts`, `src/scores.ts`: progression and scoring.
- `src/input.ts`, `src/touch.ts`, `src/viewport.ts`: keyboard, mouse and touch input, and phone page setup.
- `tests/unit/`: game rules. `tests/e2e/`: the built game in real browsers.
- `docs/DESIGN.md`: controls, enemies, scoring and style. Update it when behavior changes.

## Conventions

- Put balance numbers in `src/config.ts`.
- Unit tests run in Node without a browser, so keep game rules in modules that don't need a DOM or a canvas to load.
- Vite's `base` is `./` so the build works from any folder. Don't add absolute asset paths.

## Testing notes

- `?level=N` starts at level N, and `?level=N&wave=5` goes straight to its boss.
- `window.__peril` has test helpers. It exists only in dev mode or when built with `VITE_TEST_TOOLS=1`, and `test:e2e` builds both variants.
- CI has no GPU, so the game runs slowly there. End-to-end tests need generous timeouts.

Changes to `main` go through a pull request, and CI runs the unit and end-to-end tests on each one.
