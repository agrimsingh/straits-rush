// Roof garden planting for Tower 1, drawn by the vegetation system.
import { FRAME, H1, HLOW, LOW_TREES, ROOF_TREES } from './plan';

const hi = H1 - 0.5, lo = HLOW + 0.7;
const tree = (i: number, position: [number, number, number]) => ({ species: i % 3 === 1 ? 'red-sealing-wax-palm' : 'frangipani', position, height: 4.5, variant: i % 3 });

export default {
  frame: FRAME,
  plants: [
    ...ROOF_TREES.map(([x, z], i) => tree(i, [x, hi, z])),
    ...LOW_TREES.map(([x, z], i) => tree(i + 1, [x, lo, z])),
  ],
  lines: [
    { species: 'hedge-low', points: [[12.5, hi, 2], [29.5, hi, 2]] },
    { species: 'hedge-low', points: [[1.5, hi, 4.5], [1.5, hi, 27.5]] },
    { species: 'hedge-low', points: [[27.8, lo, 20.5], [27.8, lo, 35.5]] },
    { species: 'hedge-low', points: [[10.5, lo, 39.2], [27.5, lo, 39.2]] },
  ],
};
