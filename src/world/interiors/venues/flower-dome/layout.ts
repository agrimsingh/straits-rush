import { doorAt, F0 } from './frame';
import { spline, sstep, type P2 } from './util';

/**
 * Garden plan in the landmark frame. Zones and the main routes follow the mapped indoor gardens and
 * corridors (© OpenStreetMap contributors, ODbL), pulled inside the usable volume.
 */

export enum Zone { Field, Baobab, Succulent, Australia, SouthAmerica, SouthAfrica, Med, Olive, California, Pond }
export const ZONE_NAMES = ['Flower Field', 'The Baobabs', 'Succulent Garden', 'Australian Garden', 'South American Garden', 'South African Garden', 'Mediterranean Garden', 'Olive Grove', 'Californian Garden', 'Pond'];

export const HI = 3.8, MID = 2.6;
/** The western end of the baobab deck rises over the hall. */
export const deckLift = (x: number) => 1.0 * sstep(-31, -42, x);
/** The Californian Garden sits up a short flight. */
export const caliLift = (x: number, z: number) => 0.75 * sstep(-119.5, -123.5, x) * sstep(-50, -58, z);

/** Raised terraces. */
export interface Terrace { ring: P2[]; y: number }
const ring = (k: P2[]) => spline(k, 1.5, true);

export const TERRACES: Terrace[] = [
  // The Baobabs, on the tall north-east deck.
  { y: HI, ring: ring([[-54.5, -64], [-52, -74], [-40, -80], [-16, -70], [4, -54], [16, -36], [18, -24], [8, -23.5], [-4, -25.5], [-16, -28.5], [-28, -30], [-38, -33.5], [-46, -40], [-51.5, -50]]) },
  // South and west gardens on one continuous middle level.
  { y: MID, ring: ring([[-24, -8], [-36, -15], [-48, -22], [-58, -27.5], [-69, -34], [-78.5, -44], [-85, -57], [-86.5, -70], [-88, -80], [-96, -92], [-140, -92], [-146, -60], [-125, -20], [-95, 12], [-60, 18], [-30, 14], [-20, 4]]) },
];

/** Planting zones, checked in order; the rest is flower field. */
export const ZONES: { zone: Zone; ring: P2[] }[] = [
  { zone: Zone.Succulent, ring: [[-2, -62], [30, -40], [30, -10], [6, -16], [0, -28], [-8, -42]] },
  { zone: Zone.Baobab, ring: [[-60, -95], [-2, -62], [-8, -42], [0, -28], [6, -16], [-20, -26], [-45, -36], [-56, -55]] },
  { zone: Zone.Australia, ring: [[-86, 20], [-80, -5], [-66, -9], [-44, -8], [-14, -4], [-14, 20]] },
  { zone: Zone.SouthAfrica, ring: [[-140, -30], [-116, -42], [-102, -30], [-91, -17], [-80, -5], [-86, 20], [-120, 20]] },
  { zone: Zone.SouthAmerica, ring: [[-91, -17], [-95, -40], [-80, -50], [-40, -10], [-44, -8], [-66, -9], [-80, -5]] },
  { zone: Zone.California, ring: [[-150, -100], [-120, -100], [-122, -72], [-121, -58], [-116, -42], [-140, -30]] },
  { zone: Zone.Olive, ring: [[-120, -100], [-107, -100], [-108, -70], [-107, -52], [-102, -30], [-116, -42], [-121, -58], [-122, -72]] },
  { zone: Zone.Med, ring: [[-107, -100], [-90, -100], [-88, -60], [-80, -50], [-95, -40], [-91, -17], [-102, -30], [-107, -52], [-108, -70]] },
];

export interface Path { id: string; w: number; pts: [number, number, number][] }
type K = [number, number, number];
const P = (id: string, w: number, k: K[]): Path => {
  // Smooth the plan; heights run linearly between keys so ramps keep an even grade.
  const pts = spline(k, 1.5);
  let i = 0;
  for (let s = 0; s < k.length - 1; s++) {
    const m = Math.max(2, Math.ceil(Math.hypot(k[s + 1][0] - k[s][0], k[s + 1][1] - k[s][1]) / 1.5));
    for (let j = 0; j < m; j++) pts[i++][2] = k[s][2] + ((k[s + 1][2] - k[s][2]) * j) / m;
  }
  for (const p of pts) p[2] += F0;
  return { id, w, pts };
};
const d0 = doorAt(2.5), d1 = doorAt(-6);

export const PATHS: Path[] = [
  P('entry', 6.0, [[d0[0], d0[1], 0], [d1[0], d1[1], 0], [-4, -15, 0], [-10, -19, 0]]),
  P('promenade', 5.2, [[-10, -19, 0], [-20, -22.5, 0], [-30, -24, 0], [-40, -27.5, 0], [-48, -33, 0]]),
  // Flower field
  P('field-east', 2.7, [[-48, -33, 0], [-52.2, -42.3, 0], [-54.2, -48.4, 0], [-56.2, -54.3, 0], [-58.8, -65, 0], [-63, -72, 0], [-70, -77, 0]]),
  P('field-west', 2.7, [[-48, -33, 0], [-58, -33.5, 0], [-68, -39.5, 0], [-76, -48, 0], [-81.5, -59, 0], [-83, -70, 0], [-78.5, -75.5, 0], [-70, -77, 0]]),
  P('field-mid', 2.6, [[-58, -33.5, 0], [-62, -43, 0], [-66.5, -50.5, 0]]),
  P('field-mid2', 2.6, [[-72.5, -65.5, 0], [-70, -71, 0], [-70, -77, 0]]),
  P('field-x1', 2.4, [[-54.6, -49.4, 0], [-56.8, -50.6, 0], [-60.4, -52.0, 0], [-64.5, -53.8, 0]]),
  P('field-x2', 2.6, [[-77.5, -60, 0], [-81.5, -59, 0]]),
  P('field-x3', 2.4, [[-53.2, -45, 0], [-57.5, -44.5, 0], [-62.6, -44, 0]]),
  P('field-x4', 2.4, [[-70, -71, 0], [-66, -70, 0], [-60.8, -68, 0]]),
  // Up through the succulents to the baobabs and down along the north glass.
  P('baobab-up', 3.4, [[-4, -15, 0], [3, -17.5, 0], [8, -22, 0.5], [8.5, -28, 1.2], [4.5, -35.5, 2.1], [-2, -43.5, 3.1], [-9, -50, HI]]),
  P('baobab-loop', 3.1, [[-9, -50, HI], [-17, -56, HI], [-24, -60, HI], [-32, -62.5, HI], [-40, -63, HI], [-45, -58, HI], [-44.5, -50, HI], [-39, -43, HI], [-29, -37.5, HI], [-18, -36, HI], [-11, -41, HI], [-9, -50, HI]]),
  P('baobab-down', 3.2, [[-24, -60, HI], [-27, -63.5, 3.4], [-34, -66.8, 2.8], [-44, -70, 2.0], [-53, -73.8, 1.2], [-62, -76, 0.5], [-70, -77, 0]]),
  // South and west gardens.
  P('south-up', 3.4, [[-6, -14, 0], [-13, -10.5, 0.2], [-22, -6, 1.0], [-32, -3, 1.9], [-42, -2.5, MID]]),
  P('south', 3.1, [[-42, -2.5, MID], [-54, -5.5, MID], [-66, -6.5, MID], [-80, -6, MID], [-92, -10, MID], [-101, -20, MID], [-107, -32, MID], [-108, -44, MID]]),
  P('america', 3, [[-54, -5.5, MID], [-59, -15, MID], [-67, -22, MID], [-76, -30, MID], [-83, -36, MID], [-90, -34, MID], [-95, -26, MID], [-101, -20, MID]]),
  P('australia', 2.8, [[-32, -3, 1.9], [-44, 3.5, MID], [-58, 3.5, MID], [-71, 2, MID], [-80, -6, MID]]),
  P('med', 3.0, [[-108, -44, MID], [-100, -50, MID], [-96, -60, MID], [-96, -70, MID], [-101, -77, MID], [-110, -78, MID], [-116, -70, MID], [-117, -58, MID], [-114, -49, MID], [-108, -44, MID]]),
  P('california', 2.8, [[-117, -58, MID], [-124, -62, MID], [-128, -70, MID], [-125, -77, MID], [-118, -79.5, MID], [-110, -78, MID]]),
  P('west-down', 3.2, [[-101, -77, MID], [-96, -79.5, 2.1], [-88, -79.8, 1.3], [-80, -79.5, 0.6], [-70, -77, 0]]),
];
for (const p of PATHS) for (const q of p.pts) {
  if (p.id === 'baobab-loop') q[2] += deckLift(q[0]);
  if (p.id === 'california') q[2] += caliLift(q[0], q[1]);
}

/** Open paved areas: centre, radii, rotation, height. */
export interface Plaza { x: number; z: number; rx: number; rz: number; a: number; y: number }
export const PLAZAS: Plaza[] = [
  { x: -5, z: -15.5, rx: 7, rz: 5, a: 0.4, y: F0 },
  { x: -47, z: -32, rx: 4.8, rz: 4, a: 0.5, y: F0 },
  { x: -70, z: -58, rx: 7.9, rz: 7.9, a: 0, y: F0 },
  { x: -70, z: -77, rx: 5.5, rz: 2.8, a: 0, y: F0 },
  { x: -32, z: -40, rx: 5.2, rz: 4, a: 0.45, y: HI + F0 },
  { x: -86, z: -34, rx: 5, rz: 4, a: 0.3, y: MID + F0 },
  { x: -108, z: -44, rx: 4.5, rz: 4, a: 0, y: MID + F0 },
];

/** Centrepiece island in the middle of the field. */
export const CENTRE: P2 = [-70, -58];
export const CENTRE_R = 5;
export const POND = { x: -28, z: -17.3, rx: 6, rz: 2.9, a: 0.15 };

/** Glazed hall under the south-west face of the baobab deck. */
export const isHall = (x: number, z: number) => x > -56 && x < -12 && z > -64 && z < -24 && !(x < -48 && z > -30);
/** Strip of low planting in front of the hall glazing. */
export const beforeHall = (x: number, z: number) => isHall(x, z) && x < -30 && (z < -42 ? x > -56.2 + (z + 54.5) * 0.33 : z < -24.5 + (x + 30) * 0.55);
/** Underside of the deck fascia. */
export const hallH = (x: number) => 3.1 + deckLift(x);
/** Top of the deck fascia. */
export const hallTop = (x: number) => 4.75 + deckLift(x) * 1.1;
/** Café terrace under a deeper recess of the deck beside the promenade. */
export const isCafe = (x: number, z: number) => x > -33 && x < -21 && z > -36;
/** Trees set in round grates on the baobab plaza. */
export const GRATES: P2[] = [[-34.6, -41.6], [-34.8, -38.4]];
/** Bed beside the east path, planted more loosely among dark foliage. */
export const leafyAt = (x: number, z: number) => 1 - sstep(5, 7, Math.hypot(x + 60, z + 49.5));
/** Strip of low planting that keeps the café in view. */
export const beforeCafe = (x: number, z: number) => x > -34 && x < -20 && z > -32 && z < -24;
/** Green arrival garden between the entrance and the Flower Field. */
export const isArrival = (x: number, z: number) => x > -46 && z > -34;
