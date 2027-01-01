// Potted planting on the roof and balcony, drawn by the vegetation system.
import type { Vec3 } from '../../_kit/meta';
import { ORIGIN, type V } from '../plan';
import { EAST, ROOF_POTS, WEST, Y } from './layout';

const at = (p: V, y: number): Vec3 => [p[0], y, p[1]];
export default {
  frame: { origin: ORIGIN, rotationY: 0 },
  plants: [
    ...ROOF_POTS.map((p) => ({ species: 'broadleaf-cluster', position: at(p, Y.deck + 0.6), scale: 0.9 })),
    { species: 'broadleaf-cluster', position: at(WEST.at(6.3, 1.2), Y.balcony), scale: 0.6 },
    { species: 'ixora', position: at(WEST.at(16, 1.6), Y.balcony), scale: 0.7 },
    { species: 'broadleaf-cluster', position: at(EAST.at(22, 1.5), Y.annexe), scale: 0.7 },
  ],
};
