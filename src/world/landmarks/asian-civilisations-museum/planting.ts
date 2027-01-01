import type { Vec3 } from '../_kit/meta';
import { FRAME, hash, onEdge, R, ring } from './plan';
import { COURSES, POTS, STRIP_H, STRIP_W, STRIPS } from './site';

const bed = (species: string, x0: number, x1: number, z0: number, z1: number, y: number, spacing = 1.2) =>
  ({ species, polygon: [[x0 + 0.5, z0 + 0.5], [x1 - 0.5, z0 + 0.5], [x1 - 0.5, z1 - 0.5], [x0 + 0.5, z1 - 0.5]], y, opts: { spacing, max: 60 } });
const plant = (species: string, x: number, y: number, z: number, scale = 1) => ({ species, position: [x, y, z] as Vec3, scale });
const every = (a: number, c: number, step: number) => { const n = Math.max(1, Math.round((c - a) / step)); return Array.from({ length: n }, (_, i) => a + ((c - a) * (i + 0.5)) / n); };

// Green ornamental grass massed along the stepped beds of the south-east garden.
const grasses = COURSES.filter((c) => c.planted).flatMap(({ r, h }) => every(r.x0, r.x1, 0.75).map((x, i) => {
  const k = x * 3.1 + r.z0 * 7.7 + i;
  return { species: 'ornamental-grass', position: [x + (hash(k) - 0.5) * 0.4, h + 0.02, (r.z0 + r.z1) / 2] as Vec3, height: 0.75 + 0.4 * hash(k + 1), crown: 1.0, variant: 1 };
}));

export default {
  frame: FRAME,
  plants: [
    ...POTS.map(([x, z]) => plant('broadleaf-cluster', x, 0.75, z, 0.8)),
    plant('foxtail-palm', -54, 0.45, 15.7, 0.8),
    plant('frangipani', 49, 0.45, 24, 0.9),

    ...grasses,
  ],
  // Keep the open ground around the garden stairs free of overhanging trees.
  clearances: [{ polygon: ring(R(60, 74, 41, 58)), affects: 'trees' }],
  lines: [
    // clipped hedges outside the plaza rail, taller east of the steps
    ...STRIPS.map(([a, c], i) => ({
      species: 'hedge-tall',
      points: [a + 0.3, c - 0.3].map((s): Vec3 => { const [x, z] = onEdge(s, STRIP_W / 2); return [x, STRIP_H - 0.05, z]; }),
      opts: { scale: (i ? [1, 1] : [0.75, 0.75]) as [number, number] },
    })),
    { species: 'hedge-low', points: [[47.5, 0.3, -18.5], [59.5, 0.3, -18.5]] },
    { species: 'hedge-low', points: [[4.5, 0.3, -18.75], [25.5, 0.3, -18.75]] },
  ],
  fills: [
    bed('mix-shrub', 47.5, 50.5, 15, 33, 0.45, 1.6), bed('mix-shrub', 49, 60, 14, 16.5, 0.45, 1.5),
    bed('mix-ground', -56, -52, 14.5, 17, 0.45),
  ],
};
