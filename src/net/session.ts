import { keepAwake } from '../input/viewport';
import type { State, Table } from './coop';
import { Guest } from './guest';
import { Host } from './host';
import { Link } from './link';
import { Lobby } from './lobby';
import type { Mirror } from './mirror';

/** Milliseconds without news before the friend is shown as away. */
const AWAY = 1500;
/** Milliseconds of silence, or of a hidden page, after which a connection may be dead. */
const STALE = 10_000;
/** Messages that show a connection worked. A hidden friend sends fewer, so isn't retried. */
const PROVEN = 20;

/** Playing with a friend, from the lobby to the end: the room, and our side of the run. */
export class Session {
  readonly lobby: Lobby;
  link: Link | null = null;
  /** The friend's browser: at most one of these is set, by which of us runs the game. */
  host: Host | null = null;
  guest: Guest | null = null;
  private sentState: State = 'title';
  private hiddenAt = 0;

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
    // Phones can cut a hidden page's connection without telling it. In a run
    // the friend's silence shows that, but a waiting host expects silence.
    document.addEventListener('visibilitychange', () => {
      const now = performance.now();
      if (document.hidden) this.hiddenAt = now;
      else if (this.link?.state === 'waiting' && now - this.hiddenAt > STALE) this.link.renew();
    });
  }

  /** What is wrong with the connection, while a friend should be in the run but isn't. */
  get trouble(): string | null {
    const { link, table } = this;
    if (!table.run.arena.crew[1]?.remote || link?.state === 'together') return null;
    if (!link) return 'The connection to your friend is gone.';
    if (link.state === 'lost') return 'Connection lost. Reconnecting...';
    return link.role === 'host'
      ? `Your friend is disconnected.\nThey can come back with the code ${link.code}.`
      : 'Your friend is disconnected.\nWaiting for them to come back...';
  }

  /** Our side of the run, if a friend is here. */
  get side(): Host | Guest | null {
    return this.host ?? this.guest;
  }

  leaveRoom(): void {
    const { link } = this;
    this.link = null;
    link?.close();
    keepAwake(false);
  }

  /** The run is over for good, and so is the friend's part in it. */
  end(): void {
    this.host = this.guest = null;
    this.mirror.clear();
  }

  /** Act on the friend's messages. */
  read(now: number): void {
    // Playback runs a little behind. What is left of it when the connection
    // drops must not set a paused run going again.
    if (this.link?.state !== 'together') return;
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
    const silence = side.peer.silence(now);
    const away = silence > AWAY;
    if (silence > STALE && side.peer.received > PROVEN) {
      this.link?.renew();
      return null;
    }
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
    keepAwake(true);
  }

  private linkChanged(link: Link): void {
    if (link.state === 'closed') {
      this.link = null;
      keepAwake(false);
    }
    if (link.state === 'together') this.meet(link);
    else if (this.canGoOn(link)) this.hold(link);
    else {
      if (this.table.state !== 'title' && this.table.state !== 'lobby') this.table.endRun();
      this.table.openLobby();
      if (link.state === 'closed') this.lobby.showStart(link.problem);
      else if (link.state === 'waiting' && link.role === 'host') this.lobby.showWaiting(link.code);
      else this.lobby.showConnecting();
    }
  }

  /** The friend is here, for the first time or again. */
  private meet(link: Link): void {
    const { table } = this;
    const { arena } = table.run;
    if (link.role === 'guest') {
      arena.addFriend(true);
      // The run starts, or goes on, with the host's first message.
      this.guest = new Guest(link, table, this.mirror);
      return;
    }
    arena.addFriend(true);
    this.host = new Host(link, table);
    if (this.running) {
      arena.crew[1].show();
      this.host.newRun();
      // The pause screen no longer has to say what is wrong.
      if (table.state === 'paused') table.pause();
    } else {
      table.start();
      // They may still be in another app, sending the code.
      if (document.hidden) table.pause();
    }
    this.send();
  }

  /** Whether the run can wait for the connection. The host's can even go on without it. */
  private canGoOn(link: Link): boolean {
    return this.running && !(link.role === 'guest' && link.state === 'closed');
  }

  private get running(): boolean {
    const { state } = this.table;
    return state === 'playing' || state === 'paused' || state === 'pick';
  }

  /** Keep the run while the friend is gone. */
  private hold(link: Link): void {
    const { table } = this;
    this.host = null;
    // Without the friend, or once they are back, there is nothing to stop for.
    if (!this.trouble) return;
    if (link.role === 'guest' && table.state === 'pick') table.closePicker();
    // The host can still pick an upgrade; the run pauses after that.
    if (table.state !== 'pick') table.pause();
  }
}
