import { CLOSE, newCode, type Role, type RoomMessage } from './protocol';

/** Where the rooms are: the site the game is on, unless the build names another. */
const SERVER = import.meta.env.VITE_ROOM_SERVER || location.origin;

export type LinkState = 'connecting' | 'waiting' | 'together' | 'closed';

const REASONS: Record<number, string> = {
  [CLOSE.noRoom]: 'No room has that code. Check it with your friend.',
  [CLOSE.full]: 'That room already has two players.',
  [CLOSE.taken]: 'That code is in use. Please try again.',
  [CLOSE.hostLeft]: 'Your friend left the game.',
};

/** One player's connection to the other, through a room. */
export class Link {
  state: LinkState = 'connecting';
  /** Why the link closed, in words for the player. */
  problem = '';
  sent = 0;
  received = 0;
  onState: () => void = () => {};
  onMessage: (data: ArrayBuffer) => void = () => {};
  private readonly socket: WebSocket;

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
    const url = new URL(`/api/rooms/${code}?role=${role}`, SERVER);
    url.protocol = url.protocol.replace('http', 'ws');
    this.socket = new WebSocket(url);
    this.socket.binaryType = 'arraybuffer';
    this.socket.onopen = () => {
      if (role === 'host') this.become('waiting');
    };
    this.socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data !== 'string') {
        this.received += 1;
        this.onMessage(data);
        return;
      }
      const message = JSON.parse(data) as RoomMessage;
      this.become(message.type === 'joined' ? 'together' : 'waiting');
    };
    this.socket.onclose = (e) => {
      const lost =
        this.state === 'connecting'
          ? "Couldn't reach the room service."
          : 'The connection was lost.';
      this.problem = REASONS[e.code] ?? lost;
      this.become('closed');
    };
  }

  /** Send to the other player, if they are here. */
  send(data: ArrayBuffer): void {
    if (this.state !== 'together' || this.socket.readyState !== WebSocket.OPEN) return;
    this.sent += 1;
    this.socket.send(data);
  }

  close(): void {
    this.socket.onclose = null;
    this.socket.close();
    this.become('closed');
  }

  private become(state: LinkState): void {
    if (state === this.state) return;
    this.state = state;
    this.onState();
  }
}
