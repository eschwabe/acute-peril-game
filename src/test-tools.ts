import type { App } from './app';
import { LEVELS } from './game/config';
import type { EnemyKind } from './game/enemies';
import { FIELD } from './game/field';
import type { Steering } from './game/pilot';
import { PowerUp, type PowerKind } from './game/powerups';
import type { UpgradeId } from './game/upgrades';

export type Peril = ReturnType<typeof testTools>;

declare global {
  interface Window {
    __peril: Peril;
  }
}

/**
 * Put helpers on `window.__peril`, for the end-to-end tests and for trying
 * levels quickly. The release build doesn't include this file.
 */
export function installTestTools(app: App): void {
  window.__peril = testTools(app);
}

function testTools(app: App) {
  const { run, coop, picker, stage, hud, pixi } = app;
  const { arena, score, director, combat } = run;

  /** Be in the middle of a run, starting one if need be. */
  const ensurePlaying = () => {
    if (app.state === 'title' || app.state === 'over') app.start();
    if (app.state === 'paused') app.resume();
  };

  const tools = {
    killAll: () => combat.clearEnemies(),
    spawn: (kind: EnemyKind, x: number, y: number) => !!arena.spawnEnemy(kind, x, y, 0),
    givePower: (kind: PowerKind) => combat.collect(arena.me, kind),
    /** Leave a power-up in the arena. */
    drop: (kind: PowerKind, x: number, y: number) => arena.addPickup(new PowerUp(kind, x, y)),
    /** Open the upgrade screen now, starting a run if there isn't one. */
    pick: () => {
      ensurePlaying();
      if (app.state === 'playing') app.openPicker();
    },
    /** Skip to this level's boss, starting a run if there isn't one. */
    skipToBoss: () => {
      ensurePlaying();
      if (app.state !== 'playing' || arena.boss || director.cleared) return;
      combat.clearEnemies();
      director.jump(director.level, LEVELS.waves + 1);
    },
    /**
     * Start a fresh run at a level and wave (its boss by default), with as
     * many random upgrades as a player would have by then.
     */
    goTo: (level: number, wave = LEVELS.waves + 1) => {
      picker.close();
      app.start();
      for (let i = 1; i < level; i++) run.applyUpgrade(arena.me, arena.me.upgrades.offer()[0]);
      director.jump(level, wave);
    },
    upgrade: (id: UpgradeId) => run.applyUpgrade(arena.me, id),
    hurtBoss: (damage: number) => {
      if (!arena.boss) return false;
      for (const hit of arena.boss.bomb(damage)) combat.onBossHit(hit);
      return true;
    },
    /** Start a run with a second ship, which `steer` flies. */
    startWithFriend: () => {
      arena.addFriend(false);
      app.start();
    },
    steer: (s: Partial<Steering>) => {
      app.friendSteering = { ...app.friendSteering, ...s };
    },
    upgradeFriend: (id: UpgradeId) => run.applyUpgrade(arena.crew[1], id),
    /** Run the game by hand, `frames` ticks at a time, with its clock stopped. */
    step: (frames: number, dt = 1 / 60) => {
      pixi.ticker.stop();
      for (let i = 0; i < frames; i++) app.tick(dt);
    },
    /** Like `step`, but with every enemy destroyed before each tick. */
    survive: (frames: number) => {
      for (let i = 0; i < frames; i++) {
        tools.killAll();
        tools.step(1);
      }
    },
    /** Like `step`, until `done` or for `frames` ticks. True if it got done. */
    stepUntil: (done: () => boolean, frames: number) => {
      for (let i = 0; i < frames && !done(); i++) tools.step(1);
      return done();
    },
    render: () => pixi.render(),
    toScreen: (x: number, y: number) => {
      const p = stage.world.toGlobal({ x, y });
      return { x: p.x, y: p.y };
    },
    info: () => {
      const { me, boss } = arena;
      return {
        state: app.state,
        level: director.level,
        wave: director.wave?.index ?? 0,
        boss: boss && {
          hp: boss.hp,
          maxHp: boss.maxHp,
          name: boss.name,
          exposed: boss.exposed,
          beams: boss.beams,
        },
        field: { left: FIELD.left, top: FIELD.top, right: FIELD.right, bottom: FIELD.bottom },
        shots: arena.shots.map((s) => ({ x: s.x, y: s.y, vx: s.vx, vy: s.vy })),
        meter: hud.meterShown,
        clearing: director.clearing,
        enemies: coop.guest ? coop.mirror.enemies.length : arena.enemies.length,
        score: score.points,
        multiplier: score.multiplier.value,
        multiplierProgress: score.multiplier.progress,
        shards: arena.shards.map((s) => ({ x: s.x, y: s.y })),
        pickups: arena.pickups.map((p) => ({ kind: p.kind, x: p.x, y: p.y })),
        player: { x: me.ship.x, y: me.ship.y },
        crew: arena.crew.map(({ ship, bombs, powers, upgrades, wingmen }) => ({
          x: ship.x,
          y: ship.y,
          shield: ship.shield,
          bombs,
          powers: { ...powers },
          upgrades: upgrades.summary(),
          wingmen: wingmen.length,
        })),
        dashCharge: me.ship.dashCharge,
        lives: score.lives,
        bombs: me.bombs,
        shield: me.ship.shield,
        upgrades: me.upgrades.summary(),
        bullets: arena.bullets.length,
        net: coop.link && {
          state: coop.link.state,
          code: coop.link.code,
          lag: coop.side?.peer.lag ?? null,
        },
        sights: coop.mirror.sights,
        wingmen: me.wingmen.length,
        wells: arena.wells.map((w) => ({ x: w.x, y: w.y, active: w.active })),
      };
    },
  };
  return tools;
}
