// What the game and the room service (server/) agree on. The server imports
// this file too, so it can't use anything from the browser.

export type Role = 'host' | 'guest';

/** Letters and digits that can't be mistaken for one another. */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

/** Tidy up a typed room code, or null if it can't be one. */
export function parseCode(text: string): string | null {
  const code = text.trim().toUpperCase();
  const valid =
    code.length === CODE_LENGTH && Array.from(code).every((c) => CODE_CHARS.includes(c));
  return valid ? code : null;
}

export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

/** Why the room closed a connection. Browsers only show codes from 4000 up. */
export const CLOSE = {
  /** The player left on purpose. */
  quit: 4000,
  /** There is no host in a room with this code. */
  noRoom: 4001,
  /** The room already has two players. */
  full: 4002,
  /** Another host has this code. */
  taken: 4003,
  /** The host ended the room on purpose. */
  hostLeft: 4004,
  /** Too many messages, or one that is too big. */
  flood: 4005,
  /** The same player connected again, so this connection is out of date. */
  replaced: 4006,
} as const;

/** Biggest message the room passes on, in bytes. */
export const MAX_MESSAGE = 32 * 1024;
/** Most messages a second from one player; the game sends SEND_RATE. */
export const MAX_RATE = 100;
/** Messages each player sends a second. Hosting cost is in proportion to it. */
export const SEND_RATE = 20;

/**
 * The room's own messages, sent as text. Everything the players send each
 * other is binary, which the room passes on without reading.
 */
export type RoomMessage = { type: 'joined' } | { type: 'left' };
