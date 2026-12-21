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
| Space or right click | Bomb (clears the screen) |
| M | Mute all sound |
| N | Music on or off |
| Q (while paused) | Quit to the title screen |
| Esc (game over) | Back to the title screen |

On phones and tablets (or after the first touch) the game shows touch
controls instead:

| Touch | Action |
| --- | --- |
| Left half of the screen | Floating move stick (appears where the thumb lands) |
| Right half of the screen | Floating aim stick; fires while held |
| Star button, bottom right | Bomb |
| Buttons, top right | Pause, mute, music |
| Tap | Start, resume, play again |
| Quit button (while paused) | Quit to the title screen |

In portrait the arena is turned on its side so it fills the screen; the move
stick still moves the ship in the direction the thumb pushes. Gamepad support
is a possible later addition.

## Player

- A triangle that points toward the mouse cursor.
- Starts with 3 lives and 1 bomb (bombs cap at 3).
- Touching an enemy, an enemy shot or the boss costs a life, clears enemies
  near the ship, and grants a short period of invulnerability. A shield
  absorbs one hit instead.
- The run ends when the last life is lost.

## Enemies

Each enemy is a basic shape, or for harder enemies a combination of shapes.
Enemies fade in and are harmless while spawning, so the player always has a
moment to react.

| Enemy | Shape | Color | Behavior | First wave |
| --- | --- | --- | --- | --- |
| Drifter | Square | Magenta | Wanders and bounces off walls | 1 |
| Seeker | Diamond | Cyan | Homes in on the player | 2 |
| Dodger | Hexagon | Green | Chases, and sidesteps bullets heading for it | 3 |
| Lancer | Long spike | Red | Aims (flashing), then dashes in a straight line; takes 2 hits | 4 |
| Splitter | Pentagon | Orange | Slow and tough (3 hits); bursts into 3 Mites | 6 |
| Mite | Small circle | Gold | Fast, wobbly chaser spawned by Splitters | - |
| Orbiter | Circle with a bar | Violet | Circles the player in a slowly tightening ring | 7 |

## Boss: the Hexarch

Every 5th wave is a boss wave. The Hexarch is a hexagon core ringed by six
orbiting square shields. The core can't be damaged until every shield is
destroyed. It fires rings of orbs, aimed three-shot bursts, and summons
Seekers. Once exposed it moves, spins and fires faster. Each later boss has
more health. Defeating it awards points, an extra life and two power-ups. A
health bar at the top of the screen tracks it.

## Waves and difficulty

- Each wave has a budget that grows with the wave number. Enemies cost budget
  by toughness, and are spawned in groups using formations: scattered, the
  four corners, a ring around the player, or a line along the far edge.
- A new enemy type is introduced with its own group in the wave it unlocks.
- Groups arrive faster in later waves.
- A wave ends when its last group has spawned and at most two enemies remain
  (or after 40 seconds), followed by a short break and a "WAVE N" banner.
- For testing, add `?wave=N` to the URL to start at wave N.

## Scoring

- Each enemy type has a point value; tougher enemies are worth more.
- Boss shields are worth 250 each and the boss core 5000 times the boss level.
- The top 5 scores (with wave reached and date) are saved in the browser's
  localStorage and shown on the title and game-over screens. A new entry is
  highlighted, and a new best gets a "NEW HIGH SCORE!" callout.

## Screens

- **Title:** a glowing logo with the triangle ship, controls, and the high
  score table, over a live "attract mode" arena with harmless drifting enemies.
- **Pause:** controls reminder, resume or quit to title. The game also pauses
  when the tab is hidden.
- **Game over:** final score, placement, and the high score table.

## Power-ups

Enemies have a small chance to drop a power-up, and every third wave leaves
one in the middle of the arena. Pickups blink and vanish after 9 seconds.

| Power-up | Icon | Effect |
| --- | --- | --- |
| Spread | Three-line fan | Three-way shot for 10 seconds |
| Rapid | Double chevron | Double fire rate for 10 seconds |
| Shield | Ring | Absorbs one hit |
| Bomb | Star | One extra bomb (max 3) |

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
- Music is a synthesized loop (128 BPM, A minor: bass, arpeggio, pad, kick
  and hats) scheduled on the Web Audio clock, so there are still no audio
  files. It gets busier during play and adds a lead line during boss fights.

## Tech

- **PixiJS** (WebGL 2D renderer) for drawing.
- **TypeScript** and **Vite** for code and builds.
- Hand-written game loop and circle collisions; no physics engine.
- `npm run build` produces a static `dist/` folder that can be uploaded to any
  web host.
