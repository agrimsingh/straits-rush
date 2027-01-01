// Shrubs in the beds beside each approach, drawn by the vegetation system.
import { BED_H, BEDS, FRAME } from './layout';

const y = BED_H - 0.08;
const SHRUBS = ['ixora', 'broadleaf-cluster', 'heliconia', 'ti-plant'];

export default {
  frame: FRAME,
  plants: BEDS.flatMap(([x0, z0, x1, z1], i) => {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    return [
      { species: i % 2 ? 'red-sealing-wax-palm' : 'frangipani', position: [cx, y, cz], height: i % 2 ? 3.2 : 3.4, crown: 3.2, variant: i % 3 },
      ...[-1, 1].flatMap((s, k) => [-1, 1].map((t, m) => ({
        species: SHRUBS[(i + k + 2 * m) % 4], position: [cx + s * ((x1 - x0) / 2 - 0.9), y, cz + t * ((z1 - z0) / 2 - 0.8)], height: 0.9 + 0.15 * ((i + k + m) % 3), variant: (i + k) % 3,
      }))),
    ];
  }),
  fills: BEDS.map(([x0, z0, x1, z1]) => ({ species: 'groundcover', polygon: [[x0 + 0.4, z0 + 0.4], [x1 - 0.4, z0 + 0.4], [x1 - 0.4, z1 - 0.4], [x0 + 0.4, z1 - 0.4]], y, opts: { spacing: 0.9, max: 16 } })),
};
