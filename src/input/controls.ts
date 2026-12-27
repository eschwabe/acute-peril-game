import type { Container } from 'pixi.js';
import type { Input } from './input';
import type { Vec } from '../game/math';
import type { TouchControls } from './touch';

/** Turn a direction on screen into one in the arena, which may be on its side. */
export function screenToArena(x: number, y: number, rotated: boolean): Vec {
  // The arena is turned 90 degrees clockwise in portrait, so undo that.
  return rotated ? { x: y, y: -x } : { x, y };
}

/** What the player wants the ship to do this frame, in arena directions. */
export interface Steering {
  move: Vec;
  /** The point to aim at. */
  aim: Vec;
  dash: boolean;
  /** Held down. */
  fire: boolean;
  bomb: boolean;
}

/** Combine the keyboard, mouse and touch sticks. */
export function readSteering(
  input: Input,
  touch: TouchControls,
  world: Container,
  rotated: boolean,
  ship: { x: number; y: number; angle: number },
): Steering {
  // Movement in screen directions: keys plus the touch stick.
  let sx =
    (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) -
    (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0);
  let sy =
    (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0) -
    (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0);
  sx += touch.moveX;
  sy += touch.moveY;
  const move = screenToArena(sx, sy, rotated);
  let aim: Vec;
  if (!touch.active) {
    aim = world.toLocal({ x: input.mouseX, y: input.mouseY });
  } else {
    // Aim stick first; otherwise face the way the move stick points;
    // otherwise keep the current heading.
    let dir = { x: Math.cos(ship.angle), y: Math.sin(ship.angle) };
    if (touch.aiming) dir = screenToArena(touch.aimX, touch.aimY, rotated);
    else if (touch.moveX || touch.moveY) dir = move;
    // Far away, so moving this frame (a dash above all) can't skew the angle.
    aim = { x: ship.x + dir.x * 1e5, y: ship.y + dir.y * 1e5 };
  }
  const dash =
    input.justPressed('ShiftLeft') ||
    input.justPressed('ShiftRight') ||
    input.justPressed('KeyE') ||
    touch.justPressed('dash');
  const fire = input.mouseDown || touch.firing;
  const bomb = input.justPressed('Space') || input.rightClicked || touch.justPressed('bomb');
  return { move, aim, dash, fire, bomb };
}
