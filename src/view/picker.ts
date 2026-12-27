import { Container, Graphics, Text } from 'pixi.js';
import { COLORS, UPGRADE } from '../game/config';
import type { Input } from '../input/input';
import { clamp } from '../game/math';
import type { TouchControls } from '../input/touch';
import { UPGRADES, drawUpgradeIcon, type UpgradeId } from '../game/upgrades';
import type { Insets } from '../input/viewport';

const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const GAP = 20;
/** Room above the cards for the heading, and below them for the help line. */
const HEAD = 74;
const FOOT = 40;

export interface Choice {
  id: UpgradeId;
  /** The level this pick would bring the upgrade to. */
  level: number;
}

interface Card {
  root: Container;
  glow: Graphics;
  /** Bounds inside the scaled content, for hit tests. */
  x: number;
  y: number;
}

/** The screen after each boss: pick one of a few upgrade cards. */
export class UpgradePicker {
  readonly view = new Container();
  private readonly dim = new Graphics();
  private readonly content = new Container();
  private choices: Choice[] = [];
  private cards: Card[] = [];
  private cardW = 0;
  private cardH = 0;
  private selected = -1;
  private age = 0;
  private mouseX = 0;
  private mouseY = 0;
  private help: Text | null = null;
  /** Set once this player has picked and a friend hasn't yet. */
  private waiting = false;
  /** Seconds left to pick; only co-op has a limit. */
  private seconds: number | null = null;
  private howTo = '';

  constructor() {
    this.view.visible = false;
    this.view.addChild(this.dim, this.content);
  }

  /** Show new choices. Call `layout` afterwards to place them. */
  open(choices: Choice[]): void {
    this.choices = choices;
    this.selected = -1;
    this.age = 0;
    this.waiting = false;
    this.seconds = null;
    this.view.visible = true;
  }

  /** Swap the cards for a note until the friend has picked. Call `layout` afterwards. */
  wait(): void {
    this.choices = [];
    this.waiting = true;
  }

  countDown(seconds: number): void {
    if (seconds === this.seconds) return;
    this.seconds = seconds;
    this.updateHelp();
  }

  private updateHelp(): void {
    if (!this.help) return;
    const time = this.seconds === null ? '' : `${this.seconds} s`;
    this.help.text = this.waiting ? time : this.howTo + (time && `  ·  ${time}`);
  }

  close(): void {
    this.view.visible = false;
  }

  /** False for a moment after opening, so frantic firing can't pick a card. */
  get armed(): boolean {
    return this.age >= UPGRADE.armTime;
  }

  /** Cards sit side by side, or stack as rows on tall screens. */
  layout(w: number, h: number, safe: Insets, touch: boolean): void {
    this.dim.clear().rect(0, 0, w, h).fill({ color: COLORS.background, alpha: 0.78 });
    for (const c of this.content.removeChildren()) c.destroy({ children: true });
    this.cards = [];
    const n = this.choices.length;
    if (!n && !this.waiting) return;

    const rows = h > w;
    this.cardW = rows ? 350 : 230;
    this.cardH = rows ? 122 : 250;
    const width = rows || !n ? 350 : n * this.cardW + (n - 1) * GAP;
    const height = HEAD + FOOT + (!n ? 0 : rows ? n * this.cardH + (n - 1) * GAP : this.cardH);

    const title = label(
      n ? 'CHOOSE AN UPGRADE' : 'WAITING FOR YOUR FRIEND',
      30,
      COLORS.player,
      true,
    );
    title.position.set(width / 2, 24);
    title.scale.set(Math.min(1, width / title.width));
    this.howTo = touch ? 'Tap a card' : `Click a card or press ${n > 1 ? `1 to ${n}` : '1'}`;
    const help = (this.help = label('', 16, 0x9fb0ff));
    this.updateHelp();
    help.position.set(width / 2, height - 12);
    this.content.addChild(title, help);
    this.choices.forEach((choice, i) => {
      const x = rows ? 0 : i * (this.cardW + GAP);
      const y = HEAD + (rows ? i * (this.cardH + GAP) : 0);
      const card = this.card(choice, rows, x, y);
      this.cards.push(card);
      this.content.addChild(card.root);
    });

    const m = 12;
    const availW = w - safe.left - safe.right - m * 2;
    const availH = h - safe.top - safe.bottom - m * 2;
    const k = Math.min(1.25, availW / width, availH / height);
    this.content.scale.set(k);
    this.content.position.set(
      safe.left + m + (availW - width * k) / 2,
      safe.top + m + (availH - height * k) / 2,
    );
    this.animate(0);
  }

  /** Read input for a frame. Returns the upgrade picked, if any. */
  update(dt: number, time: number, input: Input, touch: TouchControls): UpgradeId | null {
    this.age += dt;
    const n = this.cards.length;
    // The mouse only takes over the highlight when it moves.
    if (!touch.active && (input.mouseX !== this.mouseX || input.mouseY !== this.mouseY)) {
      this.mouseX = input.mouseX;
      this.mouseY = input.mouseY;
      this.selected = this.cardAt(input.mouseX, input.mouseY);
    }
    const step =
      (input.justPressed('ArrowRight') || input.justPressed('ArrowDown') ? 1 : 0) -
      (input.justPressed('ArrowLeft') || input.justPressed('ArrowUp') ? 1 : 0);
    if (step) this.selected = this.selected < 0 ? 0 : (this.selected + step + n) % n;
    this.animate(time);
    if (!this.armed) return null;

    let pick = -1;
    if (touch.tapped) pick = this.cardAt(touch.tapX, touch.tapY);
    else if (input.clicked) pick = this.cardAt(input.mouseX, input.mouseY);
    else if (input.justPressed('Enter')) pick = this.selected;
    for (let i = 0; i < n; i++) {
      if (input.justPressed(`Digit${i + 1}`) || input.justPressed(`Numpad${i + 1}`)) pick = i;
    }
    return this.choices[pick]?.id ?? null;
  }

  private cardAt(x: number, y: number): number {
    const p = this.content.toLocal({ x, y });
    return this.cards.findIndex(
      (c) => p.x >= c.x && p.x <= c.x + this.cardW && p.y >= c.y && p.y <= c.y + this.cardH,
    );
  }

  /** Cards fade in one after another, and the highlighted one lifts and glows. */
  private animate(time: number): void {
    this.cards.forEach((c, i) => {
      c.root.alpha = clamp(this.age * 5 - i * 0.6, 0, 1);
      c.root.scale.set((0.9 + 0.1 * c.root.alpha) * (i === this.selected ? 1.04 : 1));
      c.glow.alpha = i === this.selected ? 1 : 0.35 + 0.15 * Math.sin(time * 3 - i);
    });
  }

  private card(choice: Choice, row: boolean, x: number, y: number): Card {
    const spec = UPGRADES[choice.id];
    const w = this.cardW;
    const h = this.cardH;
    const root = new Container();
    // Drawn around its centre so it scales in place.
    root.position.set(x + w / 2, y + h / 2);
    const glow = new Graphics()
      .roundRect(-w / 2, -h / 2, w, h, 12)
      .fill({ color: spec.color, alpha: 0.14 })
      .stroke({ width: 10, color: spec.color, alpha: 0.3 });
    const frame = new Graphics()
      .roundRect(-w / 2, -h / 2, w, h, 12)
      .fill({ color: COLORS.background, alpha: 0.6 })
      .stroke({ width: 2, color: spec.color });
    const icon = new Graphics();
    drawUpgradeIcon(icon, choice.id);

    const name = label(spec.name, 22, spec.color, true);
    const max = spec.levels.length;
    const tag = label(
      max === 1 ? '' : choice.level === 1 ? 'NEW' : `LEVEL ${choice.level} OF ${max}`,
      13,
      0x9fb0ff,
    );
    const body = label(spec.levels[choice.level - 1], 16, COLORS.text);
    body.style.wordWrap = true;
    body.style.lineHeight = 21;
    if (row) {
      const tx = -w / 2 + 100;
      icon.position.set(-w / 2 + 50, 0);
      body.style.wordWrapWidth = w - 112;
      body.style.align = 'left';
      for (const t of [name, tag, body]) t.anchor.set(0, 0.5);
      name.position.set(tx, -36);
      body.position.set(tx, 4);
      tag.position.set(tx, 42);
    } else {
      icon.position.set(0, -68);
      icon.scale.set(1.25);
      body.style.wordWrapWidth = w - 28;
      name.position.set(0, -5);
      body.position.set(0, 46);
      tag.position.set(0, 101);
    }
    root.addChild(glow, frame, icon, name, tag, body);
    return { root, glow, x, y };
  }
}

function label(text: string, fontSize: number, fill: number, bold = false): Text {
  const t = new Text({
    text,
    style: {
      fontFamily: FONT,
      fontSize,
      fill,
      fontWeight: bold ? 'bold' : 'normal',
      letterSpacing: bold ? 2 : 0,
      align: 'center',
    },
  });
  t.anchor.set(0.5);
  return t;
}
