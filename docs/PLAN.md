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

## Step 5: Mobile support (in review)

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

## Future features

Ideas for after the four planned steps:

- **Mobile support**: touch controls (for example twin virtual sticks) and a layout that fits phone screens.
- **Levels with a progress meter**: each level shows a progress meter, and a boss appears at the end of the level.
