/** The walkway beside the void: ship mural, frameless glass balustrade and floor hatches. */
import type { Build } from '../../../kit/build';
import { rodCamera } from '../../../kit/fixtures';
import type { Surf } from '../../../kit/mesh';
import { FE, LIGHT, S } from '../common';
import { F } from './finish';
import { MURAL_H, muralUV } from './mural';

/** Frameless glass balustrade with a slim steel cap rail, along an axis-aligned segment. Same signature as `B.rail`. */
export function balustrade(B: Build, ax: number, az: number, bx: number, bz: number, y: number) {
  const o = B.o, t = o.tess, H = 1.1, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.6)), w = L / n;
  if (L < 0.05) return;
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
  o.tess = 3; o.box(S.steel, x0 - 0.04, y, z0 - 0.04, x1 + 0.04, y + 0.08, z1 + 0.04, 'y');
  o.tess = 0;
  const rot = Math.atan2(bx - ax, bz - az), cap: Surf = { c: 0xc8cacc, r: 0.28, m: 0.7 };
  o.at(ax, y, az, rot, () => {
    for (let z = 0; z < L; z += 4) o.tube(cap, [0, H, z], [0, H, Math.min(L, z + 4)], 0.022, 8, true);
    for (let i = 0; i < n; i++) {
      const a = i * w + 0.006;
      o.box({ c: 0x6a8a84, r: 0.3 }, -0.006, 0.08, a - 0.012, 0.006, H - 0.02, a, 'yY');
      if (i) o.box(S.steel, -0.015, H - 0.07, a - 0.04, 0.015, H - 0.02, a + 0.03);
    }
  });
  B.g.at(ax, y, az, rot, () => { for (let i = 0; i < n; i++) B.g.wall({ c: 0x4a6a66, r: 0.05, e: 0.22 * 8 }, 0, i * w + 0.006, 0, (i + 1) * w - 0.006, 0.08, H - 0.02); });
  o.tess = t;
  B.walk.solid(x0 - 0.05, y - 0.5, z0 - 0.05, x1 + 0.05, y + 1.5, z1 + 0.05);
}

/** Access hatch set flush in the floor. */
export function floorHatch(B: Build, x: number, y: number, z: number, s = 0.4) {
  const o = B.o, t = o.tess; o.tess = 0;
  const rim: Surf = { c: 0x55575a, r: 0.4, m: 0.6 }, lid: Surf = { ...S.floor, c: 0x9c9a96 };
  o.floor(rim, x - s, z - s, x + s, z + s, y + 0.004);
  o.floor(lid, x - s + 0.025, z - s + 0.025, x + s - 0.025, z + s - 0.025, y + 0.007);
  for (const e of [-1, 1]) o.floor(rim, x + e * (s - 0.1) - 0.04, z - 0.015, x + e * (s - 0.1) + 0.04, z + 0.015, y + 0.01);
  o.tess = t;
}

/** Two runs of mural on the west wall, split by plain cladding. Returns the z where the last run ends. */
export function shipMural(B: Build, x: number, y: number, z0: number) {
  const runs: [number, number][] = [[z0, 12.8], [z0 + 12.8, 12.8], [z0 + 28.8, 9.6]];
  runs.forEach(([z, len], i) => {
    const u = muralUV(i, len);
    B.o.panel(F.mural, x + 0.012, y + 1.6, z + len / 2, len, MURAL_H, FE, i > 1 ? [u[2], u[1], u[0], u[3]] : u);
    B.bakes.light(B.zone, [x + 1.4, y + 3.2, z + 0.5], [x + 1.4, y + 3.2, z + len - 0.5], 1.3, LIGHT, 5, 0.2);
  });
  const [z, len] = runs[runs.length - 1];
  return z + len;
}

export function walkway(B: Build, o: { west: number; edge: number; y: number; ceil: number }) {
  const { west, edge, y, ceil } = o;
  floorHatch(B, west + 1.5, y, -9.6); floorHatch(B, west + 2.6, y, 6.5); floorHatch(B, edge - 1.2, y, 12);
  rodCamera(B, west + 1.2, ceil, -3.5, Math.PI, 0.7);
}
