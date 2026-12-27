import { Container, Graphics, Text } from 'pixi.js';
import { bossSpec } from '../game/bosses';
import { COLORS } from '../game/config';
import type { MeterView } from '../game/director';
import type { Pilot } from '../game/pilot';
import type { Score } from '../game/score';
import type { Insets } from '../input/viewport';
import type { Layout } from './layout';
import { LevelMeter } from './meter';
import { FONT } from './style';

/** Width of the multiplier's progress bar, before HUD scaling. */
const MULT_BAR = 40;

/** The score, lives, power-ups and level over the arena, and the banners. */
export class Hud {
  readonly view = new Container();
  private readonly meter = new LevelMeter();
  private readonly scoreText: Text;
  private readonly multText: Text;
  /** Progress to the next multiplier step: a dim track and a bright fill. */
  private readonly multBar = new Container();
  private readonly multFill = new Graphics();
  private readonly powerText: Text;
  private readonly waveText: Text;
  private readonly livesText: Text;
  private readonly banner: Text;
  private readonly subBanner: Text;
  /** Lag, or a note that the friend is away. */
  private readonly netText: Text;
  private multPop = 0;
  private bannerTimer = 0;
  private bannerMajor = false;
  private screenW = 0;
  private place: Layout | null = null;

  constructor() {
    const style = { fontFamily: FONT, fontSize: 22, fill: COLORS.text };
    this.scoreText = new Text({ text: '', style });
    this.multText = new Text({ text: '', style: { ...style, fontWeight: 'bold' } });
    this.multText.anchor.set(0, 0.5);
    this.multBar.addChild(
      new Graphics().rect(0, 0, MULT_BAR, 3).fill({ color: COLORS.shard, alpha: 0.25 }),
      this.multFill.rect(0, 0, MULT_BAR, 3).fill(COLORS.shard),
    );
    this.powerText = new Text({ text: '', style: { ...style, fontSize: 16 } });
    this.waveText = new Text({ text: '', style });
    this.waveText.anchor.set(0.5, 0);
    this.livesText = new Text({ text: '', style });
    this.livesText.anchor.set(1, 0);
    this.banner = new Text({
      text: '',
      style: { ...style, fontSize: 48, fontWeight: 'bold', letterSpacing: 6 },
    });
    this.banner.anchor.set(0.5);
    this.banner.visible = false;
    this.subBanner = new Text({ text: '', style: { ...style, fontSize: 20, letterSpacing: 4 } });
    this.subBanner.anchor.set(0.5);
    this.subBanner.visible = false;
    this.netText = new Text({ text: '', style: { ...style, fontSize: 13 } });
    this.netText.anchor.set(0, 1);
    this.view.addChild(
      this.netText,
      this.scoreText,
      this.multText,
      this.multBar,
      this.powerText,
      this.waveText,
      this.livesText,
      this.meter.gfx,
      this.banner,
      this.subBanner,
    );
  }

  /** How full the level meter looks, 0 to 1. */
  get meterShown(): number {
    return this.meter.shown;
  }

  layout(w: number, h: number, safe: Insets, place: Layout): void {
    this.screenW = w;
    this.place = place;
    const { hud, meter, arena } = place;
    for (const t of [this.scoreText, this.powerText, this.waveText, this.livesText]) {
      t.scale.set(hud.scale);
    }
    this.scoreText.position.set(hud.left, hud.top);
    this.waveText.position.set(hud.middle, hud.top - 4 * hud.scale);
    // The level meter sits under the level label (it doubles as the boss bar).
    this.meter.gfx.position.set(hud.middle, hud.top + meter.offset);
    this.meter.width = meter.width;
    this.livesText.position.set(hud.right, hud.top);
    this.netText.position.set(safe.left + 8, h - safe.bottom - 6);
    this.layoutScoreRow();
    const lift = Math.min(120, arena.height * 0.2);
    this.banner.position.set(w / 2, arena.top + arena.height / 2 - lift);
    this.fitBanner();
  }

  /** Forget the last run. */
  reset(): void {
    this.multPop = 0;
    this.meter.reset();
  }

  /** Make the multiplier jump as it goes up. */
  popMultiplier(): void {
    this.multPop = 1;
  }

  updateMeter(dt: number, time: number, level: number, view: MeterView): void {
    this.meter.boss = bossSpec(level);
    this.meter.update(dt, view, time);
  }

  update(dt: number, score: Score, me: Pilot, label: string): void {
    this.multPop = Math.max(0, this.multPop - dt * 4);
    const { points, lives, multiplier: mult } = score;
    const hs = this.place?.hud.scale ?? 1;
    this.scoreText.text = `SCORE ${points.toString().padStart(7, '0')}`;
    this.multText.text = `×${mult.value}`;
    this.multText.tint = mult.value > 1 ? COLORS.shard : 0x8090a0;
    this.multText.scale.set(hs * (1 + 0.5 * this.multPop));
    this.multFill.scale.x = mult.progress;
    const ships = lives > 5 ? `▲×${lives}` : '▲'.repeat(Math.max(0, lives));
    const bombs = me.bombs > 3 ? `✦×${me.bombs}` : '✦'.repeat(me.bombs);
    this.livesText.text = bombs ? `${bombs}   ${ships}` : ships;
    this.waveText.text = label;
    const labelW = this.waveText.width / this.waveText.scale.x;
    const labelRoom = this.place?.labelRoom ?? Infinity;
    this.waveText.scale.set(Math.min(hs, labelRoom / Math.max(1, labelW)));
    const parts: string[] = [];
    if (me.powers.spread > 0) parts.push(`SPREAD ${Math.ceil(me.powers.spread)}`);
    if (me.powers.rapid > 0) parts.push(`RAPID ${Math.ceil(me.powers.rapid)}`);
    if (me.ship.shield) parts.push('SHIELD');
    this.powerText.text = parts.join('  ');
    this.layoutScoreRow();
  }

  showConnection(text: string, away = false): void {
    this.netText.text = text;
    this.netText.alpha = away ? 1 : 0.5;
  }

  /**
   * Show a centered message. Major banners (levels, bosses) aren't replaced by
   * minor ones such as power-up names while they're up.
   */
  showBanner(text: string, color: number, sub: string, major: boolean): void {
    if (!major && this.bannerMajor && this.bannerTimer > 0) return;
    this.banner.text = text;
    this.banner.style.fill = color;
    this.banner.visible = true;
    this.subBanner.text = sub;
    this.subBanner.visible = sub !== '';
    this.bannerMajor = major;
    this.bannerTimer = major ? 2.6 : 2;
    this.fitBanner();
  }

  hideBanner(): void {
    this.bannerTimer = 0;
    this.banner.visible = false;
    this.subBanner.visible = false;
  }

  updateBanner(dt: number): void {
    if (this.bannerTimer <= 0) return;
    this.bannerTimer -= dt;
    this.banner.alpha = Math.min(1, this.bannerTimer * 2);
    this.banner.visible = this.bannerTimer > 0;
    this.subBanner.alpha = this.banner.alpha;
    this.subBanner.visible = this.banner.visible && this.subBanner.text !== '';
  }

  /** Place the multiplier and power-ups, which shift as the score gets longer. */
  private layoutScoreRow(): void {
    if (!this.place) return;
    const { hud, narrow, arena } = this.place;
    const hs = hud.scale;
    const { x, y } = this.scoreText;
    this.multBar.scale.set(hs);
    if (narrow) {
      this.multText.position.set(x, y + 42 * hs);
      this.multBar.position.set(x + 50 * hs, y + 41 * hs);
      this.powerText.position.set(x + 106 * hs, y + 32 * hs);
      return;
    }
    const mx = x + this.scoreText.width + 14 * hs;
    this.multText.position.set(mx, y + 13 * hs);
    this.multBar.position.set(mx, y + 29 * hs);
    const px = mx + 56 * hs;
    // If the power-ups would run into the level label, tuck them into the
    // arena's top-left corner instead.
    const fits = px + this.powerText.width + 12 * hs < this.waveText.x - this.waveText.width / 2;
    if (fits) this.powerText.position.set(px, y + 5 * hs);
    else this.powerText.position.set(arena.left + 8, arena.top + 6);
  }

  /** Shrink the banner so long messages fit narrow screens. */
  private fitBanner(): void {
    const room = this.screenW * 0.92;
    for (const t of [this.banner, this.subBanner]) {
      t.scale.set(1);
      t.scale.set(Math.min(1, room / Math.max(1, t.width)));
    }
    this.subBanner.position.set(this.banner.x, this.banner.y + 44 * this.banner.scale.y);
  }
}
