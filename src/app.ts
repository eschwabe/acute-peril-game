import type { Application } from 'pixi.js';
import { ARENA, CREW, LEVELS } from './game/config';
import type { Effect } from './game/effects';
import type { EnemyKind } from './game/enemies';
import { FIELD } from './game/field';
import { clamp, rand } from './game/math';
import type { Pilot, Steering } from './game/pilot';
import { Run, type RunEvents } from './game/run';
import { addScore, formatScores, loadScores } from './game/scores';
import type { UpgradeId } from './game/upgrades';
import { fromStage } from './game/waves';
import { readSteering } from './input/controls';
import { Input } from './input/input';
import { TouchControls } from './input/touch';
import { safeArea } from './input/viewport';
import type { State, Table } from './net/coop';
import { INVITE_HEIGHT } from './net/lobby';
import { Mirror } from './net/mirror';
import { PrivacyNote } from './net/privacy';
import { Session } from './net/session';
import { Stats } from './net/stats';
import { installTestTools } from './test-tools';
import { playSound, Sfx } from './view/audio';
import { Hud } from './view/hud';
import { layoutFor } from './view/layout';
import { Menu, type Page } from './view/menu';
import { UpgradePicker } from './view/picker';
import { Stage } from './view/stage';

/** The whole program: which screen is up, and what the player's input does there. */
export class App implements Table, RunEvents {
  state: State = 'title';
  readonly run: Run;
  readonly coop: Session;
  readonly stage: Stage;
  readonly hud = new Hud();
  readonly picker = new UpgradePicker();
  private readonly privacy = new PrivacyNote();
  private readonly stats = new Stats(() => ({
    score: this.run.score.points,
    level: this.run.director.level,
  }));
  /** What a second ship flown from this browser was last told to do; only tests have one. */
  friendSteering: Steering = {
    move: { x: 0, y: 0 },
    aim: { x: ARENA.width, y: ARENA.height / 2 },
    dash: false,
    fire: false,
    bomb: false,
  };
  private readonly input: Input;
  private readonly touch: TouchControls;
  private readonly sfx = new Sfx();
  private readonly menu = new Menu();
  private time = 0;
  /** Seconds since the game was over. */
  private overTimer = 0;
  /** Counts down to the title screen's next drifting enemy. */
  private attractTimer = 0;
  /** The upgrade picked on the current upgrade screen, and the time left. */
  private picked: UpgradeId | null = null;
  private pickTimer = 0;

  /** `room` is the code from a friend's link, or empty. */
  constructor(
    readonly pixi: Application,
    room = '',
  ) {
    this.input = new Input(pixi.canvas);
    this.touch = new TouchControls(pixi.canvas);
    this.touch.onActiveChange = () => {
      // Swap the on-screen help between keyboard and touch wording.
      if (this.state === 'title') this.showTitle();
      else if (this.state === 'paused') this.pause();
      this.layout();
    };
    this.sfx.listenForGestures();
    this.stage = new Stage(pixi.renderer);
    this.run = new Run(this.stage.layers, this);
    this.coop = new Session(this, new Mirror(this.stage.layers));
    pixi.stage.addChild(
      this.stage.world,
      this.hud.view,
      this.stage.flash,
      this.menu.view,
      this.picker.view,
      this.touch.view,
    );

    this.showTitle();
    this.updateHud();
    this.layout();
    // Pixi resizes the canvas on the next animation frame after a window
    // resize, so lay out when the renderer itself resizes.
    pixi.renderer.on('resize', () => this.layout());
    window.addEventListener('orientationchange', () => setTimeout(() => this.layout(), 300));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden || this.state !== 'playing') return;
      this.askPause();
      // A hidden page stops drawing, so this can't wait for the next frame.
      this.coop.send();
    });
    if (room) this.coop.lobby.join(room);

    pixi.ticker.add((ticker) => this.tick(Math.min(ticker.deltaMS / 1000, 1 / 20)));
    // Only in dev mode or in a build with VITE_TEST_TOOLS set; the production
    // build drops this.
    if (import.meta.env.DEV || import.meta.env.VITE_TEST_TOOLS) installTestTools(this);
  }

  // -------------------------------------------------------------- screens

  /** Start a run of our own; a guest's starts with the host's word. */
  start(): void {
    this.coop.host?.newRun();
    this.show(['sound', 'start']);
    this.show(['mood', 1]);
    this.begin();
    const { level, index } = startingPoint();
    this.run.director.start(level, index);
    this.updateHud();
  }

  get statsRun(): string | null {
    return this.stats.runId;
  }

  /** Clear the arena and show it, for a new run. A guest's has the host's stats ID. */
  begin(hostRun: string | null = null): void {
    const { guest, host } = this.coop;
    const back = !!guest && this.stats.isIn(hostRun);
    // While the score is still there to report.
    if (!back) this.stats.endRun('quit');
    // The guest's list of ships is the other way round.
    this.run.reset(!!this.coop.guest);
    this.coop.mirror.clear();
    this.picker.close();
    this.offerExtras(false);
    this.coop.lobby.hide();
    this.stage.reset();
    this.hud.reset();
    this.menu.hide();
    this.hud.view.visible = true;
    this.state = 'playing';
    this.updateHud();
    // A run that starts further on, for testing, would skew the stats.
    if (guest) {
      if (hostRun && !back) this.stats.startRun('guest', hostRun);
    } else if (!startsAhead()) {
      this.stats.startRun(host ? 'host' : 'solo');
    }
  }

  pause(): void {
    this.state = 'paused';
    this.hud.hideBanner();
    const { trouble, guest } = this.coop;
    if (trouble) {
      const quit = this.touch.active ? 'QUIT to leave' : 'Q to quit';
      const alone = this.touch.active ? 'Tap to go on alone' : 'P or click to go on alone';
      this.hud.showConnection('');
      this.showMenu({
        title: 'PAUSED',
        body: `${trouble}\n\n${guest ? '' : `${alone}  ·  `}${quit}`,
      });
      return;
    }
    const upgrades = this.upgradeLines();
    this.showMenu({
      title: 'PAUSED',
      body: this.touch.active
        ? `Tap to resume\n\n${this.controlsHelp()}${upgrades}`
        : 'P or click to resume  ·  Q to quit\n\n' +
          'WASD move  ·  mouse aim  ·  hold click fire\n' +
          'Shift / E dash  ·  Space / right click bomb\n' +
          'M mute  ·  N music' +
          upgrades,
    });
  }

  resume(): void {
    // The host goes on alone if the friend isn't back.
    if (this.coop.trouble && !this.coop.guest) this.run.arena.benchFriend();
    this.state = 'playing';
    this.menu.hide();
  }

  gameOver(): void {
    const { guest } = this.coop;
    const { arena, score, director } = this.run;
    this.updateHud();
    this.state = 'over';
    this.stats.endRun('over');
    this.overTimer = 0;
    for (const p of arena.crew) p.hide();
    this.hud.hideBanner();
    if (!guest) {
      this.show(['sound', 'gameOver']);
      this.show(['mood', 0]);
    }
    const table = arena.shared ? 'coop' : 'solo';
    const stage = guest ? (guest.news?.stage ?? 0) : director.stage;
    const rank = addScore(score.points, director.level, stage, table);
    const headline =
      rank === 0
        ? `NEW HIGH SCORE!  Level ${director.level}`
        : rank > 0
          ? `You placed #${rank + 1}  ·  Level ${director.level}`
          : `Level ${director.level}`;
    const again = this.touch.active ? 'Tap to play again' : 'Click to play again  ·  Esc for title';
    const heading = table === 'coop' ? 'BEST TOGETHER' : 'HIGH SCORES';
    this.showMenu({
      title: 'GAME OVER',
      body: `Score ${score.points}\n${headline}\n\n${again}`,
      scores: `${heading}\n\n${formatScores(loadScores(table), rank)}`,
    });
  }

  /** The lobby panel is about to show, over the title screen's drifting enemies. */
  openLobby(): void {
    this.offerExtras(false);
    this.menu.hide();
    this.state = 'lobby';
  }

  /** Go back to the title screen, leaving the friend if there is one. */
  toTitle(): void {
    this.coop.leaveRoom();
    this.endRun();
    this.coop.lobby.hide();
    this.showTitle();
  }

  /** Clear away a run and the friend in it. */
  endRun(): void {
    this.stats.endRun('quit');
    this.run.end();
    this.coop.end();
    this.stage.hidePopup();
    this.picker.close();
    this.hud.hideBanner();
    this.hud.view.visible = false;
    this.hud.showConnection('');
    this.sfx.setIntensity(0);
    this.updateHud();
  }

  private showTitle(): void {
    this.state = 'title';
    this.hud.view.visible = false;
    this.hud.hideBanner();
    this.run.arena.speedScale = 1;
    this.sfx.setIntensity(0);
    this.offerExtras(true);
    const [best] = loadScores('coop');
    this.showMenu({
      title: 'ACUTE PERIL',
      body: `${this.controlsHelp()}\n\n${this.touch.active ? 'Tap' : 'Click'} to start`,
      scores:
        `HIGH SCORES\n\n${formatScores(loadScores())}` +
        (best ? `\n\nBEST TOGETHER  ${best.score}` : ''),
      logo: true,
    });
  }

  /** Show or hide what the title screen has below its menu. */
  private offerExtras(shown: boolean): void {
    this.coop.lobby.offer(shown);
    this.privacy.show(shown && this.stats.on);
  }

  private showMenu(page: Page): void {
    this.layoutMenu();
    this.menu.show(page);
  }

  /** Pause, or as a guest ask the host to. */
  private askPause(): void {
    if (this.coop.guest) this.coop.guest.ask('pause');
    else this.pause();
  }

  /** The controls line for menus: keyboard and mouse, or touch. */
  private controlsHelp(): string {
    if (this.touch.active) {
      return 'Left thumb  move\nRight thumb  aim + fire\n» button  dash  ·  ✦ button  bomb';
    }
    return (
      'WASD move  ·  mouse aim  ·  hold click fire\n' +
      'Shift / E dash through enemies  ·  Space / right click bomb\n' +
      'P pause  ·  M mute  ·  N music'
    );
  }

  /** The run's upgrades for the pause screen, two to a line. */
  private upgradeLines(): string {
    const names = this.run.arena.me.upgrades.summary();
    if (!names.length) return '';
    let text = '\n\nUPGRADES';
    names.forEach((name, i) => (text += (i % 2 ? '  ·  ' : '\n') + name));
    return text;
  }

  // -------------------------------------------------------------- effects

  /** Show or play something for this player only. */
  play(e: Effect): void {
    const { stage, sfx, hud } = this;
    switch (e[0]) {
      case 'burst':
        return stage.burst(e[1], e[2], e[3], e[4], e[5]);
      case 'push':
        return stage.push(e[1], e[2], e[3], e[4]);
      case 'shake':
        return stage.shake(e[1]);
      case 'flash':
        return stage.flashScreen(e[1]);
      case 'sound':
        return playSound(sfx, e[1], e[2]);
      case 'mood':
        return sfx.setIntensity(e[1]);
      case 'banner':
        return hud.showBanner(e[1], e[2], e[3], e[4]);
      case 'boom':
        stage.boom(e[2], e[3], e[4], e[5]);
        if (!e[5]) sfx.explode();
        return;
      case 'crash':
        stage.crash(e[1], e[2], e[3]);
        sfx.explode(true);
        return;
      case 'multiplier':
        stage.popMultiplier(e[1], e[2]);
        if (!e[2]) return;
        hud.popMultiplier();
        sfx.multiplierUp();
    }
  }

  send(e: Effect): void {
    this.coop.host?.tell(e);
  }

  show(e: Effect): void {
    this.play(e);
    this.send(e);
  }

  guestBomb(): boolean {
    this.coop.guest?.bomb();
    return !!this.coop.guest;
  }

  // ---------------------------------------------------------------- frame

  /** Move everything on by `dt` seconds. */
  tick(dt: number): void {
    this.time += dt;
    const now = performance.now();
    this.coop.read(now);
    const { input, touch, sfx } = this;
    if (input.clicked || input.anyKeyPressed) sfx.unlock();
    // Letters typed in the lobby are for its room code.
    const typing = this.state === 'lobby';
    if ((!typing && input.justPressed('KeyM')) || touch.justPressed('mute')) sfx.toggleMute();
    if ((!typing && input.justPressed('KeyN')) || touch.justPressed('music')) sfx.toggleMusic();
    this.updateScreen(dt, now);

    const { arena, flight } = this.run;
    if (this.state !== 'paused') {
      flight.updateEchoes(dt);
      FIELD.update(dt);
      this.stage.update(dt, arena.me.ship);
      this.hud.updateBanner(dt);
    }
    this.stage.draw(this.time);
    for (const p of arena.crew) p.ship.sync(this.time);
    const connection = this.coop.update(dt, now);
    if (connection) {
      this.hud.showConnection(connection.text, connection.away);
      if (connection.away) arena.crew[1].ship.gfx.alpha = 0.3;
    }
    this.syncTouch();
    input.endFrame();
    touch.endFrame();
  }

  private updateScreen(dt: number, now: number): void {
    const { input, touch } = this;
    const { guest } = this.coop;
    const pauseKey =
      input.justPressed('KeyP') || input.justPressed('Escape') || touch.justPressed('pause');
    // A click, or a tap that didn't land on a stick or button.
    const tap = input.clicked || touch.tapped;
    const go = tap || input.justPressed('Space') || input.justPressed('Enter');

    switch (this.state) {
      case 'title':
        if (go) this.start();
        else this.updateAttract(dt);
        break;
      case 'lobby':
        this.updateAttract(dt);
        break;
      case 'paused':
        if (input.justPressed('KeyQ') || touch.justPressed('quit')) {
          this.toTitle();
        } else if (pauseKey || tap) {
          if (guest) guest.ask('resume');
          else this.resume();
        }
        break;
      case 'pick':
        this.updatePick(dt);
        break;
      case 'over':
        this.updateOver(dt, go);
        break;
      case 'playing':
        if (pauseKey) this.askPause();
        else this.updatePlaying(dt, now);
        break;
    }
  }

  private updateOver(dt: number, go: boolean): void {
    const { input, touch } = this;
    const { guest, link } = this.coop;
    // Short delay so a held fire button doesn't restart instantly.
    this.overTimer += dt;
    const ready = this.overTimer > 0.8;
    if (ready && (input.justPressed('Escape') || touch.justPressed('quit'))) {
      this.toTitle();
      return;
    }
    if (ready && go) {
      if (guest) guest.ask('again');
      else this.start();
    }
    // With a friend the arena stands still, which spares a message a frame.
    if (!link) this.run.arena.updateEnemies(dt, this.time);
  }

  private updatePlaying(dt: number, now: number): void {
    this.stats.addTime(dt);
    const { guest, host } = this.coop;
    const steer = (p: Pilot) => this.steer(p);
    if (!guest) this.run.update(dt, this.time, steer, host?.friend(now));
    else if (!guest.update(dt, this.time, now, steer)) return;
    if (this.state === 'playing') {
      const { director } = this.run;
      const view = guest?.news?.meter ?? director.meter;
      this.hud.updateMeter(dt, this.time, director.level, view);
    }
    this.updateHud(dt);
  }

  /** What a pilot flown from this browser is doing this frame. */
  private steer(p: Pilot): Steering {
    if (p === this.run.arena.me) {
      const { world, rotated } = this.stage;
      return readSteering(this.input, this.touch, world, rotated, p.ship);
    }
    const s = this.friendSteering;
    this.friendSteering = { ...s, dash: false, bomb: false };
    return s;
  }

  private updateHud(dt = 0): void {
    const { arena, score, director } = this.run;
    const { guest } = this.coop;
    const label = guest ? (guest.news?.label ?? '') : director.label;
    this.hud.update(dt, score, arena.me, label);
  }

  /** On the title screen, harmless enemies drift around behind the menu. */
  private updateAttract(dt: number): void {
    const { arena } = this.run;
    this.attractTimer -= dt;
    if (this.attractTimer <= 0 && arena.enemies.length < 14) {
      this.attractTimer = 1.2;
      const kinds: EnemyKind[] = ['drifter', 'seeker', 'dodger', 'splitter', 'orbiter'];
      const p = arena.randomSpawnPoint();
      arena.spawnEnemy(kinds[Math.floor(Math.random() * kinds.length)], p.x, p.y);
    }
    if (Math.random() < dt * 0.8) {
      this.stage.push(rand(100, ARENA.width - 100), rand(100, ARENA.height - 100), 160, 500);
    }
    const middle = { x: ARENA.width / 2, y: ARENA.height / 2 };
    const ctx = { players: [middle], bullets: [], time: this.time };
    for (const e of arena.enemies) e.update(dt, ctx);
    this.menu.rock(this.time);
  }

  /** Show the touch buttons that make sense for the current screen. */
  private syncTouch(): void {
    const t = this.touch;
    if (!t.active) return;
    const { me } = this.run.arena;
    const playing = this.state === 'playing';
    // Thumbs still landing as the upgrade cards appear stay sticks, not taps.
    t.sticksEnabled = playing || (this.state === 'pick' && !this.picker.armed);
    t.setButton('pause', playing || this.state === 'paused', true);
    t.setButton('mute', true, !this.sfx.muted);
    t.setButton('music', true, this.sfx.musicOn);
    t.setButton('bomb', playing, me.bombs > 0, me.bombs);
    const charge = me.ship.dashCharge;
    t.setButton('dash', playing, charge >= 1, charge);
    t.setButton('quit', this.state === 'paused' || (this.state === 'over' && !!this.coop.link));
    t.draw(this.time);
  }

  // ------------------------------------------------------------- upgrades

  levelDone(): void {
    this.openPicker();
  }

  /** Freeze the run and offer upgrades. */
  openPicker(): void {
    const { host, guest } = this.coop;
    const { arena } = this.run;
    this.state = 'pick';
    this.hud.hideBanner();
    this.hud.view.visible = false;
    for (const p of arena.crew) p.dashBuffer = 0;
    if (!guest) this.show(['mood', 0]);
    this.picked = null;
    if (host) host.friendPick = null;
    this.pickTimer = CREW.pickTime;
    const { upgrades } = arena.me;
    this.picker.open(upgrades.offer().map((id) => ({ id, level: upgrades.level(id) + 1 })));
    this.layoutPicker();
  }

  closePicker(): void {
    this.picker.close();
    this.hud.view.visible = true;
    this.state = 'playing';
  }

  /** Read this player's pick, and with a friend wait for both until time runs out. */
  private updatePick(dt: number): void {
    const { host, guest, side } = this.coop;
    if (!this.picked) {
      this.picked = this.picker.update(dt, this.time, this.input, this.touch);
      if (this.picked) {
        this.sfx.upgrade();
        guest?.pick(this.picked);
        if (side) {
          this.picker.wait();
          this.layoutPicker();
        }
      }
    }
    if (side) {
      this.pickTimer = Math.max(0, this.pickTimer - dt);
      this.picker.countDown(Math.ceil(this.pickTimer));
    }
    if (guest) return;
    const waiting = !this.picked || (host && !host.friendPick);
    if (!waiting || (host && this.pickTimer <= 0)) this.finishPick();
  }

  /** Hand out the upgrades and carry on, into the next level if this one is done. */
  private finishPick(): void {
    const { run, coop } = this;
    const [me, friend] = run.arena.crew;
    this.closePicker();
    // Whoever ran out of time gets one at random.
    run.applyUpgrade(me, this.picked ?? me.upgrades.offer()[0]);
    if (friend?.remote) {
      run.applyUpgrade(friend, coop.host?.friendPick ?? friend.upgrades.offer()[0]);
    }
    this.show(['mood', run.arena.boss ? 2 : 1]);
    run.director.advance();
    this.updateHud();
    if (coop.trouble) this.pause();
  }

  // --------------------------------------------------------------- layout

  /** Fit everything to the window. */
  private layout(): void {
    const { width: w, height: h } = this.pixi.screen;
    const safe = safeArea();
    this.touch.layout(w, h, safe);
    const layout = layoutFor(w, h, safe, this.touch);
    const turned = layout.rotated !== this.stage.rotated;
    if (turned && this.state === 'playing' && this.touch.active) this.askPause();
    this.stage.layout(w, h, layout);
    this.hud.layout(w, h, safe, layout);
    this.layoutMenu();
    if (this.state === 'pick') this.layoutPicker();
  }

  private layoutMenu(): void {
    const { width: w, height: h } = this.pixi.screen;
    const safe = safeArea();
    if (this.state === 'title') safe.bottom += INVITE_HEIGHT;
    this.menu.layout(w, h, safe);
  }

  private layoutPicker(): void {
    const { width: w, height: h } = this.pixi.screen;
    const safe = safeArea();
    // Stacked cards reach the top corners, so keep them under the touch buttons.
    if (this.touch.active && h > w) safe.top = this.touch.topButtonsBottom;
    this.picker.layout(w, h, safe, this.touch.active);
  }
}

/** Whether the page's address asks for a later start. */
function startsAhead(): boolean {
  const { level, index } = startingPoint();
  return level > 1 || index > 1;
}

/**
 * Where a run starts. `?level=N` starts at level N (add `&wave=K` for wave K of
 * it, where K = LEVELS.waves + 1 is the boss). A bare `?wave=N` keeps its old
 * meaning, an overall wave count with a boss every fifth.
 */
function startingPoint(): { level: number; index: number } {
  const q = new URLSearchParams(location.search);
  const level = Math.floor(Number(q.get('level')));
  const wave = Math.floor(Number(q.get('wave')));
  if (level >= 1) {
    return { level, index: clamp(wave || 1, 1, LEVELS.waves + 1) };
  }
  if (wave >= 1) return fromStage(wave);
  return { level: 1, index: 1 };
}
