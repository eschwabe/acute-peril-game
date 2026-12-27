// Co-op connection test: two ships flying in an empty arena. It is reached
// with `?together` in the URL, and isn't linked from the title screen yet.

import { Container, Text, type Application } from 'pixi.js';
import { AdvancedBloomFilter } from 'pixi-filters';
import { ARENA, COLORS } from './config';
import { readSteering } from './controls';
import { Echo, Player } from './entities';
import { WarpGrid } from './grid';
import { Input } from './input';
import { Lobby } from './lobby';
import { clamp } from './math';
import { Link } from './net/link';
import { SEND_RATE } from './net/protocol';
import { decodeShip, encodeShip, ShipPlayback } from './net/ship';
import { TouchControls } from './touch';
import { safeArea } from './viewport';

const FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
/** Milliseconds without news before the friend's ship is shown as away. */
const AWAY = 1500;

export class Together {
  private readonly input: Input;
  private readonly touch: TouchControls;
  private readonly world = new Container();
  private readonly ships = new Container();
  private readonly grid = new WarpGrid();
  private readonly status = new Text({
    text: '',
    style: { fontFamily: FONT, fontSize: 16, fill: COLORS.text },
  });
  private readonly me = new Player();
  private readonly friend = new Player(COLORS.friend);
  private playback = new ShipPlayback();
  private echoes: Echo[] = [];
  private link: Link | null = null;
  private readonly lobby: Lobby;
  private rotated = false;
  private time = 0;
  private sendTimer = 0;
  private echoTimer = 0;

  constructor(private readonly app: Application, code: string) {
    this.input = new Input(app.canvas);
    this.touch = new TouchControls(app.canvas);
    this.touch.onActiveChange = () => this.layout();
    this.touch.sticksEnabled = true;
    this.lobby = new Lobby({
      host: () => this.connect(Link.host()),
      join: (room) => this.connect(Link.join(room)),
      cancel: () => this.disconnect(),
    });

    this.friend.gfx.visible = false;
    this.ships.addChild(this.friend.gfx, this.me.gfx);
    this.ships.filters = [
      new AdvancedBloomFilter({ threshold: 0.2, bloomScale: 1.8, blur: 8, quality: 6 }),
    ];
    this.world.addChild(this.grid.gfx, this.ships);
    this.status.anchor.set(0.5, 0);
    app.stage.addChild(this.world, this.status, this.touch.view);
    this.layout();
    app.renderer.on('resize', () => this.layout());
    app.ticker.add((t) => this.tick(Math.min(t.deltaMS / 1000, 1 / 20)));

    if (code) this.lobby.join(code);
    else this.lobby.showStart();

    if (import.meta.env.DEV || import.meta.env.VITE_TEST_TOOLS) {
      (window as unknown as Record<string, unknown>).__together = {
        info: () => ({
          state: this.link?.state ?? 'none',
          code: this.link?.code ?? '',
          me: { x: this.me.x, y: this.me.y },
          friend: this.friend.gfx.visible ? { x: this.friend.x, y: this.friend.y } : null,
          lag: this.playback.lag,
          sent: this.link?.sent ?? 0,
          received: this.link?.received ?? 0,
        }),
      };
    }
  }

  private connect(link: Link): void {
    this.link = link;
    link.onState = () => this.linkChanged(link);
    link.onMessage = (data) => {
      const update = decodeShip(data);
      if (update) this.playback.add(update, performance.now());
    };
    this.lobby.showConnecting();
  }

  private disconnect(): void {
    const link = this.link;
    this.link = null;
    link?.close();
    this.friend.gfx.visible = false;
    this.lobby.showStart();
  }

  private linkChanged(link: Link): void {
    if (link !== this.link) return;
    if (link.state === 'waiting') {
      this.friend.gfx.visible = false;
      this.lobby.showWaiting(link.code);
    } else if (link.state === 'together') {
      this.playback = new ShipPlayback();
      this.me.reset();
      this.me.x += link.role === 'host' ? -80 : 80;
      this.lobby.hide();
    } else if (link.state === 'closed') {
      this.link = null;
      this.friend.gfx.visible = false;
      this.lobby.showStart(link.problem);
    }
  }

  private tick(dt: number): void {
    this.time += dt;
    const now = performance.now();
    const { me, touch } = this;
    const { move, aim, dash } = readSteering(this.input, touch, this.world, this.rotated, me);
    if (dash) me.dash(move.x, move.y);
    me.update(dt, move.x, move.y, aim);
    const friend = this.link?.state === 'together' ? this.playback.at(now) : null;
    this.friend.gfx.visible = !!friend;
    if (friend) {
      Object.assign(this.friend, { x: friend.x, y: friend.y, angle: friend.angle });
    }

    this.echoTimer -= dt;
    if (this.echoTimer <= 0) {
      this.echoTimer = 0.025;
      if (me.dashed) this.trail(me);
      if (friend?.dashing) this.trail(this.friend);
    }
    this.echoes = this.echoes.filter((e) => {
      if (e.update(dt)) return true;
      e.gfx.destroy();
      return false;
    });

    // Behind on frames, skip updates instead of sending a burst.
    this.sendTimer = Math.min(this.sendTimer + dt, 2 / SEND_RATE);
    if (this.sendTimer >= 1 / SEND_RATE) {
      this.sendTimer -= 1 / SEND_RATE;
      const { x, y, vx, vy, angle, dashed } = me;
      this.link?.send(
        encodeShip({ x, y, vx, vy, angle, dashing: dashed, time: now, ...this.playback.reply(now) }),
      );
    }

    this.grid.update(dt);
    this.grid.draw(this.time);
    me.sync(this.time);
    this.friend.sync(this.time);
    this.friend.gfx.alpha = this.playback.silence(now) > AWAY ? 0.3 : 1;
    this.status.text = this.statusLine(now);
    touch.setButton('dash', true, me.dashCharge >= 1, me.dashCharge);
    touch.draw(this.time);
    this.input.endFrame();
    touch.endFrame();
  }

  private statusLine(now: number): string {
    const { link, playback } = this;
    if (link?.state !== 'together') return '';
    if (playback.silence(now) > AWAY) return 'Your friend is away';
    const lag = playback.lag === null ? '...' : `${Math.round(playback.lag)} ms`;
    return `Room ${link.code} · Round trip ${lag} · Sent ${link.sent}`;
  }

  private trail(ship: Player): void {
    this.grid.impulse(ship.x, ship.y, 90, 160);
    const echo = new Echo(ship.x, ship.y, ship.angle, ship.color);
    this.echoes.push(echo);
    this.ships.addChildAt(echo.gfx, 0);
  }

  /** Fit the arena to the window, on its side when that is noticeably bigger. */
  private layout(): void {
    const { width: w, height: h } = this.app.screen;
    const safe = safeArea();
    this.touch.layout(w, h, safe);
    const pad = 12;
    const top = safe.top + 40;
    const availW = w - safe.left - safe.right - pad * 2;
    const availH = h - safe.bottom - pad - top;
    const flat = Math.min(availW / ARENA.width, availH / ARENA.height);
    const turned = Math.min(availW / ARENA.height, availH / ARENA.width);
    this.rotated = turned > flat * 1.1;
    const scale = this.rotated ? turned : flat;
    const viewW = (this.rotated ? ARENA.height : ARENA.width) * scale;
    const viewH = (this.rotated ? ARENA.width : ARENA.height) * scale;
    const left = safe.left + pad + (availW - viewW) / 2;
    this.world.scale.set(scale);
    this.world.rotation = this.rotated ? Math.PI / 2 : 0;
    // Turning by 90 degrees swings the arena's origin to its top-right corner.
    this.world.position.set(this.rotated ? left + viewW : left, top + (availH - viewH) / 2);
    this.status.scale.set(clamp(w / 560, 0.6, 1));
    this.status.position.set(w / 2, safe.top + 12);
  }
}
