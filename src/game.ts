import { Application, BlurFilter, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters';
import { Sfx } from './audio';
import { Boss } from './boss';
import { ARENA, BOMB, BULLET, COLORS, ENEMY, FX, LEVELS, PLAYER, POWERUP, WAVES } from './config';
import { Enemy, type EnemyKind } from './enemies';
import { Bullet, EnemyShot, Player } from './entities';
import { WarpGrid } from './grid';
import { Input } from './input';
import { circlesHit, clamp, dist2, rand, type Vec } from './math';
import { LevelMeter, type MeterView } from './meter';
import { Particles } from './particles';
import { addScore, formatScores, loadScores } from './scores';
import { POWER_COLORS, POWER_LABELS, PowerUp, type PowerKind } from './powerups';
import {
  fromStage,
  levelSpec,
  planWave,
  stageOf,
  type SpawnGroup,
  type WavePlan,
} from './waves';

type State = 'title' | 'playing' | 'paused' | 'over';

const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export class Game {
  private readonly input: Input;
  private readonly world = new Container();
  private readonly grid = new WarpGrid();
  private readonly particles: Particles;
  private readonly sfx = new Sfx();
  private readonly enemyLayer = new Container();
  private readonly bulletLayer = new Container();
  private readonly pickupLayer = new Container();
  private readonly hud = new Container();
  private readonly scoreText: Text;
  private readonly powerText: Text;
  private readonly waveText: Text;
  private readonly livesText: Text;
  private readonly meter = new LevelMeter();
  private readonly banner: Text;
  private readonly subBanner: Text;
  private readonly flash = new Graphics();
  private readonly overlay = new Container();
  private readonly overlayDim = new Graphics();
  private readonly overlayTitle: Text;
  private readonly overlayBody: Text;
  private readonly overlayGlow: Text;
  private readonly overlayScores: Text;
  private readonly logoShip = new Graphics();

  private player = new Player();
  private bullets: Bullet[] = [];
  private shots: EnemyShot[] = [];
  private enemies: Enemy[] = [];
  private pickups: PowerUp[] = [];
  private boss: Boss | null = null;

  private state: State = 'title';
  private score = 0;
  private lives = PLAYER.lives;
  private bombs = BOMB.start;
  private powers = { spread: 0, rapid: 0 };
  private time = 0;
  private fireCooldown = 0;
  private overTimer = 0;
  private trauma = 0;
  private worldX = 0;
  private worldY = 0;
  private trailTimer = 0;
  private bannerTimer = 0;
  private bannerMajor = false;
  private flashAlpha = 0;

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
      this.player.gfx,
    );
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
    this.world.addChild(this.grid.gfx, glowLayer);
    this.player.gfx.visible = false;

    const hudStyle = new TextStyle({ fontFamily: FONT, fontSize: 22, fill: COLORS.text });
    this.scoreText = new Text({ text: '', style: hudStyle });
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
    this.overlay.addChild(
      this.overlayDim,
      this.overlayGlow,
      this.overlayTitle,
      this.logoShip,
      this.overlayBody,
      this.overlayScores,
    );

    app.stage.addChild(this.world, this.hud, this.flash, this.overlay);

    this.showTitle();
    this.updateHud();
    this.layout();
    window.addEventListener('resize', () => this.layout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    app.ticker.add((ticker) => this.tick(Math.min(ticker.deltaMS / 1000, 1 / 20)));
    // Dev-only helpers on `window.__peril` for testing levels quickly; the
    // production build drops this block.
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__peril = {
        killAll: () => this.clearEnemies(),
        hurtBoss: (damage: number) => {
          if (!this.boss) return false;
          for (const hit of this.boss.bomb(damage)) this.onBossHit(hit);
          return true;
        },
        info: () => ({
          state: this.state,
          level: this.level,
          wave: this.wave?.index ?? 0,
          boss: this.boss
            ? { hp: this.boss.hp, maxHp: this.boss.maxHp, name: this.boss.name }
            : null,
          meter: this.meter.shown,
          clearing: this.clearTimer > 0,
          enemies: this.enemies.length,
          score: this.score,
          lives: this.lives,
          bombs: this.bombs,
        }),
      };
    }
  }

  /** Scale the arena to fit the window, leaving room for the HUD. */
  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const top = 56;
    const pad = 16;
    const scale = Math.min((w - pad * 2) / ARENA.width, (h - top - pad) / ARENA.height);
    this.world.scale.set(scale);
    this.worldX = (w - ARENA.width * scale) / 2;
    this.worldY = top + (h - top - pad - ARENA.height * scale) / 2;
    this.world.position.set(this.worldX, this.worldY);
    const left = this.world.x;
    const right = this.world.x + ARENA.width * scale;
    this.scoreText.position.set(left, 16);
    this.powerText.position.set(left + 230, 21);
    this.waveText.position.set(w / 2, 12);
    this.livesText.position.set(right, 16);
    this.meter.gfx.position.set(w / 2, 42);
    this.meter.width = Math.min(420, w * 0.35);
    this.banner.position.set(w / 2, h / 2 - 120);
    this.subBanner.position.set(w / 2, h / 2 - 76);
    this.overlayDim.clear().rect(0, 0, w, h).fill({ color: COLORS.background, alpha: 0.6 });
    this.overlayTitle.position.set(w / 2, h * 0.3);
    this.overlayGlow.position.set(w / 2, h * 0.3);
    this.logoShip.position.set(w / 2, h * 0.3 - 90);
    this.overlayBody.position.set(w / 2, h * 0.3 + 60);
    this.overlayScores.position.set(w / 2, h * 0.3 + 230);
    this.flash.clear().rect(0, 0, w, h).fill(0xffffff);
    this.flash.alpha = this.flashAlpha;
  }

  private showOverlay(title: string, body: string, scores = '', logo = false): void {
    this.overlayTitle.text = title;
    this.overlayGlow.text = title;
    this.overlayBody.text = body;
    this.overlayScores.text = scores;
    this.overlayScores.visible = scores !== '';
    this.logoShip.visible = logo;
    // Menus are see-through on the title screen so the attract mode shows.
    this.overlayDim.alpha = this.state === 'title' ? 0.4 : 1;
    this.overlay.visible = true;
  }

  private showTitle(): void {
    this.state = 'title';
    this.hud.visible = false;
    this.hideBanner();
    this.speedScale = 1;
    this.sfx.setIntensity(0);
    this.showOverlay(
      'ACUTE PERIL',
      'WASD move  ·  mouse aim  ·  hold click fire\n' +
        'Space / right click bomb  ·  P pause  ·  M mute  ·  N music\n\n' +
        'Click to start',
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
      player: { x: ARENA.width / 2, y: ARENA.height / 2 },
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
  }

  private hideBanner(): void {
    this.bannerTimer = 0;
    this.banner.visible = false;
    this.subBanner.visible = false;
  }

  private updateHud(): void {
    this.scoreText.text = `SCORE ${this.score.toString().padStart(7, '0')}`;
    const lives = this.lives > 5 ? `▲×${this.lives}` : '▲'.repeat(Math.max(0, this.lives));
    const bombs = '✦'.repeat(this.bombs);
    this.livesText.text = bombs ? `${bombs}   ${lives}` : lives;
    this.waveText.text = this.levelLabel();
    const parts: string[] = [];
    if (this.powers.spread > 0) parts.push(`SPREAD ${Math.ceil(this.powers.spread)}`);
    if (this.powers.rapid > 0) parts.push(`RAPID ${Math.ceil(this.powers.rapid)}`);
    if (this.player.shield) parts.push('SHIELD');
    this.powerText.text = parts.join('  ');
  }

  private levelLabel(): string {
    const wave = this.wave;
    if (!wave) return '';
    if (this.clearTimer > 0) return `LEVEL ${this.level} CLEAR`;
    if (wave.boss) return `LEVEL ${this.level} · ${this.boss?.name ?? 'BOSS'}`;
    return `LEVEL ${this.level} · WAVE ${wave.index}/${LEVELS.waves}`;
  }

  private meterView(): MeterView {
    const wave = this.wave;
    if (this.clearTimer > 0) return { phase: 'clear' };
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
    this.boss?.gfx.destroy({ children: true });
    this.enemies = [];
    this.bullets = [];
    this.shots = [];
    this.pickups = [];
    this.boss = null;
  }

  private start(): void {
    this.clearEntities();
    this.score = 0;
    this.lives = PLAYER.lives;
    this.bombs = BOMB.start;
    this.powers = { spread: 0, rapid: 0 };
    this.fireCooldown = 0;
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
    this.player.reset();
    this.player.gfx.visible = true;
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
    this.showOverlay(
      'PAUSED',
      'P or click to resume  ·  Q to quit\n\n' +
        'WASD move  ·  mouse aim  ·  hold click fire\n' +
        'Space / right click bomb  ·  M mute  ·  N music',
    );
  }

  private resume(): void {
    this.state = 'playing';
    this.overlay.visible = false;
  }

  private gameOver(): void {
    this.state = 'over';
    this.overTimer = 0;
    this.player.gfx.visible = false;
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
      `Score ${this.score}\n${headline}\n\nClick to play again  ·  Esc for title`,
      `HIGH SCORES\n\n${formatScores(loadScores(), rank)}`,
    );
  }

  private tick(dt: number): void {
    this.time += dt;
    const input = this.input;
    const pauseKey = input.justPressed('KeyP') || input.justPressed('Escape');
    if (input.clicked || input.anyKeyPressed) this.sfx.unlock();
    if (input.justPressed('KeyM')) this.sfx.toggleMute();
    if (input.justPressed('KeyN')) this.sfx.toggleMusic();

    switch (this.state) {
      case 'title':
        if (input.clicked || input.justPressed('Space') || input.justPressed('Enter')) {
          this.start();
          break;
        }
        this.updateAttract(dt);
        break;
      case 'paused':
        if (input.justPressed('KeyQ')) {
          this.clearEntities();
          this.player.gfx.visible = false;
          this.wave = null;
          this.updateHud();
          this.showTitle();
        } else if (pauseKey || input.clicked) {
          this.resume();
        }
        break;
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
          (input.clicked || input.justPressed('Space') || input.justPressed('Enter'))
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
      this.grid.update(dt);
      this.trauma = Math.max(0, this.trauma - FX.shakeDecay * dt);
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.5);
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        this.banner.alpha = Math.min(1, this.bannerTimer * 2);
        this.banner.visible = this.bannerTimer > 0;
        this.subBanner.alpha = this.banner.alpha;
        this.subBanner.visible = this.banner.visible && this.subBanner.text !== '';
      }
    }
    this.flash.alpha = this.flashAlpha;
    this.grid.draw();
    this.applyShake();
    this.player.sync(this.time);
    input.endFrame();
  }

  private updatePlaying(dt: number): void {
    const input = this.input;

    const mx =
      (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) -
      (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0);
    const my =
      (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0) -
      (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0);
    const aim = this.world.toLocal({ x: input.mouseX, y: input.mouseY });
    this.player.update(dt, mx, my, aim);
    this.shipTrail(dt);

    this.powers.spread = Math.max(0, this.powers.spread - dt);
    this.powers.rapid = Math.max(0, this.powers.rapid - dt);

    this.fireCooldown -= dt;
    if (input.mouseDown && this.fireCooldown <= 0) {
      this.fireCooldown = this.powers.rapid > 0 ? POWERUP.rapidInterval : BULLET.fireInterval;
      this.fire();
    }
    if ((input.justPressed('Space') || input.rightClicked) && this.bombs > 0) this.bomb();

    this.bullets = this.bullets.filter((b) => {
      if (b.update(dt)) return true;
      if (b.hitWall) {
        this.particles.burst(b.x, b.y, COLORS.bullet, 6, {
          speed: 250,
          life: 0.3,
          angle: Math.atan2(-b.vy, -b.vx),
          spread: 2.2,
        });
      }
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

    this.updateWaves(dt);
    this.updateEnemies(dt);
    this.boss?.update(dt, this.player, {
      shoot: (x, y, vx, vy) => this.addShot(x, y, vx, vy),
      summon: (x, y) => this.spawnEnemy(this.summonKind(), clamp(x, 40, ARENA.width - 40), y),
    });
    this.handleCollisions();
    if (this.state === 'playing') this.meter.update(dt, this.meterView(), this.time);
    this.updateHud();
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
    this.speedScale = levelSpec(this.level).speed;
    if (wave.boss) {
      this.showBanner('WARNING: BOSS', 0xff2d6f, `LEVEL ${this.level}`, true);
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
      if (this.clearTimer <= 0) {
        this.level += 1;
        this.nextIndex = 1;
        this.startWave();
      }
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

  /** The level-complete moment: a score bonus and a spare bomb. */
  private levelClear(): void {
    this.clearShown = true;
    const bonus = LEVELS.bonus * this.level;
    this.score += bonus;
    this.bombs = Math.min(BOMB.max, this.bombs + 1);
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
        const p = this.player;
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
            out.push({ x: m + t * (W - 2 * m), y: this.player.y > H / 2 ? m : H - m });
          } else {
            out.push({ x: this.player.x > W / 2 ? m : W - m, y: m + t * (H - 2 * m) });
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
      if (dist2({ x, y }, this.player) > ENEMY.minSpawnDistance ** 2) break;
    }
    return { x, y };
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number, spawnTime?: number): Enemy | null {
    if (this.enemies.length >= WAVES.maxEnemies) return null;
    const e = new Enemy(kind, x, y, spawnTime, this.speedScale);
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
      if (e.hp > 0) this.score += e.score;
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
    this.boss = new Boss(this.level);
    this.sfx.setIntensity(2);
    this.enemyLayer.addChild(this.boss.gfx);
    this.shake(0.4);
  }

  private updateEnemies(dt: number): void {
    const ctx = { player: this.player, bullets: this.bullets, time: this.time };
    for (const e of this.enemies) e.update(dt, ctx);
  }

  // --------------------------------------------------------------- combat

  private fire(): void {
    const p = this.player;
    const spreads = this.powers.spread > 0 ? [-POWERUP.spreadAngle, 0, POWERUP.spreadAngle] : [0];
    const nose = p.radius * 1.4;
    for (const off of spreads) {
      const a = p.angle + off + rand(-0.03, 0.03);
      const b = new Bullet(
        p.x + Math.cos(p.angle) * nose,
        p.y + Math.sin(p.angle) * nose,
        Math.cos(a) * BULLET.speed + p.vx * 0.3,
        Math.sin(a) * BULLET.speed + p.vy * 0.3,
      );
      this.bullets.push(b);
      this.bulletLayer.addChild(b.gfx);
    }
    this.sfx.shoot();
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

  /** Clear the screen: every enemy and enemy shot, plus heavy boss damage. */
  private bomb(): void {
    this.bombs -= 1;
    const p = this.player;
    for (const e of this.enemies) {
      if (e.active) this.score += e.score;
      this.tally(e);
      this.explodeEnemy(e, true);
      e.gfx.destroy();
    }
    this.enemies = [];
    for (const s of this.shots) s.gfx.destroy();
    this.shots = [];
    if (this.boss) {
      for (const hit of this.boss.bomb(BOMB.bossDamage)) this.onBossHit(hit);
    }
    this.particles.burst(p.x, p.y, 0xffffff, 120, { speed: 1100, life: 1, length: 1.6 });
    this.grid.impulse(p.x, p.y, 900, 1600);
    this.shake(0.7);
    this.flashAlpha = 0.6;
    this.sfx.explode(true);
  }

  private shipTrail(dt: number): void {
    const p = this.player;
    const speed = Math.hypot(p.vx, p.vy);
    this.trailTimer -= dt;
    if (speed < 60 || this.trailTimer > 0) return;
    this.trailTimer = 0.02;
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

  private explodePlayer(): void {
    const p = this.player;
    this.particles.burst(p.x, p.y, COLORS.player, FX.playerBurst, {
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
    this.score += e.score;
    this.tally(e);
    this.explodeEnemy(e);
    if (e.kind === 'splitter') {
      for (let i = 0; i < 3; i++) this.spawnEnemy('mite', e.x, e.y, 0.15);
    }
    if (e.kind !== 'mite' && Math.random() < POWERUP.dropChance) {
      this.addPickup(PowerUp.random(e.x, e.y));
    }
  }

  private onBossHit(hit: ReturnType<Boss['hitTest']>): void {
    const d = hit.destroyed;
    if (!d) return;
    this.score += d.score;
    if (!d.core) {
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

  private collect(kind: PowerKind): void {
    switch (kind) {
      case 'spread':
        this.powers.spread = POWERUP.duration;
        break;
      case 'rapid':
        this.powers.rapid = POWERUP.duration;
        break;
      case 'shield':
        this.player.shield = true;
        break;
      case 'bomb':
        this.bombs = Math.min(BOMB.max, this.bombs + 1);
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
        if (!e.active || dead.has(e)) continue;
        if (circlesHit(b, b.radius, e, e.radius)) {
          spent.add(b);
          if (e.damage()) {
            dead.add(e);
            this.killEnemy(e);
          }
          break;
        }
      }
    }

    const p = this.player;
    for (const pu of this.pickups) {
      if (pu.life > 0 && circlesHit(p, p.radius * 1.5, pu, pu.radius)) {
        pu.life = 0;
        this.collect(pu.kind);
      }
    }

    if (p.invuln <= 0) {
      const pr = p.radius * 0.8;
      const hitEnemy = this.enemies.some(
        (e) => e.active && !dead.has(e) && circlesHit(p, pr, e, e.radius * 0.85),
      );
      const hitShot = this.shots.some((s) => circlesHit(p, pr, s, s.radius * 0.8));
      const hitBoss = this.boss?.parts().some((part) => circlesHit(p, pr, part, part.r)) ?? false;
      if (hitEnemy || hitShot || hitBoss) {
        if (!this.playerHit(dead)) return;
      }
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

  /** Returns false if the game ended. */
  private playerHit(dead: Set<Enemy>): boolean {
    const p = this.player;
    if (p.shield) {
      p.shield = false;
      p.invuln = 1.2;
      this.particles.burst(p.x, p.y, COLORS.shield, 60, { speed: 500, life: 0.6 });
      this.grid.impulse(p.x, p.y, 220, 800);
      this.shake(0.4);
      this.sfx.explode();
    } else {
      this.lives -= 1;
      this.explodePlayer();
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
