import type { Arena } from './arena';
import { bossName, createBoss, type BossSound } from './bosses';
import { ARENA, COLORS, CREW, LEVELS, WALLS, WAVES, WELL } from './config';
import type { Cues, SoundName } from './effects';
import type { EnemyKind } from './enemies';
import type { Player } from './entities';
import { FIELD } from './field';
import { GravityWell, wellSpot } from './hazards';
import { chase, clamp, pick, type Vec } from './math';
import { PowerUp } from './powerups';
import type { Score } from './score';
import { AUTHORED_LEVELS, levelSpec, planWave, type SpawnGroup, type WavePlan } from './waves';

/** What the meter shows this frame. */
export type MeterView =
  | { phase: 'waves'; waves: number; progress: number }
  | { phase: 'boss'; health: number; exposed: boolean }
  | { phase: 'clear' };

/** What the screen shows about the level. */
export interface Readouts {
  level: number;
  label: string;
  meter: MeterView;
}

/** Runs the levels: sends in the waves, hazards and bosses, and sees when each is over. */
export class Director {
  level = 1;
  wave: WavePlan | null = null;
  private waveDone = false;
  private waveTime = 0;
  private groupIndex = 0;
  private groupTimer = 0;
  private breakTimer = 0;
  private nextIndex = 1;
  /** Counts down from LEVELS.clearTime once a level's boss is beaten. */
  private clearTimer = 0;
  private clearShown = false;
  /** Counts down to the wave's next gravity well. */
  private wellTimer = 0;
  /** Counts down to the walls' next move, in or out. */
  private wallTimer = 0;
  private wallsIn = false;
  /** Hazards already named in a banner this run. */
  private readonly introduced = new Set<string>();
  private bossTarget: Player | null = null;
  /** On a guest's side of a co-op run, what the host's director shows. */
  private shown: Readouts | null = null;

  constructor(
    private readonly arena: Arena,
    private readonly score: Score,
    private readonly cues: Cues,
    /** A level is over, and it's time to pick upgrades. */
    private readonly levelDone: () => void,
  ) {}

  /** Forget the last run. */
  reset(): void {
    this.level = 1;
    this.wave = null;
    this.waveDone = false;
    this.clearTimer = 0;
    this.wallsIn = false;
    this.bossTarget = null;
    this.introduced.clear();
    this.shown = null;
  }

  /** Show what the host's director does, as a guest. */
  follow(shown: Readouts): void {
    this.level = shown.level;
    this.shown = shown;
  }

  /** Begin a run at a level and wave, after a moment to get ready. */
  start(level: number, index: number): void {
    this.level = level;
    this.nextIndex = index;
    this.arena.speedScale = levelSpec(level).speed;
    this.breakTimer = 1;
  }

  /** Go straight to a wave. The one after a level's last is its boss. */
  jump(level: number, index: number): void {
    this.level = level;
    this.breakTimer = 0;
    this.nextIndex = index;
    this.startWave();
  }

  /** Go on to the next level, if this one is done. */
  advance(): void {
    if (this.cleared && this.clearTimer <= 0) this.jump(this.level + 1, 1);
  }

  update(dt: number): void {
    this.updateWaves(dt);
    this.updateHazards(dt);
  }

  updateBoss(dt: number): void {
    const { arena, cues } = this;
    const { boss } = arena;
    if (!boss) return;
    this.bossTarget = chase(boss, arena.ships, this.bossTarget);
    boss.update(dt, this.bossTarget, {
      shoot: (x, y, vx, vy) => arena.addShot(x, y, vx, vy),
      summon: (x, y, kind) => arena.spawnEnemy(kind ?? this.summonKind(), x, y),
      sparks: (x, y, color, count) =>
        cues.show(['burst', x, y, color, count, { speed: 420, life: 0.5 }]),
      sound: (kind) => this.bossSound(kind),
      shake: (amount) => cues.show(['shake', amount]),
    });
  }

  /** True from the end of a level's boss fight until the next level starts. */
  get cleared(): boolean {
    return this.waveDone && !!this.wave?.boss;
  }

  /** True while the level-complete moment plays out. */
  get clearing(): boolean {
    return this.clearTimer > 0;
  }

  get label(): string {
    const { wave, level } = this;
    if (this.shown) return this.shown.label;
    if (!wave) return '';
    if (this.cleared) return `LEVEL ${level} CLEAR`;
    if (wave.boss) return `LEVEL ${level} · ${this.arena.boss?.name ?? 'BOSS'}`;
    return `LEVEL ${level} · WAVE ${wave.index}/${LEVELS.waves}`;
  }

  get meter(): MeterView {
    const { wave } = this;
    if (this.shown) return this.shown.meter;
    if (this.cleared) return { phase: 'clear' };
    if (wave?.boss) {
      const b = this.arena.boss;
      return b
        ? { phase: 'boss', health: b.hp / b.maxHp, exposed: b.exposed }
        : { phase: 'boss', health: 1, exposed: false };
    }
    // Finished waves are full segments; the current one fills with its kills.
    let done = 0;
    if (wave) {
      const kills = Math.min(1, this.arena.kills / Math.max(1, wave.total));
      done = wave.index - 1 + (this.waveDone ? 1 : kills);
    }
    return { phase: 'waves', waves: LEVELS.waves, progress: done / LEVELS.waves };
  }

  // ---------------------------------------------------------------- waves

  private startWave(): void {
    const { level, arena, cues } = this;
    const wave = planWave(level, this.nextIndex, arena.crew.length > 1 ? CREW.waveScale : 1);
    this.wave = wave;
    this.waveDone = false;
    this.waveTime = 0;
    this.groupIndex = 0;
    this.groupTimer = 0.5;
    this.closeHazards();
    this.wellTimer = WELL.delay;
    this.wallTimer = WALLS.delay;
    arena.kills = 0;
    arena.speedScale = levelSpec(level).speed;
    for (const p of arena.crew) if (p.upgrades.level('autoShield')) p.ship.shield = true;
    if (wave.boss) {
      cues.show(['banner', 'WARNING: BOSS', 0xff2d6f, bossName(level), true]);
      cues.show(['sound', 'gameOver']);
    } else if (wave.index === 1) {
      cues.show(['banner', `LEVEL ${level}`, COLORS.player, levelSpec(level).name, true]);
    } else {
      cues.show(['banner', `WAVE ${wave.index}`, COLORS.text, `LEVEL ${level}`, false]);
    }
  }

  private updateWaves(dt: number): void {
    const { arena } = this;
    if (this.clearTimer > 0) {
      this.clearTimer -= dt;
      if (!this.clearShown && this.clearTimer <= LEVELS.clearTime - 1.6) this.levelClear();
      if (this.clearTimer <= 0) this.levelDone();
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
      if (wave.boss) this.spawnBoss();
    }
    if (this.groupIndex < wave.groups.length) return;

    const done = wave.boss
      ? !arena.boss && arena.enemies.length === 0
      : arena.enemies.length <= WAVES.leftoverEnemies || this.waveTime > WAVES.maxTime;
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
    if (wave.index === 2) arena.addPickup(PowerUp.random(ARENA.width / 2, ARENA.height / 2));
  }

  /** The level-complete moment: a score bonus and a spare bomb. */
  private levelClear(): void {
    this.clearShown = true;
    const bonus = LEVELS.bonus * this.level;
    this.score.points += bonus;
    for (const p of this.arena.crew) p.addBomb();
    const reward = `BONUS +${bonus}  ·  +1 ✦`;
    this.cues.show(['banner', `LEVEL ${this.level} CLEAR`, COLORS.player, reward, true]);
    this.cues.show(['sound', 'start']);
  }

  private spawnGroup(g: SpawnGroup): void {
    // Formations are laid out around one ship, picked at random.
    const { ships } = this.arena;
    const ship = pick(ships);
    for (const p of formation(g, ship, () => this.arena.randomSpawnPoint())) {
      const e = this.arena.spawnEnemy(g.kind, p.x, p.y);
      if (e) e.tally = true;
    }
    this.cues.show(['sound', 'spawn']);
  }

  // --------------------------------------------------------------- bosses

  private spawnBoss(): void {
    const { arena } = this;
    arena.boss = createBoss(this.level, arena.crew.length > 1 ? CREW.bossScale : 1);
    arena.layers.enemies.addChild(arena.boss.gfx);
    this.cues.show(['mood', 2]);
    this.cues.show(['shake', 0.4]);
  }

  /** Later bosses summon a wider mix of minions. */
  private summonKind(): EnemyKind {
    const kinds: EnemyKind[] =
      this.level >= 5
        ? ['seeker', 'dodger', 'lancer']
        : this.level >= 3
          ? ['seeker', 'dodger']
          : ['seeker'];
    return pick(kinds);
  }

  private bossSound(kind: BossSound): void {
    const names: Record<BossSound, SoundName> = {
      charge: 'bossCharge',
      laser: 'bossLaser',
      slam: 'explode',
    };
    this.cues.show(['sound', names[kind], 1]);
  }

  // -------------------------------------------------------------- hazards

  /** Send in the hazards this wave plans, for as long as it lasts. */
  private updateHazards(dt: number): void {
    const wave = this.wave;
    if (!wave || this.waveDone) return;
    if (wave.wells > 0) {
      if (this.arena.wells.length === 0) this.wellTimer -= dt;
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
    const { arena } = this;
    const at = wellSpot([...arena.ships, ...arena.wells]);
    arena.addWell(new GravityWell(at.x, at.y));
    this.cues.show(['sound', 'well']);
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
    FIELD.close(pick(shapes), WALLS.warnTime);
    this.cues.show(['sound', 'alarm']);
    this.introduce('WALLS CLOSING');
  }

  /** Name a hazard the first time it turns up in a run. */
  private introduce(name: string): void {
    if (this.introduced.has(name)) return;
    this.introduced.add(name);
    // Small text only, so it doesn't hide what it names.
    this.cues.show(['banner', '', COLORS.text, name, false]);
  }

  /** Put an end to every hazard, as when a wave is over. */
  private closeHazards(): void {
    for (const w of this.arena.wells) w.close();
    if (this.wallsIn) FIELD.open();
    this.wallsIn = false;
  }
}

/** Where a group of enemies appears. */
function formation(g: SpawnGroup, ship: Vec, anywhere: () => Vec): Vec[] {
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
      for (let i = 0; i < g.count; i++) {
        const a = (i / g.count) * Math.PI * 2;
        out.push({
          x: clamp(ship.x + Math.cos(a) * r, m, W - m),
          y: clamp(ship.y + Math.sin(a) * r, m, H - m),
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
          out.push({ x: m + t * (W - 2 * m), y: ship.y > H / 2 ? m : H - m });
        } else {
          out.push({ x: ship.x > W / 2 ? m : W - m, y: m + t * (H - 2 * m) });
        }
      }
      break;
    }
    default:
      for (let i = 0; i < g.count; i++) out.push(anywhere());
  }
  return out;
}
