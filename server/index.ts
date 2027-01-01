// The game's server, a Cloudflare Worker: co-op rooms, and play stats
// (stats.ts). Each room is a Durable Object that holds two players and passes
// each one's messages to the other. The game itself runs in the host's browser.

import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE,
  MAX_MESSAGE,
  MAX_RATE,
  parseCode,
  type Role,
  type RoomMessage,
} from '../src/net/protocol';
import { forgetAddresses, receiveReport, sendStats, signIn, signOut, type StatsEnv } from './stats';
import statsPage from './stats.html';

interface Env extends StatsEnv {
  ROOMS: DurableObjectNamespace<Room>;
  ALLOWED_ORIGINS: string;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/stats') return showStatsPage();
    if (url.pathname === '/api/stats') {
      if (request.method === 'GET') return sendStats(request, env);
      if (request.method !== 'POST') return new Response('Not allowed', { status: 405 });
      return fromGame(request, env) ? receiveReport(request, env) : wrongOrigin();
    }
    if (url.pathname === '/api/stats/login') {
      if (request.method === 'POST') return signIn(request, env);
      if (request.method === 'DELETE') return signOut(request, env);
      return new Response('Not allowed', { status: 405 });
    }
    const code = parseCode(url.pathname.match(/^\/api\/rooms\/(\w+)$/)?.[1] ?? '');
    const role = url.searchParams.get('role');
    if (!code || (role !== 'host' && role !== 'guest')) {
      return new Response('Not found', { status: 404 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    if (!fromGame(request, env)) return wrongOrigin();
    return env.ROOMS.getByName(code).fetch(request);
  },

  /** Runs once a day; see "triggers" in wrangler.jsonc. */
  async scheduled(_event, env): Promise<void> {
    if (env.DB) await forgetAddresses(env.DB, Date.now());
  },
} satisfies ExportedHandler<Env>;

/** Keeps other sites' pages from using up the free daily allowance. */
function fromGame(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
  return origin === new URL(request.url).origin || (origin !== '' && allowed.includes(origin));
}

const wrongOrigin = () => new Response('Origin not allowed', { status: 403 });

/** The page itself is no secret; it asks for the password to get the stats. */
function showStatsPage(): Response {
  return new Response(statsPage, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
        "connect-src 'self'; frame-ancestors 'none'",
    },
  });
}

/** Kept with each connection, to recognize a player who comes back. */
interface Seat {
  key: string;
  /** The host's key, so the host can come back to a room where only the guest is left. */
  hostKey: string;
}

/**
 * Two connections, tagged with their role. Nothing is stored: the room exists
 * for as long as someone is connected, and until the host leaves on purpose.
 * It uses the WebSocket Hibernation API, so waiting for a friend costs nothing.
 */
export class Room extends DurableObject<Env> {
  /** Messages from each player in the current second. */
  private readonly counts = new Map<WebSocket, { second: number; n: number }>();

  async fetch(request: Request): Promise<Response> {
    const query = new URL(request.url).searchParams;
    const role = query.get('role') as Role;
    const key = query.get('key') ?? '';
    const { 0: client, 1: server } = new WebSocketPair();
    const host = this.player('host');
    const guest = this.player('guest');

    const old = role === 'host' ? host : guest;
    const hostKey = host ? seat(host).hostKey : guest ? seat(guest).hostKey : key;

    let refusal = 0;
    if (role === 'host' && key !== hostKey) refusal = CLOSE.taken;
    else if (role === 'guest' && !host) refusal = CLOSE.noRoom;
    else if (role === 'guest' && old && seat(old).key !== key) refusal = CLOSE.full;
    if (refusal) {
      // Browsers hide why a connection was refused, so accept it and say why.
      server.accept();
      server.close(refusal);
      return new Response(null, { status: 101, webSocket: client });
    }

    // The player's last connection may not have noticed yet that it is dead.
    old?.close(CLOSE.replaced);
    this.ctx.acceptWebSocket(server, [role]);
    server.serializeAttachment({ key, hostKey } satisfies Seat);
    const other = role === 'host' ? guest : host;
    if (other) {
      tell(other, { type: 'joined' });
      tell(server, { type: 'joined' });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message === 'string') return;
    if (message.byteLength > MAX_MESSAGE || this.tooFast(ws)) {
      ws.close(CLOSE.flood);
      this.leave(ws);
      return;
    }
    this.other(ws)?.send(message);
  }

  webSocketClose(ws: WebSocket, code: number): void {
    // Answer the close, or the player's browser waits seconds to hear it is done.
    ws.close();
    this.leave(ws, code === CLOSE.quit);
  }

  webSocketError(ws: WebSocket): void {
    this.leave(ws);
  }

  private player(role: Role): WebSocket | undefined {
    return this.ctx.getWebSockets(role).find((ws) => ws.readyState === WebSocket.OPEN);
  }

  private isHost(ws: WebSocket): boolean {
    return this.ctx.getTags(ws).includes('host');
  }

  private other(ws: WebSocket): WebSocket | undefined {
    return this.player(this.isHost(ws) ? 'guest' : 'host');
  }

  private leave(ws: WebSocket, quit = false): void {
    this.counts.delete(ws);
    // Nobody has left if the player is already back on another connection.
    if (this.player(this.isHost(ws) ? 'host' : 'guest')) return;
    const other = this.other(ws);
    if (!other) return;
    if (quit && this.isHost(ws)) other.close(CLOSE.hostLeft);
    else tell(other, { type: 'left' });
  }

  private tooFast(ws: WebSocket): boolean {
    const second = Math.floor(Date.now() / 1000);
    let count = this.counts.get(ws);
    if (count?.second !== second) {
      count = { second, n: 0 };
      this.counts.set(ws, count);
    }
    count.n += 1;
    return count.n > MAX_RATE;
  }
}

function seat(ws: WebSocket): Seat {
  return ws.deserializeAttachment() as Seat;
}

function tell(ws: WebSocket, message: RoomMessage): void {
  ws.send(JSON.stringify(message));
}
