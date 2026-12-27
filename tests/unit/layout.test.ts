import { describe, expect, it } from 'vitest';
import { ARENA } from '../../src/game/config';
import { layoutFor } from '../../src/view/layout';

const noInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const mouse = { active: false, topButtonsBottom: 0, topButtonsLeft: 0 };
const touch = (w: number) => ({ active: true, topButtonsBottom: 48, topButtonsLeft: w - 140 });

describe('layoutFor', () => {
  it.each([
    ['desktop', 1280, 800, mouse],
    ['phone, portrait', 390, 844, touch(390)],
    ['phone, landscape', 844, 390, touch(844)],
  ])('keeps the arena on the screen and in shape: %s', (_name, w, h, touchArea) => {
    const { arena, rotated, hud, meter } = layoutFor(w, h, noInsets, touchArea);
    expect(arena.left).toBeGreaterThanOrEqual(0);
    expect(arena.left + arena.width).toBeLessThanOrEqual(w);
    expect(arena.top).toBeGreaterThan(hud.top);
    expect(arena.top + arena.height).toBeLessThanOrEqual(h);
    const shape = ARENA.width / ARENA.height;
    expect(arena.width / arena.height).toBeCloseTo(rotated ? 1 / shape : shape);
    expect(meter.width).toBeGreaterThan(0);
  });

  it('turns the arena on its side only on a tall screen', () => {
    expect(layoutFor(390, 844, noInsets, touch(390)).rotated).toBe(true);
    expect(layoutFor(844, 390, noInsets, touch(844)).rotated).toBe(false);
    expect(layoutFor(1280, 800, noInsets, mouse).rotated).toBe(false);
  });

  it('keeps clear of a notch and of the touch buttons', () => {
    const safe = { ...noInsets, left: 50, right: 50 };
    const { arena, hud } = layoutFor(844, 390, safe, touch(844));
    expect(arena.left).toBeGreaterThanOrEqual(50);
    expect(hud.right).toBeLessThan(844 - 140);
  });
});
