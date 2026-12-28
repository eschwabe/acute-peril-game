import type { Graphics } from 'pixi.js';
import { COLORS } from '../game/config';
import { UPGRADES, type UpgradeId } from '../game/upgrades';

/** Draw an upgrade's icon around the origin, about 56 units across. */
export function drawUpgradeIcon(g: Graphics, id: UpgradeId): void {
  const color = UPGRADES[id].color;
  const line = { width: 3, color, cap: 'round', join: 'round' } as const;
  const ship = (x: number, y: number, s: number) =>
    g
      .poly([x, y - 14 * s, x + 8 * s, y + 10 * s, x, y + 5 * s, x - 8 * s, y + 10 * s], true)
      .fill({ color, alpha: 0.2 })
      .stroke(line);
  switch (id) {
    case 'ricochet':
      g.moveTo(-26, -20)
        .lineTo(26, -20)
        .stroke({ ...line, alpha: 0.5 });
      g.moveTo(-22, 22).lineTo(0, -16).lineTo(20, 18).stroke(line);
      g.moveTo(10, 13).lineTo(20, 18).lineTo(21, 7).stroke(line);
      break;
    case 'wingman':
      ship(-6, 0, 1.6);
      ship(20, 12, 0.8);
      break;
    case 'thrusters':
      ship(0, -8, 1.3);
      for (const x of [-9, 0, 9]) g.moveTo(x, 13).lineTo(x, x ? 20 : 27);
      g.stroke(line);
      break;
    case 'piercer':
      g.rect(-10, -10, 20, 20)
        .fill({ color, alpha: 0.2 })
        .stroke({ ...line, alpha: 0.6 });
      g.moveTo(-27, 0).lineTo(27, 0).moveTo(18, -8).lineTo(27, 0).lineTo(18, 8).stroke(line);
      break;
    case 'magnet':
      g.moveTo(-16, -22)
        .lineTo(-16, 2)
        .arc(0, 2, 16, Math.PI, 0, true)
        .lineTo(16, -22)
        .stroke({
          ...line,
          width: 7,
          cap: 'butt',
        });
      g.moveTo(-21, -14).lineTo(-11, -14).moveTo(11, -14).lineTo(21, -14);
      g.stroke({ width: 3, color: COLORS.background });
      break;
    case 'quickDash':
      for (const x of [-20, -4, 12])
        g.moveTo(x, -15)
          .lineTo(x + 13, 0)
          .lineTo(x, 15);
      g.stroke(line);
      break;
    case 'bombBay':
      g.poly([0, -24, 7, -7, 24, 0, 7, 7, 0, 24, -7, 7, -24, 0, -7, -7], true)
        .fill({ color, alpha: 0.2 })
        .stroke(line);
      break;
    case 'autoShield':
      g.circle(0, 0, 25).fill({ color, alpha: 0.12 }).stroke(line);
      ship(0, 0, 0.9);
      break;
    case 'spareShip':
      ship(-7, 2, 1.5);
      g.moveTo(20, -20).lineTo(20, -6).moveTo(13, -13).lineTo(27, -13).stroke(line);
      break;
  }
}
