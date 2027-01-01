# AGENTS.md

Guidance for coding agents working in this repository.

## Overview

Acute Peril is a twin-stick arena shooter for the browser, built with TypeScript, PixiJS and Vite. It ships as a static site with no image or sound files: shapes are drawn in code and audio is synthesized. Single-player needs no server. Two-player co-op uses a small Cloudflare Worker to pass messages between browsers, and the same Worker keeps optional play stats; see `docs/PLAN.md`.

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

`src/app.ts` ties everything together: the screens, the main loop, and passing the game's sounds and effects to the view.

- `src/game/`: the rules. They don't know about the screen, input or network, and the linter enforces that.
  - `run.ts` puts a run together from `arena.ts` (what is in the arena), `flight.ts` (ships, dashes and guns), `combat.ts` (hits, scoring and lives) and `director.ts` (waves, hazards, bosses and levels).
  - `config.ts`: tuning values. Distances are in arena units, times in seconds.
  - `pilot.ts`: one player's ship, bombs, power-ups and upgrades. The game holds a crew of them; score and lives (`score.ts`) are shared.
  - `waves.ts`, `enemies.ts`, `bosses/`: what each level contains. `bosses/index.ts` lists one boss per level.
  - `hazards.ts`, `field.ts`: gravity wells and closing walls.
  - `upgrades.ts`, `shards.ts`, `powerups.ts`, `scores.ts`: progression, and the saved high score.
  - `shapes.ts`, `math.ts`: shared drawing and geometry helpers.
- `src/view/`: the HUD, menus, upgrade picker, touch buttons, effects and sound. `layout.ts` works out where everything goes on a screen.
- `src/input/`: keyboard, mouse and touch input, and phone page setup.
- `src/net/`: co-op. `session.ts` handles the lobby and connection, `host.ts` and `guest.ts` each side of the game, and `coop.ts` lists what they send each other. `sprites.ts` is how the host lists what is in the arena, and `mirror.ts` the guest's copy of it.
  - `stats.ts` reports visits and runs for the play stats; `report.ts` is what it sends. Only builds with a stats service report anything (`VITE_STATS` or `VITE_ROOM_SERVER`).
- `server/`: the Cloudflare Worker. `index.ts` has the co-op rooms, `stats.ts` the play stats in D1, and `stats.html` their page. It must keep working without the database.
- `src/test-tools.ts`: the `window.__peril` helpers.
- `tests/unit/`: game rules. `tests/e2e/`: the built game in real browsers.
- `docs/ARCHITECTURE.md`: the parts and the interfaces between them. Update it, and its D2 diagrams in `docs/architecture/`, when those change.
- `docs/DESIGN.md`: controls, enemies, scoring and style. Update it when behavior changes.

## Conventions

- Put balance numbers in `src/game/config.ts`.
- In co-op only the host runs the game. Rules show effects and play sounds only through the `Cues` in `src/game/effects.ts`: `show()` is for both players, `play()` for this one only and `send()` for the guest only. A new kind of enemy, pickup or boss part needs an entry in `src/net/sprites.ts` (enemies and boss shapes are listed there automatically).
- Unit tests run in Node without a browser, so keep game rules in modules that don't need a DOM or a canvas to load.
- Vite's `base` is `./` so the build works from any folder. Don't add absolute asset paths.

## Testing notes

- `?level=N` starts at level N, and `?level=N&wave=5` goes straight to its boss.
- `window.__peril` has test helpers. It exists only in dev mode or when built with `VITE_TEST_TOOLS=1`, and `test:e2e` builds both variants.
- CI has no GPU, so the game runs slowly there. End-to-end tests need generous timeouts.

Changes to `main` go through a pull request, and CI runs the linter, the format check, and the unit and end-to-end tests on each one.
