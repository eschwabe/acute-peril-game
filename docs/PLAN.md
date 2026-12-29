# Acute Peril: plan

The goal is a playable prototype that can go on a personal website. Each step
ends with a playable build.

## Step 1: Core loop (done)

- Project setup: TypeScript, Vite, PixiJS, MIT license.
- Triangle ship: WASD movement, aim with the mouse, hold the left mouse button
  to fire.
- Bounded arena with two enemy types (Drifter square and Seeker diamond).
- Collisions, score, lives, and game over with restart.
- Builds to a static folder you can open in a browser.

## Step 2: Feel and juice (done)

- Neon glow on all shapes.
- Particle explosions and screen shake.
- A background grid that warps around explosions.
- Generated sound effects (Web Audio API).

## Step 3: Content (done)

- More enemy types with distinct behaviors.
- Waves that get harder over time.
- Power-ups.
- A boss built from several shapes.

## Step 4: Ship it (done)

- Title, pause, and game-over screens.
- High score saved in the browser.
- Optional music.
- A production build ready to drop onto the website, with hosting notes.

## Step 5: Mobile support (done)

- Touch twin-stick controls: the left half of the screen is a floating move
  stick and the right half a floating aim stick that fires while held. Each
  stick appears where the thumb lands, works with multi-touch, and is drawn as
  a neon ring.
- Touch buttons for bomb, pause, mute and music, plus a quit button on the
  pause screen. Title, pause and game-over screens start or resume with a tap.
- Touch controls only appear on phones and tablets or after the first touch,
  so desktop keyboard and mouse play is unchanged.
- The canvas fills the screen in portrait and landscape, follows resizes and
  orientation changes, and stays clear of the notch and home indicator. In
  portrait the arena turns on its side so it fills the screen.
- HUD, menus and banners shrink to fit small screens.
- No page scrolling, pinch or double-tap zoom, text selection or long-press
  menus.
- Sound starts on the first tap on iOS Safari and Android Chrome.

## Decisions so far

| Decision | Choice |
| --- | --- |
| Name | Acute Peril |
| Rendering | PixiJS |
| Language and build | TypeScript and Vite |
| Assets | Shapes drawn in code; generated sound; at most one music file |
| License | MIT |
| Player | Triangle |
| Enemies | Geometric shapes; bosses are combinations of shapes |

## Levels with a progress meter (done)

- Numbered levels replace the endless wave count. Each level is 4 waves and
  then a boss fight with the Hexarch.
- Five authored levels (First Contact, Crossfire, Fracture, Orbit, Acute
  Peril) bring in new enemies a level at a time and speed enemies up from
  level 3. After level 5 the game keeps going as "Overdrive" levels with
  every enemy, bigger waves and a little more speed each time.
- The boss gets tougher each level: more health, quicker and denser orb rings,
  a five-shot aimed fan from level 3, and a wider mix of summoned minions. It
  is named HEXARCH, then HEXARCH MK II, MK III and so on.
- A neon progress meter under the HUD: one segment per wave that fills as the
  wave's enemies die, with a boss hexagon at the end. During the fight it
  becomes the boss's health bar, and it flashes gold when the level is clear.
- "LEVEL N" banner with the level's name at the start of each level. Beating
  the boss destroys its minions, then shows "LEVEL N CLEAR" with a score
  bonus (2000 times the level) and a spare bomb, on top of the boss's extra
  life and two power-ups.
- The HUD shows the level and wave (for example "LEVEL 2 · WAVE 3/4").
- High scores record the level reached; older saved scores still load and
  show a level worked out from their wave.
- `?level=N` starts at level N (`&wave=5` jumps to its boss); `?wave=N` still
  works and maps the old wave count onto levels.

## Score multiplier (done)

- Destroyed enemies drop small lime shards. Shards fade after 6 seconds and
  fly to the ship when it gets close.
- Collecting shards raises a score multiplier from ×1 up to ×10. The first
  step takes 5 shards and each later step takes 2 more than the last.
- The multiplier applies to everything destroyed, boss included, but not to
  the level-clear bonus. Losing a life resets it to ×1; a shield hit doesn't.
- The HUD shows the multiplier and the progress to the next step, and changes
  also pop up beside the ship.

## Dash (done)

- Shift or E, or a chevron button on touch screens, makes the ship burst
  through enemies and destroy everything in its path.
- The ship can't be hurt during the dash or for a moment after it. The dash
  also damages bosses.
- It recharges in 1.3 seconds, shown by an arc around the ship and on the
  touch button.

## Upgrade picks (done)

- After each boss the player picks one of three random upgrades, which last
  for the rest of the run and can be stacked: Ricochet, Wingman, Thrusters,
  Piercer, Magnet, Quick Dash, Bomb Bay and Auto Shield.
- Pick with a tap, a click or the keyboard. The pause screen lists the run's
  upgrades.

## Unique bosses (done)

- Each level ends with its own boss: the Hexarch, the Crossbeam (sweeping
  lasers), the Shattergon (splits apart), the Orrery (a sun with moons) and
  the Apex (charges, and closes the arena walls in).
- Overdrive levels bring the five back in order, tougher each time.
- The level meter shows the shape of the boss waiting at the end.

## Arena hazards (done)

- Gravity wells, from level 2, pull on the ship, enemies and shards, bend
  shots and swallow whatever touches their core.
- Walls that close in for a while, from level 3, using the same moving walls
  as the Apex boss.

## Two-player co-op (done)

One player's browser runs the game, and a free Cloudflare room passes messages
to the other. Each step is its own pull request.

1. **Room and connection test** (done): join by code, two ships in an
   empty arena, and a lag readout. Step 3 replaced the empty arena.
2. **Two ships in one game** (done): each with its own dash, bombs, power-ups and
   upgrades.
3. **Playable co-op** (done): enemies, shots, bosses, hazards and score sent from the
   host to the guest, with a lobby on the title screen.
4. **Rough edges** (done): dropped connections, players leaving, phones locking, and
   reaching the free hosting limit.
5. **Direct connections** between the browsers (not needed): messages through the
   live room took 60 to 75 ms from one player to the other. About 114,000 of them
   in a day didn't reach the free limit of 100,000 requests, so Cloudflare
   probably counts 20 messages as one. That allows about 14 hours of co-op a day.

## Play stats (done)

- The game reports visits, runs, scores and play time to the co-op Worker, which
  keeps them in a free Cloudflare D1 database. A private page shows them.
- Players are told apart by a random ID in the browser. Each visit
  also has its IP address, deleted after 90 days, and the place and network
  Cloudflare finds for it.
- Each report repeats the whole state of the visit and run, so a lost one does
  little harm. The game never waits for an answer.
- The README has the steps for using another Cloudflare account.

## Future features

Ideas for after the four planned steps:

- **Mobile support** (done): touch controls (for example twin virtual sticks) and a layout that fits phone screens.
- **Levels with a progress meter** (done): each level shows a progress meter, and a boss appears at the end of the level.
- **Score multiplier** (done): enemies drop small shards that raise a score multiplier; dying resets it.
- **Dash** (done): a quick burst through enemies with a short cooldown.
- **Upgrade picks** (done): after each boss, choose one of three upgrades, such as ricochet shots, a wingman or a faster ship.
- **A unique boss for each level** (done): bosses that split apart, fire lasers or reshape the arena, instead of a tougher Hexarch every time.
- **Arena hazards** (done): gravity wells that bend bullets and the grid, or walls that close in.
