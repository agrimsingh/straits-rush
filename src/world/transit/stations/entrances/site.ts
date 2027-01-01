/** Street entrances of stations that have no interior. Pure data, loaded eagerly for masks and colliders. */
import type { Rect } from '../../walk';
import type { Mass, Part, Site } from '../site';

/** Marina Bay Exit 2. Local +z runs south-west beside Marina Station Road, which lies toward +x. */
export const MB2 = { x: 215.95, z: 777.44, h: -0.5785 };
export const HEX = 6.4;
const DZ = Math.sqrt(3) * HEX, DX = 1.5 * HEX;
/** Centres of the canopy cushions. The two rows flank the escalators. */
export const CELLS: [number, number][] = [
  ...[-1.5, -0.5, 0.5, 1.5].map((i): [number, number] => [3.6, i * DZ]),
  ...[-1, 0, 1].map((i): [number, number] => [3.6 - DX, i * DZ]),
];
/** Opening over the escalators, which descend toward +z. */
export const WELL: Rect = [-3.85, -6.4, 1.45, 6.4];
export const LIFT: Rect = [-7.3, 2.4, -4.6, 5.2];
export const POOL: Rect = [-8, 6.8, 5.4, 19.5];
export const DECK: Rect = [-11, -22, 7.6, 22];

const masses: Mass[] = [
  [WELL[0], WELL[1] - 2.2, WELL[2], WELL[3], 1.4], [...LIFT, 4], [...POOL, 1.2],
  ...CELLS.map(([x, z]): Mass => [x - 0.2, z - 0.2, x + 0.2, z + 0.2, 4]),
];

const mb2: Part = {
  station: 'marina-bay', key: 'marina-bay-2', ...MB2, masses,
  exits: (frame) => [{ station: 'marina-bay', id: '2', frame, shell: DECK, mouth: WELL, arrive: [-1.2, -11], arriveH: 0, replace: 'w173223782' }],
};

export const ENTRANCES: Site[] = [{ id: 'marina-bay', name: 'Marina Bay', parts: [mb2] }];
