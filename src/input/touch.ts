// Touch controls: two floating virtual sticks plus a few on-screen buttons.
// `view/touch-view.ts` draws them.
// The left half of the screen moves, the right half aims and fires. Each stick
// appears where the thumb lands. On a desktop nothing shows until the first
// touch, so mouse and keyboard players never see any of it.

import { clamp, type Vec } from '../game/math';
import type { Insets } from './viewport';

const BUTTONS = ['pause', 'mute', 'music', 'bomb', 'dash', 'quit'] as const;
export type ButtonId = (typeof BUTTONS)[number];

interface Stick {
  id: number;
  ox: number; // base centre
  oy: number;
  x: number; // thumb position
  y: number;
}

/** A stick on the screen: held, or a hint of where it goes. */
export interface StickLook {
  base: Vec;
  thumb: Vec;
  hint: boolean;
}

export interface Button {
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
}

export class TouchControls {
  /** True once the player has used touch; false again after mouse use. */
  active = false;
  /** Called when `active` changes. */
  onActiveChange: () => void = () => {};
  /** When false (menus), every touch is a plain tap. */
  sticksEnabled = false;

  /** How far a thumb can push a stick, in pixels. */
  radius = 60;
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

  private readonly byId = new Map<ButtonId, Button>();
  private readonly pressed = new Set<ButtonId>();
  private readonly roles = new Map<number, 'tap' | 'stick' | ButtonId>();
  private move: Stick | null = null;
  private aim: Stick | null = null;
  private usedMove = false;
  private usedAim = false;
  private w = 0;
  private hintMove = { x: 0, y: 0 };
  private hintAim = { x: 0, y: 0 };

  constructor(target: HTMLElement) {
    for (const id of BUTTONS) {
      this.byId.set(id, { id, x: 0, y: 0, r: 20, visible: false, on: true, count: 0, held: false });
    }

    // Phones and tablets (no hover, coarse pointer) start in touch mode so the
    // title screen already shows touch help. Desktops wait for a real touch.
    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) {
      this.active = true;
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
    if (!active) this.releaseAll();
    this.onActiveChange();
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
      const b = this.byId.get(role);
      if (b) b.held = false;
    }
  }

  private releaseAll(): void {
    this.roles.clear();
    this.move = null;
    this.aim = null;
    for (const b of this.byId.values()) b.held = false;
    this.updateSticks();
  }

  private hitButton(x: number, y: number): Button | null {
    for (const b of this.byId.values()) {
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

  setButton(id: ButtonId, visible: boolean, on = true, count = 0): void {
    const b = this.byId.get(id)!;
    b.visible = visible;
    b.on = on;
    b.count = count;
    if (!visible) b.held = false;
  }

  /** Place everything for a new screen size, clear of the safe-area insets. */
  layout(w: number, h: number, inset: Insets): void {
    this.w = w;
    this.radius = clamp(Math.min(w, h) * 0.13, 44, 70);
    const small = 20;
    const gap = 50;
    const y = inset.top + 10 + small;
    const right = w - inset.right - 10 - small;
    this.place('pause', right, y, small);
    this.place('mute', right - gap, y, small);
    this.place('music', right - gap * 2, y, small);
    const bombR = clamp(Math.min(w, h) * 0.075, 28, 38);
    this.place('bomb', w - inset.right - 18 - bombR, h - inset.bottom - 18 - bombR, bombR);
    // The dash button sits next to the bomb: above it in landscape, where the
    // thumb rests by the edge, and beside it in portrait.
    const bomb = this.byId.get('bomb')!;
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

  get buttons(): Iterable<Readonly<Button>> {
    return this.byId.values();
  }

  /** What to show of each stick. Hints show where they go until each one has been used. */
  get sticks(): { move: StickLook | null; aim: StickLook | null } {
    if (!this.sticksEnabled) return { move: null, aim: null };
    return {
      move: stickLook(this.move, this.usedMove ? null : this.hintMove),
      aim: stickLook(this.aim, this.usedAim ? null : this.hintAim),
    };
  }

  /** Left edge of the top-right button row, for keeping the HUD clear of it. */
  get topButtonsLeft(): number {
    const b = this.byId.get('music')!;
    return b.x - b.r;
  }

  /** Bottom edge of the top-right button row. */
  get topButtonsBottom(): number {
    const b = this.byId.get('pause')!;
    return b.y + b.r;
  }

  private place(id: ButtonId, x: number, y: number, r: number): void {
    const b = this.byId.get(id)!;
    b.x = x;
    b.y = y;
    b.r = r;
  }

  /** Call at the end of each frame. */
  endFrame(): void {
    this.tapped = false;
    this.pressed.clear();
  }
}

function stickLook(stick: Stick | null, hint: Vec | null): StickLook | null {
  if (stick) return { base: { x: stick.ox, y: stick.oy }, thumb: stick, hint: false };
  return hint && { base: hint, thumb: hint, hint: true };
}
