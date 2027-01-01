import type { Vec3 } from '../_kit/pure';
import { BEDS, ORIGIN, ROT } from './layout';

export default {
  frame: { origin: ORIGIN, rotationY: ROT },
  plants: BEDS.flatMap(([x, z], i) => [
    { species: i % 2 ? 'golden-cane-palm' : 'frangipani', position: [x, 0.45, z] as Vec3 },
    { species: 'ixora', position: [x + 0.6, 0.45, z + 0.6] as Vec3, scale: 0.7 },
    { species: 'ixora', position: [x - 0.6, 0.45, z - 0.6] as Vec3, scale: 0.7 },
  ]),
};
