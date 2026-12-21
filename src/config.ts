// Tuning values for the game. Distances are in arena units, times in seconds.

export const ARENA = { width: 1280, height: 800 };

export const COLORS = {
  background: 0x05050a,
  arena: 0x3050c0,
  arenaEdge: 0x6080ff,
  player: 0xffe14d,
  bullet: 0xfff6b0,
  drifter: 0xff3fd2,
  seeker: 0x3fe8ff,
  text: 0xffffff,
  shield: 0x4db8ff,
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

export const WAVES = {
  bossEvery: 5,
  breakTime: 2.5,
  // A wave moves on once its queue is empty and at most this many enemies remain,
  // or after maxTime seconds, so a stray enemy can't stall the game.
  leftoverEnemies: 2,
  maxTime: 40,
  maxEnemies: 140,
};

export const FX = {
  shakeDecay: 2.2, // trauma lost per second
  maxShake: 18, // pixels at full trauma
  enemyBurst: 40,
  playerBurst: 160,
};
