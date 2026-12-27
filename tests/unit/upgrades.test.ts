import { describe, expect, it } from 'vitest';
import { BOMB, DASH, UPGRADE } from '../../src/game/config';
import { UPGRADES, Upgrades, type UpgradeId } from '../../src/game/upgrades';

const ids = Object.keys(UPGRADES) as UpgradeId[];

/** Take every level of an upgrade. */
const max = (u: Upgrades, id: UpgradeId) => {
  while (u.level(id) < UPGRADES[id].levels.length) u.add(id);
};

describe('Upgrades', () => {
  it('offers different upgrades, and no spare ship while there are enough', () => {
    for (let i = 0; i < 100; i++) {
      const offer = new Upgrades().offer();
      expect(offer).toHaveLength(UPGRADE.choices);
      expect(new Set(offer).size).toBe(UPGRADE.choices);
      expect(offer).not.toContain('spareShip');
    }
  });

  it('stops offering an upgrade at its highest level', () => {
    const u = new Upgrades();
    max(u, 'ricochet');
    for (let i = 0; i < 100; i++) expect(u.offer()).not.toContain('ricochet');
  });

  it('still offers a spare ship once everything is maxed out', () => {
    const u = new Upgrades();
    for (const id of ids) if (id !== 'spareShip') max(u, id);
    expect(u.offer()).toEqual(['spareShip']);
  });

  it('changes stats, and resets them for a new run', () => {
    const u = new Upgrades();
    u.add('thrusters');
    u.add('quickDash');
    u.add('bombBay');
    expect(u.shipSpeed).toBeCloseTo(1 + UPGRADE.speedStep);
    expect(u.dashCooldown).toBeCloseTo(DASH.cooldown * UPGRADE.dashScale);
    expect(u.maxBombs).toBe(BOMB.max + 1);
    u.reset();
    expect(u.shipSpeed).toBe(1);
    expect(u.dashCooldown).toBe(DASH.cooldown);
    expect(u.maxBombs).toBe(BOMB.max);
  });

  it('lists upgrades with their level for the pause screen', () => {
    const u = new Upgrades();
    u.add('ricochet');
    u.add('ricochet');
    u.add('wingman');
    u.add('spareShip');
    expect(u.summary()).toEqual(['RICOCHET 2', 'WINGMAN']);
  });
});
