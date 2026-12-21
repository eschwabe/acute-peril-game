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
| M | Mute sound |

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

- Glow from a bloom filter (pixi-filters `AdvancedBloomFilter`) on the ships,
  enemies, bullets and particles. The grid sits outside the bloom so it stays a
  dim backdrop.
- Particle explosions using additive-blended line sparks, colored per enemy.
- Screen shake driven by a "trauma" value that decays over time; squaring it
  keeps small hits subtle and big hits dramatic.
- A spring-mass background grid: explosions push grid points outward and
  springs pull them back, so ripples spread across the arena. The ship's
  exhaust gently disturbs it too.
- Sound effects generated in the browser with the Web Audio API (shots,
  explosions, spawns, start and game-over jingles), so the game ships with no
  audio files.
- Music (step 4): either one small audio file or a generated synth loop.

## Tech

- **PixiJS** (WebGL 2D renderer) for drawing.
- **TypeScript** and **Vite** for code and builds.
- Hand-written game loop and circle collisions; no physics engine.
- `npm run build` produces a static `dist/` folder that can be uploaded to any
  web host.
