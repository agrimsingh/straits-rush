// Paving, planters, bollards and the name wall around the building.
import { SignAtlas, type MeshBuilder, type Vec2 } from '../_kit/kit';
import { blk, horiz } from './geo';
import { M } from './mats';
import { BEDS, CORE, CX, CZ, DECK, G, PAVS, PZ, SITE, TREES, UX0, edgeX } from './plan';

export const SIGN = { x: CX + 12, z: PZ + 3.2 };

function planter(b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, h: number) {
  const t = 0.15;
  if (!b.near) { blk(b, M.kerb, x0, x1, y, y + h, z0, z1, 'k'); horiz(b, M.soil, x0, x1, z0, z1, y + h); return; }
  blk(b, M.kerb, x0, x1, y, y + h, z1 - t, z1, 'tk'); blk(b, M.kerb, x0, x1, y, y + h, z0, z0 + t, 'tk');
  blk(b, M.kerb, x0, x0 + t, y, y + h, z0 + t, z1 - t, 't'); blk(b, M.kerb, x1 - t, x1, y, y + h, z0 + t, z1 - t, 't');
  horiz(b, M.soil, x0 + t, x1 - t, z0 + t, z1 - t, y + h - 0.08);
}
const bollard = (b: MeshBuilder, x: number, z: number) =>
  b.lathe(M.bollard, [[0.24, 0], [0.24, 0.62], [0.2, 0.68], [0, 0.68]], x, G, z, b.pick(12, 6), { crease: true });

export function ground(b: MeshBuilder) {
  if (b.lod === 2) return;
  b.extrude(M.pave, SITE, -3, G, { smooth: 0 });
  for (const [x0, x1, z0, z1, h] of BEDS) planter(b, x0, x1, z0, z1, G, h);
  for (const [x, z] of TREES) planter(b, x - 0.8, x + 0.8, z - 0.8, z + 0.8, DECK, 0.5);

  // Name wall beside the main entrance.
  blk(b, M.frameJ, SIGN.x - 3.2, SIGN.x + 3.2, G, 1.5, SIGN.z - 0.25, SIGN.z + 0.25, 'tk');
  for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) bollard(b, CX + i * 1.8, s * (PZ + 3.4));
  for (let i = -4; i <= 4; i++) bollard(b, edgeX(CZ + i * 1.8) - 1.2, CZ + i * 1.8);
  if (!b.near) return;

  // Darker bands leading to the doors.
  for (const s of [-1, 1]) for (const k of [-1, 1]) {
    const [a, e] = s < 0 ? [-42.4, CORE.z0] : [CORE.z1, 42.4];
    horiz(b, M.band, CX + k * 5 - 0.3, CX + k * 5 + 0.3, a, e, G + 0.012);
  }
  for (const k of [-1, 1]) horiz(b, M.band, edgeX(CZ) - 1, UX0, CZ + k * 5 - 0.3, CZ + k * 5 + 0.3, G + 0.012);
  // Kerb along both streets.
  for (const s of [-1, 1]) {
    const z = s * 42.5, x = edgeX(z) - 2.5;
    const ring: Vec2[] = [[x, z - 0.2], [60, z - 0.2], [60, z + 0.2], [x, z + 0.2]];
    b.extrude(M.kerb, ring, -0.5, G + 0.04, { smooth: 0 });
  }
  // Benches along the lane.
  for (const p of PAVS) if (p.kind === 'side' && p.z0 > 0) for (let x = p.x0 + 8; x < p.x1 - 4; x += 14) {
    if (Math.abs(x - SIGN.x) < 5) continue;
    blk(b, M.kerb, x - 1.2, x + 1.2, G, 0.55, PZ + 2.6, PZ + 3.1, 'tk');
  }
  const atlas = SignAtlas.create([{ text: 'SUPREME COURT', color: '#2c2a28', glowColor: '#ffd9a8', heightM: 0.42, weight: 500, spacing: 0.18, glow: 1.2 }]);
  if (atlas) { atlas.place(0, SIGN.x, 0.95, SIGN.z + 0.27, Math.PI, 5.6); b.add(atlas.mesh()); }
}
