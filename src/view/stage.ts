import { Container, Graphics, Rectangle, Text, type Renderer } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters';
import type { Layers } from '../game/arena';
import { ARENA, COLORS, FX } from '../game/config';
import type { BurstOptions } from '../game/effects';
import type { Vec } from '../game/math';
import { screenToArena } from '../input/controls';
import { WarpGrid } from './grid';
import type { Layout } from './layout';
import { Particles } from './particles';
import { FONT } from './style';

/** The arena on screen, with everything that glows, sparks, ripples and shakes. */
export class Stage {
  readonly world = new Container();
  readonly flash = new Graphics();
  readonly layers: Layers = {
    pickups: new Container(),
    enemies: new Container(),
    shots: new Container(),
    ships: new Container(),
  };
  /** In portrait the arena is turned 90 degrees so it fills the screen. */
  rotated = false;
  private readonly grid = new WarpGrid();
  private readonly particles: Particles;
  /** Shows a multiplier change right by the ship, where the player is looking. */
  private readonly popup: Text;
  private popupTimer = 0;
  private trauma = 0;
  private flashAlpha = 0;
  private worldX = 0;
  private worldY = 0;

  constructor(renderer: Renderer) {
    this.particles = new Particles(renderer);
    // Bloom makes every bright line glow, which gives the neon look. The grid
    // stays outside the bloom so it reads as a dim backdrop.
    const glowLayer = new Container();
    const { pickups, enemies, shots, ships } = this.layers;
    glowLayer.addChild(this.particles.container, pickups, enemies, shots, ships);
    // Particles don't count toward a container's bounds, so without this the
    // filter would cut sparks off just past the outermost ship or bullet.
    glowLayer.boundsArea = new Rectangle(-60, -60, ARENA.width + 120, ARENA.height + 120);
    const bloom = new AdvancedBloomFilter({
      threshold: 0.2,
      bloomScale: 1.8,
      brightness: 1.1,
      blur: 8,
      quality: 6,
    });
    bloom.resolution = 'inherit';
    bloom.antialias = 'inherit';
    glowLayer.filters = [bloom];
    this.popup = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 30, fontWeight: 'bold', fill: COLORS.text },
    });
    this.popup.anchor.set(0.5);
    this.popup.visible = false;
    this.world.addChild(this.grid.gfx, glowLayer, this.popup);
  }

  layout(w: number, h: number, { arena, rotated }: Layout): void {
    this.rotated = rotated;
    this.world.scale.set(arena.scale);
    this.world.rotation = rotated ? Math.PI / 2 : 0;
    // Rotating by 90 degrees swings the arena's origin to its top-right corner.
    this.worldX = rotated ? arena.left + arena.width : arena.left;
    this.worldY = arena.top;
    this.world.position.set(this.worldX, this.worldY);
    this.flash.clear().rect(0, 0, w, h).fill(0xffffff);
    this.flash.alpha = this.flashAlpha;
  }

  /** Forget the last run's sparks and shaking. */
  reset(): void {
    this.particles.clear();
    this.trauma = 0;
    this.hidePopup();
  }

  hidePopup(): void {
    this.popupTimer = 0;
    this.popup.visible = false;
  }

  /** Age the effects. `ship` is where the multiplier shows. */
  update(dt: number, ship: Vec): void {
    this.particles.update(dt);
    this.grid.update(dt);
    this.trauma = Math.max(0, this.trauma - FX.shakeDecay * dt);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.5);
    this.updatePopup(dt, ship);
  }

  draw(time: number): void {
    this.flash.alpha = this.flashAlpha;
    this.grid.draw(time);
    // Squaring trauma makes small hits subtle and big hits dramatic.
    const k = this.trauma * this.trauma * FX.maxShake;
    const t = time * 60;
    this.world.position.set(
      this.worldX + k * Math.sin(t * 1.3) * Math.cos(t * 0.7),
      this.worldY + k * Math.cos(t * 1.1) * Math.sin(t * 0.9),
    );
  }

  burst(x: number, y: number, color: number, count: number, options?: BurstOptions): void {
    this.particles.burst(x, y, color, count, options);
  }

  /** Push the background grid away from a spot. */
  push(x: number, y: number, radius: number, strength: number): void {
    this.grid.impulse(x, y, radius, strength);
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  flashScreen(alpha: number): void {
    this.flashAlpha = alpha;
  }

  /** An enemy destroyed. */
  boom(x: number, y: number, color: number, quiet: boolean): void {
    this.burst(x, y, color, quiet ? 16 : FX.enemyBurst, { speed: 480, life: 0.8 });
    if (quiet) return;
    this.burst(x, y, 0xffffff, 8, { speed: 300, life: 0.3 });
    this.push(x, y, 140, 500);
    this.shake(0.18);
  }

  /** A player's ship destroyed. */
  crash(x: number, y: number, color: number): void {
    this.burst(x, y, color, FX.playerBurst, { speed: 800, life: 1.4, length: 1.4 });
    this.burst(x, y, 0xffffff, 40, { speed: 500, life: 0.6 });
    this.push(x, y, 380, 1400);
    this.shake(0.9);
  }

  popMultiplier(value: number, up: boolean): void {
    this.popup.text = `×${value}`;
    this.popup.tint = up ? COLORS.shard : 0xff4d4d;
    this.popupTimer = 0.9;
  }

  /** Float the multiplier above the ship, upright and readable on any screen. */
  private updatePopup(dt: number, p: Vec): void {
    const t = this.popup;
    this.popupTimer = Math.max(0, this.popupTimer - dt);
    t.visible = this.popupTimer > 0;
    if (!t.visible) return;
    const scale = Math.max(1, 0.7 / this.world.scale.x);
    const up = screenToArena(0, -1, this.rotated);
    const rise = (34 + (0.9 - this.popupTimer) * 30) * scale;
    // Near the top edge it would leave the arena, so show it below the ship.
    const x = p.x + up.x * rise;
    const y = p.y + up.y * rise;
    const flip = x < 20 || y < 20 ? -1 : 1;
    t.position.set(p.x + up.x * rise * flip, p.y + up.y * rise * flip);
    t.rotation = -this.world.rotation;
    t.scale.set(scale);
    t.alpha = Math.min(1, this.popupTimer * 3);
  }
}
