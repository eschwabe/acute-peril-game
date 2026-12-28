import { prune, type Arena } from './arena';
import { beamHits, partHit, type Beam, type BossHit, type BossPart } from './bosses';
import { BOMB, COLORS, DASH, PLAYER, POWERUP, SHARD } from './config';
import type { Cues, Effect } from './effects';
import type { Enemy } from './enemies';
import type { Bullet, Player } from './entities';
import { FIELD } from './field';
import type { Flight } from './flight';
import type { GravityWell } from './hazards';
import { circlesHit, dist2, pathHit, type Vec } from './math';
import type { Pilot } from './pilot';
import { POWER_COLORS, POWER_LABELS, PowerUp, type PowerKind } from './powerups';
import type { Score } from './score';

/** Everything that destroys a ship on contact. */
export interface Dangers {
  enemies: readonly (Vec & { radius: number })[];
  shots: readonly (Vec & { radius: number })[];
  parts: readonly BossPart[];
  beams: readonly Beam[];
  wells: readonly GravityWell[];
}

/** Is a ship touching anything that would destroy it? */
export function touchesDanger(p: Player, d: Dangers): boolean {
  const r = p.radius * 0.8;
  return (
    d.enemies.some((e) => circlesHit(p, r, e, e.radius * 0.85)) ||
    d.shots.some((s) => circlesHit(p, r, s, s.radius * 0.8)) ||
    d.parts.some((part) => circlesHit(p, r, part, part.shape.contact)) ||
    d.beams.some((b) => b.live && beamHits(b, p, r)) ||
    d.wells.some((w) => w.swallows(p, r * 0.5))
  );
}

/** What the players' shots can hit. Read again for each shot, as a kill can change both lists. */
export interface Targets<E, P> {
  readonly enemies: readonly E[];
  readonly parts: readonly P[];
}

/**
 * See what this frame's shots run into, and take the spent ones away. Hits by a
 * friend's shots only show, because the friend's browser decides on those.
 */
export function landShots<
  E extends Vec & { radius: number; hp: number; active: boolean },
  P extends BossPart,
>(
  arena: Arena,
  targets: Targets<E, P>,
  cues: Pick<Cues, 'play'>,
  hit: { enemy(e: E): void; part(p: P): void },
): void {
  const spent = new Set<Bullet>();
  for (const b of arena.bullets) {
    const part = partHit(targets.parts, b, b.radius);
    if (part) {
      spent.add(b);
      cues.play(['burst', b.x, b.y, 0xffffff, 3, { speed: 200, life: 0.2 }]);
      if (!b.ghost && !part.shape.stops) hit.part(part);
      continue;
    }
    for (const e of targets.enemies) {
      if (!e.active || e.hp <= 0 || b.struck.has(e)) continue;
      if (!circlesHit(b, b.radius, e, e.radius)) continue;
      b.struck.add(e);
      if (!b.ghost) hit.enemy(e);
      // A piercing shot carries on, even to another enemy this same frame.
      if (b.pierce-- <= 0) {
        spent.add(b);
        break;
      }
    }
  }
  arena.dropSpent(spent);
}

/** What hits what, and what that costs or earns. A guest leaves this to the host. */
export class Combat {
  constructor(
    private readonly arena: Arena,
    private readonly score: Score,
    private readonly flight: Flight,
    private readonly cues: Cues,
    private readonly gameOver: () => void,
  ) {}

  handleCollisions(): void {
    const { arena } = this;
    const dead = new Set<Enemy>();
    const targets = {
      get enemies() {
        return arena.enemies;
      },
      get parts() {
        return arena.boss?.standing ?? [];
      },
    };
    landShots(arena, targets, this.cues, {
      enemy: (e) => {
        if (!e.damage()) return;
        dead.add(e);
        this.killEnemy(e);
      },
      part: (p) => this.strikeBoss(p.id, 1),
    });

    for (const pilot of arena.crew) {
      const p = pilot.ship;
      if (p.dashed && !pilot.remote) this.dashThrough(pilot, dead);
      for (const pu of arena.pickups) {
        if (pu.life > 0 && pathHit(p.from, p, p.radius * 1.5, pu, pu.radius)) {
          pu.life = 0;
          this.collect(pilot, pu.kind);
        }
      }
    }

    this.collectShards();

    const dangers: Dangers = {
      enemies: arena.enemies.filter((e) => e.active && !dead.has(e)),
      shots: arena.shots,
      parts: arena.boss?.standing ?? [],
      beams: arena.boss?.beams ?? [],
      wells: arena.wells,
    };
    for (const pilot of arena.crew) {
      // A friend's own browser says when they are hit.
      if (pilot.remote || pilot.ship.safe) continue;
      if (touchesDanger(pilot.ship, dangers) && !this.playerHit(pilot, dead)) return;
    }
    arena.bury(dead);
  }

  /** Hits that a friend's browser reported, by the id of an enemy or a boss part. */
  strike(hits: readonly [id: number, damage: number][]): void {
    const { arena } = this;
    const dead = new Set<Enemy>();
    for (const [id, damage] of hits) {
      const e = arena.enemies.find((o) => o.id === id);
      if (!e) {
        this.strikeBoss(id, damage);
      } else if (e.active && !dead.has(e) && e.damage(damage)) {
        dead.add(e);
        this.killEnemy(e);
      }
    }
    arena.bury(dead);
  }

  /** A friend's browser says their ship was hit. */
  crash(pilot: Pilot): void {
    const cleared = new Set<Enemy>();
    if (this.playerHit(pilot, cleared)) this.arena.bury(cleared);
  }

  /** Destroy every enemy for its points, as when a boss falls. */
  clearEnemies(): void {
    // Skip points for any already shot down this frame.
    this.sweep((e) => e.hp > 0);
  }

  /** The part of a bomb that happens in the arena. */
  bombBlast(): void {
    this.sweep((e) => e.active);
    this.arena.clearShots();
    const { boss } = this.arena;
    if (boss) for (const hit of boss.bomb(BOMB.bossDamage)) this.onBossHit(hit);
  }

  private strikeBoss(part: number, damage: number): void {
    const { boss } = this.arena;
    if (boss) this.onBossHit(boss.strike(part, damage));
  }

  onBossHit({ destroyed: d }: BossHit): void {
    if (!d) return;
    const { arena, cues } = this;
    this.score.add(d.score);
    arena.dropShards(d.x, d.y, d.final ? SHARD.bossFinal : SHARD.bossPart);
    if (!d.final) {
      cues.show(['burst', d.x, d.y, d.color, 50, { speed: 520, life: 0.9 }]);
      cues.show(['push', d.x, d.y, 180, 700]);
      cues.show(['shake', 0.3]);
      cues.show(['sound', 'explode']);
      return;
    }
    // Boss defeated.
    cues.show(['burst', d.x, d.y, d.color, 300, { speed: 1000, life: 1.8, length: 1.6 }]);
    cues.show(['burst', d.x, d.y, 0xffffff, 80, { speed: 700, life: 1 }]);
    cues.show(['push', d.x, d.y, 700, 2000]);
    cues.show(['shake', 1]);
    cues.show(['flash', 0.5]);
    cues.show(['sound', 'explode', 1]);
    arena.boss?.gfx.destroy({ children: true });
    arena.boss = null;
    FIELD.open();
    cues.show(['mood', 1]);
    arena.clearShots();
    // Its minions go down with it, so the level ends on the boss.
    this.clearEnemies();
    this.score.lives += 1;
    cues.show(['banner', 'BOSS DESTROYED', COLORS.player, '+1 ▲', true]);
    arena.addPickup(PowerUp.random(d.x - 40, d.y));
    arena.addPickup(PowerUp.random(d.x + 40, d.y));
  }

  collect(p: Pilot, kind: PowerKind): void {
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
    // Only for whoever picked it up.
    const news: Effect[] = [
      ['banner', POWER_LABELS[kind], POWER_COLORS[kind], '', false],
      ['sound', 'start'],
    ];
    for (const e of news) {
      if (p.remote) this.cues.send(e);
      else this.cues.play(e);
    }
  }

  /** Destroy every enemy along this frame's stretch of a dash. */
  private dashThrough({ ship: p, dashHits }: Pilot, dead: Set<Enemy>): void {
    const { boss } = this.arena;
    if (boss) {
      const hits = boss.ram(p.from, p, DASH.radius, DASH.bossDamage, dashHits);
      if (hits.length) this.cues.play(['shake', 0.2]);
      for (const hit of hits) this.onBossHit(hit);
    }
    for (const e of this.arena.enemies) {
      if (!e.active || dead.has(e) || !pathHit(p.from, p, DASH.radius, e, e.radius)) continue;
      e.damage(e.hp);
      dead.add(e);
      this.killEnemy(e);
    }
  }

  /** Score, effects, drops and splits for a destroyed enemy. */
  private killEnemy(e: Enemy): void {
    const { arena } = this;
    this.score.add(e.score);
    arena.dropShards(e.x, e.y, e.shards);
    arena.tally(e);
    this.cues.show(['boom', e.id, e.x, e.y, e.color, false]);
    if (e.kind === 'splitter') {
      for (let i = 0; i < 3; i++) arena.spawnEnemy('mite', e.x, e.y, 0.15);
    }
    if (e.kind !== 'mite' && Math.random() < POWERUP.dropChance) {
      arena.addPickup(PowerUp.random(e.x, e.y));
    }
  }

  /** Destroy every enemy at once, with points and shards for those that `count`. */
  private sweep(count: (e: Enemy) => boolean): void {
    const { arena } = this;
    for (const e of arena.enemies) {
      if (count(e)) {
        this.score.add(e.score);
        arena.dropShards(e.x, e.y, e.shards);
      }
      arena.tally(e);
      this.cues.show(['boom', e.id, e.x, e.y, e.color, true]);
      e.gfx.destroy();
    }
    arena.enemies = [];
  }

  private collectShards(): void {
    const { arena, cues } = this;
    const { multiplier } = this.score;
    const { ships } = arena;
    arena.shards = prune(arena.shards, (s) => {
      if (!ships.some((p) => pathHit(p.from, p, p.radius, s, s.radius))) return true;
      if (multiplier.add()) cues.show(['multiplier', multiplier.value, true]);
      else cues.show(['sound', 'shard', multiplier.progress]);
      return false;
    });
  }

  /** Returns false if the game ended. */
  private playerHit(pilot: Pilot, dead: Set<Enemy>): boolean {
    const { arena, score } = this;
    const p = pilot.ship;
    if (!this.flight.breakShip(pilot)) {
      score.lives -= 1;
      // Dying loses the multiplier.
      const had = score.multiplier.value > 1;
      score.multiplier.reset();
      if (had) this.cues.show(['multiplier', 1, false]);
      if (score.lives <= 0) {
        this.gameOver();
        return false;
      }
    }
    // Clear the area around the ship so the player gets a fair restart.
    for (const e of arena.enemies) {
      if (dead.has(e) || dist2(e, p) >= PLAYER.clearRadius ** 2) continue;
      dead.add(e);
      arena.tally(e);
      this.cues.show(['burst', e.x, e.y, e.color, 20, { speed: 380, life: 0.6 }]);
    }
    arena.shots = prune(arena.shots, (s) => dist2(s, p) >= PLAYER.clearRadius ** 2);
    return true;
  }
}
