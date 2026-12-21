import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters';
import { Sfx } from './audio';
import { ARENA, BULLET, COLORS, ENEMY, FX, PLAYER, SPAWN } from './config';
import { Bullet, Enemy, Player, type EnemyKind } from './entities';
import { WarpGrid } from './grid';
import { Input } from './input';
import { Particles } from './particles';
import { circlesHit, dist2, rand } from './math';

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
  private readonly hud = new Container();
  private readonly scoreText: Text;
  private readonly livesText: Text;
  private readonly overlay = new Container();
  private readonly overlayDim = new Graphics();
  private readonly overlayTitle: Text;
  private readonly overlayBody: Text;

  private player = new Player();
  private bullets: Bullet[] = [];
  private enemies: Enemy[] = [];

  private state: State = 'title';
  private score = 0;
  private lives = PLAYER.lives;
  private time = 0;
  private elapsed = 0;
  private fireCooldown = 0;
  private spawnTimer = 0;
  private spawnInterval = SPAWN.startInterval;
  private overTimer = 0;
  private trauma = 0;
  private worldX = 0;
  private worldY = 0;
  private trailTimer = 0;

  constructor(private readonly app: Application) {
    this.input = new Input(app.canvas);

    this.particles = new Particles(app.renderer);
    // Bloom makes every bright line glow, which gives the neon look. The grid
    // stays outside the bloom so it reads as a dim backdrop.
    const glowLayer = new Container();
    glowLayer.addChild(
      this.particles.container,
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
    this.livesText = new Text({ text: '', style: hudStyle });
    this.livesText.anchor.set(1, 0);
    this.hud.addChild(this.scoreText, this.livesText);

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
    this.overlay.addChild(this.overlayDim, this.overlayTitle, this.overlayBody);

    app.stage.addChild(this.world, this.hud, this.overlay);

    this.showOverlay(
      'ACUTE PERIL',
      'WASD to move  ·  mouse to aim  ·  hold click to fire\nP to pause  ·  M to mute\n\nClick to start',
    );
    this.updateHud();
    this.layout();
    window.addEventListener('resize', () => this.layout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    app.ticker.add((ticker) => this.tick(Math.min(ticker.deltaMS / 1000, 1 / 20)));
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
    this.livesText.position.set(right, 16);
    this.overlayDim.clear().rect(0, 0, w, h).fill({ color: COLORS.background, alpha: 0.6 });
    this.overlayTitle.position.set(w / 2, h / 2 - 60);
    this.overlayBody.position.set(w / 2, h / 2 + 10);
  }

  private showOverlay(title: string, body: string): void {
    this.overlayTitle.text = title;
    this.overlayBody.text = body;
    this.overlay.visible = true;
  }

  private updateHud(): void {
    this.scoreText.text = `SCORE ${this.score.toString().padStart(6, '0')}`;
    this.livesText.text = `${'▲ '.repeat(Math.max(0, this.lives)).trim()}`;
  }

  private start(): void {
    for (const e of this.enemies) e.gfx.destroy();
    for (const b of this.bullets) b.gfx.destroy();
    this.enemies = [];
    this.bullets = [];
    this.score = 0;
    this.lives = PLAYER.lives;
    this.elapsed = 0;
    this.fireCooldown = 0;
    this.spawnTimer = 1;
    this.spawnInterval = SPAWN.startInterval;
    this.particles.clear();
    this.trauma = 0;
    this.player.reset();
    this.player.gfx.visible = true;
    this.sfx.start();
    this.overlay.visible = false;
    this.state = 'playing';
    this.updateHud();
  }

  private pause(): void {
    this.state = 'paused';
    this.showOverlay('PAUSED', 'Press P or click to resume');
  }

  private resume(): void {
    this.state = 'playing';
    this.overlay.visible = false;
  }

  private gameOver(): void {
    this.state = 'over';
    this.overTimer = 0;
    this.player.gfx.visible = false;
    this.sfx.gameOver();
    this.showOverlay('GAME OVER', `Score ${this.score}\n\nClick to play again`);
  }

  private tick(dt: number): void {
    this.time += dt;
    const input = this.input;
    const pauseKey = input.justPressed('KeyP') || input.justPressed('Escape');
    if (input.clicked || input.anyKeyPressed) this.sfx.unlock();
    if (input.justPressed('KeyM')) this.sfx.toggleMute();

    switch (this.state) {
      case 'title':
        if (input.clicked || input.justPressed('Space') || input.justPressed('Enter')) this.start();
        break;
      case 'paused':
        if (pauseKey || input.clicked) this.resume();
        break;
      case 'over':
        // Short delay so a held fire button doesn't restart instantly.
        this.overTimer += dt;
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
    }
    this.grid.draw();
    this.applyShake();
    this.player.sync(this.time);
    input.endFrame();
  }

  private updatePlaying(dt: number): void {
    const input = this.input;
    this.elapsed += dt;

    const mx =
      (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) -
      (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0);
    const my =
      (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0) -
      (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0);
    const aim = this.world.toLocal({ x: input.mouseX, y: input.mouseY });
    this.player.update(dt, mx, my, aim);
    this.shipTrail(dt);

    this.fireCooldown -= dt;
    if (input.mouseDown && this.fireCooldown <= 0) {
      this.fireCooldown = BULLET.fireInterval;
      this.fire();
    }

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

    this.spawnInterval = Math.max(
      SPAWN.minInterval,
      SPAWN.startInterval * SPAWN.rampPerSecond ** this.elapsed,
    );
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.spawnInterval;
      // Spawn in small groups once the game heats up.
      const count = 1 + (Math.random() < Math.min(0.5, this.elapsed / 90) ? 2 : 0);
      for (let i = 0; i < count; i++) this.spawnEnemy();
    }

    this.updateEnemies(dt);
    this.handleCollisions();
  }

  private fire(): void {
    const p = this.player;
    const a = p.angle + rand(-0.03, 0.03);
    const nose = p.radius * 1.4;
    const b = new Bullet(
      p.x + Math.cos(a) * nose,
      p.y + Math.sin(a) * nose,
      Math.cos(a) * BULLET.speed + p.vx * 0.3,
      Math.sin(a) * BULLET.speed + p.vy * 0.3,
    );
    this.bullets.push(b);
    this.bulletLayer.addChild(b.gfx);
    this.sfx.shoot();
  }

  /** Exhaust sparks out the back of the ship while it moves. */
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

  private explodeEnemy(e: Enemy): void {
    this.particles.burst(e.x, e.y, e.color, FX.enemyBurst, { speed: 480, life: 0.8 });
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

  private spawnEnemy(): void {
    if (this.enemies.length >= SPAWN.maxEnemies) return;
    const seekerChance = Math.min(0.6, 0.2 + this.elapsed / 120);
    const kind: EnemyKind = Math.random() < seekerChance ? 'seeker' : 'drifter';
    const margin = 40;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 12; tries++) {
      x = rand(margin, ARENA.width - margin);
      y = rand(margin, ARENA.height - margin);
      if (dist2({ x, y }, this.player) > ENEMY.minSpawnDistance ** 2) break;
    }
    const e = new Enemy(kind, x, y);
    this.enemies.push(e);
    this.enemyLayer.addChild(e.gfx);
    this.sfx.spawn();
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) e.update(dt, this.player, this.time);
  }

  private handleCollisions(): void {
    const dead = new Set<Enemy>();
    const spent = new Set<Bullet>();
    for (const b of this.bullets) {
      for (const e of this.enemies) {
        if (!e.active || dead.has(e)) continue;
        if (circlesHit(b, b.radius, e, e.radius)) {
          dead.add(e);
          spent.add(b);
          this.score += e.score;
          this.explodeEnemy(e);
          break;
        }
      }
    }

    const p = this.player;
    if (p.invuln <= 0) {
      const hit = this.enemies.some(
        (e) => e.active && !dead.has(e) && circlesHit(p, p.radius * 0.8, e, e.radius * 0.85),
      );
      if (hit) {
        this.lives -= 1;
        this.explodePlayer();
        if (this.lives <= 0) {
          this.updateHud();
          this.gameOver();
          return;
        }
        // Clear the area around the ship so the player gets a fair restart.
        for (const e of this.enemies) {
          if (dead.has(e) || dist2(e, p) >= PLAYER.clearRadius ** 2) continue;
          dead.add(e);
          this.particles.burst(e.x, e.y, e.color, 20, { speed: 380, life: 0.6 });
        }
        p.invuln = PLAYER.invulnTime;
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
    this.updateHud();
  }
}
