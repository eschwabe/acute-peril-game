import { bossSpark, touchesDanger } from '../game/combat';
import { DASH } from '../game/config';
import type { Bullet } from '../game/entities';
import { FIELD } from '../game/field';
import { GravityWell } from '../game/hazards';
import { circlesHit, pathHit } from '../game/math';
import type { Pilot, Steering } from '../game/pilot';
import { partHit } from '../game/bosses';
import type { UpgradeId } from '../game/upgrades';
import {
  isNews,
  noNews,
  shipState,
  type GuestInfo,
  type HostInfo,
  type PilotState,
  type Table,
} from './coop';
import { spritesAt } from './frame';
import type { Link } from './link';
import { beamsAt, type Copy, type Mirror } from './mirror';
import { Peer } from './peer';
import { SPRITE_KINDS } from './sprites';

/**
 * The guest's side of co-op: our own ship flies among copies of everything the
 * host moves, and the host hears what it hits.
 */
export class Guest {
  readonly peer: Peer<HostInfo, GuestInfo>;
  /** The host's latest word on the run. */
  news: HostInfo | null = null;
  /** The host's run that this is about; 0 before its first message, which starts one. */
  private run = 0;
  /** What to tell the host. */
  private orders = noNews(0);
  /** Bombs and crashes this run, to compare with what the host has seen. */
  private spent = { bombs: 0, crashes: 0 };

  constructor(
    link: Link,
    private readonly table: Table,
    private readonly mirror: Mirror,
  ) {
    this.peer = new Peer(link);
  }

  get hasNews(): boolean {
    return isNews(this.orders);
  }

  ask(what: GuestInfo['ask']): void {
    this.orders.ask = what;
  }

  pick(id: UpgradeId): void {
    this.orders.pick = id;
  }

  read(now: number): void {
    for (const info of this.peer.read(now)) this.hear(info);
  }

  send(): void {
    this.peer.send(shipState(this.table.run.arena.me), this.orders);
    this.orders = noNews(this.run);
  }

  /** Fly our own ship. Returns false before the host's arena is known. */
  update(dt: number, time: number, now: number, steer: (p: Pilot) => Steering): boolean {
    const moment = this.peer.moment(now);
    if (!moment) return false;
    const { arena, flight } = this.table.run;
    const sprites = spritesAt(moment);
    this.mirror.update(sprites, beamsAt(moment), time);
    for (const s of sprites) {
      if (SPRITE_KINDS[s.kind]?.type !== 'well') continue;
      const known = arena.wells.find((w) => w.id === s.id);
      if (known && !s.active) known.close();
      if (!known && s.active) arena.addWell(new GravityWell(s.x, s.y, s.id));
    }
    flight.update(dt, time, steer, this.peer.ship(now));
    this.handleCollisions();
    return true;
  }

  /** Our bomb went off. The host does the rest, but here everything goes at once. */
  bomb(): void {
    this.spent.bombs += 1;
    this.orders.bombs += 1;
    for (const e of this.mirror.enemies) this.destroyCopy(e, true);
    for (const s of this.mirror.shots) this.mirror.destroy(s);
  }

  /** Catch up with the host. */
  private hear(info: HostInfo): void {
    const { table, mirror } = this;
    if (info.run !== this.run) {
      this.run = info.run;
      this.orders = noNews(info.run);
      this.spent = { bombs: 0, crashes: 0 };
      table.begin(info.statsRun);
    }
    this.news = info;
    const { arena, score, director } = table.run;
    score.points = info.score;
    score.lives = info.lives;
    [score.multiplier.value, score.multiplier.shards] = info.multiplier;
    director.level = info.level;
    FIELD.follow(info.walls);
    const [me, friend] = arena.crew;
    this.syncPilot(friend, info.host);
    this.syncPilot(me, info.guest);
    // The host may not know yet about the latest of these.
    me.bombs -= this.spent.bombs - info.seen.bombs;
    me.ship.shield &&= this.spent.crashes === info.seen.crashes;
    for (const e of info.effects) {
      if (e[0] !== 'boom' || !mirror.knew(e[1])) table.play(e);
    }
    if (info.state === table.state) return;
    if (info.state === 'paused') table.pause();
    else if (info.state === 'pick') table.openPicker();
    else if (info.state === 'over') table.gameOver();
    else if (table.state === 'pick') table.closePicker();
    else table.resume();
  }

  private syncPilot(p: Pilot, s: PilotState): void {
    p.bombs = s.bombs;
    p.ship.shield = s.shield;
    p.powers = { ...s.powers };
    p.upgrades.held = s.upgrades;
    this.table.run.flight.syncUpgrades(p);
  }

  private handleCollisions(): void {
    const { mirror } = this;
    const { arena, flight } = this.table.run;
    const { me } = arena;
    this.landShots();
    if (me.ship.dashed) this.dashThrough(me);
    if (me.ship.safe) return;
    const dangers = {
      enemies: mirror.enemies.filter((e) => e.active),
      shots: mirror.shots,
      parts: mirror.parts.map((p) => ({ x: p.x, y: p.y, r: p.shape.contact })),
      beams: mirror.beams,
      wells: arena.wells,
    };
    if (!touchesDanger(me.ship, dangers)) return;
    flight.breakShip(me);
    this.spent.crashes += 1;
    this.orders.crashes += 1;
  }

  private landShots(): void {
    const { mirror } = this;
    const { arena } = this.table.run;
    const spent = new Set<Bullet>();
    for (const b of arena.bullets) {
      const part = partHit(mirror.parts, b, b.radius);
      if (part) {
        spent.add(b);
        this.table.play(bossSpark(b));
        if (!b.ghost && !part.shape.stops) this.orders.hits.push([part.id, 1]);
        continue;
      }
      for (const e of mirror.enemies) {
        if (!e.active || b.struck.has(e) || !circlesHit(b, b.radius, e, e.radius)) continue;
        b.struck.add(e);
        if (!b.ghost) this.hitCopy(e, 1);
        if (b.pierce-- <= 0) {
          spent.add(b);
          break;
        }
      }
    }
    arena.dropSpent(spent);
  }

  private dashThrough({ ship, dashHits }: Pilot): void {
    for (const p of this.mirror.parts) {
      if (p.shape.stops || dashHits.has(p)) continue;
      if (!pathHit(ship.from, ship, DASH.radius, p, p.radius)) continue;
      dashHits.add(p);
      this.orders.hits.push([p.id, DASH.bossDamage]);
      this.table.play(['shake', 0.2]);
    }
    for (const e of this.mirror.enemies) {
      if (e.active && pathHit(ship.from, ship, DASH.radius, e, e.radius)) this.hitCopy(e, e.hp);
    }
  }

  /** Damage an enemy here, and let the host know. */
  private hitCopy(e: Copy, damage: number): void {
    e.hp -= damage;
    this.orders.hits.push([e.id, damage]);
    if (e.hp <= 0) this.destroyCopy(e, false);
  }

  private destroyCopy(e: Copy, quiet: boolean): void {
    this.table.play(['boom', e.id, e.x, e.y, e.kind.color, quiet]);
    this.mirror.destroy(e);
  }
}
