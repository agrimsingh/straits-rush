// Clipped hedges in the forecourt beds and palms in the open court.
import type { Vec3 } from '../_kit/meta';
import { at, at2, BED_H, BEDS, CENTRE, COURT_Y, FRAME } from './plan';

export default {
  frame: FRAME,
  plants: [
    { species: 'golden-cane-palm', position: [15, COURT_Y, 14] as Vec3, height: 4 },
    { species: 'macarthur-palm', position: [15.5, COURT_Y, 28] as Vec3, height: 6 },
    { species: 'broadleaf-cluster', position: [28, COURT_Y, 14] as Vec3, scale: 1 },
  ],
  lines: BEDS.flatMap(([x0, x1, z0, z1], i) => [z0 + 0.5, z1 - 0.5].map((z, j) => ({
    species: 'hedge-low', points: [at(CENTRE, x0 + 0.4, BED_H - 0.05, z), at(CENTRE, x1 - 0.4, BED_H - 0.05, z)], opts: { seed: i * 2 + j + 1 },
  }))),
  fills: BEDS.map(([x0, x1, z0, z1]) => ({
    species: 'groundcover', polygon: [at2(CENTRE, x0 + 0.3, z0 + 0.3), at2(CENTRE, x1 - 0.3, z0 + 0.3), at2(CENTRE, x1 - 0.3, z1 - 0.3), at2(CENTRE, x0 + 0.3, z1 - 0.3)],
    y: BED_H - 0.05, opts: { spacing: 1.2, max: 30 },
  })),
};
