import { BlurFilter, Container, Graphics, Text } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters';
import { COLORS, PLAYER } from '../game/config';
import type { Insets } from '../input/viewport';
import { FONT } from './style';

export interface Page {
  title: string;
  body: string;
  scores?: string;
  /** Show the ship above the title, and let the arena show through. */
  logo?: boolean;
}

/** The title, pause and game-over screens: text over a dimmed arena. */
export class Menu {
  readonly view = new Container();
  private readonly dim = new Graphics();
  /** Text and logo, scaled as one block to fit small screens. */
  private readonly content = new Container();
  private readonly title: Text;
  private readonly body: Text;
  private readonly glow: Text;
  private readonly scores: Text;
  private readonly logoShip = new Graphics();
  private screen = { w: 1, h: 1, safe: { left: 0, top: 0, right: 0, bottom: 0 } };

  constructor() {
    this.title = new Text({
      text: '',
      style: {
        fontFamily: FONT,
        fontSize: 72,
        fontWeight: 'bold',
        fill: COLORS.player,
        letterSpacing: 8,
        align: 'center',
      },
    });
    this.title.anchor.set(0.5);
    this.body = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 22, fill: COLORS.text, align: 'center', lineHeight: 34 },
    });
    this.body.anchor.set(0.5, 0);
    // A blurred copy behind the title gives it a neon glow.
    this.glow = new Text({ text: '', style: this.title.style.clone() });
    this.glow.anchor.set(0.5);
    this.glow.filters = [new BlurFilter({ strength: 14, quality: 4 })];
    this.scores = new Text({
      text: '',
      style: { fontFamily: FONT, fontSize: 18, fill: 0x9fb0ff, align: 'center', lineHeight: 26 },
    });
    this.scores.anchor.set(0.5, 0);
    const r = PLAYER.radius * 2.4;
    this.logoShip
      .poly([r * 1.4, 0, -r, r * 0.8, -r * 0.55, 0, -r, -r * 0.8], true)
      .fill({ color: COLORS.player, alpha: 0.15 })
      .stroke({ width: 4, color: COLORS.player, join: 'round' });
    const bloom = new AdvancedBloomFilter({ threshold: 0.1, bloomScale: 2, blur: 6, quality: 4 });
    bloom.padding = 40;
    this.logoShip.filters = [bloom];
    this.content.addChild(this.glow, this.title, this.logoShip, this.body, this.scores);
    this.view.addChild(this.dim, this.content);
  }

  show({ title, body, scores = '', logo = false }: Page): void {
    this.title.text = title;
    this.glow.text = title;
    this.body.text = body;
    this.scores.text = scores;
    this.scores.visible = scores !== '';
    this.logoShip.visible = logo;
    // The title screen is see-through so the attract mode shows.
    this.dim.alpha = logo ? 0.4 : 1;
    this.view.visible = true;
    this.fit();
  }

  hide(): void {
    this.view.visible = false;
  }

  /** Rock the logo's ship back and forth. */
  rock(time: number): void {
    this.logoShip.rotation = -Math.PI / 2 + Math.sin(time * 1.5) * 0.15;
  }

  /** `safe` is the space to leave at each edge. */
  layout(w: number, h: number, safe: Insets): void {
    this.screen = { w, h, safe };
    this.dim.clear().rect(0, 0, w, h).fill({ color: COLORS.background, alpha: 0.6 });
    this.fit();
  }

  /** Place the text block, shrinking it to fit small screens. */
  private fit(): void {
    const { w, h, safe } = this.screen;
    // Lay out in unscaled coordinates around x = 0, title at y = 0.
    this.title.position.set(0, 0);
    this.glow.position.set(0, 0);
    this.logoShip.position.set(0, -90);
    this.body.position.set(0, 60);
    this.scores.position.set(0, 60 + Math.max(170, this.body.height + 20));
    const c = this.content;
    c.scale.set(1);
    const b = c.getLocalBounds();
    // The logo rocks back and forth, so allow for its full swing.
    const top = this.logoShip.visible ? Math.min(b.minY, -150) : b.minY;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - top;
    const margin = 12;
    const availW = w - safe.left - safe.right - margin * 2;
    const availH = h - safe.top - safe.bottom - margin * 2;
    const k = Math.min(1, availW / bw, availH / bh);
    c.scale.set(k);
    const cx = safe.left + margin + availW / 2;
    // Keep the original spot (title 30% down) when it fits; otherwise centre.
    let titleY = h * 0.3;
    if (k < 1 || titleY + top < safe.top || titleY + b.maxY > h - safe.bottom) {
      titleY = safe.top + margin + (availH - bh * k) / 2 - top * k;
    }
    c.position.set(cx, titleY);
  }
}
