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
  drifter: { radius: 16, speed: 110, score: 50 },
  seeker: { radius: 15, speed: 170, score: 100 },
};

export const SPAWN = {
  startInterval: 1.4,
  minInterval: 0.35,
  // Interval shrinks by this factor every second of play.
  rampPerSecond: 0.985,
  maxEnemies: 120,
};

export const FX = {
  shakeDecay: 2.2, // trauma lost per second
  maxShake: 18, // pixels at full trauma
  enemyBurst: 40,
  playerBurst: 160,
};
