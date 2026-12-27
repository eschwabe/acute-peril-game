import type { Arena } from './arena';
import { BULLET, COLORS, DASH, PLAYER, POWERUP, UPGRADE, WELL } from './config';
import { tell, type Cues } from './effects';
import { Bullet, Echo, Wingman, type Player, type ShipState } from './entities';
import { prune } from './arena';
import type { GravityWell } from './hazards';
import { rand } from './math';
import type { Pilot, Steering } from './pilot';

/**
 * The ships and what goes along with them: dashes, guns, wingmen and trails,
 * and the wells that pull on them. A guest in co-op flies with this too.
 */
export class Flight {
  constructor(
    private readonly arena: Arena,
    private readonly cues: Cues,
    /** Does what a bomb does, apart from the blast itself. */
    private readonly clearScreen: () => void,
  ) {}

  /** Fly every ship: this browser's by `steer`, and a remote friend's to where it says it is. */
  update(
    dt: number,
    time: number,
    steer: (p: Pilot) => Steering,
    friend: ShipState | null = null,
  ): void {
    const { crew } = this.arena;
    const orders = crew.filter((p) => !p.remote).map((p) => ({ p, steering: steer(p) }));
    for (const { p, steering } of orders) this.tryDash(p, steering, dt);
    this.updateWells(dt, time);
    for (const { p, steering } of orders) this.fly(p, steering, dt);
    if (friend) this.follow(crew[1], friend, dt);
    this.updateBullets(dt);
  }

  updateEchoes(dt: number): void {
    this.arena.echoes = prune(this.arena.echoes, (e) => e.update(dt));
  }

  /** Bring a ship and its wingmen in line with its upgrades. */
  syncUpgrades({ ship, upgrades, wingmen }: Pilot): void {
    ship.speed = upgrades.shipSpeed;
    ship.dashRecharge = upgrades.dashCooldown;
    while (wingmen.length < upgrades.level('wingman')) {
      const w = new Wingman(ship, wingmen.length % 2 ? -1 : 1);
      wingmen.push(w);
      this.arena.layers.shots.addChild(w.gfx);
    }
  }

  /** A ship being hit. Returns true if a shield took it. */
  breakShip(pilot: Pilot): boolean {
    const p = pilot.ship;
    const { x, y } = p;
    const shielded = p.shield;
    p.shield = false;
    p.invuln = shielded ? 1.2 : PLAYER.invulnTime;
    if (shielded) {
      tell(
        this.cues,
        pilot,
        ['burst', x, y, COLORS.shield, 60, { speed: 500, life: 0.6 }],
        ['push', x, y, 220, 800],
        ['shake', 0.4],
        ['sound', 'explode'],
      );
    } else {
      this.cues.play(['crash', x, y, p.color]);
      // On the friend's screen this ship has the friend's color.
      if (!pilot.remote) this.cues.send(['crash', x, y, COLORS.friend]);
    }
    return shielded;
  }

  /** Clear the screen: every enemy and enemy shot, plus heavy boss damage. */
  bomb(pilot: Pilot): void {
    pilot.bombs -= 1;
    const { x, y } = pilot.ship;
    tell(
      this.cues,
      pilot,
      ['burst', x, y, 0xffffff, 120, { speed: 1100, life: 1, length: 1.6 }],
      ['push', x, y, 900, 1600],
      ['shake', 0.7],
      ['flash', 0.6],
      ['sound', 'explode', 1],
    );
    for (const w of this.arena.wells) w.close();
    this.clearScreen();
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
    const { ship } = p;
    const charging = ship.dashCharge < 1;
    ship.update(dt, move.x, move.y, aim);
    if (p === this.arena.me && charging && ship.dashCharge >= 1) {
      this.cues.play(['sound', 'dashReady']);
    }
    p.firing = fire && !ship.dashing;
    this.attend(p, dt);
    if (bomb && p.bombs > 0) this.bomb(p);
  }

  /** Move a ship flown in the friend's browser. */
  private follow(p: Pilot, state: ShipState, dt: number): void {
    if (state.dashing && !p.ship.dashed) this.startDash(p);
    p.ship.follow(state);
    p.firing = state.firing;
    this.attend(p, dt);
  }

  /** Everything that goes along with a ship: its trail, wingmen, power-ups and guns. */
  private attend(p: Pilot, dt: number): void {
    const { ship, powers } = p;
    if (ship.dashed) this.dashTrail(ship);
    else this.shipTrail(p, dt);
    for (const w of p.wingmen) w.update(dt, ship);

    powers.spread = Math.max(0, powers.spread - dt);
    powers.rapid = Math.max(0, powers.rapid - dt);

    p.fireCooldown -= dt;
    if (p.firing && p.fireCooldown <= 0) {
      p.fireCooldown = powers.rapid > 0 ? POWERUP.rapidInterval : BULLET.fireInterval;
      this.fire(p);
    }
  }

  private fire(pilot: Pilot): void {
    const p = pilot.ship;
    const spreads = pilot.powers.spread > 0 ? [-POWERUP.spreadAngle, 0, POWERUP.spreadAngle] : [0];
    const nose = p.radius * 1.4;
    for (const off of spreads) {
      const a = p.angle + off + rand(-0.03, 0.03);
      this.shoot(pilot, p.x + Math.cos(p.angle) * nose, p.y + Math.sin(p.angle) * nose, a);
    }
    if (pilot.shotCount++ % UPGRADE.wingmanShots === 0) {
      for (const w of pilot.wingmen) this.shoot(pilot, w.x, w.y, p.angle + rand(-0.03, 0.03));
    }
    this.cues.play(['sound', 'shoot']);
  }

  /** Add one of a player's shots, with their upgrades. */
  private shoot({ ship, upgrades, remote }: Pilot, x: number, y: number, angle: number): void {
    const b = new Bullet(
      x,
      y,
      Math.cos(angle) * BULLET.speed + ship.vx * 0.3,
      Math.sin(angle) * BULLET.speed + ship.vy * 0.3,
    );
    b.ghost = remote;
    b.bounces = upgrades.level('ricochet');
    b.pierce = upgrades.level('piercer');
    this.arena.addBullet(b);
  }

  private updateBullets(dt: number): void {
    this.arena.bullets = prune(this.arena.bullets, (b) => {
      const alive = b.update(dt);
      if (b.hitWall) {
        // Sparks fly back into the arena; a bounced shot already points there.
        const angle = alive ? Math.atan2(b.vy, b.vx) : Math.atan2(-b.vy, -b.vx);
        const options = { speed: 250, life: 0.3, angle, spread: 2.2 };
        this.cues.play(['burst', b.x, b.y, COLORS.bullet, 6, options]);
      }
      return alive;
    });
  }

  private startDash({ ship: p, dashHits }: Pilot): void {
    dashHits.clear();
    this.cues.play(['burst', p.x, p.y, COLORS.dash, 24, { speed: 420, life: 0.4 }]);
    this.cues.play(['push', p.x, p.y, 160, 500]);
    this.cues.play(['shake', 0.15]);
    this.cues.play(['sound', 'dash']);
  }

  /** Echoes of the ship and sparks along the stretch dashed this frame. */
  private dashTrail(p: Player): void {
    const dx = p.x - p.from.x;
    const dy = p.y - p.from.y;
    const sparks = { speed: 260, life: 0.4, angle: Math.atan2(-dy, -dx), spread: 1 };
    const steps = Math.max(1, Math.round(Math.hypot(dx, dy) / 30));
    for (let i = 0; i < steps; i++) {
      const x = p.from.x + (dx * i) / steps;
      const y = p.from.y + (dy * i) / steps;
      this.arena.addEcho(new Echo(x, y, p.angle, p.color));
      this.cues.play(['burst', x, y, COLORS.dash, 4, sparks]);
    }
    this.cues.play(['push', p.x, p.y, 110, 220]);
  }

  private shipTrail(pilot: Pilot, dt: number): void {
    const p = pilot.ship;
    const speed = Math.hypot(p.vx, p.vy);
    pilot.trailTimer -= dt;
    if (speed < 60 || pilot.trailTimer > 0) return;
    pilot.trailTimer = 0.02;
    const back = Math.atan2(-p.vy, -p.vx);
    const x = p.x + Math.cos(back) * 10;
    const y = p.y + Math.sin(back) * 10;
    const options = { speed: 160, life: 0.35, angle: back, spread: 0.6, length: 0.6 };
    this.cues.play(['burst', x, y, 0xff9a3c, 2, options]);
    this.cues.play(['push', p.x, p.y, 70, 25 * dt * 60]);
  }

  /** Age the wells and let them pull on everything loose in the arena. */
  private updateWells(dt: number, time: number): void {
    const { arena } = this;
    arena.wells = arena.wells.filter((w) => {
      if (w.update(dt, time)) return true;
      w.gfx.destroy({ children: true });
      return false;
    });
    for (const w of arena.wells) {
      if (!w.active) continue;
      this.cues.play(['push', w.x, w.y, WELL.reach, -WELL.gridPull * dt]);
      if (Math.random() < dt * 40) this.wellSpark(w);
      for (const p of arena.ships) {
        if (p.dashing) continue;
        const g = w.pull(p, WELL.shipPull);
        p.vx += g.x * dt;
        p.vy += g.y * dt;
      }
      for (const b of arena.bullets) {
        if (w.bend(b, WELL.shotPull, dt)) b.gfx.rotation = Math.atan2(b.vy, b.vx);
        if (w.swallows(b, 0)) b.life = 0;
      }
      for (const s of arena.shots) {
        w.bend(s, WELL.shotPull * 0.1, dt);
        if (w.swallows(s, 0)) s.life = 0;
      }
      for (const o of [...arena.enemies.filter((e) => e.active), ...arena.shards]) {
        const g = w.pull(o, WELL.drift);
        o.x += g.x * dt;
        o.y += g.y * dt;
      }
      for (const s of arena.shards) if (w.swallows(s, 0)) s.life = 0;
      this.swallowEnemies(w);
    }
  }

  /** A spark that spirals in from around a well. */
  private wellSpark(w: GravityWell): void {
    const a = rand(0, Math.PI * 2);
    const d = rand(90, 170);
    const options = { speed: 420, life: 0.6, angle: a + Math.PI * 0.8, spread: 0.2 };
    this.cues.play(['burst', w.x + Math.cos(a) * d, w.y + Math.sin(a) * d, WELL.color, 1, options]);
  }

  /** Enemies that drift into a well's core are gone, without points or shards. */
  private swallowEnemies(w: GravityWell): void {
    this.arena.enemies = prune(this.arena.enemies, (e) => {
      if (!e.active || !w.swallows(e, 0)) return true;
      this.arena.tally(e);
      this.cues.show(['boom', e.id, e.x, e.y, e.color, true]);
      return false;
    });
  }
}
