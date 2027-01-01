// Roof garden and potted shrubs, drawn by the vegetation system.
import type { Vec3 } from '../_kit/meta';
import { BEDS, GARDEN_Y, ORIGIN, POTS, ROT, rect } from './plan';

const y = GARDEN_Y + 0.4;
const TREES: [string, number, number][] = [['frangipani', 4.6, 4.2], ['golden-cane-palm', 4.2, 2.6], ['bucida', 5.2, 3.6], ['frangipani', 4.0, 3.8], ['red-sealing-wax-palm', 4.4, 2.8]];
const SPOTS = [[-3.8, 0.3], [-1.4, 0.72], [1.2, 0.35], [3.7, 0.65], [0, 0.1], [-4.2, 0.85], [4.3, 0.2]];

export default {
  frame: { origin: ORIGIN, rotationY: ROT },
  plants: [
    ...BEDS.flatMap(([, , c, d], j) => SPOTS.map(([x, t], i) => {
      const [species, height, crown] = TREES[(i + j * 2) % TREES.length];
      return { species, position: [j ? -x : x, y, c + (d - c) * t] as Vec3, height, crown };
    })),
    ...POTS.map(([x, z], i) => ({ species: i % 3 === 2 ? 'ixora' : 'broadleaf-cluster', position: [x, 0.7, z] as Vec3, height: 1.1, crown: 1.0 })),
  ],
  fills: BEDS.map(([a, b, c, d], j) => ({ species: j ? 'mix-tropical' : 'mix-shrub', polygon: rect(a + 0.4, b - 0.4, c + 0.4, d - 0.4), y, opts: { spacing: 1.5, max: 30, seed: j + 3 } })),
};
