import { Graphics } from 'pixi.js';
import { COLORS } from './config';

const HEIGHT = 7;
const GAP = 5;
const ICON = 8; // boss icon radius
const PROGRESS = 0x3fe8ff;
const BOSS_CORE = 0xff2d6f;
const BOSS_SHIELD = 0xffb02e;

/** What the meter shows this frame. */
export type MeterView =
  | { phase: 'waves'; waves: number; progress: number }
  | { phase: 'boss'; health: number; exposed: boolean }
  | { phase: 'clear' };

/**
 * The level progress meter under the HUD: one neon segment per wave that
 * fills as the level's enemies fall, with the boss's shape at the end. During
 * the boss fight it turns into the boss's health bar, and it flashes gold
 * once the level is clear.
 */
export class LevelMeter {
  readonly gfx = new Graphics();
  /** Bar width in pixels, not counting the boss icon. */
  width = 420;
  /** Smoothed fill, 0 to 1, so kills slide the bar instead of jumping it. */
  shown = 0;
  /** The level's boss: its icon's sides (0 for a circle) and color. */
  boss = { sides: 6, color: BOSS_CORE };
  private lastPhase: MeterView['phase'] | '' = '';

  reset(): void {
    this.shown = 0;
    this.lastPhase = '';
    this.gfx.clear();
  }

  update(dt: number, view: MeterView, time: number): void {
    const target =
      view.phase === 'waves' ? view.progress : view.phase === 'boss' ? view.health : 1;
    // Jump straight to the new value when the phase changes (the boss bar starts full).
    if (view.phase !== this.lastPhase) this.shown = target;
    this.lastPhase = view.phase;
    this.shown += (target - this.shown) * Math.min(1, dt * 8);

    const g = this.gfx.clear();
    const w = this.width;
    const left = -w / 2;
    const pulse = 0.5 + 0.5 * Math.sin(time * 8);

    if (view.phase === 'waves') {
      const n = view.waves;
      const seg = (w - GAP * (n - 1)) / n;
      const filled = this.shown * n;
      for (let i = 0; i < n; i++) {
        const x = left + i * (seg + GAP);
        g.rect(x, 0, seg, HEIGHT).fill({ color: 0xffffff, alpha: 0.12 });
        const f = Math.max(0, Math.min(1, filled - i));
        if (f > 0) bar(g, x, seg * f, PROGRESS);
      }
      // A bright leading edge shows where the fill is heading.
      if (this.shown > 0.002 && this.shown < 0.998) {
        const i = Math.min(n - 1, Math.floor(filled));
        const x = left + i * (seg + GAP) + seg * Math.min(1, filled - i);
        g.rect(x - 1.5, -3, 3, HEIGHT + 6).fill({ color: 0xffffff, alpha: 0.9 });
      }
      // The boss waits at the end, glowing brighter as the last wave fills.
      const near = this.shown > (n - 1) / n;
      this.icon(g, w / 2 + ICON + 8, this.boss.color, near ? 0.6 + 0.4 * pulse : 0.45);
    } else if (view.phase === 'boss') {
      const color = view.exposed ? BOSS_CORE : BOSS_SHIELD;
      g.rect(left, 0, w, HEIGHT).fill({ color: 0xffffff, alpha: 0.12 });
      bar(g, left, w * Math.max(0, this.shown), color);
      this.icon(g, left - ICON - 8, this.boss.color, 0.7 + 0.3 * pulse);
    } else {
      bar(g, left, w, COLORS.player, 0.6 + 0.4 * pulse);
      this.icon(g, w / 2 + ICON + 8, COLORS.player, 0.6 + 0.4 * pulse);
    }
  }

  private icon(g: Graphics, x: number, color: number, alpha: number): void {
    const y = HEIGHT / 2;
    const sides = this.boss.sides || 24;
    const pts: number[] = [];
    for (let i = 0; i < sides; i++) {
      // Point up, so triangles and diamonds sit straight.
      const a = -Math.PI / 2 + (i / sides) * Math.PI * 2;
      pts.push(x + Math.cos(a) * ICON, y + Math.sin(a) * ICON);
    }
    g.poly(pts, true)
      .fill({ color, alpha: 0.2 * alpha })
      .stroke({ width: 2, color, alpha });
    g.circle(x, y, 2).fill({ color: 0xffffff, alpha });
  }
}

/** A filled bar with a soft halo, for a neon look without a filter. */
function bar(g: Graphics, x: number, width: number, color: number, alpha = 1): void {
  if (width <= 0) return;
  g.rect(x - 3, -3, width + 6, HEIGHT + 6).fill({ color, alpha: 0.12 * alpha });
  g.rect(x - 1.5, -1.5, width + 3, HEIGHT + 3).fill({ color, alpha: 0.25 * alpha });
  g.rect(x, 0, width, HEIGHT).fill({ color, alpha });
  g.rect(x, 1, width, 2).fill({ color: 0xffffff, alpha: 0.45 * alpha });
}
