// The Padang Atrium between the two wings: glazing, link bridges and stand-in contents.
import { tree } from './canopy';
import { M, blk, front, horiz, oquad, side, type G } from './geom';
import { ATRIUM, CAN, CH_L, FLOOR, FRONT, REAR, SC, SC_R, hiY } from './plan';


/** Glazed end wall in the facade frame centred on the doorway. */
function screenWall(b: G, xa: number, xb: number, top: number) {
  const { doorW, doorH } = ATRIUM;
  if (b.lod) { front(b, M.lobby, xa, xb, 0, top, 0); return; }
  front(b, M.clear, xa, -doorW, FLOOR, top, 0, 3);
  front(b, M.clear, doorW, xb, FLOOR, top, 0, 3);
  front(b, M.clear, -doorW, doorW, doorH, top, 0, 3);
  const n = Math.round((xb - xa) / 2.65);
  for (let i = 0; i <= n; i++) {
    const x = xa + ((xb - xa) * i) / n;
    blk(b, M.brass, x - 0.05, x + 0.05, Math.abs(x) < doorW ? doorH : FLOOR, top, -0.25, 0.06, 'k');
  }
  for (let y = doorH; y < top - 0.5; y += 4.4) blk(b, M.brass, xa, xb, y, y + 0.1, -0.1, 0.08, 'tbk');
  for (const sx of [-1, 1]) blk(b, M.steel, sx * doorW - 0.1, sx * doorW + 0.1, FLOOR, doorH, -0.3, 0.15, 'k');
  // Open sliding leaves parked beside the doorway.
  blk(b, M.steel, -doorW - 2.4, doorW + 2.4, doorH + 0.1, doorH + 0.5, 0, 0.35, 'tbk');
  for (const sx of [-1, 1]) {
    const a = Math.min(sx * doorW, sx * (doorW + 2.4)), c = Math.max(sx * doorW, sx * (doorW + 2.4));
    front(b, M.clear, a, c, FLOOR, doorH, 0.15);
    for (const x of [a, c]) blk(b, M.steel, x - 0.04, x + 0.04, FLOOR, doorH, 0.12, 0.18);
    blk(b, M.steel, a, c, FLOOR, FLOOR + 0.15, 0.12, 0.18); blk(b, M.frosted, a, c, 1.2, 1.3, 0.14, 0.17, 't');
    blk(b, M.steel, Math.min(sx * doorW, sx * 8), Math.max(sx * doorW, sx * 8), FLOOR, FLOOR + 0.2, -0.1, 0.1, 't');
  }
  for (let y = doorH + 4.4; y < top - 0.5; y += 8.8) blk(b, M.steel, xa, xb, y - 0.2, y + 0.3, -0.7, -0.4, 'tbk');
}

export function atrium(b: G) {
  const { x, backZ } = ATRIUM, top = CAN.loY - 0.55;
  b.at(x, 0, CAN.doorZ, 0, () => screenWall(b, SC_R - x, CH_L - x, top));
  b.at(x, 0, backZ, Math.PI, () => screenWall(b, x - CH_L, x - SC_R, CAN.loY - 1.1));
  horiz(b, M.pave, SC_R, CH_L, REAR, FRONT, FLOOR);
  horiz(b, M.pave, SC.nInset, SC_R, SC.nRear, SC.back, FLOOR);
  if (b.lod === 2) return;
  // Structure that belongs to the shell: tree column and the two link bridges.
  tree(b, x - 3, -2, FLOOR, hiY(-2) - 0.55, 5.5);
  tree(b, x + 1, -24, FLOOR, CAN.loY - 0.8, 3.6);
  b.box(M.steel, [SC.nInset, 9.6, -9.5], [CH_L, 10.1, -5.5], { top: M.inFloor, bottom: M.white });
  b.box(M.steel, [SC_R, 14.4, 12], [CH_L, 14.9, 16], { top: M.inFloor, bottom: M.white });
  for (const [x0, y, z0, z1] of [[SC.nInset, 10.1, -9.5, -5.5], [SC_R, 14.9, 12, 16]]) for (const z of [z0, z1]) {
    front(b, M.clear, x0, CH_L, y, y + 1.1, z);
    blk(b, M.steel, x0, CH_L, y + 1.1, y + 1.16, z - 0.04, z + 0.04);
  }
  if (b.lod) return;
  // Broad staircase and landings seen through the glass; hidden when the walk-in interior loads.
  b.group('contents:main', [x, FLOOR, 0], () => b.shade({ glow: (_x, y) => 0.9 - y * 0.03, ao: 0.8 }, () => {
    horiz(b, M.inFloor, SC_R, CH_L, backZ, CAN.doorZ, FLOOR + 0.02);
    horiz(b, M.inFloor, SC.nInset, SC_R, SC.nRear, SC.back, FLOOR + 0.02);
    for (let i = 0; i < 24; i++) {
      const y = (10.1 * (i + 1)) / 24, z = 6 - i * 0.48;
      blk(b, M.inFloor, x + 1, CH_L - 0.3, y - 0.6, y, z - 0.48, z, 'tb');
    }
    oquad(b, M.white, [x + 1, 0, 6], [CH_L - 0.3, 0, 6], [CH_L - 0.3, 9.6, -5.5], [x + 1, 9.6, -5.5], [0, -1, 0]);
    for (let i = 0; i < 2; i++) {
      const a = SC_R + 1.5 + i * 9.5;
      blk(b, M.inStone, a, a + 3.5, FLOOR, FLOOR + 1.05, 14, 15.2, 'tk');
      blk(b, M.inWood, a - 0.05, a + 3.55, FLOOR + 1.05, FLOOR + 1.12, 13.95, 15.25, 'tbk');
      horiz(b, M.lampIn, a + 0.5, a + 3, 14.4, 14.8, 4.2, false);
      blk(b, M.inWood, a + 0.5, a + 3, FLOOR, FLOOR + 0.45, 9, 9.6, 'tk');
    }
    // Stair balustrade and hanging lights.
    oquad(b, M.clear, [x + 1, 0.6, 6], [x + 1, 10.1, -5.5], [x + 1, 11.2, -5.5], [x + 1, 1.7, 6], [-1, 0, 0]);
    b.strut(M.brass, [x + 1, 1.7, 6], [x + 1, 11.2, -5.5], 0.04, 4);
    for (let i = 0; i < 6; i++) { const zz = 18 - i * 7; b.ellipsoid(M.lampIn, [x + (i % 2 ? 3 : -3), 7 + (i % 3), zz], [0.5, 0.25, 0.5], 8, 4); }
    b.box(M.inWall, [SC.nInset + 0.2, FLOOR, -18], [SC.nInset + 5, 3.4, -11]);
    // Display walls with plain colour fields.
    for (let i = 0; i < 3; i++) {
      const zz = -14 - i * 4.5;
      blk(b, M.inWall, CH_L - 0.8, CH_L - 0.5, FLOOR, 4.5, zz - 1.8, zz + 1.8);
      b.shade({ tint: ([[0.8, 0.45, 0.35], [0.4, 0.55, 0.6], [0.85, 0.7, 0.4]] as const)[i] }, () => side(b, M.inArt, CH_L - 0.83, 1.3, 3.2, zz - 1.1, zz + 1.1, -1));
    }
  }));
}
