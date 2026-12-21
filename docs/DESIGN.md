# Acute Peril: game design

Acute Peril is a twin-stick arena shooter that runs in the browser. You are a
small glowing triangle in a bounded arena, fighting swarms of other geometric
shapes. The goal of version 1 is a playable prototype that can be hosted as a
static page on a personal website.

## Pillars

- **Pure geometry.** Everything on screen is drawn in code from lines and
  polygons. No textures or sprite sheets.
- **Neon on black.** Bright saturated colors, glow, and lots of particles on a
  dark background.
- **Instant to play.** Open the page and play. Short runs, quick restarts.
- **Readable chaos.** Every enemy is recognizable by shape and color, even in
  a crowd.

## Controls

| Input | Action |
| --- | --- |
| W A S D | Move |
| Mouse | Aim |
| Left mouse button (hold) | Fire |
| P or Esc | Pause |

Gamepad and touch support are possible later additions, not part of version 1.

## Player

- A triangle that points toward the mouse cursor.
- Starts with 3 lives. Touching an enemy costs a life, clears enemies near the
  ship, and grants a short period of invulnerability.
- The run ends when the last life is lost.

## Enemies

Each enemy is a basic shape, or for harder enemies a combination of shapes.
Enemies fade in at the arena edges and are harmless while spawning, so the
player always has a moment to react.

| Enemy | Shape | Color | Behavior | Status |
| --- | --- | --- | --- | --- |
| Drifter | Square | Magenta | Wanders and bounces off walls | Step 1 |
| Seeker | Diamond | Cyan | Homes in on the player | Step 1 |
| More types | Circles, hexagons, stars | Varied | Dodging, splitting, orbiting, etc. | Step 3 |
| Boss | Several shapes combined | Varied | Multi-part enemy, parts destroyed one at a time | Step 3 |

## Scoring and difficulty

- Each enemy type has a point value; tougher enemies are worth more.
- Spawning speeds up the longer the run lasts.
- Step 3 adds waves with a designed difficulty curve.
- Step 4 adds a high score saved in the browser.

## Power-ups (step 3)

Ideas to try: spread shot, rapid fire, shield, and a screen-clearing bomb.

## Audio and visuals

- Glow from additive blending and filters, particle explosions, screen shake,
  and a background grid that warps around explosions (step 2).
- Sound effects generated in the browser with the Web Audio API, so the game
  ships with no audio files (step 2).
- Music (step 4): either one small audio file or a generated synth loop.

## Tech

- **PixiJS** (WebGL 2D renderer) for drawing.
- **TypeScript** and **Vite** for code and builds.
- Hand-written game loop and circle collisions; no physics engine.
- `npm run build` produces a static `dist/` folder that can be uploaded to any
  web host.
