import type { Container } from 'pixi.js';
import type { Boss } from './bosses';
import { ARENA, COLORS, ENEMY, SHARD, WAVES } from './config';
import { Enemy, type EnemyKind } from './enemies';
import { Bullet, EnemyShot, type Echo, type Player } from './entities';
import { FIELD } from './field';
import type { GravityWell } from './hazards';
import { dist2, rand, type Vec } from './math';
import { Pilot } from './pilot';
import type { PowerUp } from './powerups';
import { Shard } from './shards';

/** Where things in the arena are drawn, bottom to top. */
export interface Layers {
  pickups: Container;
  enemies: Container;
  shots: Container;
  ships: Container;
}

/** Keep the things that `alive` says are still there, and take the rest off the screen. */
export function prune<T extends { gfx: { destroy(): void } }>(
  things: T[],
  alive: (t: T) => boolean,
): T[] {
  return things.filter((t) => {
    if (alive(t)) return true;
    t.gfx.destroy();
    return false;
  });
}

/** Everything in the arena, and how it gets there and goes. */
export class Arena {
  /** Everyone flying in this run. This browser's player comes first. */
  readonly crew = [new Pilot()];
  bullets: Bullet[] = [];
  shots: EnemyShot[] = [];
  enemies: Enemy[] = [];
  pickups: PowerUp[] = [];
  shards: Shard[] = [];
  echoes: Echo[] = [];
  wells: GravityWell[] = [];
  boss: Boss | null = null;
  /** Multiplies the speed of enemies as they spawn. */
  speedScale = 1;
  /** Enemies planned by the current wave that are gone. */
  kills = 0;

  constructor(readonly layers: Layers) {
    layers.ships.addChild(this.me.ship.gfx);
  }

  /** This browser's player. */
  get me(): Pilot {
    return this.crew[0];
  }

  get ships(): Player[] {
    return this.crew.map((p) => p.ship);
  }

  /** A friend who dropped out of this run, with their upgrades, in case they return. */
  private benched: Pilot | null = null;

  /**
   * Add a second ship to the crew. It joins in from the next run, unless it
   * is a friend coming back to this one.
   */
  addFriend(remote: boolean): void {
    if (this.crew.length > 1) return;
    if (this.benched) {
      this.crew.push(this.benched);
      this.benched = null;
      return;
    }
    const friend = new Pilot(COLORS.friend, remote);
    this.crew.push(friend);
    this.layers.ships.addChild(friend.ship.gfx);
  }

  /** Take the friend's ship out of the run, but keep it for their return. */
  benchFriend(): void {
    const [friend] = this.crew.splice(1);
    friend?.hide();
    this.benched = friend ?? null;
  }

  removeFriend(): void {
    this.clearBench();
    for (const p of this.crew.splice(1)) p.ship.gfx.destroy({ children: true });
  }

  /** True if a friend has been part of this run, even if they are gone now. */
  get shared(): boolean {
    return this.crew.length > 1 || !!this.benched;
  }

  private clearBench(): void {
    for (const w of this.benched?.wingmen ?? []) w.gfx.destroy();
    this.benched?.ship.gfx.destroy({ children: true });
    this.benched = null;
  }

  /** Empty the arena, leaving only the ships. */
  clear(): void {
    const all = [this.enemies, this.bullets, this.shots, this.pickups, this.shards, this.echoes];
    for (const things of all) for (const t of things) t.gfx.destroy();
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
    this.boss = null;
    this.clearBench();
    FIELD.reset();
  }

  /** Move on the things that no player or enemy steers. */
  updateLoose(dt: number, time: number): void {
    this.shots = prune(this.shots, (s) => s.update(dt));
    this.pickups = prune(this.pickups, (p) => p.update(dt, time));
    this.shards = prune(this.shards, (s) => {
      const { ship, upgrades } = this.catcher(s);
      return s.update(dt, time, ship, upgrades.magnetRadius);
    });
  }

  updateEnemies(dt: number, time: number): void {
    const ctx = { players: this.ships, bullets: this.bullets, time };
    for (const e of this.enemies) e.update(dt, ctx);
  }

  /** The pilot a shard would fly to: the nearest, allowing for their magnets. */
  private catcher(s: Shard): Pilot {
    const reach = (p: Pilot) => dist2(s, p.ship) / p.upgrades.magnetRadius ** 2;
    return this.crew.reduce((a, b) => (reach(b) < reach(a) ? b : a));
  }

  /** A random spot that isn't close to a ship. */
  randomSpawnPoint(): Vec {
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

  spawnEnemy(kind: EnemyKind, x: number, y: number, spawnTime?: number): Enemy | null {
    if (this.enemies.length >= WAVES.maxEnemies) return null;
    const e = new Enemy(kind, FIELD.clampX(x, 40), FIELD.clampY(y, 40), spawnTime, this.speedScale);
    this.enemies.push(e);
    this.layers.enemies.addChild(e.gfx);
    return e;
  }

  addBullet(b: Bullet): void {
    this.bullets.push(b);
    this.layers.shots.addChild(b.gfx);
  }

  addShot(x: number, y: number, vx: number, vy: number): void {
    const s = new EnemyShot(x, y, vx, vy);
    this.shots.push(s);
    this.layers.shots.addChild(s.gfx);
  }

  addPickup(p: PowerUp): void {
    this.pickups.push(p);
    this.layers.pickups.addChild(p.gfx);
  }

  addEcho(e: Echo): void {
    this.echoes.push(e);
    this.layers.pickups.addChild(e.gfx);
  }

  addWell(w: GravityWell): void {
    this.wells.push(w);
    this.layers.pickups.addChild(w.gfx);
  }

  dropShards(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const s = new Shard(x, y);
      this.shards.push(s);
      this.layers.pickups.addChild(s.gfx);
    }
    while (this.shards.length > SHARD.max) this.shards.shift()?.gfx.destroy();
  }

  /** Count a planned enemy's death toward the level meter. */
  tally(e: Enemy): void {
    if (!e.tally) return;
    e.tally = false;
    this.kills += 1;
  }

  /** Take destroyed enemies away. */
  bury(dead: Set<Enemy>): void {
    if (dead.size) this.enemies = prune(this.enemies, (e) => !dead.has(e));
  }

  /** Take shots that hit something away. */
  dropSpent(spent: Set<Bullet>): void {
    if (spent.size) this.bullets = prune(this.bullets, (b) => !spent.has(b));
  }

  clearShots(): void {
    this.shots = prune(this.shots, () => false);
  }
}
