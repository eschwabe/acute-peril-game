# Acute Peril: architecture

How the game is put together: its parts, and the interfaces between them. For
the rules of the game itself, see [Game design](DESIGN.md).

## The whole system

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture/system-dark.svg">
  <img alt="Two players' browsers load the game from a Cloudflare Worker, play co-op through its Room, and send it play stats, which it keeps in a D1 database." src="architecture/system.svg">
</picture>

The game runs in the browser. Alone, it needs nothing but static files, so any
web host will do. A Cloudflare Worker adds two optional services: rooms for
two-player co-op, and play stats.

In co-op the host's browser runs the game, and the Worker only passes messages
along.

In the diagrams, a solid blue box is the part to look at first.

| Route on the Worker | What it does | Code |
| --- | --- | --- |
| `/` and other files | Serves the built game | `assets` in `wrangler.jsonc` |
| `/api/rooms/CODE?role=host\|guest&key=...` | Opens a WebSocket to a room | `Room` in `server/index.ts` |
| `POST /api/stats` | Saves a report; answers 204 even if that fails | `receiveReport()` in `server/stats.ts` |
| `GET /api/stats` | Returns the stats to a browser that is signed in | `sendStats()` in `server/stats.ts` |
| `POST /api/stats/login` | Signs in to the stats page, given the password | `signIn()` in `server/stats.ts` |
| `DELETE /api/stats/login` | Signs out | `signOut()` in `server/stats.ts` |
| `/stats` | The stats page, which asks for the password | `server/stats.html` |

The rooms and `POST /api/stats` only accept requests from the game's own site
and from `ALLOWED_ORIGINS`.

## The program in the browser

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture/browser-dark.svg">
  <img alt="App connects four parts: Input, Game rules, Network and View. Game rules and Network call back through the Run events and Table interfaces." src="architecture/browser.svg">
</picture>

`src/main.ts` starts PixiJS and creates one `App`, which connects everything
else. Each of the four parts is a folder, listed below. Dashed arrows are calls
back through an interface that `App` implements.

| Folder | Job | May import |
| --- | --- | --- |
| `src/game/` | The rules | Only itself and PixiJS. The linter enforces this. |
| `src/input/` | Keyboard, mouse and touch | `game` |
| `src/view/` | Drawing and sound | `game`, `input` |
| `src/net/` | Network: co-op and play stats | `game`, plus the font from `view` and `keepAwake()` from `input` |
| `src/app.ts` | Screens and the main loop | Everything |

Except for the last row, only the rule for `src/game/` is checked. The others
describe how the code is today.

`App` is always in one `State`: `title`, `lobby`, `playing`, `paused`, `pick`
(choosing an upgrade) or `over`.

### Interfaces

| Interface | Defined in | Between | What it carries |
| --- | --- | --- | --- |
| `Steering` | `game/pilot.ts` | input to game | What a player wants the ship to do this frame: move, aim, dash, fire, bomb |
| `Cues` | `game/effects.ts` | game to App | Effects to see or hear: `play()` for this player, `send()` for the guest, `show()` for both |
| `RunEvents` | `game/run.ts` | game to App | `Cues`, plus `levelDone()`, `gameOver()` and `guestBomb()` |
| `Effect` | `game/effects.ts` | game to view, and host to guest | One sound, burst, shake, banner and so on, as plain data |
| `Layers` | `game/arena.ts` | view to game | The PixiJS containers that the game's shapes are added to |
| `Readouts` | `game/director.ts` | game to view, and host to guest | Level, label and level meter |
| `Table` | `net/coop.ts` | net to App | What co-op needs: the run, the screen, and ways to start, pause or end it |
| `Layout` | `view/layout.ts` | App to view | Where the arena and HUD go on this screen |

The rules never call the view, but they do use PixiJS: each enemy, shot and ship
owns its own shape (`gfx`) and adds it to a layer.

## The rules

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture/game-dark.svg">
  <img alt="Run calls Flight, Director and Combat in order. All three change the Arena." src="architecture/game.svg">
</picture>

A `Run` is one game from start to finish. It creates the parts once and calls
them each frame, in the order the arrows say. `Arena` also moves its own things
in between.

| Part | Job | Main calls |
| --- | --- | --- |
| `Run` | Puts the parts together | `reset()`, `update()`, `applyUpgrade()`, `end()` |
| `Arena` | Holds everything in play: the crew, enemies, shots, pickups, shards, wells and the boss | `spawnEnemy()`, `addBullet()`, `dropShards()`, `addFriend()` |
| `Flight` | Ships, dashes, guns, wingmen, and the pull of gravity wells | `update()`, `breakShip()`, `bomb()` |
| `Director` | Waves, hazards, bosses, and when a level is over | `start()`, `update()`, `updateBoss()`, `advance()` |
| `Combat` | What hits what, and what that costs or earns | `handleCollisions()`, `strike()`, `crash()` |
| `Score` | Points, lives and the multiplier, shared by the crew | `add()` |
| `Pilot` | One player's ship, bombs, power-ups and upgrades | `reset()`, `addBomb()` |
| `FIELD` | Where the arena's walls are. The one global object. | `close()`, `open()`, `contains()` |

Each boss extends `Boss` in `bosses/boss.ts` and is listed in
`bosses/index.ts`. A boss doesn't know about the arena: it asks for shots,
minions and sounds through `BossActions`, and reports damage as a `BossHit`.

## One frame

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture/frame-dark.svg">
  <img alt="Each tick, App reads the friend's messages, updates the run, plays its effects, draws, and sends news to the friend." src="architecture/frame.svg">
</picture>

PixiJS calls `App.tick()` before it draws each frame, with a time step of at most
1/20 of a second. The diagram shows the `playing` state, alone or as the host. A
guest doesn't call `Run.update()`; see below. Without a friend, the calls to
`Session` do nothing.

## Co-op

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture/coop-dark.svg">
  <img alt="The host and the guest join a room, then send each other frames through it. If the guest drops out, the run pauses until they are back." src="architecture/coop.svg">
</picture>

Each side is the authority on different things, so neither player waits for the
other's browser to see their own ship move or hit something.

| | Host | Guest |
| --- | --- | --- |
| Decides | Enemies, bosses, hazards, score, lives, and the host's ship | The guest's ship, what its shots and dashes hit, and when it is hit |
| Runs | The whole `Run` | Only `Flight`, among copies of the host's arena in `Mirror` |
| Sends | `HostInfo` and a list of sprites | `GuestInfo`: hits, bombs, crashes, requests, and the upgrade picked |

The classes in `src/net/`, from the screen down to the wire:

- `Session` runs the lobby and the connection, and creates a `Host` or a `Guest`
  when the two players meet.
- `Peer` sends and receives frames, and measures the lag.
- `Playback` shows the friend's frames 100 ms late, so that there is nearly
  always a later one to move toward.
- `Link` is the WebSocket. If it drops, it tries again every 1.5 seconds and
  gives up after 90.

A `Frame` (`net/frame.ts`) is a binary message: a fixed header with the
sender's ship and timing, a JSON part (`HostInfo` or `GuestInfo`), and 13 bytes
for each sprite. Sprites name their kind by its place in `SPRITE_KINDS`
(`net/sprites.ts`), so both players need the same build.

The room is a Durable Object that holds two connections and stores nothing. It
passes frames on without reading them. Its own messages are text, `joined` and
`left`, and it gives reasons for closing as the `CLOSE` codes in
`net/protocol.ts`. The server imports that file too, so the two can't disagree.

## Play stats

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture/stats-dark.svg">
  <img alt="Three tables: runs and places both point to sessions, the visits." src="architecture/stats.svg">
</picture>

`Stats` (`net/stats.ts`) sends a `Report` when a visit or run starts, when a run
ends, when the page is hidden, and every 5 minutes. Each report repeats the
whole state of the visit and the current run, so the next one makes up for one
that is lost. The report of a run's end is sent only once. If it is lost, the
run stays as its last report left it, with no ending.
`parseReport()` in `net/report.ts` checks it on the server, which imports the
same file.

The Worker creates the tables itself the first time they are missing. Their
links are by ID only; the database doesn't enforce them. A daily job clears IP
addresses after 90 days. Without the database, the game plays the same.

## What is kept, and where

| Data | Where |
| --- | --- |
| High scores, alone and co-op | The browser's localStorage (`game/scores.ts`) |
| The random player ID for stats | The browser's localStorage (`net/stats.ts`) |
| Visits, runs and places | The D1 database |
| The stats password | The Worker's `STATS_KEY` secret |
| Who is signed in to `/stats` | A random token in a cookie that scripts can't read, for 7 days, and its hash in the D1 table `logins`, which the diagram above leaves out (`server/stats.ts`) |
| Co-op runs | Nowhere. They last as long as the host's page. |

## Changing the diagrams

The diagrams are [D2](https://d2lang.com) files in [architecture/](architecture/).
They share the classes in `style.d2` and the colors in `light.d2` and
`dark.d2`, which come from D2's Mixed Berry Blue theme. GitHub doesn't draw D2, so
each one is also committed as a light and a dark SVG. After a change, draw them
all again and commit the SVGs too. This needs
[uv](https://docs.astral.sh/uv/), which downloads the right D2 version:

```sh
npm run diagrams
```
