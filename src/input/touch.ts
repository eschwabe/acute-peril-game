// Touch controls: two floating virtual sticks plus a few on-screen buttons.
// The left half of the screen moves, the right half aims and fires. Each stick
// appears where the thumb lands. On a desktop nothing shows until the first
// touch, so mouse and keyboard players never see any of it.

import { Container, Graphics, Text } from 'pixi.js';
import { COLORS } from '../game/config';

export type ButtonId = 'pause' | 'mute' | 'music' | 'bomb' | 'dash' | 'quit';

interface Stick {
  id: number;
  ox: number; // base centre
  oy: number;
  x: number; // thumb position
  y: number;
}

interface Button {
  id: ButtonId;
  x: number;
  y: number;
  r: number;
  visible: boolean;
  /** For toggles: true = on. For bomb: false = empty. For dash: false = recharging. */
  on: boolean;
  /** Bombs left, or how far the dash has recharged (0 to 1). */
  count: number;
  held: boolean;
  root: Container;
  gfx: Graphics;
  label?: Text;
}

const MOVE_COLOR = 0x3fe8ff;
const AIM_COLOR = COLORS.player;
const BUTTON_COLOR = 0x9fb0ff;
const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export class TouchControls {
  /** True once the player has used touch; false again after mouse use. */
  active = false;
  /** Called when `active` changes. */
  onActiveChange: (active: boolean) => void = () => {};
  /** When false (menus), every touch is a plain tap. */
  sticksEnabled = false;
  readonly view = new Container();

  /** Move stick push in screen space, length 0..1. */
  moveX = 0;
  moveY = 0;
  /** Aim direction in screen space (unit vector), valid while `aiming`. */
  aimX = 1;
  aimY = 0;
  aiming = false;
  /** True while the aim stick is held. */
  firing = false;
  /** True on the frame a plain tap (not on a button or stick) ended. */
  tapped = false;
  /** Where that tap ended, in screen space. */
  tapX = 0;
  tapY = 0;

  private readonly sticksGfx = new Graphics();
  private readonly buttons = new Map<ButtonId, Button>();
  private readonly pressed = new Set<ButtonId>();
  private readonly roles = new Map<number, 'tap' | 'stick' | ButtonId>();
  private move: Stick | null = null;
  private aim: Stick | null = null;
  private usedMove = false;
  private usedAim = false;
  private w = 0;
  private radius = 60;
  private hintMove = { x: 0, y: 0 };
  private hintAim = { x: 0, y: 0 };

  constructor(target: HTMLElement) {
    this.view.visible = false;
    this.view.addChild(this.sticksGfx);
    for (const id of ['pause', 'mute', 'music', 'bomb', 'dash', 'quit'] as ButtonId[]) {
      const b: Button = {
        id,
        x: 0,
        y: 0,
        r: 20,
        visible: false,
        on: true,
        count: 0,
        held: false,
        root: new Container(),
        gfx: new Graphics(),
      };
      b.root.addChild(b.gfx);
      if (id === 'quit') {
        b.label = new Text({
          text: 'QUIT',
          style: { fontFamily: FONT, fontSize: 15, fill: COLORS.text, letterSpacing: 2 },
        });
        b.label.anchor.set(0.5);
        b.root.addChild(b.label);
      } else if (id === 'bomb') {
        b.label = new Text({
          text: '',
          style: { fontFamily: FONT, fontSize: 13, fill: COLORS.text, fontWeight: 'bold' },
        });
        b.label.anchor.set(0.5);
        b.root.addChild(b.label);
      }
      this.buttons.set(id, b);
      this.view.addChild(b.root);
    }

    // Phones and tablets (no hover, coarse pointer) start in touch mode so the
    // title screen already shows touch help. Desktops wait for a real touch.
    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) {
      this.active = true;
      this.view.visible = true;
    }

    // Stop iOS from turning touches into double-tap zoom, text selection or
    // the long-press callout. touchend is left alone so it still counts as a
    // user gesture for starting audio.
    target.addEventListener(
      'touchstart',
      (e) => {
        if (e.cancelable) e.preventDefault();
      },
      { passive: false },
    );

    target.addEventListener('pointerdown', (e) => this.down(e));
    target.addEventListener('pointermove', (e) => this.moveTo(e));
    window.addEventListener('pointerup', (e) => this.up(e, false));
    window.addEventListener('pointercancel', (e) => this.up(e, true));
    window.addEventListener('blur', () => this.releaseAll());
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.view.visible = active;
    if (!active) this.releaseAll();
    this.onActiveChange(active);
  }

  private down(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      if (e.pointerType === 'mouse') this.setActive(false);
      return;
    }
    e.preventDefault();
    this.setActive(true);
    const x = e.clientX;
    const y = e.clientY;
    const button = this.hitButton(x, y);
    if (button) {
      button.held = true;
      this.pressed.add(button.id);
      this.roles.set(e.pointerId, button.id);
      return;
    }
    if (this.sticksEnabled) {
      const stick: Stick = { id: e.pointerId, ox: x, oy: y, x, y };
      if (x < this.w / 2 && !this.move) {
        this.move = stick;
        this.usedMove = true;
        this.roles.set(e.pointerId, 'stick');
        this.updateSticks();
        return;
      }
      if (x >= this.w / 2 && !this.aim) {
        this.aim = stick;
        this.usedAim = true;
        this.roles.set(e.pointerId, 'stick');
        this.updateSticks();
        return;
      }
    }
    this.roles.set(e.pointerId, 'tap');
  }

  private moveTo(e: PointerEvent): void {
    if (e.pointerType !== 'touch') {
      // A real mouse moving over the page means the player switched back.
      if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.setActive(false);
      return;
    }
    const stick =
      this.move?.id === e.pointerId ? this.move : this.aim?.id === e.pointerId ? this.aim : null;
    if (!stick) return;
    stick.x = e.clientX;
    stick.y = e.clientY;
    // If the thumb slides past the rim, drag the base along behind it.
    const dx = stick.x - stick.ox;
    const dy = stick.y - stick.oy;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) {
      stick.ox = stick.x - (dx / d) * this.radius;
      stick.oy = stick.y - (dy / d) * this.radius;
    }
    this.updateSticks();
  }

  private up(e: PointerEvent, cancelled: boolean): void {
    const role = this.roles.get(e.pointerId);
    if (!role) return;
    this.roles.delete(e.pointerId);
    if (role === 'tap') {
      if (!cancelled) {
        this.tapped = true;
        this.tapX = e.clientX;
        this.tapY = e.clientY;
      }
    } else if (role === 'stick') {
      if (this.move?.id === e.pointerId) this.move = null;
      if (this.aim?.id === e.pointerId) this.aim = null;
      this.updateSticks();
    } else {
      const b = this.buttons.get(role);
      if (b) b.held = false;
    }
  }

  private releaseAll(): void {
    this.roles.clear();
    this.move = null;
    this.aim = null;
    for (const b of this.buttons.values()) b.held = false;
    this.updateSticks();
  }

  private hitButton(x: number, y: number): Button | null {
    for (const b of this.buttons.values()) {
      const slop = 10;
      if (!b.visible) continue;
      // The quit button is a wide pill; the rest are circles.
      const hit =
        b.id === 'quit'
          ? Math.abs(x - b.x) <= b.r * 1.6 + slop && Math.abs(y - b.y) <= b.r * 0.6 + slop
          : Math.hypot(x - b.x, y - b.y) <= b.r + slop;
      if (hit) return b;
    }
    return null;
  }

  private updateSticks(): void {
    const m = this.move;
    if (m) {
      const dx = (m.x - m.ox) / this.radius;
      const dy = (m.y - m.oy) / this.radius;
      const len = Math.hypot(dx, dy);
      // A small dead zone so a resting thumb doesn't drift the ship.
      const dead = 0.15;
      const k = len < dead ? 0 : Math.min(1, (len - dead) / (1 - dead)) / len;
      this.moveX = dx * k;
      this.moveY = dy * k;
    } else {
      this.moveX = this.moveY = 0;
    }
    const a = this.aim;
    this.firing = a !== null;
    if (a) {
      const dx = a.x - a.ox;
      const dy = a.y - a.oy;
      const len = Math.hypot(dx, dy);
      if (len > 6) {
        this.aimX = dx / len;
        this.aimY = dy / len;
        this.aiming = true;
      }
    } else {
      this.aiming = false;
    }
  }

  /** True on the frame the button was pressed. */
  justPressed(id: ButtonId): boolean {
    return this.pressed.has(id);
  }

  /** Is a touch currently down on the move stick? */
  get moving(): boolean {
    return this.move !== null;
  }

  setButton(id: ButtonId, visible: boolean, on = true, count = 0): void {
    const b = this.buttons.get(id)!;
    b.visible = visible;
    b.on = on;
    b.count = count;
    if (!visible) b.held = false;
  }

  /**
   * Place everything for a new screen size. `top`/`right`/`bottom`/`left` are
   * the safe-area insets.
   */
  layout(
    w: number,
    h: number,
    inset: { top: number; right: number; bottom: number; left: number },
  ): void {
    this.w = w;
    this.radius = Math.max(44, Math.min(70, Math.min(w, h) * 0.13));
    const small = 20;
    const gap = 50;
    const y = inset.top + 10 + small;
    const right = w - inset.right - 10 - small;
    this.place('pause', right, y, small);
    this.place('mute', right - gap, y, small);
    this.place('music', right - gap * 2, y, small);
    const bombR = Math.max(28, Math.min(38, Math.min(w, h) * 0.075));
    this.place('bomb', w - inset.right - 18 - bombR, h - inset.bottom - 18 - bombR, bombR);
    // The dash button sits next to the bomb: above it in landscape, where the
    // thumb rests by the edge, and beside it in portrait.
    const bomb = this.buttons.get('bomb')!;
    const step = bombR * 2 + 22;
    if (w > h) this.place('dash', bomb.x, bomb.y - step, bombR);
    else this.place('dash', bomb.x - step, bomb.y, bombR);
    // Bottom-left corner, clear of the centred pause text (pill is 3.2r by 1.2r).
    const quitR = 30;
    this.place('quit', inset.left + 16 + quitR * 1.6, h - inset.bottom - 16 - quitR * 0.6, quitR);
    const hintY = h - inset.bottom - Math.max(this.radius + 30, h * 0.22);
    this.hintMove = { x: inset.left + Math.max(this.radius + 30, w * 0.16), y: hintY };
    this.hintAim = { x: w - inset.right - Math.max(this.radius + 30, w * 0.16) - bombR, y: hintY };
  }

  /** Left edge of the top-right button row, for keeping the HUD clear of it. */
  get topButtonsLeft(): number {
    const b = this.buttons.get('music')!;
    return b.x - b.r;
  }

  /** Bottom edge of the top-right button row. */
  get topButtonsBottom(): number {
    const b = this.buttons.get('pause')!;
    return b.y + b.r;
  }

  private place(id: ButtonId, x: number, y: number, r: number): void {
    const b = this.buttons.get(id)!;
    b.x = x;
    b.y = y;
    b.r = r;
  }

  /** Redraw sticks and buttons. Call once per frame. */
  draw(time: number): void {
    if (!this.active) return;
    const g = this.sticksGfx.clear();
    if (this.sticksEnabled) {
      // Faint hints show where the sticks go until each one has been used.
      if (!this.move && !this.usedMove)
        this.ring(
          g,
          this.hintMove.x,
          this.hintMove.y,
          null,
          MOVE_COLOR,
          0.35 + 0.15 * Math.sin(time * 3),
        );
      if (!this.aim && !this.usedAim)
        this.ring(
          g,
          this.hintAim.x,
          this.hintAim.y,
          null,
          AIM_COLOR,
          0.35 + 0.15 * Math.sin(time * 3),
        );
      if (this.move) this.ring(g, this.move.ox, this.move.oy, this.move, MOVE_COLOR, 1);
      if (this.aim) this.ring(g, this.aim.ox, this.aim.oy, this.aim, AIM_COLOR, 1);
    }
    for (const b of this.buttons.values()) this.drawButton(b);
  }

  private ring(
    g: Graphics,
    x: number,
    y: number,
    thumb: Stick | null,
    color: number,
    alpha: number,
  ): void {
    const r = this.radius;
    // A wide faint stroke under a thin bright one reads as a neon glow.
    g.circle(x, y, r)
      .fill({ color, alpha: 0.05 * alpha })
      .stroke({ width: 8, color, alpha: 0.12 * alpha })
      .circle(x, y, r)
      .stroke({ width: 2, color, alpha: 0.6 * alpha });
    const kx = thumb ? thumb.x : x;
    const ky = thumb ? thumb.y : y;
    const kr = r * 0.42;
    g.circle(kx, ky, kr)
      .fill({ color, alpha: 0.18 * alpha })
      .stroke({ width: 6, color, alpha: 0.15 * alpha })
      .circle(kx, ky, kr)
      .stroke({ width: 2, color, alpha: 0.9 * alpha });
  }

  private drawButton(b: Button): void {
    const g = b.gfx.clear();
    b.root.visible = b.visible;
    if (!b.visible) return;
    b.root.position.set(b.x, b.y);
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
        if (b.label) {
          b.label.text = `${b.count}`;
          b.label.position.set(b.r * 0.62, b.r * 0.62);
          b.label.alpha = a;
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
        if (b.label) b.label.alpha = a;
        break;
    }
  }

  /** Call at the end of each frame. */
  endFrame(): void {
    this.tapped = false;
    this.pressed.clear();
  }
}
