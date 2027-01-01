import { rng, type Vec3 } from '../_kit/meta';
import { BEDS, DECK, G, ORIGIN, ROT, TREES } from './plan';

const r = rng('supreme-court');
const plants: { species: string; position: Vec3; height?: number; crown?: number; scale?: number }[] = [];
const lines: { species: string; points: Vec3[]; opts?: { spacing?: number; scale?: [number, number] } }[] = [];

for (const [x, z] of TREES) {
  const h = 5.5 + r() * 1.8;
  plants.push({ species: 'young-street-tree', position: [x, DECK + 0.4, z], height: h, crown: h * 0.6 });
}
for (const [x0, x1, z0, z1, h] of BEDS) {
  const y = G + h - 0.08, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  lines.push({ species: 'hedge-low', points: x1 - x0 > z1 - z0 ? [[x0 + 0.3, y, cz], [x1 - 0.3, y, cz]] : [[cx, y, z0 + 0.3], [cx, y, z1 - 0.3]], opts: { scale: [0.8, 0.9] } });
}
export default { frame: { origin: ORIGIN, rotationY: ROT }, plants, lines };
