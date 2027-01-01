// Palms, hedges and roof-garden trees, drawn by the vegetation system.
import type { Vec2, Vec3 } from '../_kit/meta';
import { BEDPOS, BEDS, CH, FLOOR, ORIGIN, PALMS, ROT } from './plan';

type Plant = { species: string; position: Vec3; height?: number; crown?: number; scale?: number; heading?: number };
const plants: Plant[] = [];
const fills: { species: string; polygon: Vec2[]; y: number; opts: { spacing: number; scale: [number, number] } }[] = [];

/** Run of joined hedge segments. */
function hedge(a: Vec2, e: Vec2, y: number, h: number) {
  const len = Math.hypot(e[0] - a[0], e[1] - a[1]), n = Math.max(1, Math.round(len / ((3 * h) / 0.8)));
  const heading = Math.atan2(-(e[1] - a[1]), e[0] - a[0]) + Math.PI;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    plants.push({ species: 'hedge-low', position: [a[0] + (e[0] - a[0]) * t, y, a[1] + (e[1] - a[1]) * t], height: h, crown: 0.8 * (len / n / 3) * 1.05, heading });
  }
}

for (const [x0, x1, z0, z1, h] of BEDS) {
  const y = FLOOR + h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (x1 - x0 > z1 - z0) {
    hedge([x0 + 0.3, z1 - 0.6], [x1 - 0.3, z1 - 0.6], y, 0.85);
    hedge([x0 + 0.3, z0 + 0.6], [x1 - 0.3, z0 + 0.6], y, 1.0);
    fills.push({ species: 'groundcover', polygon: [[x0 + 0.3, z0 + 0.3], [x1 - 0.3, z0 + 0.3], [x1 - 0.3, z1 - 0.3], [x0 + 0.3, z1 - 0.3]], y, opts: { spacing: 1.4, scale: [0.8, 1.1] } });
  } else {
    hedge([cx, z0 + 0.3], [cx, z1 - 0.3], y, 0.9);
    for (let z = z0 + 2.5; z < z1 - 1; z += 5) plants.push({ species: 'tembusu', position: [cx, y, z], height: 6.5, crown: 3.2 });
  }
}
for (const [x, z, h] of PALMS) plants.push({ species: 'alexandra-palm', position: [x, FLOOR, z], height: h });
BEDPOS.forEach(([x, z], i) => {
  hedge([x - 2.3, z], [x + 2.3, z], CH.deck + 0.5, 0.7);
  if (i % 2 === 0) plants.push({ species: 'frangipani', position: [x, CH.deck + 0.4, z], height: 4 });
});

export default { frame: { origin: ORIGIN, rotationY: ROT }, plants, fills };
