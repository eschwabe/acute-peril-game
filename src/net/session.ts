import type { State, Table } from './coop';
import { Guest } from './guest';
import { Host } from './host';
import { Link } from './link';
import { Lobby } from './lobby';
import type { Mirror } from './mirror';

/** Milliseconds without news before the friend is shown as away. */
const AWAY = 1500;

/** Playing with a friend, from the lobby to the end: the room, and our side of the run. */
export class Session {
  readonly lobby: Lobby;
  link: Link | null = null;
  /** The friend's browser: at most one of these is set, by which of us runs the game. */
  host: Host | null = null;
  guest: Guest | null = null;
  private sentState: State = 'title';

  constructor(
    private readonly table: Table,
    readonly mirror: Mirror,
  ) {
    this.lobby = new Lobby({
      open: () => table.openLobby(),
      host: () => this.connect(Link.host()),
      join: (code) => this.connect(Link.join(code)),
      cancel: () => {
        this.leaveRoom();
        this.lobby.showStart();
      },
      back: () => table.toTitle(),
    });
  }

  /** Our side of the run, if a friend is here. */
  get side(): Host | Guest | null {
    return this.host ?? this.guest;
  }

  leaveRoom(): void {
    const { link } = this;
    this.link = null;
    link?.close();
  }

  /** The run is over for good, and so is the friend's part in it. */
  end(): void {
    this.host = this.guest = null;
    this.mirror.clear();
  }

  /** Act on the friend's messages. */
  read(now: number): void {
    this.host?.read(now);
    this.guest?.read(now);
  }

  /**
   * Send news when it's due. Returns a line on how the connection is doing, or
   * null without a friend.
   */
  update(dt: number, now: number): { away: boolean; text: string } | null {
    const { side } = this;
    if (!side) return null;
    const { state } = this.table;
    const { lag } = side.peer;
    const away = side.peer.silence(now) > AWAY;
    const busy = state === 'playing' || state !== this.sentState || side.hasNews;
    if (side.peer.due(dt, busy)) this.send();
    if (away) return { away, text: 'Your friend is away' };
    return { away, text: lag === null ? '' : `${Math.round(lag)} ms` };
  }

  send(): void {
    this.sentState = this.table.state;
    this.side?.send();
  }

  private connect(link: Link): void {
    this.table.openLobby();
    this.link = link;
    link.onState = () => {
      if (link === this.link) this.linkChanged(link);
    };
    this.lobby.showConnecting();
  }

  private linkChanged(link: Link): void {
    const { table } = this;
    if (link.state === 'together') {
      table.run.arena.addFriend(true);
      if (link.role === 'guest') {
        // The run starts with the host's first message.
        this.guest = new Guest(link, table, this.mirror);
        return;
      }
      this.host = new Host(link, table);
      table.start();
      // They may still be in another app, sending the code.
      if (document.hidden) table.pause();
      this.send();
      return;
    }
    const playing = !!this.side;
    if (playing) table.endRun();
    if (link.state === 'waiting') {
      table.openLobby();
      this.lobby.showWaiting(link.code, playing ? 'Your friend left the game.' : '');
    } else {
      this.link = null;
      this.lobby.showStart(link.problem);
    }
  }
}
