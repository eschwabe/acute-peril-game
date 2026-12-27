import { decodeFrame, encodeFrame, shipAt, type Frame, type Sprite } from './frame';
import type { ShipState } from '../game/entities';
import type { Link } from './link';
import { Playback, type Moment } from './playback';
import { SEND_RATE } from './protocol';

/** Frames a second while nothing moves, as on the pause screen. */
const IDLE_RATE = 4;

/** The friend in the other browser: `In` is what they tell us, `Out` what we tell them. */
export class Peer<In, Out> {
  /** Round trip to the other browser and back in milliseconds, smoothed. */
  lag: number | null = null;
  private readonly frames = new Playback<Frame<In>>();
  /** Info from frames not played back yet. */
  private unread: { time: number; info: In }[] = [];
  private lastAt = 0;
  private timer = 0;
  /** Messages from the friend so far. */
  received = 0;

  constructor(readonly link: Link) {
    link.onMessage = (data) => this.receive(decodeFrame<In>(data), performance.now());
  }

  private receive(f: Frame<In>, now: number): void {
    this.frames.add(f, now);
    this.unread.push(f);
    this.lastAt = now;
    this.received += 1;
    if (f.echo < 0) return;
    const lag = Math.max(0, now - f.echo - f.held);
    this.lag = this.lag === null ? lag : this.lag + (lag - this.lag) * 0.1;
  }

  /** Milliseconds since the friend was last heard from. */
  silence(now: number): number {
    return this.frames.silence(now);
  }

  moment(now: number): Moment<Frame<In>> | null {
    return this.frames.at(now);
  }

  ship(now: number): ShipState | null {
    const m = this.moment(now);
    return m && shipAt(m);
  }

  /**
   * What the friend said since the last call, oldest first. It is held back
   * to match the playback.
   */
  read(now: number): In[] {
    if (!this.unread.length) return [];
    const until = this.frames.clock(now);
    const due = this.unread.filter((u) => u.time <= until);
    this.unread = this.unread.slice(due.length);
    return due.map((u) => u.info);
  }

  /** True when the next frame is due. Behind on time, it skips rather than bursts. */
  due(dt: number, busy: boolean): boolean {
    const gap = 1 / (busy ? SEND_RATE : IDLE_RATE);
    this.timer = Math.min(this.timer + dt, gap * 2);
    if (this.timer < gap) return false;
    this.timer -= gap;
    return true;
  }

  send(ship: ShipState, info: Out, sprites: Sprite[] = []): void {
    const now = performance.now();
    const last = this.frames.last;
    this.link.send(
      encodeFrame({
        time: Math.floor(now),
        echo: last?.time ?? -1,
        held: last ? now - this.lastAt : 0,
        ship,
        info,
        sprites,
      }),
    );
  }
}
