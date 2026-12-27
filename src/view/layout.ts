import { ARENA } from '../game/config';
import { clamp } from '../game/math';
import type { Insets } from '../input/viewport';

/** Where everything goes on a screen of a given size. */
export interface Layout {
  /** The arena is turned 90 degrees, so that it fills a portrait screen. */
  rotated: boolean;
  /** The arena's place on the screen, and its size there. */
  arena: { left: number; top: number; width: number; height: number; scale: number };
  /** Narrow screens put the multiplier and power-ups under the score. */
  narrow: boolean;
  hud: { left: number; right: number; middle: number; top: number; scale: number };
  /** The level meter's distance from the top of the HUD, and its width. */
  meter: { offset: number; width: number };
  /** The room the level label has between the score and the lives. */
  labelRoom: number;
}

/** What the layout needs to know about the touch buttons in the top-right corner. */
interface TouchArea {
  active: boolean;
  topButtonsBottom: number;
  topButtonsLeft: number;
}

/** Fit the arena in the window, leaving room for the HUD. */
export function layoutFor(w: number, h: number, safe: Insets, touchArea: TouchArea): Layout {
  const touch = touchArea.active;
  // HUD text shrinks on small screens (down to 60%) but never grows.
  const hs = clamp(Math.min(w / 760, h / 700), 0.6, 1);
  const pad = (touch ? 8 : 16) * Math.max(hs, 0.75);
  const availW = w - safe.left - safe.right - pad * 2;
  const fitFlat = Math.min(availW / ARENA.width, (h - 56 * hs - pad) / ARENA.height);
  const fitTurned = Math.min(availW / ARENA.height, (h - 80 * hs - pad) / ARENA.width);
  // Turn the arena on its side when that makes it noticeably bigger.
  const rotated = fitTurned > fitFlat * 1.1;
  const narrow = rotated || w < 700;

  // In portrait with touch, the HUD sits under the touch buttons.
  const hudTop = touch && narrow ? touchArea.topButtonsBottom + 8 : safe.top + 16 * hs;
  // The level meter sits under the label; its boss icon needs ~12px below it.
  const meterOff = (narrow ? 56 : 26) * hs;
  const top = hudTop + Math.max((narrow ? 66 : 40) * hs, meterOff + 14);
  const bottom = h - safe.bottom - pad;
  const viewW = rotated ? ARENA.height : ARENA.width;
  const viewH = rotated ? ARENA.width : ARENA.height;
  const scale = Math.min(availW / viewW, (bottom - top) / viewH);
  const width = viewW * scale;
  const height = viewH * scale;
  const left = safe.left + pad + (availW - width) / 2;
  // With touch in portrait, keep the arena up top and leave the bottom for thumbs.
  const y = touch && rotated ? top : top + (bottom - top - height) / 2;

  // The HUD lines up with the arena, or with the screen edges when narrow,
  // and keeps clear of the touch buttons in the top-right corner.
  const hudLeft = narrow ? safe.left + pad : left;
  let hudRight = narrow ? w - safe.right - pad : left + width;
  if (touch && !narrow) hudRight = Math.min(hudRight, touchArea.topButtonsLeft - 12);
  const room = hudRight - hudLeft;
  return {
    rotated,
    arena: { left, top: y, width, height, scale },
    narrow,
    hud: {
      left: hudLeft,
      right: hudRight,
      middle: narrow ? (hudLeft + hudRight) / 2 : w / 2,
      top: hudTop,
      scale: hs,
    },
    // Leave room for the boss icon at either end, and keep clear of the score and lives.
    meter: {
      offset: meterOff,
      width: narrow ? Math.min(420, room - 70) : Math.min(420, w * 0.35, room - 2 * 190 * hs - 30),
    },
    // On narrow screens the label shares a line with the score and lives.
    labelRoom: narrow ? room - 2 * 185 * hs : Infinity,
  };
}
