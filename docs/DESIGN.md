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
| Shift or E | Dash through enemies |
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
| Chevron button, next to the star | Dash; its rim fills as it recharges |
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

### Dash

- A burst of about 270 units (a fifth of the arena's width) in 0.18 seconds,
  in the direction the ship is being moved, or straight ahead if it isn't.
- Destroys every enemy in its path for normal points and shards, whatever its
  toughness. Enemies still fading in aren't hit.
- Nothing can hurt the ship during a dash or for 0.2 seconds after it.
- Passes through the boss, dealing 5 damage to each shield it touches, and to
  the core once it is exposed.
- Recharges in 1.3 seconds, shown by an arc around the ship that closes, with
  a quiet blip when it's ready. A press just before then still counts.

## Upgrades

After each level's boss, the game freezes and offers three different upgrades
picked at random. The player takes one, and the next level starts. Upgrades
last until the run ends, and the pause screen lists them.

| Upgrade | Effect per level | Levels |
| --- | --- | --- |
| Ricochet | Shots bounce off the walls once more | 2 |
| Wingman | A small ship flies beside you and fires half as often; it can't be hurt | 2 |
| Thrusters | 15% more speed and acceleration | 3 |
| Piercer | Shots pass through one more enemy (boss parts still stop them) | 2 |
| Magnet | Shards are pulled in from 80% farther | 2 |
| Quick Dash | The dash recharges in 30% less time | 2 |
| Bomb Bay | Carry one more bomb, and refill them all | 2 |
| Auto Shield | A shield at the start of every wave | 1 |

- Upgrades at their highest level aren't offered. Once fewer than three are
  left, a Spare Ship card (one extra life) joins them.
- Cards can't be picked for the first 0.6 seconds, so a player still firing
  doesn't choose one by accident.
- For testing, dev mode has `__peril.pick()`, `__peril.skipToBoss()` and
  `__peril.upgrade(id)` in the browser console. Building with
  `VITE_TEST_TOOLS=1` keeps them in a production build.

## Enemies

Each enemy is a basic shape, or for harder enemies a combination of shapes.
Enemies fade in and are harmless while spawning, so the player always has a
moment to react.

| Enemy | Shape | Color | Behavior | First appears |
| --- | --- | --- | --- | --- |
| Drifter | Square | Magenta | Wanders and bounces off walls | Level 1 |
| Seeker | Diamond | Cyan | Homes in on the player | Level 1, wave 2 |
| Dodger | Hexagon | Green | Chases, and sidesteps bullets heading for it | Level 2 |
| Lancer | Long spike | Red | Aims (flashing), then dashes in a straight line; takes 2 hits | Level 2, wave 3 |
| Splitter | Pentagon | Orange | Slow and tough (3 hits); bursts into 3 Mites | Level 3 |
| Mite | Small circle | Gold | Fast, wobbly chaser spawned by Splitters | - |
| Orbiter | Circle with a bar | Violet | Circles the player in a slowly tightening ring | Level 4 |

## Boss: the Hexarch

Every level ends with the Hexarch, a hexagon core ringed by six orbiting
square shields. The core can't be damaged until every shield is destroyed. It
fires rings of orbs, aimed bursts, and summons minions. Once exposed it
moves, spins and fires faster.

Each level's Hexarch is tougher, and is named HEXARCH, HEXARCH MK II, MK III
and so on:

- More health on the core and shields.
- Its attacks come quicker (about 12% per level, up to 60%), and its orb
  rings get denser (14 orbs, plus 2 per level, up to 22; 6 more once exposed).
- From level 3 the aimed burst is a five-shot fan instead of three.
- It summons Seekers; from level 3 also Dodgers, and from level 5 Lancers.

Defeating it destroys its remaining minions and awards points, an extra life
and two power-ups. During the fight the level meter becomes its health bar.

## Levels and difficulty

- The game is a series of numbered levels. Each level is 4 waves and then a
  boss fight. A "LEVEL N" banner with the level's name opens each level.
- Five levels are authored, each bringing in new enemies: First Contact
  (Drifters, Seekers), Crossfire (Dodgers, Lancers), Fracture (Splitters),
  Orbit (Orbiters) and Acute Peril (everything). Enemies move 5% faster in
  level 3, 10% in level 4 and 15% in level 5.
- After level 5 the game keeps going with "Overdrive" levels: every enemy,
  bigger waves, and 4% more enemy speed per level (up to 40%).
- Each wave has a budget that grows through the run. Enemies cost budget by
  toughness, and are spawned in groups using formations: scattered, the four
  corners, a ring around the player, or a line along the far edge.
- A new enemy type is introduced with its own group in the wave it unlocks.
- Groups arrive faster in later waves.
- A wave ends when its last group has spawned and at most two enemies remain
  (or after 40 seconds), followed by a short break and a "WAVE N" banner.
- Beating the boss gives a "LEVEL N CLEAR" moment: a short pause, a score
  bonus of 2000 times the level, and a spare bomb. Then the player picks an
  upgrade and the next level starts.
- For testing, add `?level=N` to the URL to start at level N, and
  `&wave=K` to start at wave K of it (wave 5 is the boss). The older
  `?wave=N` still works: it counts waves and boss fights across levels, so
  `?wave=10` is level 2's boss.

## Progress meter

A thin neon bar under the HUD, centered, above the arena so it never covers
play. It has one segment per wave, and each segment fills as that wave's
enemies are destroyed (Mites and boss minions don't count). A finished wave
always shows as a full segment. A boss hexagon sits at the end and pulses
once the last wave is under way. During the boss fight the bar becomes the
boss's health: orange while shields remain, pink once the core is exposed.
When the level is clear it flashes gold. The text above it shows the level
and wave, for example "LEVEL 2 · WAVE 3/4", or the boss's name.

## Scoring

- Each enemy type has a point value; tougher enemies are worth more.
- Boss shields are worth 250 each and the boss core 5000 times the level.
- Clearing a level adds 2000 times the level (the multiplier doesn't apply).
- **Multiplier:** destroyed enemies drop lime shards: 1 from Drifters and
  Seekers, 2 from tougher enemies, none from Mites, 3 from each boss shield
  and 15 from the boss. Shards fade after 6 seconds, so scoring big means
  flying in to get them; they fly to the ship once it is close.
- Shards raise the multiplier from ×1 to at most ×10. ×2 takes 5 shards and
  each further step takes 2 more than the last. It multiplies the points for
  everything destroyed. Losing a life resets it to ×1; a hit absorbed by a
  shield doesn't.
- The top 5 scores (with level reached and date) are saved in the browser's
  localStorage and shown on the title and game-over screens. A new entry is
  highlighted, and a new best gets a "NEW HIGH SCORE!" callout.

## Screens

- **Title:** a glowing logo with the triangle ship, controls, and the high
  score table, over a live "attract mode" arena with harmless drifting enemies.
- **Upgrade pick:** three cards over the frozen arena, side by side or stacked
  on tall screens.
- **Pause:** controls reminder, the run's upgrades, resume or quit to title. The game also pauses
  when the tab is hidden.
- **Game over:** final score, placement, and the high score table.

## Power-ups

Enemies have a small chance to drop a power-up, and the second wave of each
level leaves one in the middle of the arena. Pickups blink and vanish after 9 seconds.

| Power-up | Icon | Effect |
| --- | --- | --- |
| Spread | Three-line fan | Three-way shot for 10 seconds |
| Rapid | Double chevron | Double fire rate for 10 seconds |
| Shield | Ring | Absorbs one hit |
| Bomb | Star | One extra bomb (max 3, more with Bomb Bay) |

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
