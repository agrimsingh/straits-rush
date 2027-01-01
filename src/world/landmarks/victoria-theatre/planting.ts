// Clipped hedges and shrubs in the beds, drawn by the vegetation system.
import { BED_H, BEDS, FRAME } from './layout';

const y = BED_H - 0.05;
const along = ([x0, z0, x1, z1]: readonly number[]) => (x1 - x0 > z1 - z0 ? [[x0 + 0.6, y, (z0 + z1) / 2], [x1 - 0.6, y, (z0 + z1) / 2]] : [[(x0 + x1) / 2, y, z0 + 0.6], [(x0 + x1) / 2, y, z1 - 0.6]]);

export default {
  frame: FRAME,
  plants: BEDS.slice(0, 2).flatMap(([x0, z0, x1, z1], i) => [x0 + 0.8, x1 - 0.8].map((x, k) => ({ species: 'ixora', position: [x, y, (z0 + z1) / 2], height: 0.9, variant: (i + k) % 3 }))),
  lines: BEDS.map((r, i) => ({ species: 'hedge-low', points: along(r), opts: { seed: i + 1 } })),
};
