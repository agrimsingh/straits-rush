// Planting drawn by the vegetation system.
import type { Vec3 } from '../_kit/meta';
import { BEDS, FLOOR, ORIGIN, ROT, TROUGHS, inRect, r2, type Rect } from './plan';

const at = (r: Rect, a: number, y: number, b = 0): Vec3 => { const [x, z] = inRect(r, a, b); return [r2(x), y, r2(z)]; };
const plants: { species: string; position: Vec3; height?: number }[] = [];
const lines: { species: string; points: Vec3[]; opts?: { spacing?: number; scale?: [number, number] } }[] = [];
const TREES = ['trumpet-tree', 'frangipani', 'gelam', 'bucida'];
const SHRUBS = ['ixora', 'heliconia', 'broadleaf-cluster', 'ti-plant', 'fern-clump'];

for (const t of TROUGHS) lines.push({ species: 'hedge-low', points: [at(t, -t.w / 2 + 0.3, FLOOR + 0.5), at(t, t.w / 2 - 0.3, FLOOR + 0.5)], opts: { scale: [0.6, 0.75] } });
BEDS.forEach((b, i) => {
  lines.push({ species: 'bed-layered', points: [at(b, -b.w / 2 + 0.5, 0.45), at(b, b.w / 2 - 0.5, 0.45)], opts: { scale: [0.7, 0.9] } });
  for (let j = 0; j < 3; j++) if (j !== 1) plants.push({ species: SHRUBS[(i + j * 2) % SHRUBS.length], position: at(b, (j - 1) * b.w * 0.3, 0.5), height: 1.1 });
  // Trees stay off the Boon Tat front and the narrow Raffles Quay pavement so the hall remains in view.
  const front = (b.z > 30 && Math.abs(b.x) < 20) || (b.x > 34 && Math.abs(b.z) < 18);
  if (front) plants.push({ species: 'golden-cane-palm', position: at(b, 0, 0.5), height: 3.6 });
  else plants.push({ species: TREES[i % TREES.length], position: at(b, 0, 0.5), height: i % 2 ? 6.5 : 8 });
});

export default { frame: { origin: ORIGIN, rotationY: ROT }, plants, lines };
