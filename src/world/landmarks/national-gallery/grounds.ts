// Forecourt on St Andrew's Road: paving, granite planters, bollards, benches and the sign plinth.
import { M, blk, horiz, type G } from './geom';
import { APRON, ATRIUM, BEDS, CH, CH_R, FLOOR, FRONT, REAR, SC, SIGN, STAIR } from './plan';

const Y = FLOOR;

function bollard(b: G, x: number, z: number) {
  if (b.lod) { b.cylinder(M.brass, x, Y, z, 0.16, 0.8, 4, { top: false }); return; }
  b.lathe(M.brass, [[0.16, 0], [0.16, 0.78], [0.13, 0.82], [0, 0.82]], x, Y, z, 10, { crease: true });
  b.cylinder(M.dark, x, Y + 0.66, z, 0.163, 0.03, 10, { top: false });
}

function bench(b: G, x: number, z: number) {
  b.block(M.wood, x, Y + 0.38, z, 2.2, 0.08, 0.55, { bottom: true });
  for (const d of [-0.8, 0.8]) b.block(M.granite, x + d, Y, z, 0.2, 0.38, 0.45);
}

export function grounds(b: G) {
  b.extrude(M.granite, APRON, -0.5, Y, { top: M.pave, smooth: 0 });
  // Walk along Coleman Street.
  b.box(M.granite, [CH_R - 0.5, -0.5, REAR], [CH_R + 5.6, Y, FRONT - 1.6], { top: M.pave });
  for (const [x0, x1, z0, z1, h] of BEDS) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    b.block(M.granite, cx, Y - 0.1, cz, w, h + 0.1, d, { bevel: 0.04, top: M.soil });
    if (b.lod) b.block(M.hedge, cx, Y + h, cz, w - 0.3, 0.7, d - 0.3);
    else b.block(M.soil, cx, Y + h, cz, w - 0.4, 0.25, d - 0.4, { bevel: 0.12 });
  }
  // Plinth carrying the freestanding letters, and the frosted glass wall.
  const sx = (SIGN.x0 + SIGN.x1) / 2, sw = SIGN.x1 - SIGN.x0;
  b.block(M.granite, sx, Y - 0.1, SIGN.z, sw + 0.6, 0.75, 0.7, { bevel: 0.04 });
  b.block(M.frosted, sx, Y + 0.65, SIGN.z, sw, 0.3, 0.4);
  for (let i = 0; i < 5; i++) b.block(M.frosted, SIGN.wall - 2.6 + i * 1.3, Y + 0.3, 32.2, 1.26, 2.0, 0.1);
  b.block(M.granite, SIGN.wall, Y - 0.1, 32.2, 6.8, 0.4, 0.5);

  // Bollard rows guarding the entrances.
  const rows: [number, number, number][] = [[CH.x - 16, CH.x + 16, STAIR.z0 + STAIR.out + 1.4], [ATRIUM.x - 7, ATRIUM.x + 7, 36.5], [SC.x - 11, SC.x + 11, SC.porchZ + 2.2]];
  for (const [a, c, z] of rows) {
    const n = Math.round((c - a) / 1.8);
    for (let i = 0; i <= n; i++) bollard(b, a + ((c - a) * i) / n, z);
  }
  if (b.lod) return;
  // Drainage channels and darker inlay bands.
  for (const [a, c, z] of [[SC.x - 38, SC.x - 15, FRONT + 3.4], [SC.x + 15, SC.x + 38, FRONT + 3.4], [CH.x - 41, CH.x - 13, STAIR.z0 + 0.6], [CH.x + 13, CH.x + 41, STAIR.z0 + 0.6]]) {
    horiz(b, M.dark, a, c, z, z + 0.18, Y + 0.012);
    for (let x = a + 2; x < c; x += 4.75) horiz(b, M.step, x, x + 0.4, x > 0 ? 34.3 : z + 0.3, 38.6, Y + 0.01);
  }
  horiz(b, M.step, -100, 98, 38.6, 39.0, Y + 0.01);
  for (const x of [CH.x + 22, CH.x + 34, CH.x + 46, SC.x - 25, SC.x + 25]) bench(b, x, x > 0 ? 34.6 : FRONT + 4.4);
  // Low lights washing the plinth.
  for (let x = SIGN.x0 + 1; x < SIGN.x1; x += 3) blk(b, M.coveWarm, x, x + 1.2, Y + 0.95, Y + 0.97, SIGN.z + 0.1, SIGN.z + 0.16, 't');
}
