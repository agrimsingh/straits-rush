// Paved aprons, planters, lamps and flagpoles around the building.
import type { Vec2 } from '../_kit/kit';
import { bx, cb, facet, type G } from './geo';
import { M } from './look';
import { plaza } from './plaza';
import { APRON, BEDS, FLAGS, LAMPS, POTS, SPHERES } from './site';

const G0 = 0.05;
const CORE: Vec2[] = [[-66.5, 1.5], [-58.5, 1.5], [-58.5, 13], [-50.5, 13], [-50.5, 26.5], [-33.5, 26.5], [-33.5, 26], [28, 26], [28, 41.5], [45.5, 41.5], [45.5, 12.5], [61.5, 12.5], [61.5, 7.5], [69, 7.5], [69, -11], [61.5, -11], [61.5, -16], [45.5, -16], [45.5, -24], [28, -24], [28, -16.5], [1, -16.5], [1, -29], [-20.5, -29], [-20.5, -11.5], [-41.5, -11.5], [-41.5, -35.5], [-58.5, -35.5], [-58.5, -10.5], [-66.5, -10.5]];

function lampPost(b: G, x: number, z: number) {
  b.cylinder(M.iron, x, 0, z, 0.2, 0.9, 8, { rTop: 0.12 });
  b.cylinder(M.iron, x, 0.9, z, 0.09, 3.6, 6, { rTop: 0.07 });
  bx(b, M.iron, -0.03 + x, x + 0.03, 4.0, 4.08, z - 0.8, z + 0.8);
  for (const s of [-1, 1]) {
    b.cylinder(M.bulb, x, 4.1, z + s * 0.8, 0.13, 0.55, 6, { rTop: 0.22, flat: true, top: false });
    b.cylinder(M.iron, x, 4.65, z + s * 0.8, 0.27, 0.25, 6, { rTop: 0.03, flat: true, top: false });
  }
}

function flag(b: G, x: number, z: number) {
  b.cylinder(M.steel, x, 0, z, 0.09, 18, 6, { rTop: 0.05 });
  const n = 6;
  for (let i = 0; i < n; i++) {
    const p = (k: number, v: number): [number, number, number] => [x + 0.12 * Math.sin(k * 1.3), 16.6 + v - k * 0.05, z + (k / n) * 1.8];
    const pts = [p(i, 0), p(i + 1, 0), p(i + 1, 1.2), p(i, 1.2)];
    const uv = (q: readonly number[]): [number, number] => [q[2] - z, q[1] - 16.6 + ((q[2] - z) / 1.8) * n * 0.05];
    facet(b, M.flag, pts, uv, [1, 0, 0]); facet(b, M.flag, pts, uv, [-1, 0, 0]);
  }
}

export function grounds(b: G) {
  b.shade({ glow: -0.04 }, () => {
    b.cap(M.pave, APRON, G0, false, [CORE]);
    // kerb skirt so the edge never floats over a dip
    APRON.forEach((p, i) => {
      const q = APRON[(i + 1) % APRON.length];
      facet(b, M.kerb, [[p[0], -1.5, p[1]], [q[0], -1.5, q[1]], [q[0], G0, q[1]], [p[0], G0, p[1]]], (v) => [v[0] + v[2], v[1]], [q[1] - p[1], 0, p[0] - q[0]]);
    });
    for (const [r, h] of BEDS) {
      bx(b, M.kerb, r.x0, r.x1, -0.3, h, r.z0, r.z1, 'flrk');
      bx(b, M.soil, r.x0, r.x1, h, h, r.z0, r.z1, 't');
    }
    if (b.lod > 0) return;
    for (const [x, z] of POTS) b.lathe(M.pot, [[0.35, 0], [0.5, 0.7], [0.55, 0.72], [0.55, 0.8], [0.45, 0.8]], x, 0, z, 10);

    // service hut beside the north-west wing
    cb(b, M.baseTrim, -63, 0, -16, 6, 3.2, 5);
    cb(b, M.trim, -63, 3.2, -16, 6.6, 0.3, 5.6, 'flrktb');
    b.at(-66.03, 0, -16, -Math.PI / 2, () => bx(b, M.grille, -1.5, 1.5, 0.4, 2.6, 0, 0.02, 'f'));
  });
  plaza(b);
  // polished spheres resting on the lawn
  for (const [x, z, r] of SPHERES) b.ellipsoid(M.mirror, [x, r * 0.94, z], r, b.lod ? 12 : 32, b.lod ? 8 : 20);
  if (b.lod > 0) return;
  for (const [x, z] of LAMPS) lampPost(b, x, z);
  for (const [x, z] of FLAGS) flag(b, x, z);
}
