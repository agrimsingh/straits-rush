// Planting of the URA Centre, drawn by the vegetation system. The street photos show slender young trees in mixed
// beds along Maxwell Road (dark red blocks, red-flowering shrubs, clipped green hedge), one mid-sized tree
// partway along and frangipani by the drive-through.
import { NIGHT } from './tune';
import { BEDS, BED_IN, BED_OUT, G, P, S0, S1, SIGN, bedAt, floorAt, frontP, groundAt, terrain } from './layout';

type V3 = [number, number, number];
type Plant = { species: string; position: V3; height?: number; scale?: number; crown: number; heading?: number; indoor?: number; variant?: number };
const at = (s: number, h: number, d: number): V3 => { const [x, z] = P(s, d); return [x, G + h, z]; };
const onFront = (u: number, h: number, v: number): V3 => { const [s, d] = frontP(u, v); return at(s, h, d); };
const bed = (u: number, v = (BED_IN + BED_OUT) / 2) => onFront(u, bedAt(u) - 0.08, v);
const ground = (u: number, v: number) => onFront(u, groundAt(u, v) - 0.1, v);
/** Spill from the colonnade and street lamps keeps the foliage readable. */
const SPILL = 1.0;
const tree = (species: string, position: V3, height: number, crown: number, i: number): Plant => ({ species, position, height, crown, heading: i * 2.4, indoor: 0.45 });
/** A tree on the approach northwest of the site; `y` is the surveyed ground height there. */
const near = (species: string, s: number, d: number, y: number, height: number, crown: number, i: number): Plant => ({ species, position: at(s, y - G - 0.1, d), height, crown, heading: i * 1.7, indoor: 0.1 });

const O = NIGHT.open;
const plants: Plant[] = [
  // Across Kadayanallur Street the photos show mid-sized trees that leave the tower's end wall and the podium in view.
  O ? near('yellow-flame', -58, 17.5, 4.41, 10.5, 9, 1) : near('yellow-flame', -59, 20, 4.38, 11, 9.5, 1),
  near('young-street-tree', -46, 25, 4.48, O ? 6 : 7, 3.6, 2),
  near('yellow-flame', -34.6, 26.2, 4.6, O ? 8.5 : 9.5, 7.5, 0),
  near('young-street-tree', -21.8, 27.8, 4.95, 6.2, 3.2, 3),
  near('yellow-flame', -21.4, 18.5, 5.15, O ? 9 : 10, 8, 4),
  tree('yellow-flame', at(-9, terrain(-9, 8) - 0.1, 8), 9, 6.5, 0),
  tree('young-street-tree', ground(12, 5.2), 5.8, 2.6, 6),
  tree('sterculia', bed(26, BED_OUT - 1.0), 10.5, 5.6, 2),
  tree('young-street-tree', bed(35), 6.2, 2.9, 3),
  tree('young-street-tree', bed(43.5), 6, 2.8, 4),
  tree('young-street-tree', bed(52), 5.6, 2.6, 5),
  tree('frangipani', ground(74, 4.2), 4.2, 3.6, 7),
  tree('young-street-tree', ground(82, 4.2), 6, 3.2, 8),
];

type Line = { species: string; points: V3[]; opts: { spacing?: number; jitter?: number; scale?: [number, number]; seed?: number; flip?: boolean; indoor?: number } };
const lines: Line[] = [];
const A = onFront(0, 0, 0), B = onFront(1, 0, 0);
// travelling backwards along the front turns a segment's face to the road
const along = Math.atan2(B[2] - A[2], A[0] - B[0]);
let n = 0;
BEDS.forEach(([a, b, kind], i) => {
  const m = Math.max(1, Math.round((b - a) / 3.4)), w = (b - a) / m, mid = (BED_IN + BED_OUT) / 2;
  for (let j = 0; j < m; j++) plants.push({ species: 'bed-layered', variant: kind === 'red' ? 5 : 4, position: onFront(a + (j + 0.5) * w, bedAt(a) - 0.2, mid - 0.2), scale: w / 4, crown: 1.8, heading: along, indoor: SPILL });
  lines.push({ species: 'hedge-low', points: [bed(a + 0.2, BED_OUT - 0.4), bed(b - 0.2, BED_OUT - 0.4)], opts: { scale: [0.85, 0.85], seed: 4 + i, indoor: SPILL, flip: true } });
  for (let u = a + 0.7; u < b - 0.4; u += 1.2) {
    n++;
    plants.push({ species: kind === 'red' ? 'ti-plant' : kind === 'bloom' || n % 3 ? 'ixora' : 'broadleaf-cluster', position: bed(u, mid - 0.4 + (n % 2) * 0.2), height: 0.95 + (n % 3) * 0.1, crown: 1.4, indoor: SPILL });
  }
});
const sg = (u: number, v: number) => onFront(u, floorAt(SIGN.u0 + 3) - 0.02, v);
lines.push({ species: 'hedge-low', points: [sg(SIGN.u0 - 0.4, SIGN.v + 0.65), sg(SIGN.u1 + 0.4, SIGN.v + 0.65)], opts: { scale: [0.9, 0.9], seed: 9, indoor: SPILL, flip: true } });
lines.push({ species: 'ixora', points: [sg(SIGN.u0 - 0.2, SIGN.v - 0.6), sg(SIGN.u1 + 0.2, SIGN.v - 0.6)], opts: { spacing: 0.9, jitter: 0.1, scale: [0.8, 0.9], seed: 11, indoor: SPILL } });

export default {
  plants, lines,
  clearances: [
    { polygon: [P(-64, 10), P(-12, 10), P(-12, 30), P(-64, 30)], affects: 'trees', margin: 0.5 },
    { polygon: [P(S0 - 9, 4), P(S1 + 1, 4), P(S1 + 1, 35), P(S0 - 9, 35)], affects: 'trees', margin: 0.5 },
    { polygon: [P(S0 - 1.5, 0), P(S1, 0), P(S1, 31), P(S0 - 1.5, 27.5)], affects: 'all', margin: 0 },
  ],
};
