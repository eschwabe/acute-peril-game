// Draws the touch controls: the sticks and the on-screen buttons.

import { Container, Graphics, Text } from 'pixi.js';
import { COLORS } from '../game/config';
import type { Button, ButtonId, StickLook, TouchControls } from '../input/touch';
import { FONT } from './style';

const MOVE_COLOR = 0x3fe8ff;
const AIM_COLOR = COLORS.player;
const BUTTON_COLOR = COLORS.quiet;

export class TouchView {
  readonly view = new Container();
  private readonly sticks = new Graphics();
  private readonly buttons = new Map<ButtonId, ButtonView>();

  constructor() {
    this.view.addChild(this.sticks);
  }

  /** Redraw the sticks and buttons. Call once per frame. */
  draw(touch: TouchControls, time: number): void {
    this.view.visible = touch.active;
    if (!touch.active) return;
    const g = this.sticks.clear();
    const { move, aim } = touch.sticks;
    const faint = 0.35 + 0.15 * Math.sin(time * 3);
    if (move) drawStick(g, move, touch.radius, MOVE_COLOR, move.hint ? faint : 1);
    if (aim) drawStick(g, aim, touch.radius, AIM_COLOR, aim.hint ? faint : 1);
    for (const b of touch.buttons) this.buttonView(b.id).draw(b);
  }

  private buttonView(id: ButtonId): ButtonView {
    let view = this.buttons.get(id);
    if (!view) {
      view = new ButtonView(id);
      this.buttons.set(id, view);
      this.view.addChild(view.root);
    }
    return view;
  }
}

class ButtonView {
  readonly root = new Container();
  private readonly gfx = new Graphics();
  private readonly label?: Text;
  /** What the drawing shows, to redraw it only when that changes. */
  private drawn = '';

  constructor(id: ButtonId) {
    this.root.addChild(this.gfx);
    if (id !== 'quit' && id !== 'bomb') return;
    this.label = new Text({
      text: id === 'quit' ? 'QUIT' : '',
      style: {
        fontFamily: FONT,
        fill: COLORS.text,
        ...(id === 'quit'
          ? { fontSize: 15, letterSpacing: 2 }
          : { fontSize: 13, fontWeight: 'bold' }),
      },
    });
    this.label.anchor.set(0.5);
    this.root.addChild(this.label);
  }

  draw(b: Readonly<Button>): void {
    this.root.visible = b.visible;
    if (!b.visible) return;
    this.root.position.set(b.x, b.y);
    const look = `${b.r} ${b.on} ${b.held} ${b.count}`;
    if (look === this.drawn) return;
    this.drawn = look;
    const g = this.gfx.clear();
    const color = b.id === 'bomb' ? COLORS.text : b.id === 'dash' ? COLORS.dash : BUTTON_COLOR;
    const dim = (b.id === 'bomb' || b.id === 'dash') && !b.on ? 0.35 : 1;
    const a = (b.held ? 1 : 0.7) * dim;
    if (b.id === 'quit') {
      g.roundRect(-b.r * 1.6, -b.r * 0.6, b.r * 3.2, b.r * 1.2, b.r * 0.6);
    } else {
      g.circle(0, 0, b.r);
    }
    g.fill(b.held ? { color, alpha: 0.3 } : { color: COLORS.background, alpha: 0.5 }).stroke({
      width: 2,
      color,
      alpha: a,
    });
    const s = b.r / 20;
    const line = { width: 2, color, alpha: a, cap: 'round', join: 'round' } as const;
    switch (b.id) {
      case 'pause':
        g.rect(-6 * s, -7 * s, 4 * s, 14 * s)
          .rect(2 * s, -7 * s, 4 * s, 14 * s)
          .fill({ color, alpha: a });
        break;
      case 'mute':
        // Speaker, with sound waves when on and a cross when muted.
        g.poly(
          [
            -9 * s,
            -4 * s,
            -4 * s,
            -4 * s,
            2 * s,
            -9 * s,
            2 * s,
            9 * s,
            -4 * s,
            4 * s,
            -9 * s,
            4 * s,
          ],
          true,
        ).fill({ color, alpha: a });
        if (b.on) {
          g.arc(2 * s, 0, 5 * s, -0.9, 0.9).stroke(line);
          g.arc(2 * s, 0, 9 * s, -0.9, 0.9).stroke(line);
        } else {
          g.moveTo(5 * s, -4 * s)
            .lineTo(11 * s, 4 * s)
            .moveTo(11 * s, -4 * s)
            .lineTo(5 * s, 4 * s)
            .stroke(line);
        }
        break;
      case 'music':
        // A pair of beamed eighth notes, struck through when off.
        g.circle(-5 * s, 6 * s, 3 * s)
          .circle(6 * s, 4 * s, 3 * s)
          .fill({ color, alpha: a });
        g.moveTo(-2 * s, 6 * s)
          .lineTo(-2 * s, -7 * s)
          .lineTo(9 * s, -9 * s)
          .lineTo(9 * s, 4 * s)
          .stroke(line);
        if (!b.on)
          g.moveTo(-11 * s, 11 * s)
            .lineTo(11 * s, -11 * s)
            .stroke({ ...line, width: 2.5 });
        break;
      case 'bomb': {
        // Four-point star, like the bomb icon in the HUD.
        const o = 13 * s;
        const i = 4 * s;
        g.poly([0, -o, i, -i, o, 0, i, i, 0, o, -i, i, -o, 0, -i, -i], true)
          .fill({ color, alpha: 0.2 * a })
          .stroke(line);
        if (this.label) {
          this.label.text = `${b.count}`;
          this.label.position.set(b.r * 0.62, b.r * 0.62);
          this.label.alpha = a;
        }
        break;
      }
      case 'dash': {
        // Double chevron, with the rim filling up as the dash recharges.
        for (const x of [-7 * s, 2 * s]) {
          g.moveTo(x, -7 * s)
            .lineTo(x + 7 * s, 0)
            .lineTo(x, 7 * s);
        }
        g.stroke({ ...line, width: 3 });
        if (!b.on && b.count > 0) {
          const start = -Math.PI / 2;
          g.beginPath()
            .arc(0, 0, b.r, start, start + Math.PI * 2 * b.count)
            .stroke({ width: 3, color, alpha: 0.9 });
        }
        break;
      }
      case 'quit':
        if (this.label) this.label.alpha = a;
        break;
    }
  }
}

/** Draw a stick's rim, `r` in radius, and its thumb. */
function drawStick(g: Graphics, stick: StickLook, r: number, color: number, alpha: number): void {
  const {
    base: { x, y },
    thumb,
  } = stick;
  // A wide faint stroke under a thin bright one reads as a neon glow.
  g.circle(x, y, r)
    .fill({ color, alpha: 0.05 * alpha })
    .stroke({ width: 8, color, alpha: 0.12 * alpha })
    .circle(x, y, r)
    .stroke({ width: 2, color, alpha: 0.6 * alpha });
  const kr = r * 0.42;
  g.circle(thumb.x, thumb.y, kr)
    .fill({ color, alpha: 0.18 * alpha })
    .stroke({ width: 6, color, alpha: 0.15 * alpha })
    .circle(thumb.x, thumb.y, kr)
    .stroke({ width: 2, color, alpha: 0.9 * alpha });
}
