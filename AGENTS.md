# AGENTS.md

Guidance for coding agents working in this repository.

## Overview

Acute Peril is a twin-stick arena shooter for the browser, built with TypeScript, PixiJS and Vite. It ships as a static site with no image or sound files: shapes are drawn in code and audio is synthesized. Single-player needs no server. Two-player co-op uses a small Cloudflare Worker to pass messages between browsers; see `docs/PLAN.md`.

## Commands

Requires Node.js 22.19 or newer; CI uses 24.

```sh
npm ci
npm run dev                  # local server
npm run build                # type check, then build to dist/
npm run typecheck:tests      # type check the tests
npm run typecheck:server     # type check the co-op room service
npm run dev:online           # the built game and co-op rooms, for the local network
npm run lint                 # Oxlint; warnings fail CI
npm run format               # Prettier, for everything but Markdown
npm test                     # unit tests (Vitest)
npx vitest run tests/unit/waves.test.ts        # one file
npx playwright install chromium webkit         # once, before test:e2e
npm run test:e2e -- --project=chromium         # or webkit, iphone
```

## Layout

- `src/game.ts`: the main loop and game state; it ties the other modules together.
- `src/pilot.ts`: one player's ship, bombs, power-ups and upgrades. The game holds a crew of them; score and lives are shared.
- `src/config.ts`: tuning values. Distances are in arena units, times in seconds.
- `src/waves.ts`, `src/enemies.ts`, `src/bosses/`: what each level contains. `bosses/index.ts` lists one boss per level.
- `src/hazards.ts`, `src/field.ts`: gravity wells and closing walls.
- `src/upgrades.ts`, `src/shards.ts`, `src/powerups.ts`, `src/scores.ts`: progression and scoring.
- `src/input.ts`, `src/touch.ts`, `src/viewport.ts`: keyboard, mouse and touch input, and phone page setup.
- `src/coop.ts`, `src/net/`, `src/lobby.ts`, `server/`: what co-op players send each other, the connection, the lobby and the rooms.
- `src/sprites.ts`, `src/mirror.ts`: how the host lists what is in the arena, and the guest's copy of it.
- `tests/unit/`: game rules. `tests/e2e/`: the built game in real browsers.
- `docs/DESIGN.md`: controls, enemies, scoring and style. Update it when behavior changes.

## Conventions

- Put balance numbers in `src/config.ts`.
- In co-op only the host runs the game. Anything it shows or plays for both players goes through `show()` in `src/game.ts`, and a new kind of enemy, pickup or boss part needs an entry in `src/sprites.ts` (enemies and boss shapes are listed there automatically).
- Unit tests run in Node without a browser, so keep game rules in modules that don't need a DOM or a canvas to load.
- Vite's `base` is `./` so the build works from any folder. Don't add absolute asset paths.

## Testing notes

- `?level=N` starts at level N, and `?level=N&wave=5` goes straight to its boss.
- `window.__peril` has test helpers. It exists only in dev mode or when built with `VITE_TEST_TOOLS=1`, and `test:e2e` builds both variants.
- CI has no GPU, so the game runs slowly there. End-to-end tests need generous timeouts.

Changes to `main` go through a pull request, and CI runs the linter, the format check, and the unit and end-to-end tests on each one.
