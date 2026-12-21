import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import { ARENA, BULLET, COLORS, ENEMY, PLAYER, SPAWN } from './config';
import { Bullet, Enemy, Player, type EnemyKind } from './entities';
import { Input } from './input';
import { circlesHit, dist2, rand } from './math';

type State = 'title' | 'playing' | 'paused' | 'over';

const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export class Game {
  private readonly input: Input;
  private readonly world = new Container();
  private readonly arenaGfx = new Graphics();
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

  constructor(private readonly app: Application) {
    this.input = new Input(app.canvas);

    this.drawArena();
    this.world.addChild(this.arenaGfx, this.enemyLayer, this.bulletLayer, this.player.gfx);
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
      'WASD to move  ·  mouse to aim  ·  hold click to fire\nP to pause\n\nClick to start',
    );
    this.updateHud();
    this.layout();
    window.addEventListener('resize', () => this.layout());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    app.ticker.add((ticker) => this.tick(Math.min(ticker.deltaMS / 1000, 1 / 20)));
  }

  private drawArena(): void {
    const g = this.arenaGfx;
    const step = 40;
    for (let x = step; x < ARENA.width; x += step) g.moveTo(x, 0).lineTo(x, ARENA.height);
    for (let y = step; y < ARENA.height; y += step) g.moveTo(0, y).lineTo(ARENA.width, y);
    g.stroke({ width: 1, color: COLORS.arena, alpha: 0.35 });
    g.rect(0, 0, ARENA.width, ARENA.height).stroke({ width: 3, color: COLORS.arena });
  }

  /** Scale the arena to fit the window, leaving room for the HUD. */
  private layout(): void {
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const top = 56;
    const pad = 16;
    const scale = Math.min((w - pad * 2) / ARENA.width, (h - top - pad) / ARENA.height);
    this.world.scale.set(scale);
    this.world.position.set((w - ARENA.width * scale) / 2, top + (h - top - pad - ARENA.height * scale) / 2);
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
    this.player.reset();
    this.player.gfx.visible = true;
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
    this.showOverlay('GAME OVER', `Score ${this.score}\n\nClick to play again`);
  }

  private tick(dt: number): void {
    this.time += dt;
    const input = this.input;
    const pauseKey = input.justPressed('KeyP') || input.justPressed('Escape');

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
        if (this.overTimer > 0.8 && (input.clicked || input.justPressed('Space') || input.justPressed('Enter'))) {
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

    this.player.sync(this.time);
    input.endFrame();
  }

  private updatePlaying(dt: number): void {
    const input = this.input;
    this.elapsed += dt;

    const mx = (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) - (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0);
    const my = (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0) - (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0);
    const aim = this.world.toLocal({ x: input.mouseX, y: input.mouseY });
    this.player.update(dt, mx, my, aim);

    this.fireCooldown -= dt;
    if (input.mouseDown && this.fireCooldown <= 0) {
      this.fireCooldown = BULLET.fireInterval;
      this.fire();
    }

    this.bullets = this.bullets.filter((b) => {
      if (b.update(dt)) return true;
      b.gfx.destroy();
      return false;
    });

    this.spawnInterval = Math.max(SPAWN.minInterval, SPAWN.startInterval * SPAWN.rampPerSecond ** this.elapsed);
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
          break;
        }
      }
    }

    const p = this.player;
    if (p.invuln <= 0) {
      const hit = this.enemies.some((e) => e.active && !dead.has(e) && circlesHit(p, p.radius * 0.8, e, e.radius * 0.85));
      if (hit) {
        this.lives -= 1;
        if (this.lives <= 0) {
          this.updateHud();
          this.gameOver();
          return;
        }
        // Clear the area around the ship so the player gets a fair restart.
        for (const e of this.enemies) {
          if (dist2(e, p) < PLAYER.clearRadius ** 2) dead.add(e);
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
