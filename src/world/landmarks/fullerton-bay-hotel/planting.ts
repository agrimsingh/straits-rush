import type { Vec2, Vec3 } from '../_kit/meta';
import { DECK, DECK_TREES, FOUNTAIN, FRAME, hash, HEDGE, isle, PIER, PORTAL, PORTAL_Y, POTS, PZ, R, ring, ROOF_BEDS, ROOF_TREES, RY, type Rect } from './plan';

const bed = (species: string, r: Rect, y: number, spacing = 1.2, scale: [number, number] = [0.85, 1.15]) =>
  ({ species, polygon: ring(r, -0.3), y, opts: { spacing, max: 60, scale } });
const plant = (species: string, x: number, y: number, z: number, scale = 1) => ({ species, position: [x, y, z] as Vec3, scale });
const line = (species: string, y: number, pts: Vec2[], spacing?: number, scale?: [number, number]) =>
  ({ species, points: pts.map(([x, z]): Vec3 => [x, y, z]), opts: { spacing, scale, jitter: spacing ? 0.2 : 0 } });
const [fx, fz] = FOUNTAIN;

export default {
  frame: FRAME,
  plants: [
    ...DECK_TREES.map(([x, z], i) => ({ ...plant('frangipani', x, DECK + 0.6, z), height: 4.0 + 0.6 * hash(i), crown: 2.8 })),
    ...POTS.map(([x, z, k], i) => ({ ...plant(k ? 'bougainvillea' : 'ixora', x, DECK + 0.45, z), height: 0.7 + 0.3 * hash(i + 9), crown: 0.9 })),
    ...ROOF_TREES.map(([x, z], i) => plant('frangipani', x, RY + 0.3, z, 0.8 + 0.1 * (i % 2))),
    ...[-1, 1].flatMap((s) => [
      { ...plant('hero-shrub', fx - 2.1, 0.6, fz + s * 1.9), height: 0.9, crown: 1.0 },
      { ...plant('hero-shrub', fx + 0.4, 0.6, fz + s * 2.4), height: 0.7, crown: 1.2 },
      { ...plant('fern-clump', fx - 0.6, 0.6, fz + s * 3.0), height: 0.6, crown: 0.9 },
    ]),
    plant('foxtail-palm', -30, 0, 33, 0.8), plant('foxtail-palm', -30, 0, 55, 0.8),
    plant('foxtail-palm', -39, 0, -58, 0.7), plant('foxtail-palm', -39, 0, -62, 0.7),
  ],
  lines: [
    line('hedge-low', DECK + 0.5, [[(HEDGE.x0 + HEDGE.x1) / 2, HEDGE.z0 + 0.5], [(HEDGE.x0 + HEDGE.x1) / 2, HEDGE.z1 - 0.5]]),
    line('hedge-low', 0, [[-29.5, 37], [-29.5, 51]]),
    line('mix-flowering', DECK + 0.6, [[PIER.x1 + 0.5, -51.5], [PIER.x1 + 0.5, -42.5]], 0.9, [0.5, 0.7]),
    line('groundcover', 0.1, isle(0.86, 16).concat([isle(0.86, 16)[0]]), 0.9, [0.6, 0.8]),
    line('hero-shrub', 0.6, isle(0.62, 16).concat([isle(0.62, 16)[0]]), 1.0, [0.45, 0.6]),
    ...[-1, 1].map((s) => line('hero-shrub', DECK + 0.5, [[PORTAL.x0 - 0.7, PZ + s * (PORTAL_Y.open + 1)], [PORTAL.x0 - 0.7, PZ + s * 13.6]], 0.8, [0.5, 0.65])),
  ],
  fills: [
    ...ROOF_BEDS.map((r, i) => bed(i % 2 ? 'mix-flowering' : 'mix-shrub', r, RY + 0.6, 1.5)),
    bed('mix-flowering', { ...HEDGE, x0: HEDGE.x0 - 0.2 }, DECK + 0.5, 2.2),
  ],
  // The promenade north of the pier is open lawn and paving.
  clearances: [{ polygon: ring(R(-34, 44, -115, -62)), affects: 'trees' }],
};
