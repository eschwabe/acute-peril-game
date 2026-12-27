// The co-op room service: a Cloudflare Worker with one Durable Object per
// room. A room holds two players and passes each one's messages to the other.
// The game itself runs in the host's browser.

import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE,
  MAX_MESSAGE,
  MAX_RATE,
  parseCode,
  type Role,
  type RoomMessage,
} from '../src/net/protocol';

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ALLOWED_ORIGINS: string;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const code = parseCode(url.pathname.match(/^\/api\/rooms\/(\w+)$/)?.[1] ?? '');
    const role = url.searchParams.get('role');
    if (!code || (role !== 'host' && role !== 'guest')) {
      return new Response('Not found', { status: 404 });
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 });
    }
    // Keeps other sites' pages from using up the free daily allowance.
    const origin = request.headers.get('Origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim());
    if (origin !== url.origin && !(origin && allowed.includes(origin))) {
      return new Response('Origin not allowed', { status: 403 });
    }
    return env.ROOMS.getByName(code).fetch(request);
  },
} satisfies ExportedHandler<Env>;

/**
 * Two connections, tagged with their role. Nothing is stored: the room exists
 * for as long as its host is connected. It uses the WebSocket Hibernation API,
 * so a host waiting for a friend costs nothing.
 */
export class Room extends DurableObject<Env> {
  /** Messages from each player in the current second. */
  private readonly counts = new Map<WebSocket, { second: number; n: number }>();

  async fetch(request: Request): Promise<Response> {
    const role = new URL(request.url).searchParams.get('role') as Role;
    const { 0: client, 1: server } = new WebSocketPair();
    const host = this.player('host');
    const guest = this.player('guest');

    let refusal = 0;
    if (role === 'host' && host) refusal = CLOSE.taken;
    else if (role === 'guest' && !host) refusal = CLOSE.noRoom;
    else if (role === 'guest' && guest) refusal = CLOSE.full;
    if (refusal) {
      // Browsers hide why a connection was refused, so accept it and say why.
      server.accept();
      server.close(refusal);
      return new Response(null, { status: 101, webSocket: client });
    }

    this.ctx.acceptWebSocket(server, [role]);
    if (role === 'guest' && host) {
      tell(host, { type: 'joined' });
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

  webSocketClose(ws: WebSocket): void {
    this.leave(ws);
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

  private leave(ws: WebSocket): void {
    this.counts.delete(ws);
    const other = this.other(ws);
    if (!other) return;
    if (this.isHost(ws)) other.close(CLOSE.hostLeft);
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

function tell(ws: WebSocket, message: RoomMessage): void {
  ws.send(JSON.stringify(message));
}
