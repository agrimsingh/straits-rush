// Sky garden and street planting for the vegetation system, in the landmark frame.
import { rng, type Vec3 } from '../_kit/meta';
import { BEDS, FRAME, L, PLANTERS, rect } from './layout';

const tree = (species: string, x: number, y: number, z: number, height: number, crown: number) => ({ species, position: [x, y, z] as Vec3, height, crown });
const r = rng('ioi-planting');
const G = L.deck + 0.4;

const garden = [
  ...[-18, -12.5, -6, 4, 10, 16].map((z, i) => tree(i % 3 === 1 ? 'frangipani' : 'bucida', 74.5 + r() * 1.5, G, z, 5.5 + r() * 1.5, 4.2)),
  tree('bucida', -25, G, -18.5, 6.5, 4.5), tree('bucida', -21, G, -18, 5.5, 4),
  tree('bucida', -24, G, -3, 7, 5), tree('frangipani', -21.5, G, 1.5, 5, 4.5),
  tree('bucida', -23, G, 17.5, 6, 4.5),
  tree('bucida', -23, G, 27, 7, 5), tree('bucida', -17, G, 29, 6.5, 4.5), tree('frangipani', -13, G, 26, 5, 4.5),
  tree('bucida', -75.8, G, -26, 6, 4), tree('bucida', -75.8, G, -18, 5.5, 4),
  tree('bucida', -60, G, -29.6, 5.5, 4), tree('bucida', -55, G, -29.4, 5, 3.8),
  ...[[-9, -8], [-6, 0], [-10, 7], [63.5, -11], [63.5, 11]].map(([x, z]) => tree('frangipani', x, G, z, 4.5, 4)),
  tree('bucida', 77, G, -9, 5.5, 4), tree('bucida', 77, G, 7, 5.5, 4), tree('bucida', -20, G, -4.5, 5.5, 4),
  ...[0, 8, 16].map((x, i) => tree(i === 1 ? 'frangipani' : 'bucida', x, G, 27 + r() * 3, 6, 4.5)),
  ...[26, 38, 50, 60, 68].map((x) => tree('bucida', x, L.low, 26 + r() * 5, 6, 4.5)),
];
const streetTrees = [
  ...[-8, 1, 10, 34, 43, 52].map((x) => tree('bucida', x, 0.5, -28.2, 7, 4.5)),
  ...[-4, 6, 22, 29].map((z) => tree('bucida', -83.7, 0.5, z, 7.5, 5)),
  ...[-24, -17].map((z) => tree('frangipani', -71.5, 0.5, z, 4, 3)), ...[-60, -54].map((x) => tree('frangipani', x, 0.5, -26.5, 4, 3)),
  tree('bucida', -59, 0.5, -34.4, 7, 4.5), tree('bucida', -54.5, 0.5, -34.4, 6.5, 4),
];

export default {
  frame: FRAME,
  plants: [...garden, ...streetTrees],
  lines: PLANTERS.map(([x0, z0, x1, z1]) => {
    const long = x1 - x0 > z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    return { species: 'hedge-low', points: (long ? [[x0 + 0.5, 0.5, cz], [x1 - 0.5, 0.5, cz]] : [[cx, 0.5, z0 + 0.5], [cx, 0.5, z1 - 0.5]]) as Vec3[] };
  }),
  fills: [
    ...BEDS.map((q, i) => ({ species: i % 2 ? 'mix-shrub' : 'mix-ground', polygon: rect(q[0] + 0.4, q[1] + 0.4, q[2] - 0.4, q[3] - 0.4), y: G, opts: { spacing: i % 2 ? 2 : 1.6, max: 40 } })),
    { species: 'mix-ground', polygon: rect(21, 23, 72, 33), y: L.low, opts: { spacing: 3.5, max: 80 } },
  ],
};
