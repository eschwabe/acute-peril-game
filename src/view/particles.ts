import { Graphics, Particle, ParticleContainer, type Renderer, type Texture } from 'pixi.js';
import { rand } from '../game/math';

interface Spark {
  p: Particle;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
}

const MAX_SPARKS = 4000;

/**
 * Glowing line sparks for explosions and trails. Sparks stretch along their
 * velocity and fade and slow down as they age.
 */
export class Particles {
  readonly container = new ParticleContainer({
    dynamicProperties: { position: true, rotation: true, vertex: true, color: true },
    blendMode: 'add',
  });
  private readonly texture: Texture;
  private sparks: Spark[] = [];

  constructor(renderer: Renderer) {
    const g = new Graphics().rect(0, 0, 16, 4).fill(0xffffff);
    this.texture = renderer.generateTexture(g);
    g.destroy();
  }

  get count(): number {
    return this.sparks.length;
  }

  /** Spray sparks outward from a point. */
  burst(
    x: number,
    y: number,
    color: number,
    count: number,
    opts: { speed?: number; life?: number; length?: number; angle?: number; spread?: number } = {},
  ): void {
    const speed = opts.speed ?? 420;
    const life = opts.life ?? 0.7;
    const length = opts.length ?? 1;
    const spread = opts.spread ?? Math.PI * 2;
    const base = opts.angle ?? 0;
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_SPARKS) return;
      const a = base + (Math.random() - 0.5) * spread;
      const s = speed * rand(0.25, 1);
      const p = new Particle({
        texture: this.texture,
        x,
        y,
        anchorX: 0.5,
        anchorY: 0.5,
        tint: color,
      });
      const maxLife = life * rand(0.6, 1.2);
      this.sparks.push({
        p,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: maxLife,
        maxLife,
        length,
      });
      this.container.addParticle(p);
    }
  }

  update(dt: number): void {
    const drag = Math.exp(-3.2 * dt);
    let removed = 0;
    for (const s of this.sparks) {
      s.life -= dt;
      if (s.life <= 0) {
        removed++;
        continue;
      }
      s.vx *= drag;
      s.vy *= drag;
      s.p.x += s.vx * dt;
      s.p.y += s.vy * dt;
      const t = s.life / s.maxLife;
      const speed = Math.hypot(s.vx, s.vy);
      s.p.rotation = Math.atan2(s.vy, s.vx);
      s.p.scaleX = s.length * Math.max(0.3, Math.min(2.2, speed / 260));
      s.p.scaleY = 0.5 + 0.5 * t;
      s.p.alpha = Math.min(1, t * 1.5);
    }
    if (removed) {
      const alive: Spark[] = [];
      const dead: Particle[] = [];
      for (const s of this.sparks) {
        if (s.life > 0) alive.push(s);
        else dead.push(s.p);
      }
      this.sparks = alive;
      this.container.removeParticle(...dead);
    }
  }

  clear(): void {
    this.container.removeParticle(...this.sparks.map((s) => s.p));
    this.sparks = [];
  }
}
