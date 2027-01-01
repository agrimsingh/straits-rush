// Planting in the raised beds, drawn by the vegetation system.
import { DECK_Y, PLANTERS, SITE, STAIR_BED, VERGE } from './site';
import { lerp, type P2, type V3 } from './vec';

const y = DECK_Y + 0.42;
const mix = ['ixora', 'broadleaf-cluster', 'heliconia', 'ti-plant', 'ornamental-grass'];
const on = ([a, b]: P2[], t: number, off = 0): V3 => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  return [lerp(a[0], b[0], t) - (dz / l) * off, y, lerp(a[1], b[1], t) + (dx / l) * off];
};

export default {
  frame: { origin: [687, 4, -339], rotationY: 0 },
  // keep stray city trees out of the bowl
  clearances: [{ polygon: SITE }],
  plants: [
    ...PLANTERS.flatMap(([x, z], i) => [
      { species: i ? 'foxtail-palm' : 'golden-cane-palm', position: [x, y, z], height: i ? 7 : 3.5 },
      ...[0, 1, 2, 3, 4].map((n) => ({
        species: mix[n], position: [x + Math.cos(n * 1.257 + i) * 0.8, y, z + Math.sin(n * 1.257 + i) * 0.8], scale: 0.7,
      })),
    ]),
    ...[0.15, 0.5, 0.85].map((t, i) => ({ species: i === 1 ? 'frangipani' : 'red-sealing-wax-palm', position: on(VERGE, t), height: i === 1 ? 4.5 : 5 })),
    ...Array.from({ length: 22 }, (_, i) => ({ species: mix[i % mix.length], position: on(VERGE, 0.04 + (i / 21) * 0.92, i % 2 ? 0.45 : -0.45), scale: 0.75 })),
    ...Array.from({ length: 10 }, (_, i) => ({ species: i % 3 ? 'broadleaf-cluster' : 'heliconia', position: on(STAIR_BED, 0.05 + i / 10), scale: 0.7 })),
  ],
};
