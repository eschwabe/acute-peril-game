# Acute Peril

A neon twin-stick arena shooter for the browser. You are a triangle. Everything
else wants you gone.

Fight through numbered levels. Each level is four waves and then its own boss, and
a meter at the top of the screen shows how far through the level you are.
After the fifth level the game keeps going, harder each time.

Destroyed enemies drop shards. Collect them to raise your score multiplier,
up to ×10. Losing a life resets it.

Dash to burst through enemies unharmed, then wait a moment for it to recharge.

After each boss, choose one of three upgrades that last for the rest of the
run: bouncing shots, a wingman, a faster ship and more.

From the second level on, watch for gravity wells that bend your shots and walls
that close in.

Play it at [acute-peril.ericschwabe.com](https://acute-peril.ericschwabe.com).

Built with [PixiJS](https://pixijs.com), TypeScript, and Vite. Every shape is
drawn in code, so there are no image assets.

## Play locally

Requires Node.js 22.19 or newer.

```sh
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Controls

- **W A S D** (or arrow keys): move
- **Mouse**: aim
- **Hold left click**: fire
- **Shift** or **E**: dash through enemies
- **Space** or **right click**: bomb
- **P** or **Esc**: pause
- **M**: mute all sound
- **N**: music on or off
- **Q** (while paused): quit to the title screen
- **1 / 2 / 3**, a click, or arrow keys and **Enter**: choose an upgrade

On a phone or tablet:

- **Left thumb** (anywhere on the left half): move
- **Right thumb** (anywhere on the right half): aim and fire while held
- **Star button** (bottom right): bomb
- **Chevron button** (next to it): dash
- **Pause, sound and music buttons** (top right)
- **Tap** to start, resume, choose an upgrade, or play again; **Quit** on the pause screen

The game works in portrait and landscape. To try it on a phone during
development, run `npx vite --host` and open the network URL Vite prints on a
phone on the same Wi-Fi.

## Build for the web

```sh
npm run build
```

This writes a static site to `dist/`: an `index.html` plus an `assets/`
folder. Single-player needs no server, and every path is relative, so the folder
works from any location on any static host. `npm run preview` serves the
build locally so you can check it first.

### Put it on your website

1. Run `npm run build`.
2. Upload the **contents** of `dist/` to a folder on your site, for example
   `https://example.com/games/acute-peril/`. Keep `index.html` and `assets/`
   side by side.
3. Visit that URL. That's it.

To show the game inside another page, embed it with an iframe:

```html
<iframe src="/games/acute-peril/" width="1280" height="800" style="border: 0; max-width: 100%; aspect-ratio: 16 / 10" allow="autoplay; fullscreen" title="Acute Peril"></iframe>
```

Notes:

- Sound starts after the first click or tap, because browsers block audio
  until the player interacts with the page.
- High scores are stored in the player's browser (localStorage), per site.
- The game needs WebGL, which every current desktop and mobile browser
  supports. It plays with mouse and keyboard or with touch.
- Any static host works, including GitHub Pages, Netlify, Cloudflare Pages
  or plain shared hosting.
- When testing, add `?level=N` to the URL to start at level N, or
  `?level=N&wave=5` to go straight to that level's boss. The older
  `?wave=N` still works (it counts waves and boss fights across levels).

## Two-player co-op

Choose "Play with a friend" on the title screen, start a room, and send your
friend the link or the code. The run starts when they join. A player who drops
out can come back to the same run. The number in the
bottom-left corner is the round trip between the two browsers.

The host's browser runs the game. A small Cloudflare Worker (`server/index.ts`) gives
each room a Durable Object that passes messages between the two players. The
same Worker serves a copy of the game.

To play between devices on the same Wi-Fi, with no Cloudflare account, run:

```sh
npm run dev:online
```

It prints an address to open on each device. On a
Mac, allow incoming connections if the firewall asks.

To publish the game and the rooms to your Cloudflare account, first change
`routes` in `wrangler.jsonc` to a domain on that account, or remove it to use
only the `workers.dev` address. Then run `npm run deploy`.

To deploy on every push instead, connect the repository to a Worker named
`acute-peril` in the Cloudflare dashboard, with the build command
`npm run build` and the deploy command `npx wrangler deploy`.

The rooms are only there when the Worker serves the game. If the game is hosted
somewhere else, build it with
`VITE_ROOM_SERVER=https://<your worker>` and add that site to
`ALLOWED_ORIGINS` in `wrangler.jsonc`.

## Play stats

The Worker can also keep play stats in a Cloudflare D1 database: visits, runs,
scores, play time, how many browsers have played and from where. They are on a private page
at `/stats` on the Worker's site.

To see it work on your own computer, run `npm run dev:online`, play a run, and
open `/stats` at the address it prints. The password there is `local`.

To use your own Cloudflare account:

1. In the dashboard, create a D1 database named `acute-peril-stats` and copy
   its ID.
2. In `wrangler.jsonc`, replace the `database_id` with it. The ID isn't a
   secret. Without a database, remove the first `d1_databases` instead, or the
   deploy fails.
3. In the Worker's settings, add a secret named `STATS_KEY`: a long password of
   your choice, for the stats page.
4. Deploy. The tables are created with the first report.

The stats page asks for the password again after 7 days, or after you sign out.
Changing `STATS_KEY` signs out every browser.

Without a database, or when the free daily limit is used up, the game plays the
same and nothing is counted. The `dist/` folder from a plain `npm run build`
sends no reports at all, unless it was built with `VITE_ROOM_SERVER` as above.

What it counts:

- **Players** are browsers, told apart by a random ID kept in localStorage. One
  person on a phone and a computer counts as two.
- **Visits** end when the game was last heard from. It checks in every 5
  minutes and when the page is hidden.
- **Runs** that start at a later level with `?level=N` aren't counted.
- Reports come from the players' browsers, so they can be faked.

- **Places** come from Cloudflare, which looks up each request's IP address for
  free: country, region, city and network. They are approximate.

Each visit's IP address is deleted after 90 days by a daily job in the Worker.
The place stays. The title screen's privacy note says so. IP addresses count as
personal data in some countries. To delete them all at once, run this in the
database's console in the Cloudflare dashboard: `UPDATE places SET ip = NULL`.
No names or email addresses are stored.

## Tests

```sh
npm test                                 # unit tests for the game rules
npx playwright install chromium webkit   # once, before the first test:e2e
npm run test:e2e                         # plays the built game in real browsers
npm run lint                             # Oxlint
npm run format                           # formats the code with Prettier
```

The end-to-end tests run the game in Chrome, in WebKit (Safari's engine) and at
iPhone size with touch. Add `-- --project=webkit` to run just one of them:
`chromium`, `webkit` or `iphone`. GitHub Actions runs everything on each pull
request; if an end-to-end test fails, the run has a report with screenshots.

## Docs

- [Plan](docs/PLAN.md): the four-step roadmap.
- [Architecture](docs/ARCHITECTURE.md): the main parts and how they connect, with diagrams.
- [Game design](docs/DESIGN.md): controls, enemies, scoring, and style.

## License

[MIT](LICENSE)
