import { CANOPY as C, ORIGIN, PODIUM as P, ROT, Y } from './plan';
import { ATRIUM, BED, BEDS, PLANTERS, STREET_TREES, TERRACES } from './site';

const plant = (species: string, x: number, y: number, z: number, height?: number, crown?: number) => ({ species, position: [x, y, z], ...(height ? { height } : {}), ...(crown ? { crown } : {}) });

export default {
  frame: { origin: ORIGIN, rotationY: ROT },
  plants: [
    // park edge in front of the City Room, leaving the path to MRT exit I open
    ...[-62, -51, -40, -29, -2, 8].map((x, i) => plant(i % 3 === 1 ? 'yellow-flame' : 'tembusu', x, 0, 71 + (i % 2) * 2.5, 11 + (i % 3) * 1.5)),
    ...[-66, -76].map((x) => plant('sea-almond', x, 0, 41.5, 10, 8)),
    ...[-49.5, -32, -9].map((x, i) => plant(i % 2 ? 'frangipani' : 'bucida', x, 0.55, 59.5, 5.5)),
    plant('frangipani', -32, 0.5, 38.5, 4.5), plant('frangipani', -49.5, 0.5, 38.5, 4),
    // close row of street trees on Wallich Street
    ...STREET_TREES.map((x, i) => plant(i % 3 === 2 ? 'mahogany' : 'tembusu', x, 0.2, (BED.z0 + BED.z1) / 2, 12 + (i % 3) * 1.2, 7)),
    // terraces and roofs
    ...[-72, -62, -50].map((x) => plant('frangipani', x, P.low + 0.5, P.z1 - 3.6, 5)),
    ...[-75, -45].map((x) => plant('golden-cane-palm', x, P.top, 17, 5)),
    plant('frangipani', -38, P.top + 0.6, 18, 5),
    ...[-22, -8, 8, 22].map((x) => plant('frangipani', x, Y.office, 10, 4.5)),
    ...[-75.5, -72.8, -70].map((x) => plant('frangipani', x, TERRACES[0][2] + 0.7, P.z1 - 2.5, 3.4, 2.6)),
  ],
  lines: [
    { species: 'bougainvillea-drape', points: [[-46, P.low, P.z1 + 0.3], [-64, P.low, P.z1 + 0.3]] },
    // hedges along the park edge
    { species: 'hedge-low', points: [[-64, 0, 75], [-18, 0, 75]] },
    { species: 'hedge-low', points: [[-4, 0, 75], [60, 0, 75]] },
    { species: 'bed-layered', points: [[-62, 0, C.z1 + 2], [-18, 0, C.z1 + 2]] },
    { species: 'bed-layered', points: [[-4, 0, C.z1 + 2], [6, 0, C.z1 + 2]] },
    // layered hedges under the Wallich Street trees
    ...BEDS.flatMap(([x0, x1]) => [
      { species: 'hedge-tall', points: [[x1 - 0.5, 0.2, BED.z1 - 0.5], [x0 + 0.5, 0.2, BED.z1 - 0.5]], opts: { scale: [0.75, 0.9] } },
      { species: 'hedge-low', points: [[x1 - 0.5, 0.2, BED.z0 + 1.3], [x0 + 0.5, 0.2, BED.z0 + 1.3]], opts: { scale: [1.1, 1.25] } },
      { species: 'hedge-low', points: [[x1 - 0.5, 0.2, BED.z0 + 0.4], [x0 + 0.5, 0.2, BED.z0 + 0.4]], opts: { scale: [0.7, 0.8] } },
    ]),
    { species: 'bed-layered', points: [[ATRIUM[1] - 0.5, ATRIUM[2] + 0.7, P.z1 - 1.1], [ATRIUM[0] + 0.5, ATRIUM[2] + 0.7, P.z1 - 1.1]] },
    ...PLANTERS.filter(([x0, z0, x1, z1]) => Math.min(x1 - x0, z1 - z0) < 2.5).map(([x0, z0, x1, z1, y, h]) => ({
      species: 'hedge-low',
      points: x1 - x0 > z1 - z0 ? [[x0 + 0.4, y + h, (z0 + z1) / 2], [x1 - 0.4, y + h, (z0 + z1) / 2]] : [[(x0 + x1) / 2, y + h, z0 + 0.4], [(x0 + x1) / 2, y + h, z1 - 0.4]],
    })),
  ],
  fills: [
    ...PLANTERS.filter(([x0, z0, x1, z1]) => Math.min(x1 - x0, z1 - z0) >= 2.5).map(([x0, z0, x1, z1, y, h]) => ({
      species: y > 5 ? 'mix-tropical' : 'mix-shrub', polygon: [[x0 + 0.5, z0 + 0.5], [x1 - 0.5, z0 + 0.5], [x1 - 0.5, z1 - 0.5], [x0 + 0.5, z1 - 0.5]], y: y + h, opts: { spacing: 1.6, max: 40 },
    })),
  ],
};
