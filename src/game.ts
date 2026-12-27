import { Application, BlurFilter, Container, Graphics, Rectangle, Text, TextStyle } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters';
import { Sfx } from './audio';
import { bossName, bossSpec, createBoss, type Beam, type Boss, type BossHit, type BossSound } from './bosses';
import { ARENA, BOMB, BULLET, COLORS, CREW, DASH, ENEMY, FX, LEVELS, PLAYER, POWERUP, SHARD, UPGRADE, WALLS, WAVES, WELL } from './config';
import { readSteering, screenToArena, type Steering } from './controls';
import { Enemy, type EnemyKind } from './enemies';
import { Bullet, Echo, EnemyShot, Wingman, type Player } from './entities';
import { FIELD } from './field';
import { WarpGrid } from './grid';
import { GravityWell, wellSpot } from './hazards';
import { Input } from './input';
import { chase, circlesHit, clamp, dist2, pathHit, rand, type Vec } from './math';
import { LevelMeter, type MeterView } from './meter';
import { Particles } from './particles';
import { UpgradePicker } from './picker';
import { Pilot } from './pilot';
import { addScore, formatScores, loadScores } from './scores';
import { Multiplier, Shard } from './shards';
import { TouchControls } from './touch';
import { type UpgradeId } from './upgrades';
import { safeArea, type Insets } from './viewport';
import { POWER_COLORS, POWER_LABELS, PowerUp, type PowerKind } from './powerups';
import {
  AUTHORED_LEVELS,
  fromStage,
  levelSpec,
  planWave,
  stageOf,
  type SpawnGroup,
  type WavePlan,
} from './waves';

type State = 'title' | 'playing' | 'paused' | 'pick' | 'over';

const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Width of the multiplier's progress bar, before HUD scaling. */
const MULT_BAR = 40;

export class Game {
  private readonly input: Input;
  private readonly touch: TouchControls;
  private readonly world = new Container();
  private readonly grid = new WarpGrid();
  private readonly particles: Particles;
  private readonly sfx = new Sfx();
  private readonly enemyLayer = new Container();
  private readonly bulletLayer = new Container();
  private readonly pickupLayer = new Container();
  private readonly hud = new Container();
  private readonly scoreText: Text;
  private readonly multText: Text;
  /** Progress to the next multiplier step: a dim track and a bright fill. */
  private readonly multBar = new Container();
  private readonly multFill = new Graphics();
  /** Shows a multiplier change right by the ship, where the player is looking. */
  private readonly multPopup: Text;
  private readonly powerText: Text;
  private readonly waveText: Text;
  private readonly livesText: Text;
  private readonly meter = new LevelMeter();
  private readonly banner: Text;
  private readonly subBanner: Text;
  private readonly flash = new Graphics();
  private readonly overlay = new Container();
  private readonly overlayDim = new Graphics();
  /** Overlay text and logo, scaled as one block to fit small screens. */
  private readonly overlayContent = new Container();
  private readonly overlayTitle: Text;
  private readonly overlayBody: Text;
  private readonly overlayGlow: Text;
  private readonly overlayScores: Text;
  private readonly logoShip = new Graphics();

  private readonly picker = new UpgradePicker();

  /** Everyone flying in this run. This browser's player comes first. */
  private readonly crew = [new Pilot()];
  /** What the second ship, if there is one, was last told to do. */
  private friendSteering: Steering = {
    move: { x: 0, y: 0 },
    aim: { x: ARENA.width, y: ARENA.height / 2 },
    dash: false,
    fire: false,
    bomb: false,
  };
  private bullets: Bullet[] = [];
  private shots: EnemyShot[] = [];
  private enemies: Enemy[] = [];
  private pickups: PowerUp[] = [];
  private shards: Shard[] = [];
  private echoes: Echo[] = [];
  private wells: GravityWell[] = [];
  /** Counts down to the wave's next gravity well. */
  private wellTimer = 0;
  /** Counts down to the walls' next move, in or out. */
  private wallTimer = 0;
  private wallsIn = false;
  /** Hazards already named in a banner this run. */
  private readonly introduced = new Set<string>();
  private boss: Boss | null = null;
  private bossTarget: Player | null = null;

  private state: State = 'title';
  private score = 0;
  private readonly multiplier = new Multiplier();
  private multPop = 0;
  private multPopupTimer = 0;
  private lives = PLAYER.lives;
  private time = 0;
  private overTimer = 0;
  private trauma = 0;
  private worldX = 0;
  private worldY = 0;
  private bannerTimer = 0;
  private bannerMajor = false;
  private flashAlpha = 0;
  /** In portrait the arena is turned 90 degrees so it fills the screen. */
  private rotated = false;
  /** HUD text scale and the room the level label has between score and lives. */
  private hudScale = 1;
  private labelRoom = Infinity;
  private hudNarrow = false;
  private overlayLogo = false;

  // Levels and waves.
  private level = 1;
  private wave: WavePlan | null = null;
  private waveDone = false;
  private waveKills = 0;
  private waveTime = 0;
  private groupIndex = 0;
  private groupTimer = 0;
  private breakTimer = 0;
  private nextIndex = 1;
  /** Counts down from LEVELS.clearTime once a level's boss is beaten. */
  private clearTimer = 0;
  private clearShown = false;
  private speedScale = 1;
  private attractTimer = 0;

  constructor(private readonly app: Application) {
    this.input = new Input(app.canvas);
    this.touch = new TouchControls(app.canvas);
    this.touch.onActiveChange = () => {
      // Swap the on-screen help between keyboard and touch wording.
      if (this.state === 'title') this.showTitle();
      else if (this.state === 'paused') this.pause();
      this.layout();
    };
    this.sfx.listenForGestures();

    this.particles = new Particles(app.renderer);
    // Bloom makes every bright line glow, which gives the neon look. The grid
    // stays outside the bloom so it reads as a dim backdrop.
    const glowLayer = new Container();
    glowLayer.addChild(
      this.particles.container,
      this.pickupLayer,
      this.enemyLayer,
      this.bulletLayer,
      this.me.ship.gfx,
    );
    // Particles don't count toward a container's bounds, so without this the
    // filter would cut sparks off just past the outermost ship or bullet.
    glowLayer.boundsArea = new Rectangle(-60, -60, ARENA.width + 120, ARENA.height + 120);
    glowLayer.filters = [
      new AdvancedBloomFilter({
        threshold: 0.2,
        bloomScale: 1.8,
        brightness: 1.1,
        blur: 8,
        quality: 6,
      }),
    ];
    for (const f of glowLayer.filters) {
      f.resolution = 'inherit';
      f.antialias = 'inherit';
    }
    this.multPopup = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 30, fontWeight: 'bold', fill: COLORS.text },
    });
    this.multPopup.anchor.set(0.5);
    this.multPopup.visible = false;
    this.world.addChild(this.grid.gfx, glowLayer, this.multPopup);

    const hudStyle = new TextStyle({ fontFamily: FONT, fontSize: 22, fill: COLORS.text });
    this.scoreText = new Text({ text: '', style: hudStyle });
    this.multText = new Text({ text: '', style: { ...hudStyle, fontWeight: 'bold' } });
    this.multText.anchor.set(0, 0.5);
    this.multBar.addChild(
      new Graphics().rect(0, 0, MULT_BAR, 3).fill({ color: COLORS.shard, alpha: 0.25 }),
      this.multFill.rect(0, 0, MULT_BAR, 3).fill(COLORS.shard),
    );
    this.powerText = new Text({ text: '', style: { ...hudStyle, fontSize: 16 } });
    this.waveText = new Text({ text: '', style: hudStyle });
    this.waveText.anchor.set(0.5, 0);
    this.livesText = new Text({ text: '', style: hudStyle });
    this.livesText.anchor.set(1, 0);
    this.banner = new Text({
      text: '',
      style: {
        fontFamily: FONT,
        fontSize: 48,
        fontWeight: 'bold',
        fill: COLORS.text,
        letterSpacing: 6,
      },
    });
    this.banner.anchor.set(0.5);
    this.banner.visible = false;
    this.subBanner = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 20, fill: COLORS.text, letterSpacing: 4 },
    });
    this.subBanner.anchor.set(0.5);
    this.subBanner.visible = false;
    this.hud.addChild(
      this.scoreText,
      this.multText,
      this.multBar,
      this.powerText,
      this.waveText,
      this.livesText,
      this.meter.gfx,
      this.banner,
      this.subBanner,
    );

    this.overlayTitle = new Text({
      text: '',
      style: {
        fontFamily: FONT,
        fontSize: 72,
        fontWeight: 'bold',
        fill: COLORS.player,
        letterSpacing: 8,
        align: 'center',
      },
    });
    this.overlayTitle.anchor.set(0.5);
    this.overlayBody = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 22, fill: COLORS.text, align: 'center', lineHeight: 34 },
    });
    this.overlayBody.anchor.set(0.5, 0);
    // A blurred copy behind the title gives it a neon glow.
    this.overlayGlow = new Text({ text: '', style: this.overlayTitle.style.clone() });
    this.overlayGlow.anchor.set(0.5);
    this.overlayGlow.filters = [new BlurFilter({ strength: 14, quality: 4 })];
    this.overlayScores = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 18, fill: 0x9fb0ff, align: 'center', lineHeight: 26 },
    });
    this.overlayScores.anchor.set(0.5, 0);
    const r = PLAYER.radius * 2.4;
    this.logoShip
      .poly([r * 1.4, 0, -r, r * 0.8, -r * 0.55, 0, -r, -r * 0.8], true)
      .fill({ color: COLORS.player, alpha: 0.15 })
      .stroke({ width: 4, color: COLORS.player, join: 'round' });
    const logoBloom = new AdvancedBloomFilter({
      threshold: 0.1,
      bloomScale: 2,
      blur: 6,
      quality: 4,
    });
    logoBloom.padding = 40;
    this.logoShip.filters = [logoBloom];
    this.overlayContent.addChild(
      this.overlayGlow,
      this.overlayTitle,
      this.logoShip,
      this.overlayBody,
      this.overlayScores,
    );
    this.overlay.addChild(this.overlayDim, this.overlayContent);

    app.stage.addChild(this.world, this.hud, this.flash, this.overlay, this.picker.view, this.touch.view);

    this.showTitle();
    this.updateHud();
    this.layout();
    // Pixi resizes the canvas on the next animation frame after a window
    // resize, so lay out when the renderer itself resizes.
    app.renderer.on('resize', () => this.layout());
    window.addEventListener('orientationchange', () => setTimeout(() => this.layout(), 300));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    app.ticker.add((ticker) => this.tick(Math.min(ticker.deltaMS / 1000, 1 / 20)));
    // Helpers on `window.__peril` for testing levels quickly, in dev mode or in
    // a build with VITE_TEST_TOOLS set; the production build drops this block.
    if (import.meta.env.DEV || import.meta.env.VITE_TEST_TOOLS) {
      (window as unknown as Record<string, unknown>).__peril = {
        killAll: () => this.clearEnemies(),
        spawn: (kind: EnemyKind, x: number, y: number) => !!this.spawnEnemy(kind, x, y, 0),
        givePower: (kind: PowerKind) => this.collect(this.me, kind),
        /** Open the upgrade screen now, starting a run if there isn't one. */
        pick: () => {
          if (this.state === 'title' || this.state === 'over') this.start();
          if (this.state === 'paused') this.resume();
          if (this.state === 'playing') this.openPicker();
        },
        /** Skip to this level's boss, starting a run if there isn't one. */
        skipToBoss: () => {
          if (this.state === 'title' || this.state === 'over') this.start();
          if (this.state === 'paused') this.resume();
          if (this.state !== 'playing' || this.boss || this.cleared) return;
          this.clearEnemies();
          this.breakTimer = 0;
          this.nextIndex = LEVELS.waves + 1;
          this.startWave();
        },
        /**
         * Start a fresh run at a level and wave (its boss by default), with as
         * many random upgrades as a player would have by then.
         */
        goTo: (level: number, wave = LEVELS.waves + 1) => {
          this.picker.close();
          this.start();
          for (let i = 1; i < level; i++) this.applyUpgrade(this.me, this.me.upgrades.offer()[0]);
          this.level = level;
          this.breakTimer = 0;
          this.nextIndex = wave;
          this.startWave();
        },
        upgrade: (id: UpgradeId) => this.applyUpgrade(this.me, id),
        hurtBoss: (damage: number) => {
          if (!this.boss) return false;
          for (const hit of this.boss.bomb(damage)) this.onBossHit(hit);
          return true;
        },
        /** Start a run with a second ship, which `steer` flies. */
        startWithFriend: () => {
          this.addFriend();
          this.start();
        },
        steer: (s: Partial<Steering>) => {
          this.friendSteering = { ...this.friendSteering, ...s };
        },
        upgradeFriend: (id: UpgradeId) => this.applyUpgrade(this.crew[1], id),
        /** Run the game by hand, `frames` ticks at a time, with its clock stopped. */
        step: (frames: number, dt = 1 / 60) => {
          this.app.ticker.stop();
          for (let i = 0; i < frames; i++) this.tick(dt);
        },
        render: () => this.app.render(),
        toScreen: (x: number, y: number) => {
          const p = this.world.toGlobal({ x, y });
          return { x: p.x, y: p.y };
        },
        info: () => ({
          state: this.state,
          level: this.level,
          wave: this.wave?.index ?? 0,
          boss: this.boss
            ? {
                hp: this.boss.hp,
                maxHp: this.boss.maxHp,
                name: this.boss.name,
                exposed: this.boss.exposed,
                beams: this.boss.beams,
                hazards: this.boss.hazards(),
              }
            : null,
          field: { left: FIELD.left, top: FIELD.top, right: FIELD.right, bottom: FIELD.bottom },
          shots: this.shots.map((s) => ({ x: s.x, y: s.y, vx: s.vx, vy: s.vy })),
          meter: this.meter.shown,
          clearing: this.clearTimer > 0,
          enemies: this.enemies.length,
          score: this.score,
          multiplier: this.multiplier.value,
          multiplierProgress: this.multiplier.progress,
          shards: this.shards.map((s) => ({ x: s.x, y: s.y })),
          player: { x: this.me.ship.x, y: this.me.ship.y },
          crew: this.crew.map(({ ship, bombs, powers, upgrades, wingmen }) => ({
            x: ship.x,
            y: ship.y,
            shield: ship.shield,
            bombs,
            powers: { ...powers },
            upgrades: upgrades.summary(),
            wingmen: wingmen.length,
          })),
          dashCharge: this.me.ship.dashCharge,
          lives: this.lives,
          bombs: this.me.bombs,
          shield: this.me.ship.shield,
          upgrades: this.me.upgrades.summary(),
          bullets: this.bullets.length,
          wingmen: this.me.wingmen.length,
          wells: this.wells.map((w) => ({ x: w.x, y: w.y, active: w.active })),
        }),
      };
    }
  }

  /** Scale the arena to fit the window, leaving room for the HUD. */
  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const safe: Insets = safeArea();
    const touch = this.touch.active;
    this.touch.layout(w, h, safe);

    // HUD text shrinks on small screens (down to 60%) but never grows.
    const hs = clamp(Math.min(w / 760, h / 700), 0.6, 1);
    const pad = (touch ? 8 : 16) * Math.max(hs, 0.75);
    const availW = w - safe.left - safe.right - pad * 2;
    const fitFlat = Math.min(availW / ARENA.width, (h - 56 * hs - pad) / ARENA.height);
    const fitTurned = Math.min(availW / ARENA.height, (h - 80 * hs - pad) / ARENA.width);
    // Turn the arena on its side when that makes it noticeably bigger.
    const rotated = fitTurned > fitFlat * 1.1;
    if (rotated !== this.rotated && this.state === 'playing' && touch) this.pause();
    this.rotated = rotated;
    // Narrow screens put the multiplier and power-ups under the score.
    const narrow = rotated || w < 700;

    // In portrait with touch, the HUD sits under the touch buttons.
    const hudTop = touch && narrow ? this.touch.topButtonsBottom + 8 : safe.top + 16 * hs;
    // The level meter sits under the label; its boss icon needs ~12px below it.
    const meterOff = (narrow ? 56 : 26) * hs;
    const top = hudTop + Math.max((narrow ? 66 : 40) * hs, meterOff + 14);
    const bottom = h - safe.bottom - pad;
    const viewW = rotated ? ARENA.height : ARENA.width;
    const viewH = rotated ? ARENA.width : ARENA.height;
    const scale = Math.min(availW / viewW, (bottom - top) / viewH);
    const left = safe.left + pad + (availW - viewW * scale) / 2;
    // With touch in portrait, keep the arena up top and leave the bottom for thumbs.
    const y = touch && rotated ? top : top + (bottom - top - viewH * scale) / 2;
    this.world.scale.set(scale);
    this.world.rotation = rotated ? Math.PI / 2 : 0;
    // Rotating by 90 degrees swings the arena's origin to its top-right corner.
    this.worldX = rotated ? left + viewW * scale : left;
    this.worldY = y;
    this.world.position.set(this.worldX, this.worldY);
    // The HUD lines up with the arena, or with the screen edges when narrow,
    // and keeps clear of the touch buttons in the top-right corner.
    const hudLeft = narrow ? safe.left + pad : left;
    let hudRight = narrow ? w - safe.right - pad : left + viewW * scale;
    if (touch && !narrow) hudRight = Math.min(hudRight, this.touch.topButtonsLeft - 12);

    for (const t of [this.scoreText, this.powerText, this.waveText, this.livesText]) {
      t.scale.set(hs);
    }
    this.scoreText.position.set(hudLeft, hudTop);
    const hudMid = narrow ? (hudLeft + hudRight) / 2 : w / 2;
    this.waveText.position.set(hudMid, hudTop - 4 * hs);
    // The level meter sits under the level label (it doubles as the boss bar).
    this.meter.gfx.position.set(hudMid, hudTop + meterOff);
    // Leave room for the boss icon at either end, and keep clear of the score and lives.
    this.meter.width = narrow
      ? Math.min(420, hudRight - hudLeft - 70)
      : Math.min(420, w * 0.35, hudRight - hudLeft - 2 * 190 * hs - 30);
    this.livesText.position.set(hudRight, hudTop);
    this.hudScale = hs;
    this.hudNarrow = narrow;
    this.layoutScoreRow();
    // On narrow screens the label shares a line with the score and lives.
    this.labelRoom = narrow ? hudRight - hudLeft - 2 * 185 * hs : Infinity;
    this.banner.position.set(w / 2, y + (viewH * scale) / 2 - Math.min(120, viewH * scale * 0.2));
    this.fitBanner();
    this.overlayDim.clear().rect(0, 0, w, h).fill({ color: COLORS.background, alpha: 0.6 });
    this.layoutOverlay();
    if (this.state === 'pick') this.layoutPicker();
    this.flash.clear().rect(0, 0, w, h).fill(0xffffff);
    this.flash.alpha = this.flashAlpha;
  }

  /** Place the multiplier and power-ups, which shift as the score gets longer. */
  private layoutScoreRow(): void {
    const hs = this.hudScale;
    const { x, y } = this.scoreText;
    this.multBar.scale.set(hs);
    if (this.hudNarrow) {
      this.multText.position.set(x, y + 42 * hs);
      this.multBar.position.set(x + 50 * hs, y + 41 * hs);
      this.powerText.position.set(x + 106 * hs, y + 32 * hs);
    } else {
      const mx = x + this.scoreText.width + 14 * hs;
      this.multText.position.set(mx, y + 13 * hs);
      this.multBar.position.set(mx, y + 29 * hs);
      const px = mx + 56 * hs;
      // If the power-ups would run into the level label, tuck them into the
      // arena's top-left corner instead.
      const fits = px + this.powerText.width + 12 * hs < this.waveText.x - this.waveText.width / 2;
      if (fits) this.powerText.position.set(px, y + 5 * hs);
      else this.powerText.position.set(this.worldX + 8, this.worldY + 6);
    }
  }

  /** Place the menu text block, shrinking it to fit small screens. */
  private layoutOverlay(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const safe = safeArea();
    // Lay out in unscaled coordinates around x = 0, title at y = 0.
    this.overlayTitle.position.set(0, 0);
    this.overlayGlow.position.set(0, 0);
    this.logoShip.position.set(0, -90);
    this.overlayBody.position.set(0, 60);
    this.overlayScores.position.set(0, 60 + Math.max(170, this.overlayBody.height + 20));
    const c = this.overlayContent;
    c.scale.set(1);
    const b = c.getLocalBounds();
    // The logo rocks back and forth, so allow for its full swing.
    const top = this.overlayLogo ? Math.min(b.minY, -150) : b.minY;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - top;
    const margin = 12;
    const availW = w - safe.left - safe.right - margin * 2;
    const availH = h - safe.top - safe.bottom - margin * 2;
    const k = Math.min(1, availW / bw, availH / bh);
    c.scale.set(k);
    const cx = safe.left + margin + availW / 2;
    // Keep the original spot (title 30% down) when it fits; otherwise centre.
    let titleY = h * 0.3;
    if (k < 1 || titleY + top < safe.top || titleY + b.maxY > h - safe.bottom) {
      titleY = safe.top + margin + (availH - bh * k) / 2 - top * k;
    }
    c.position.set(cx, titleY);
  }

  /** Shrink the banner so long messages fit narrow screens. */
  private fitBanner(): void {
    const w = this.app.screen.width;
    this.banner.scale.set(1);
    this.banner.scale.set(Math.min(1, (w * 0.92) / Math.max(1, this.banner.width)));
    this.subBanner.scale.set(1);
    this.subBanner.scale.set(Math.min(1, (w * 0.92) / Math.max(1, this.subBanner.width)));
    this.subBanner.position.set(this.banner.x, this.banner.y + 44 * this.banner.scale.y);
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

  private showOverlay(title: string, body: string, scores = '', logo = false): void {
    this.overlayTitle.text = title;
    this.overlayGlow.text = title;
    this.overlayBody.text = body;
    this.overlayScores.text = scores;
    this.overlayScores.visible = scores !== '';
    this.logoShip.visible = logo;
    this.overlayLogo = logo;
    // Menus are see-through on the title screen so the attract mode shows.
    this.overlayDim.alpha = this.state === 'title' ? 0.4 : 1;
    this.overlay.visible = true;
    this.layoutOverlay();
  }

  private showTitle(): void {
    this.state = 'title';
    this.hud.visible = false;
    this.hideBanner();
    this.speedScale = 1;
    this.sfx.setIntensity(0);
    this.showOverlay(
      'ACUTE PERIL',
      `${this.controlsHelp()}\n\n${this.touch.active ? 'Tap' : 'Click'} to start`,
      `HIGH SCORES\n\n${formatScores(loadScores())}`,
      true,
    );
  }

  /** On the title screen, harmless enemies drift around behind the menu. */
  private updateAttract(dt: number): void {
    this.attractTimer -= dt;
    if (this.attractTimer <= 0 && this.enemies.length < 14) {
      this.attractTimer = 1.2;
      const kinds: EnemyKind[] = ['drifter', 'seeker', 'dodger', 'splitter', 'orbiter'];
      const p = this.randomSpawnPoint();
      this.spawnEnemy(kinds[Math.floor(Math.random() * kinds.length)], p.x, p.y);
    }
    if (Math.random() < dt * 0.8) {
      this.grid.impulse(rand(100, ARENA.width - 100), rand(100, ARENA.height - 100), 160, 500);
    }
    const ctx = {
      players: [{ x: ARENA.width / 2, y: ARENA.height / 2 }],
      bullets: [],
      time: this.time,
    };
    for (const e of this.enemies) e.update(dt, ctx);
    this.logoShip.rotation = -Math.PI / 2 + Math.sin(this.time * 1.5) * 0.15;
  }

  /**
   * Show a centered message. Major banners (levels, bosses) aren't replaced by
   * minor ones such as power-up names while they're up.
   */
  private showBanner(text: string, color: number = COLORS.text, sub = '', major = false): void {
    if (!major && this.bannerMajor && this.bannerTimer > 0) return;
    this.banner.text = text;
    this.banner.style.fill = color;
    this.banner.visible = true;
    this.subBanner.text = sub;
    this.subBanner.visible = sub !== '';
    this.bannerMajor = major;
    this.bannerTimer = major ? 2.6 : 2;
    this.fitBanner();
  }

  private hideBanner(): void {
    this.bannerTimer = 0;
    this.banner.visible = false;
    this.subBanner.visible = false;
  }

  private updateHud(): void {
    this.scoreText.text = `SCORE ${this.score.toString().padStart(7, '0')}`;
    const mult = this.multiplier;
    this.multText.text = `×${mult.value}`;
    this.multText.tint = mult.value > 1 ? COLORS.shard : 0x8090a0;
    this.multText.scale.set(this.hudScale * (1 + 0.5 * this.multPop));
    this.multFill.scale.x = mult.progress;
    const lives = this.lives > 5 ? `▲×${this.lives}` : '▲'.repeat(Math.max(0, this.lives));
    const me = this.me;
    const bombs = me.bombs > 3 ? `✦×${me.bombs}` : '✦'.repeat(me.bombs);
    this.livesText.text = bombs ? `${bombs}   ${lives}` : lives;
    this.waveText.text = this.levelLabel();
    const labelW = this.waveText.width / this.waveText.scale.x;
    this.waveText.scale.set(Math.min(this.hudScale, this.labelRoom / Math.max(1, labelW)));
    const parts: string[] = [];
    if (me.powers.spread > 0) parts.push(`SPREAD ${Math.ceil(me.powers.spread)}`);
    if (me.powers.rapid > 0) parts.push(`RAPID ${Math.ceil(me.powers.rapid)}`);
    if (me.ship.shield) parts.push('SHIELD');
    this.powerText.text = parts.join('  ');
    this.layoutScoreRow();
  }

  /** True from the end of a level's boss fight until the next level starts. */
  private get cleared(): boolean {
    return this.waveDone && !!this.wave?.boss;
  }

  private levelLabel(): string {
    const wave = this.wave;
    if (!wave) return '';
    if (this.cleared) return `LEVEL ${this.level} CLEAR`;
    if (wave.boss) return `LEVEL ${this.level} · ${this.boss?.name ?? 'BOSS'}`;
    return `LEVEL ${this.level} · WAVE ${wave.index}/${LEVELS.waves}`;
  }

  private meterView(): MeterView {
    const wave = this.wave;
    if (this.cleared) return { phase: 'clear' };
    if (wave?.boss) {
      const b = this.boss;
      return b
        ? { phase: 'boss', health: b.hp / b.maxHp, exposed: b.exposed }
        : { phase: 'boss', health: 1, exposed: false };
    }
    // Finished waves are full segments; the current one fills with its kills.
    let done = 0;
    if (wave) {
      const current = this.waveDone ? 1 : Math.min(1, this.waveKills / Math.max(1, wave.total));
      done = wave.index - 1 + current;
    }
    return { phase: 'waves', waves: LEVELS.waves, progress: done / LEVELS.waves };
  }

  private clearEntities(): void {
    for (const e of this.enemies) e.gfx.destroy();
    for (const b of this.bullets) b.gfx.destroy();
    for (const s of this.shots) s.gfx.destroy();
    for (const p of this.pickups) p.gfx.destroy();
    for (const s of this.shards) s.gfx.destroy();
    for (const e of this.echoes) e.gfx.destroy();
    for (const p of this.crew) {
      for (const w of p.wingmen) w.gfx.destroy();
      p.wingmen = [];
    }
    for (const w of this.wells) w.gfx.destroy({ children: true });
    this.boss?.gfx.destroy({ children: true });
    this.enemies = [];
    this.bullets = [];
    this.shots = [];
    this.pickups = [];
    this.shards = [];
    this.echoes = [];
    this.wells = [];
    this.multPopupTimer = 0;
    this.multPopup.visible = false;
    this.boss = null;
    this.bossTarget = null;
    FIELD.reset();
    this.wallsIn = false;
  }

  private start(): void {
    this.clearEntities();
    this.crew.forEach((p, i) => {
      p.reset();
      // Side by side in the middle.
      p.ship.x += (i - (this.crew.length - 1) / 2) * CREW.startGap;
      this.syncUpgrades(p);
    });
    this.introduced.clear();
    this.score = 0;
    this.multiplier.reset();
    this.multPop = 0;
    this.lives = PLAYER.lives;
    this.wave = null;
    this.waveDone = false;
    this.clearTimer = 0;
    this.breakTimer = 1;
    this.meter.reset();
    const start = startingPoint();
    this.level = start.level;
    this.nextIndex = start.index;
    this.speedScale = levelSpec(this.level).speed;
    this.particles.clear();
    this.trauma = 0;
    this.sfx.start();
    this.sfx.setIntensity(1);
    this.overlay.visible = false;
    this.hud.visible = true;
    this.state = 'playing';
    this.updateHud();
  }

  private pause(): void {
    this.state = 'paused';
    this.hideBanner();
    const upgrades = this.upgradeLines();
    this.showOverlay(
      'PAUSED',
      this.touch.active
        ? `Tap to resume\n\n${this.controlsHelp()}${upgrades}`
        : 'P or click to resume  ·  Q to quit\n\n' +
            'WASD move  ·  mouse aim  ·  hold click fire\n' +
            'Shift / E dash  ·  Space / right click bomb\n' +
            'M mute  ·  N music' +
            upgrades,
    );
  }

  /** The run's upgrades for the pause screen, two to a line. */
  private upgradeLines(): string {
    const names = this.me.upgrades.summary();
    if (!names.length) return '';
    let text = '\n\nUPGRADES';
    names.forEach((name, i) => (text += (i % 2 ? '  ·  ' : '\n') + name));
    return text;
  }

  private resume(): void {
    this.state = 'playing';
    this.overlay.visible = false;
  }

  private gameOver(): void {
    this.state = 'over';
    this.overTimer = 0;
    for (const p of this.crew) p.hide();
    this.hideBanner();
    this.sfx.gameOver();
    this.sfx.setIntensity(0);
    const stage = this.wave ? stageOf(this.level, this.wave.index) : 0;
    const rank = addScore(this.score, this.level, stage);
    const headline =
      rank === 0
        ? `NEW HIGH SCORE!  Level ${this.level}`
        : rank > 0
          ? `You placed #${rank + 1}  ·  Level ${this.level}`
          : `Level ${this.level}`;
    this.showOverlay(
      'GAME OVER',
      `Score ${this.score}\n${headline}\n\n` +
        (this.touch.active ? 'Tap to play again' : 'Click to play again  ·  Esc for title'),
      `HIGH SCORES\n\n${formatScores(loadScores(), rank)}`,
    );
  }

  private tick(dt: number): void {
    this.time += dt;
    const input = this.input;
    const touch = this.touch;
    const pauseKey =
      input.justPressed('KeyP') || input.justPressed('Escape') || touch.justPressed('pause');
    // A click, or a tap that didn't land on a stick or button.
    const tap = input.clicked || touch.tapped;
    if (input.clicked || input.anyKeyPressed) this.sfx.unlock();
    if (input.justPressed('KeyM') || touch.justPressed('mute')) this.sfx.toggleMute();
    if (input.justPressed('KeyN') || touch.justPressed('music')) this.sfx.toggleMusic();

    switch (this.state) {
      case 'title':
        if (tap || input.justPressed('Space') || input.justPressed('Enter')) {
          this.start();
          break;
        }
        this.updateAttract(dt);
        break;
      case 'paused':
        if (input.justPressed('KeyQ') || touch.justPressed('quit')) {
          this.clearEntities();
          for (const p of this.crew) p.hide();
          this.wave = null;
          this.updateHud();
          this.showTitle();
        } else if (pauseKey || tap) {
          this.resume();
        }
        break;
      case 'pick': {
        const id = this.picker.update(dt, this.time, input, touch);
        if (id) this.choose(id);
        break;
      }
      case 'over':
        // Short delay so a held fire button doesn't restart instantly.
        this.overTimer += dt;
        if (this.overTimer > 0.8 && input.justPressed('Escape')) {
          this.clearEntities();
          this.wave = null;
          this.updateHud();
          this.showTitle();
          break;
        }
        if (
          this.overTimer > 0.8 &&
          (tap || input.justPressed('Space') || input.justPressed('Enter'))
        ) {
          this.start();
        }
        this.updateEnemies(dt);
        break;
      case 'playing':
        if (pauseKey) {
          this.pause();
          break;
        }
        this.updatePlaying(dt);
        break;
    }

    if (this.state !== 'paused') {
      this.particles.update(dt);
      this.echoes = this.echoes.filter((e) => {
        if (e.update(dt)) return true;
        e.gfx.destroy();
        return false;
      });
      this.grid.update(dt);
      FIELD.update(dt);
      this.trauma = Math.max(0, this.trauma - FX.shakeDecay * dt);
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.5);
      this.updateMultPopup(dt);
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        this.banner.alpha = Math.min(1, this.bannerTimer * 2);
        this.banner.visible = this.bannerTimer > 0;
        this.subBanner.alpha = this.banner.alpha;
        this.subBanner.visible = this.banner.visible && this.subBanner.text !== '';
      }
    }
    this.flash.alpha = this.flashAlpha;
    this.grid.draw(this.time);
    this.applyShake();
    for (const p of this.crew) p.ship.sync(this.time);
    this.syncTouch();
    input.endFrame();
    touch.endFrame();
  }

  private updatePlaying(dt: number): void {
    const orders = this.crew.map((p) => ({ p, steering: this.steer(p) }));
    for (const { p, steering } of orders) this.tryDash(p, steering, dt);
    this.updateWells(dt);
    for (const { p, steering } of orders) this.fly(p, steering, dt);

    this.bullets = this.bullets.filter((b) => {
      const alive = b.update(dt);
      if (b.hitWall) {
        this.particles.burst(b.x, b.y, COLORS.bullet, 6, {
          speed: 250,
          life: 0.3,
          // Sparks fly back into the arena; a bounced shot already points there.
          angle: alive ? Math.atan2(b.vy, b.vx) : Math.atan2(-b.vy, -b.vx),
          spread: 2.2,
        });
      }
      if (alive) return true;
      b.gfx.destroy();
      return false;
    });
    this.shots = this.shots.filter((s) => {
      if (s.update(dt)) return true;
      s.gfx.destroy();
      return false;
    });
    this.pickups = this.pickups.filter((p) => {
      if (p.update(dt, this.time)) return true;
      p.gfx.destroy();
      return false;
    });

    this.shards = this.shards.filter((s) => {
      const { ship, upgrades } = this.catcher(s);
      if (s.update(dt, this.time, ship, upgrades.magnetRadius)) return true;
      s.gfx.destroy();
      return false;
    });
    this.multPop = Math.max(0, this.multPop - dt * 4);

    this.updateWaves(dt);
    this.updateHazards(dt);
    this.updateEnemies(dt);
    if (this.boss) this.bossTarget = chase(this.boss, this.ships, this.bossTarget);
    this.boss?.update(dt, this.bossTarget ?? this.me.ship, {
      shoot: (x, y, vx, vy) => this.addShot(x, y, vx, vy),
      summon: (x, y, kind) => this.spawnEnemy(kind ?? this.summonKind(), x, y),
      sparks: (x, y, color, count) =>
        this.particles.burst(x, y, color, count, { speed: 420, life: 0.5 }),
      sound: (kind) => this.bossSound(kind),
      shake: (amount) => this.shake(amount),
    });
    this.handleCollisions();
    if (this.state === 'playing') this.meter.update(dt, this.meterView(), this.time);
    this.updateHud();
  }

  /** This browser's player. */
  private get me(): Pilot {
    return this.crew[0];
  }

  private get ships(): Player[] {
    return this.crew.map((p) => p.ship);
  }

  /** What a pilot is doing this frame. */
  private steer(p: Pilot): Steering {
    if (p === this.me) {
      return readSteering(this.input, this.touch, this.world, this.rotated, p.ship);
    }
    const s = this.friendSteering;
    // A press counts once, however long until the next word from the friend.
    this.friendSteering = { ...s, dash: false, bomb: false };
    return s;
  }

  private tryDash(p: Pilot, { move, dash }: Steering, dt: number): void {
    if (dash) p.dashBuffer = DASH.buffer;
    if (p.dashBuffer > 0 && p.ship.dash(move.x, move.y)) {
      p.dashBuffer = 0;
      this.startDash(p);
    }
    p.dashBuffer = Math.max(0, p.dashBuffer - dt);
  }

  /** Move a ship and its wingmen, and fire its guns and bombs. */
  private fly(p: Pilot, { move, aim, fire, bomb }: Steering, dt: number): void {
    const { ship, powers } = p;
    const charging = ship.dashCharge < 1;
    ship.update(dt, move.x, move.y, aim);
    if (p === this.me && charging && ship.dashCharge >= 1) this.sfx.dashReady();
    if (ship.dashed) this.dashTrail(ship);
    else this.shipTrail(p, dt);
    for (const w of p.wingmen) w.update(dt, ship);

    powers.spread = Math.max(0, powers.spread - dt);
    powers.rapid = Math.max(0, powers.rapid - dt);

    p.fireCooldown -= dt;
    if (fire && p.fireCooldown <= 0 && !ship.dashing) {
      p.fireCooldown = powers.rapid > 0 ? POWERUP.rapidInterval : BULLET.fireInterval;
      this.fire(p);
    }
    if (bomb && p.bombs > 0) this.bomb(p);
  }

  /** The pilot a shard would fly to: the nearest, allowing for their magnets. */
  private catcher(s: Shard): Pilot {
    const reach = (p: Pilot) => dist2(s, p.ship) / p.upgrades.magnetRadius ** 2;
    return this.crew.reduce((a, b) => (reach(b) < reach(a) ? b : a));
  }

  /** Add a second ship to the crew. It joins in from the next run. */
  private addFriend(): void {
    if (this.crew.length > 1) return;
    const friend = new Pilot(COLORS.friend);
    this.crew.push(friend);
    this.me.ship.gfx.parent?.addChild(friend.ship.gfx);
  }

  /** Show the touch buttons that make sense for the current screen. */
  private syncTouch(): void {
    const t = this.touch;
    if (!t.active) return;
    const playing = this.state === 'playing';
    // Thumbs still landing as the upgrade cards appear stay sticks, not taps.
    t.sticksEnabled = playing || (this.state === 'pick' && !this.picker.armed);
    t.setButton('pause', playing || this.state === 'paused', true);
    t.setButton('mute', true, !this.sfx.muted);
    t.setButton('music', true, this.sfx.musicOn);
    t.setButton('bomb', playing, this.me.bombs > 0, this.me.bombs);
    const charge = this.me.ship.dashCharge;
    t.setButton('dash', playing, charge >= 1, charge);
    t.setButton('quit', this.state === 'paused');
    t.draw(this.time);
  }

  // ---------------------------------------------------------------- waves

  private startWave(): void {
    const wave = planWave(this.level, this.nextIndex);
    this.wave = wave;
    this.waveDone = false;
    this.waveKills = 0;
    this.waveTime = 0;
    this.groupIndex = 0;
    this.groupTimer = 0.5;
    this.closeHazards();
    this.wellTimer = WELL.delay;
    this.wallTimer = WALLS.delay;
    this.speedScale = levelSpec(this.level).speed;
    this.meter.boss = bossSpec(this.level);
    for (const p of this.crew) if (p.upgrades.level('autoShield')) p.ship.shield = true;
    if (wave.boss) {
      this.showBanner('WARNING: BOSS', 0xff2d6f, bossName(this.level), true);
      this.sfx.gameOver();
    } else if (wave.index === 1) {
      this.showBanner(`LEVEL ${this.level}`, COLORS.player, levelSpec(this.level).name, true);
    } else {
      this.showBanner(`WAVE ${wave.index}`, COLORS.text, `LEVEL ${this.level}`);
    }
  }

  private updateWaves(dt: number): void {
    if (this.clearTimer > 0) {
      this.clearTimer -= dt;
      if (!this.clearShown && this.clearTimer <= LEVELS.clearTime - 1.6) this.levelClear();
      if (this.clearTimer <= 0) this.openPicker();
      return;
    }
    if (this.breakTimer > 0) {
      this.breakTimer -= dt;
      if (this.breakTimer <= 0) this.startWave();
      return;
    }
    const wave = this.wave;
    if (!wave || this.waveDone) return;
    this.waveTime += dt;
    this.groupTimer -= dt;
    if (this.groupIndex < wave.groups.length && this.groupTimer <= 0) {
      this.spawnGroup(wave.groups[this.groupIndex++]);
      this.groupTimer = wave.interval;
      if (wave.boss && !this.boss && this.groupIndex === 1) this.spawnBoss();
    }
    if (this.groupIndex < wave.groups.length) return;

    const done = wave.boss
      ? !this.boss && this.enemies.length === 0
      : this.enemies.length <= WAVES.leftoverEnemies || this.waveTime > WAVES.maxTime;
    if (!done) return;
    this.waveDone = true;
    this.closeHazards();
    if (wave.boss) {
      this.clearTimer = LEVELS.clearTime;
      this.clearShown = false;
      return;
    }
    this.nextIndex = wave.index + 1;
    this.breakTimer = WAVES.breakTime;
    // A reward halfway through each level.
    if (wave.index === 2) this.addPickup(PowerUp.random(ARENA.width / 2, ARENA.height / 2));
  }

  // ------------------------------------------------------------- upgrades

  /** Freeze the run and offer upgrades. */
  private openPicker(): void {
    this.state = 'pick';
    this.hideBanner();
    this.hud.visible = false;
    for (const p of this.crew) p.dashBuffer = 0;
    this.sfx.setIntensity(0);
    const { upgrades } = this.me;
    const ids = upgrades.offer();
    this.picker.open(ids.map((id) => ({ id, level: upgrades.level(id) + 1 })));
    this.layoutPicker();
  }

  private layoutPicker(): void {
    const { width: w, height: h } = this.app.screen;
    const safe = safeArea();
    // Stacked cards reach the top corners, so keep them under the touch buttons.
    if (this.touch.active && h > w) safe.top = this.touch.topButtonsBottom;
    this.picker.layout(w, h, safe, this.touch.active);
  }

  /** Take an upgrade and carry on, into the next level if this one is done. */
  private choose(id: UpgradeId): void {
    this.picker.close();
    this.hud.visible = true;
    this.state = 'playing';
    this.applyUpgrade(this.me, id);
    this.sfx.upgrade();
    this.sfx.setIntensity(this.boss ? 2 : 1);
    if (this.cleared && this.clearTimer <= 0) {
      this.level += 1;
      this.nextIndex = 1;
      this.startWave();
    }
    this.updateHud();
  }

  private applyUpgrade(p: Pilot, id: UpgradeId): void {
    p.upgrades.add(id);
    this.syncUpgrades(p);
    if (id === 'spareShip') this.lives += 1;
    if (id === 'bombBay') p.bombs = p.upgrades.maxBombs;
    if (id === 'autoShield') p.ship.shield = true;
  }

  /** Bring a ship and its wingmen in line with its upgrades. */
  private syncUpgrades({ ship, upgrades, wingmen }: Pilot): void {
    ship.speed = upgrades.shipSpeed;
    ship.dashRecharge = upgrades.dashCooldown;
    while (wingmen.length < upgrades.level('wingman')) {
      const w = new Wingman(ship, wingmen.length % 2 ? -1 : 1);
      wingmen.push(w);
      this.bulletLayer.addChild(w.gfx);
    }
  }

  /** The level-complete moment: a score bonus and a spare bomb. */
  private levelClear(): void {
    this.clearShown = true;
    const bonus = LEVELS.bonus * this.level;
    this.score += bonus;
    for (const p of this.crew) p.addBomb();
    this.showBanner(
      `LEVEL ${this.level} CLEAR`,
      COLORS.player,
      `BONUS +${bonus}  ·  +1 ✦`,
      true,
    );
    this.sfx.start();
  }

  private spawnGroup(g: SpawnGroup): void {
    const positions = this.formation(g);
    for (const p of positions) {
      const e = this.spawnEnemy(g.kind, p.x, p.y);
      if (e) e.tally = true;
    }
    this.sfx.spawn();
  }

  private formation(g: SpawnGroup): Vec[] {
    const m = 60;
    const W = ARENA.width;
    const H = ARENA.height;
    const out: Vec[] = [];
    // Formations are laid out around one ship, picked at random.
    const p = this.ships[Math.floor(Math.random() * this.ships.length)];
    switch (g.formation) {
      case 'corners': {
        const corners = [
          { x: m, y: m },
          { x: W - m, y: m },
          { x: m, y: H - m },
          { x: W - m, y: H - m },
        ];
        for (let i = 0; i < g.count; i++) out.push(corners[i % 4]);
        break;
      }
      case 'ring': {
        const r = 320;
        for (let i = 0; i < g.count; i++) {
          const a = (i / g.count) * Math.PI * 2;
          out.push({
            x: clamp(p.x + Math.cos(a) * r, m, W - m),
            y: clamp(p.y + Math.sin(a) * r, m, H - m),
          });
        }
        break;
      }
      case 'line': {
        // Along the edge farthest from the player.
        const horizontal = Math.random() < 0.5;
        for (let i = 0; i < g.count; i++) {
          const t = (i + 1) / (g.count + 1);
          if (horizontal) {
            out.push({ x: m + t * (W - 2 * m), y: p.y > H / 2 ? m : H - m });
          } else {
            out.push({ x: p.x > W / 2 ? m : W - m, y: m + t * (H - 2 * m) });
          }
        }
        break;
      }
      default:
        for (let i = 0; i < g.count; i++) out.push(this.randomSpawnPoint());
    }
    return out;
  }

  private randomSpawnPoint(): Vec {
    const margin = 40;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 12; tries++) {
      x = rand(margin, ARENA.width - margin);
      y = rand(margin, ARENA.height - margin);
      if (this.ships.every((s) => dist2({ x, y }, s) > ENEMY.minSpawnDistance ** 2)) break;
    }
    return { x, y };
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number, spawnTime?: number): Enemy | null {
    if (this.enemies.length >= WAVES.maxEnemies) return null;
    const e = new Enemy(kind, FIELD.clampX(x, 40), FIELD.clampY(y, 40), spawnTime, this.speedScale);
    this.enemies.push(e);
    this.enemyLayer.addChild(e.gfx);
    return e;
  }

  /** Count a planned enemy's death toward the level meter. */
  private tally(e: Enemy): void {
    if (!e.tally) return;
    e.tally = false;
    this.waveKills += 1;
  }

  /** Destroy every enemy for its points, as when a boss falls. */
  private clearEnemies(): void {
    for (const e of this.enemies) {
      // Skip points for any already shot down this frame.
      if (e.hp > 0) {
        this.addPoints(e.score);
        this.dropShards(e.x, e.y, e.shards);
      }
      this.tally(e);
      this.explodeEnemy(e, true);
      e.gfx.destroy();
    }
    this.enemies = [];
  }

  /** Later bosses summon a wider mix of minions. */
  private summonKind(): EnemyKind {
    const kinds: EnemyKind[] =
      this.level >= 5
        ? ['seeker', 'dodger', 'lancer']
        : this.level >= 3
          ? ['seeker', 'dodger']
          : ['seeker'];
    return kinds[Math.floor(Math.random() * kinds.length)];
  }

  private spawnBoss(): void {
    this.boss = createBoss(this.level);
    this.sfx.setIntensity(2);
    this.enemyLayer.addChild(this.boss.gfx);
    this.shake(0.4);
  }

  private bossSound(kind: BossSound): void {
    if (kind === 'charge') this.sfx.bossCharge();
    else if (kind === 'laser') this.sfx.bossLaser();
    else this.sfx.explode(true);
  }

  private updateEnemies(dt: number): void {
    const ctx = { players: this.ships, bullets: this.bullets, time: this.time };
    for (const e of this.enemies) e.update(dt, ctx);
  }

  // -------------------------------------------------------------- hazards

  /** Send in the hazards this wave plans, for as long as it lasts. */
  private updateHazards(dt: number): void {
    const wave = this.wave;
    if (!wave || this.waveDone) return;
    if (wave.wells > 0) {
      if (this.wells.length === 0) this.wellTimer -= dt;
      if (this.wellTimer <= 0) {
        this.wellTimer = WELL.gap;
        for (let i = 0; i < wave.wells; i++) this.openWell();
      }
    }
    if (wave.walls) {
      this.wallTimer -= dt;
      if (this.wallTimer <= 0) this.moveWalls();
    }
  }

  private openWell(): void {
    const at = wellSpot([...this.ships, ...this.wells]);
    const w = new GravityWell(at.x, at.y);
    this.wells.push(w);
    this.pickupLayer.addChild(w.gfx);
    this.sfx.well();
    this.introduce('GRAVITY WELL');
  }

  /** Close the walls in from two opposite sides, or from all four, or open them. */
  private moveWalls(): void {
    this.wallsIn = !this.wallsIn;
    this.wallTimer = this.wallsIn ? WALLS.warnTime + WALLS.hold : WALLS.gap;
    if (!this.wallsIn) {
      FIELD.open();
      return;
    }
    const side = { left: WALLS.x, right: WALLS.x };
    const top = { top: WALLS.y, bottom: WALLS.y };
    // All four at once only past the authored levels, and not around wells.
    const all = this.level > AUTHORED_LEVELS && !this.wave?.wells;
    const shapes = all ? [{ ...side, ...top }] : [side, top];
    FIELD.close(shapes[Math.floor(Math.random() * shapes.length)], WALLS.warnTime);
    this.sfx.alarm();
    this.introduce('WALLS CLOSING');
  }

  /** Name a hazard the first time it turns up in a run. */
  private introduce(name: string): void {
    if (this.introduced.has(name)) return;
    this.introduced.add(name);
    // Small text only, so it doesn't hide what it names.
    this.showBanner('', COLORS.text, name);
  }

  /** Put an end to every hazard, as when a wave is over. */
  private closeHazards(): void {
    for (const w of this.wells) w.close();
    if (this.wallsIn) FIELD.open();
    this.wallsIn = false;
  }

  /** Age the wells and let them pull on everything loose in the arena. */
  private updateWells(dt: number): void {
    this.wells = this.wells.filter((w) => {
      if (w.update(dt, this.time)) return true;
      w.gfx.destroy({ children: true });
      return false;
    });
    for (const w of this.wells) {
      if (!w.active) continue;
      this.grid.impulse(w.x, w.y, WELL.reach, -WELL.gridPull * dt);
      if (Math.random() < dt * 40) this.wellSpark(w);
      for (const p of this.ships) {
        if (p.dashing) continue;
        const g = w.pull(p, WELL.shipPull);
        p.vx += g.x * dt;
        p.vy += g.y * dt;
      }
      for (const b of this.bullets) {
        if (w.bend(b, WELL.shotPull, dt)) b.gfx.rotation = Math.atan2(b.vy, b.vx);
        if (w.swallows(b, 0)) b.life = 0;
      }
      for (const s of this.shots) {
        w.bend(s, WELL.shotPull * 0.1, dt);
        if (w.swallows(s, 0)) s.life = 0;
      }
      for (const o of [...this.enemies.filter((e) => e.active), ...this.shards]) {
        const g = w.pull(o, WELL.drift);
        o.x += g.x * dt;
        o.y += g.y * dt;
      }
      for (const s of this.shards) if (w.swallows(s, 0)) s.life = 0;
      this.swallowEnemies(w);
    }
  }

  /** A spark that spirals in from around a well. */
  private wellSpark(w: GravityWell): void {
    const a = rand(0, Math.PI * 2);
    const d = rand(90, 170);
    this.particles.burst(w.x + Math.cos(a) * d, w.y + Math.sin(a) * d, WELL.color, 1, {
      speed: 420,
      life: 0.6,
      angle: a + Math.PI * 0.8,
      spread: 0.2,
    });
  }

  /** Enemies that drift into a well's core are gone, without points or shards. */
  private swallowEnemies(w: GravityWell): void {
    this.enemies = this.enemies.filter((e) => {
      if (!e.active || !w.swallows(e, 0)) return true;
      this.tally(e);
      this.explodeEnemy(e, true);
      e.gfx.destroy();
      return false;
    });
  }

  // --------------------------------------------------------------- combat

  private fire(pilot: Pilot): void {
    const p = pilot.ship;
    const spreads = pilot.powers.spread > 0 ? [-POWERUP.spreadAngle, 0, POWERUP.spreadAngle] : [0];
    const nose = p.radius * 1.4;
    for (const off of spreads) {
      const a = p.angle + off + rand(-0.03, 0.03);
      this.addBullet(pilot, p.x + Math.cos(p.angle) * nose, p.y + Math.sin(p.angle) * nose, a);
    }
    if (pilot.shotCount++ % UPGRADE.wingmanShots === 0) {
      for (const w of pilot.wingmen) this.addBullet(pilot, w.x, w.y, p.angle + rand(-0.03, 0.03));
    }
    this.sfx.shoot();
  }

  /** Add one of a player's shots, with their upgrades. */
  private addBullet({ ship, upgrades }: Pilot, x: number, y: number, angle: number): void {
    const b = new Bullet(
      x,
      y,
      Math.cos(angle) * BULLET.speed + ship.vx * 0.3,
      Math.sin(angle) * BULLET.speed + ship.vy * 0.3,
    );
    b.bounces = upgrades.level('ricochet');
    b.pierce = upgrades.level('piercer');
    this.bullets.push(b);
    this.bulletLayer.addChild(b.gfx);
  }

  private addShot(x: number, y: number, vx: number, vy: number): void {
    const s = new EnemyShot(x, y, vx, vy);
    this.shots.push(s);
    this.bulletLayer.addChild(s.gfx);
  }

  private addPickup(p: PowerUp): void {
    this.pickups.push(p);
    this.pickupLayer.addChild(p.gfx);
  }

  /** Score for destroying something, times the multiplier. */
  private addPoints(base: number): void {
    this.score += base * this.multiplier.value;
  }

  private dropShards(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const s = new Shard(x, y);
      this.shards.push(s);
      this.pickupLayer.addChild(s.gfx);
    }
    while (this.shards.length > SHARD.max) this.shards.shift()?.gfx.destroy();
  }

  private collectShards(): void {
    this.shards = this.shards.filter((s) => {
      if (!this.ships.some((p) => pathHit(p.from, p, p.radius, s, s.radius))) return true;
      s.gfx.destroy();
      if (this.multiplier.add()) {
        this.multPop = 1;
        this.popMultiplier(COLORS.shard);
        this.sfx.multiplierUp();
      } else {
        this.sfx.shard(this.multiplier.progress);
      }
      return false;
    });
  }

  /** Dying loses the multiplier. */
  private resetMultiplier(): void {
    const had = this.multiplier.value > 1;
    this.multiplier.reset();
    if (had) this.popMultiplier(0xff4d4d);
  }

  private popMultiplier(color: number): void {
    this.multPopup.text = `×${this.multiplier.value}`;
    this.multPopup.tint = color;
    this.multPopupTimer = 0.9;
  }

  /** Float the multiplier above the ship, upright and readable on any screen. */
  private updateMultPopup(dt: number): void {
    const t = this.multPopup;
    this.multPopupTimer = Math.max(0, this.multPopupTimer - dt);
    t.visible = this.multPopupTimer > 0;
    if (!t.visible) return;
    const scale = Math.max(1, 0.7 / this.world.scale.x);
    const up = screenToArena(0, -1, this.rotated);
    const rise = (34 + (0.9 - this.multPopupTimer) * 30) * scale;
    // Near the top edge it would leave the arena, so show it below the ship.
    const p = this.me.ship;
    const x = p.x + up.x * rise;
    const y = p.y + up.y * rise;
    const flip = x < 20 || y < 20 ? -1 : 1;
    t.position.set(p.x + up.x * rise * flip, p.y + up.y * rise * flip);
    t.rotation = -this.world.rotation;
    t.scale.set(scale);
    t.alpha = Math.min(1, this.multPopupTimer * 3);
  }

  /** Clear the screen: every enemy and enemy shot, plus heavy boss damage. */
  private bomb(pilot: Pilot): void {
    pilot.bombs -= 1;
    const p = pilot.ship;
    for (const e of this.enemies) {
      if (e.active) {
        this.addPoints(e.score);
        this.dropShards(e.x, e.y, e.shards);
      }
      this.tally(e);
      this.explodeEnemy(e, true);
      e.gfx.destroy();
    }
    this.enemies = [];
    for (const s of this.shots) s.gfx.destroy();
    this.shots = [];
    for (const w of this.wells) w.close();
    if (this.boss) {
      for (const hit of this.boss.bomb(BOMB.bossDamage)) this.onBossHit(hit);
    }
    this.particles.burst(p.x, p.y, 0xffffff, 120, { speed: 1100, life: 1, length: 1.6 });
    this.grid.impulse(p.x, p.y, 900, 1600);
    this.shake(0.7);
    this.flashAlpha = 0.6;
    this.sfx.explode(true);
  }

  private startDash({ ship: p, dashHits }: Pilot): void {
    dashHits.clear();
    this.particles.burst(p.x, p.y, COLORS.dash, 24, { speed: 420, life: 0.4 });
    this.grid.impulse(p.x, p.y, 160, 500);
    this.shake(0.15);
    this.sfx.dash();
  }

  /** Echoes of the ship and sparks along the stretch dashed this frame. */
  private dashTrail(p: Player): void {
    const dx = p.x - p.from.x;
    const dy = p.y - p.from.y;
    const back = Math.atan2(-dy, -dx);
    const steps = Math.max(1, Math.round(Math.hypot(dx, dy) / 30));
    for (let i = 0; i < steps; i++) {
      const x = p.from.x + (dx * i) / steps;
      const y = p.from.y + (dy * i) / steps;
      const e = new Echo(x, y, p.angle, p.color);
      this.echoes.push(e);
      this.pickupLayer.addChild(e.gfx);
      this.particles.burst(x, y, COLORS.dash, 4, { speed: 260, life: 0.4, angle: back, spread: 1 });
    }
    this.grid.impulse(p.x, p.y, 110, 220);
  }

  /** Destroy every enemy along this frame's stretch of a dash. */
  private dashThrough({ ship: p, dashHits }: Pilot, dead: Set<Enemy>): void {
    if (this.boss) {
      const hits = this.boss.ram(p.from, p, DASH.radius, DASH.bossDamage, dashHits);
      if (hits.length) this.shake(0.2);
      for (const hit of hits) this.onBossHit(hit);
    }
    for (const e of this.enemies) {
      if (!e.active || dead.has(e) || !pathHit(p.from, p, DASH.radius, e, e.radius)) continue;
      e.damage(e.hp);
      dead.add(e);
      this.killEnemy(e);
    }
  }

  private shipTrail(pilot: Pilot, dt: number): void {
    const p = pilot.ship;
    const speed = Math.hypot(p.vx, p.vy);
    pilot.trailTimer -= dt;
    if (speed < 60 || pilot.trailTimer > 0) return;
    pilot.trailTimer = 0.02;
    const back = Math.atan2(-p.vy, -p.vx);
    this.particles.burst(p.x + Math.cos(back) * 10, p.y + Math.sin(back) * 10, 0xff9a3c, 2, {
      speed: 160,
      life: 0.35,
      angle: back,
      spread: 0.6,
      length: 0.6,
    });
    this.grid.impulse(p.x, p.y, 70, 25 * dt * 60);
  }

  private shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  private applyShake(): void {
    // Squaring trauma makes small hits subtle and big hits dramatic.
    const k = this.trauma * this.trauma * FX.maxShake;
    const t = this.time * 60;
    this.world.position.set(
      this.worldX + k * Math.sin(t * 1.3) * Math.cos(t * 0.7),
      this.worldY + k * Math.cos(t * 1.1) * Math.sin(t * 0.9),
    );
  }

  private explodeEnemy(e: Enemy, quiet = false): void {
    this.particles.burst(e.x, e.y, e.color, quiet ? 16 : FX.enemyBurst, { speed: 480, life: 0.8 });
    if (quiet) return;
    this.particles.burst(e.x, e.y, 0xffffff, 8, { speed: 300, life: 0.3 });
    this.grid.impulse(e.x, e.y, 140, 500);
    this.shake(0.18);
    this.sfx.explode();
  }

  private explodePlayer(p: Player): void {
    this.particles.burst(p.x, p.y, p.color, FX.playerBurst, {
      speed: 800,
      life: 1.4,
      length: 1.4,
    });
    this.particles.burst(p.x, p.y, 0xffffff, 40, { speed: 500, life: 0.6 });
    this.grid.impulse(p.x, p.y, 380, 1400);
    this.shake(0.9);
    this.sfx.explode(true);
  }

  /** Score, effects, drops and splits for a destroyed enemy. */
  private killEnemy(e: Enemy): void {
    this.addPoints(e.score);
    this.dropShards(e.x, e.y, e.shards);
    this.tally(e);
    this.explodeEnemy(e);
    if (e.kind === 'splitter') {
      for (let i = 0; i < 3; i++) this.spawnEnemy('mite', e.x, e.y, 0.15);
    }
    if (e.kind !== 'mite' && Math.random() < POWERUP.dropChance) {
      this.addPickup(PowerUp.random(e.x, e.y));
    }
  }

  private onBossHit(hit: BossHit): void {
    const d = hit.destroyed;
    if (!d) return;
    this.addPoints(d.score);
    this.dropShards(d.x, d.y, d.final ? SHARD.bossFinal : SHARD.bossPart);
    if (!d.final) {
      this.particles.burst(d.x, d.y, d.color, 50, { speed: 520, life: 0.9 });
      this.grid.impulse(d.x, d.y, 180, 700);
      this.shake(0.3);
      this.sfx.explode();
      return;
    }
    // Boss defeated.
    this.particles.burst(d.x, d.y, d.color, 300, { speed: 1000, life: 1.8, length: 1.6 });
    this.particles.burst(d.x, d.y, 0xffffff, 80, { speed: 700, life: 1 });
    this.grid.impulse(d.x, d.y, 700, 2000);
    this.shake(1);
    this.flashAlpha = 0.5;
    this.sfx.explode(true);
    this.boss?.gfx.destroy({ children: true });
    this.boss = null;
    FIELD.open();
    this.sfx.setIntensity(1);
    for (const s of this.shots) s.gfx.destroy();
    this.shots = [];
    // Its minions go down with it, so the level ends on the boss.
    this.clearEnemies();
    this.lives += 1;
    this.showBanner('BOSS DESTROYED', COLORS.player, '+1 ▲', true);
    this.addPickup(PowerUp.random(d.x - 40, d.y));
    this.addPickup(PowerUp.random(d.x + 40, d.y));
  }

  private collect(p: Pilot, kind: PowerKind): void {
    switch (kind) {
      case 'spread':
        p.powers.spread = POWERUP.duration;
        break;
      case 'rapid':
        p.powers.rapid = POWERUP.duration;
        break;
      case 'shield':
        p.ship.shield = true;
        break;
      case 'bomb':
        p.addBomb();
        break;
    }
    this.showBanner(POWER_LABELS[kind], POWER_COLORS[kind]);
    this.sfx.start();
  }

  private handleCollisions(): void {
    const dead = new Set<Enemy>();
    const spent = new Set<Bullet>();
    for (const b of this.bullets) {
      if (this.boss) {
        const hit = this.boss.hitTest(b, b.radius);
        if (hit.hit) {
          spent.add(b);
          this.particles.burst(b.x, b.y, 0xffffff, 3, { speed: 200, life: 0.2 });
          this.onBossHit(hit);
          continue;
        }
      }
      for (const e of this.enemies) {
        if (!e.active || dead.has(e) || b.struck.has(e)) continue;
        if (circlesHit(b, b.radius, e, e.radius)) {
          b.struck.add(e);
          if (e.damage()) {
            dead.add(e);
            this.killEnemy(e);
          }
          // A piercing shot carries on, even to another enemy this same frame.
          if (b.pierce-- <= 0) {
            spent.add(b);
            break;
          }
        }
      }
    }

    for (const pilot of this.crew) {
      const p = pilot.ship;
      if (p.dashed) this.dashThrough(pilot, dead);
      for (const pu of this.pickups) {
        if (pu.life > 0 && pathHit(p.from, p, p.radius * 1.5, pu, pu.radius)) {
          pu.life = 0;
          this.collect(pilot, pu.kind);
        }
      }
    }

    this.collectShards();

    for (const p of this.ships) {
      if (!p.safe && this.touchesDanger(p, dead) && !this.playerHit(p, dead)) return;
    }

    if (dead.size) {
      this.enemies = this.enemies.filter((e) => {
        if (!dead.has(e)) return true;
        e.gfx.destroy();
        return false;
      });
    }
    if (spent.size) {
      this.bullets = this.bullets.filter((b) => {
        if (!spent.has(b)) return true;
        b.gfx.destroy();
        return false;
      });
    }
  }

  /** Is a ship touching anything that would destroy it? */
  private touchesDanger(p: Player, dead: Set<Enemy>): boolean {
    const r = p.radius * 0.8;
    return (
      this.enemies.some((e) => e.active && !dead.has(e) && circlesHit(p, r, e, e.radius * 0.85)) ||
      this.shots.some((s) => circlesHit(p, r, s, s.radius * 0.8)) ||
      !!this.boss?.hazards().some((part) => circlesHit(p, r, part, part.r)) ||
      !!this.boss?.beams.some((b) => b.live && beamHits(b, p, r)) ||
      this.wells.some((w) => w.swallows(p, r * 0.5))
    );
  }

  /** Returns false if the game ended. */
  private playerHit(p: Player, dead: Set<Enemy>): boolean {
    if (p.shield) {
      p.shield = false;
      p.invuln = 1.2;
      this.particles.burst(p.x, p.y, COLORS.shield, 60, { speed: 500, life: 0.6 });
      this.grid.impulse(p.x, p.y, 220, 800);
      this.shake(0.4);
      this.sfx.explode();
    } else {
      this.lives -= 1;
      this.resetMultiplier();
      this.explodePlayer(p);
      if (this.lives <= 0) {
        this.updateHud();
        this.gameOver();
        return false;
      }
      p.invuln = PLAYER.invulnTime;
    }
    // Clear the area around the ship so the player gets a fair restart.
    for (const e of this.enemies) {
      if (dead.has(e) || dist2(e, p) >= PLAYER.clearRadius ** 2) continue;
      dead.add(e);
      this.tally(e);
      this.particles.burst(e.x, e.y, e.color, 20, { speed: 380, life: 0.6 });
    }
    this.shots = this.shots.filter((s) => {
      if (dist2(s, p) >= PLAYER.clearRadius ** 2) return true;
      s.gfx.destroy();
      return false;
    });
    return true;
  }
}

/** Does a boss's laser touch a circle? */
function beamHits(b: Beam, c: Vec, r: number): boolean {
  const end = { x: b.x + Math.cos(b.angle) * b.length, y: b.y + Math.sin(b.angle) * b.length };
  return pathHit(b, end, b.width / 2, c, r);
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
