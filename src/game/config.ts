// Tuning values for the game. Distances are in arena units, times in seconds.

export const ARENA = { width: 1280, height: 800 };

export const COLORS = {
  background: 0x05050a,
  arena: 0x3050c0,
  arenaEdge: 0x6080ff,
  player: 0xffe14d,
  // The friend's ship in co-op.
  friend: 0xe8eeff,
  bullet: 0xfff6b0,
  text: 0xffffff,
  // Text that matters less, and touch buttons.
  quiet: 0x9fb0ff,
  shield: 0x4db8ff,
  shard: 0xb8ff3d,
  dash: 0xff9a3c,
  // Arena walls while they are closed in.
  wall: 0xff4d6a,
};

export const PLAYER = {
  radius: 14,
  accel: 2600,
  maxSpeed: 420,
  drag: 7,
  lives: 3,
  invulnTime: 2.5,
  clearRadius: 220,
};

export const DASH = {
  speed: 1500,
  time: 0.18,
  // Seconds from the end of one dash until the next is ready.
  cooldown: 1.3,
  // Still safe for this long after a dash, to steer clear of what's left.
  grace: 0.2,
  // Enemies this close to the ship's path are destroyed.
  radius: 26,
  // Damage to each boss part the dash passes through, once per dash.
  bossDamage: 5,
  // A press this long before the dash is ready still counts.
  buffer: 0.15,
};

export const BULLET = {
  speed: 1000,
  radius: 4,
  fireInterval: 0.1,
  life: 1.2,
};

export const ENEMY = {
  spawnTime: 0.8,
  minSpawnDistance: 260,
};

export const SHOT = {
  radius: 6,
  speed: 230,
  life: 6,
  color: 0xff5a3c,
};

export const BOMB = {
  start: 1,
  max: 3,
  bossDamage: 12,
};

export const POWERUP = {
  dropChance: 0.06,
  life: 9,
  radius: 18,
  duration: 10,
  spreadAngle: 0.13,
  rapidInterval: 0.05,
};

export const SHARD = {
  radius: 8,
  life: 6,
  // Shards this close to the ship fly to it.
  magnetRadius: 95,
  // Shards on the arena at once; the oldest go first.
  max: 150,
  // Shards for x2, then how many more each further step costs.
  firstStep: 5,
  stepGrowth: 2,
  maxMultiplier: 10,
  // Shards from each boss part and from the boss itself.
  bossPart: 3,
  bossFinal: 15,
};

export const CREW = {
  // Space between the ships at the start of a run with two.
  startGap: 160,
  // Enemies turn to another ship once it is within this share of the distance
  // to the one they are chasing.
  switchAt: 0.7,
  // Shared lives at the start.
  lives: 5,
  // With two players, waves bring this many times the enemies, and bosses have
  // this many times the health.
  waveScale: 1.4,
  bossScale: 1.6,
  // Seconds for both to pick an upgrade after a boss.
  pickTime: 20,
};

export const UPGRADE = {
  // Cards offered after each boss.
  choices: 3,
  // Seconds before a card can be picked, so held fire can't choose one.
  armTime: 0.6,
  // Added ship speed per Thrusters level.
  speedStep: 0.15,
  // Dash cooldown is multiplied by this per Quick Dash level.
  dashScale: 0.7,
  // Added shard pull distance per Magnet level.
  magnetStep: 0.8,
  // A bouncing shot flies on for at least this long.
  bounceLife: 1.4,
  // Wingmen fire once for this many of the ship's shots.
  wingmanShots: 2,
};

export const LEVELS = {
  // Normal waves per level; a boss fight follows the last one.
  waves: 4,
  // Enemy speed multiplier stops growing here in the endless levels.
  maxSpeed: 1.4,
  // Seconds from the boss's death to the next level's first wave.
  clearTime: 4.5,
  // Level-complete score bonus, times the level number.
  bonus: 2000,
};

export const WAVES = {
  breakTime: 2.5,
  // A wave moves on once its queue is empty and at most this many enemies remain,
  // or after maxTime seconds, so a stray enemy can't stall the game.
  leftoverEnemies: 2,
  maxTime: 40,
  maxEnemies: 140,
};

export const WALLS = {
  // How far they come in from the sides, and from the top and bottom.
  x: 230,
  y: 150,
  warnTime: 1.5,
  // Seconds they stay in (counting the way there), and out between squeezes.
  hold: 11,
  gap: 6,
  // Seconds into a wave before they first move.
  delay: 3.5,
};

export const WELL = {
  color: 0xb14dff,
  coreRadius: 24,
  // How far its pull is felt.
  reach: 280,
  // Seconds it fades in, harmless, before it starts to pull.
  warnTime: 1.4,
  life: 13,
  // Seconds into a wave before the first one, and between one and the next.
  delay: 3,
  gap: 5,
  // Strongest pull, at the core. The ship's own thrust (PLAYER.accel) is well
  // over twice this, so it can always fly out.
  shipPull: 1100,
  shotPull: 5200,
  // Enemies and shards drift in at up to this speed.
  drift: 95,
  gridPull: 9000,
  // Closest it opens to the arena's sides, and to the ship if there's room.
  // The walls can close in without reaching one.
  edgeX: 300,
  edgeY: 220,
  clearance: 330,
};

export const FX = {
  shakeDecay: 2.2, // trauma lost per second
  maxShake: 18, // pixels at full trauma
  enemyBurst: 40,
  playerBurst: 160,
};
