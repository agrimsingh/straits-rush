// Shade trees, planters and the shrubs around the bastion, drawn by the vegetation system.
import type { Vec3 } from '../_kit/pure';
import { DECK, ORIGIN, hedge } from './layout';
import { EDGE_BED_H, EDGE_BEDS, PLANTER_H, PLANTERS, POTS, TREES, padAt } from './site';

const top = DECK + PLANTER_H - 0.07;
const shrubs = ['bougainvillea', 'ixora', 'broadleaf-cluster', 'ixora', 'ti-plant'];

export default {
  frame: { origin: ORIGIN, rotationY: 0 },
  plants: [
    ...TREES.map((t, i) => ({ species: t.species, position: [t.x, DECK, t.z] as Vec3, height: t.height, crown: t.crown, variant: i % 2 })),
    ...PLANTERS.flatMap((p, k) => {
      const n = Math.round(p.w / 1.1);
      return Array.from({ length: n }, (_, i) => {
        const [x, z] = padAt(p, ((i + 0.5) / n - 0.5) * (p.w - 0.5), 0);
        const species = shrubs[(i + k) % shrubs.length];
        return { species, position: [x, top, z] as Vec3, scale: species === 'bougainvillea' ? 0.6 : 0.75 };
      });
    }),
    ...EDGE_BEDS.flatMap((p, k) => Array.from({ length: 6 }, (_, i) => {
      const [x, z] = padAt(p, ((i + 0.5) / 6 - 0.5) * (p.w - 1.2), 0.15);
      return { species: i % 2 ? 'broadleaf-cluster' : 'bougainvillea', position: [x, DECK + EDGE_BED_H - 0.07, z] as Vec3, scale: i % 2 ? 0.8 : 0.7 + 0.1 * k };
    })),
    ...POTS.map(([x, z]) => ({ species: 'ixora', position: [x, DECK + 0.36, z] as Vec3, scale: 0.55 })),
  ],
  lines: [
    ...EDGE_BEDS.map((p) => ({ species: 'hedge-low', points: [-1, 1].map((s): Vec3 => { const [x, z] = padAt(p, s * (p.w / 2 - 0.5), -0.1); return [x, DECK + EDGE_BED_H - 0.08, z]; }), opts: { scale: [0.8, 0.7] as [number, number] } })),
    { species: 'hedge-low', points: hedge(0.53, 16).map(([x, z]): Vec3 => [x, DECK + 0.26, z]), opts: { scale: [0.62, 0.62] as [number, number] } },
  ],
};
