import { CLOSE, newCode, type Role, type RoomMessage } from './protocol';

/** Where the rooms are: the site the game is on, unless the build names another. */
const SERVER = import.meta.env.VITE_ROOM_SERVER || location.origin;

/**
 * `waiting` is for the other player, first or again. `lost` is while a dropped
 * connection is being restored.
 */
export type LinkState = 'connecting' | 'waiting' | 'together' | 'lost' | 'closed';

const REASONS: Record<number, string> = {
  [CLOSE.noRoom]: 'No room has that code. Check it with your friend.',
  [CLOSE.full]: 'That room already has two players.',
  [CLOSE.taken]: 'That code is in use. Please try again.',
  [CLOSE.hostLeft]: 'Your friend left the game.',
  [CLOSE.replaced]: 'The game is open in another tab.',
};

/** Between tries to restore a connection, and when to give up, in milliseconds. */
const RETRY = 1500;
const GIVE_UP = 90_000;

/** One player's connection to the other, through a room. It restores itself when it drops. */
export class Link {
  state: LinkState = 'connecting';
  /** Why the link closed, in words for the player. */
  problem = '';
  /** Called on every change, and each time the two players are connected again. */
  onState: () => void = () => {};
  onMessage: (data: ArrayBuffer) => void = () => {};
  private socket!: WebSocket;
  /** Tells the room that a new connection is the same player. */
  private readonly key = crypto.getRandomValues(new Uint32Array(4)).join('-');
  private lostAt = 0;
  private timer = 0;

  static host(): Link {
    return new Link(newCode(), 'host');
  }

  static join(code: string): Link {
    return new Link(code, 'guest');
  }

  private constructor(
    readonly code: string,
    readonly role: Role,
  ) {
    this.open();
  }

  private open(): void {
    const url = new URL(`/api/rooms/${this.code}?role=${this.role}&key=${this.key}`, SERVER);
    url.protocol = url.protocol.replace('http', 'ws');
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      // A guest hears at once whether there is a host.
      if (this.role === 'host') this.become('waiting');
    };
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data !== 'string') this.onMessage(data);
      else this.become((JSON.parse(data) as RoomMessage).type === 'joined' ? 'together' : 'waiting');
    };
    socket.onclose = (e) => this.dropped(e.code);
  }

  private dropped(code: number): void {
    const now = performance.now();
    if (this.state === 'waiting' || this.state === 'together') this.lostAt = now;
    // The host may be dropped too, and not back yet.
    const final = code in REASONS && !(code === CLOSE.noRoom && this.state !== 'connecting');
    if (this.state === 'connecting' || final || now - this.lostAt > GIVE_UP) {
      this.problem =
        REASONS[code] ??
        (this.state === 'connecting'
          ? "Couldn't reach the room service. If your internet works, today's free games may be used up. Try again tomorrow."
          : 'The connection was lost.');
      this.become('closed');
      return;
    }
    this.become('lost');
    this.timer = window.setTimeout(() => this.open(), RETRY);
  }

  /** Replace a connection that has gone quiet, as after a phone was locked. */
  renew(): void {
    if (this.state !== 'together' && this.state !== 'waiting') return;
    this.abandon();
    this.lostAt = performance.now();
    this.become('lost');
    this.open();
  }

  /** Send to the other player, if they are here. */
  send(data: ArrayBuffer): void {
    if (this.state !== 'together' || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(data);
  }

  /** Leave on purpose. */
  close(): void {
    this.abandon();
    this.become('closed');
  }

  private abandon(): void {
    clearTimeout(this.timer);
    this.socket.onopen = this.socket.onmessage = this.socket.onclose = null;
    this.socket.close(this.state === 'closed' ? 1000 : CLOSE.quit);
  }

  private become(state: LinkState): void {
    if (state === this.state && state !== 'together') return;
    this.state = state;
    this.onState();
  }
}
