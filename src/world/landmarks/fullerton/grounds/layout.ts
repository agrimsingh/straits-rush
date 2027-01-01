// Layout of the hotel grounds (pure data), shared by geometry, metadata and planting.
// East positions are [s, o] in eastF (s north, o toward Fullerton Road); podium positions are [x, z] in the
// restaurant front frame, where x runs from the north end and z points out to the river.
import { E_BAY, PODIUM, POD_PIER, TERRACE, eastF, frame, inFrame, nwF, type V } from '../plan';

// ---------- east terrace ----------
export const FLOOR = 0.45;
/** North end of the terrace: the middle of the pier past the door at s = 28.5, clear of both its urns. */
export const NORTH_END = 5.5 * E_BAY;
export const EDGE: V[] = TERRACE.map((p) => inFrame(eastF, p) as V).map(([s, o]): V => [s > 28 ? NORTH_END : s, o]);
export const east = (p: readonly number[]): V => eastF.at(p[0], p[1]);
/** Terrace outline in the landmark frame. */
export const TERRACE_RING: V[] = EDGE.map(east);

/** Two-peak tensile canopy. */
export const CANOPY = { s0: -10.5, s1: 11.5, o0: 4.6, o1: 13.8, eave: 3.4, peak: 7.6, peaks: [-5.0, 6.0] };
/** Small marquee on the garden side. */
export const MARQUEE = { s: -4.6, o: 16.0, w: 3.0 };
/** Vine-covered pergola north of the canopy. */
export const PERGOLA = { s0: 13.6, s1: 21.6, o0: 6.6, o1: 13.6, h: 3.3 };
/** Garden steps down to the lawn, on the edge between EDGE[4] and EDGE[5]. */
export const STEPS = { edge: 4, at: 0.62, w: 3.2 };

/** Paved walk along the foot of the east front. */
export const WALK = { o: 3.4, y: 0.16, south: -43.4, north: 43.4 };
export const WALK_S: V[] = [[-21.4, 0], [WALK.south, 0], [WALK.south, WALK.o], [-21.4, WALK.o]];
export const WALK_N: V[] = [[NORTH_END, 0], [NORTH_END, WALK.o], [WALK.north, WALK.o], [WALK.north, 0]];

/** Bay centres of the east front. */
export const BAYS = Array.from({ length: 15 }, (_, i) => (i - 7) * E_BAY);

/** Outer limit of the hotel garden (OSM w303394262 and w303394260), south to north. */
export const GARDEN_EDGE: V[] = [[-52, 5.2], [-12.1, 20.1], [11.2, 28.8], [21.2, 29.1], [27.2, 27.4], [29.5, 26.5], [52, 12.4]];
export const gardenEdge = (s: number) => {
  const e = GARDEN_EDGE;
  for (let i = 1; i < e.length; i++) if (s <= e[i][0]) return e[i - 1][1] + ((e[i][1] - e[i - 1][1]) * (s - e[i - 1][0])) / (e[i][0] - e[i - 1][0]);
  return e[e.length - 1][1];
};
export const GARDEN: V[] = [[-52, -1.5], ...GARDEN_EDGE, [52, -1.5]];

/** Tall palms in the garden: [s, o, height]. */
export const PALMS: [number, number, number][] = [
  [-44, 5.6, 15], [-33, 9.0, 16.5], [-24, 9.5, 15.5], [-18.5, 14.5, 17], [-11, 18.6, 16],
  [-1.5, 22.0, 17.5], [22.5, 24.5, 16.5], [29, 17, 15.5], [37, 9, 17], [43, 10.5, 15],
];
/** Globe lamp standards on the lawn. */
export const LAMPS: V[] = [[-28, 10.5], [-8, 20.6], [11.5, 23.5], [24, 23], [38, 15]];

// ---------- pool podium ----------
export const FRONT = frame(nwF.at(PODIUM.s0, PODIUM.o), nwF.d);
export const PL = PODIUM.s1 - PODIUM.s0;
export const PE = POD_PIER;
export const DECK = PODIUM.top;
/** Depth of the podium back to the hotel front. */
export const PD = PODIUM.o;
/** Height of the end pavilions above the deck. */
export const PAV = 1.0;
export const NBAY = 5;
export const BAYW = (PL - 2 * PE) / NBAY;
/** Glazing line, set back from the pavilion fronts. */
export const GZ = -1.3;
export const ROOM = { x0: PE + 0.4, x1: PL - PE - 0.4, back: -PD + 0.9, floor: 0.3, ceil: 4.7, head: 4.2 };
/** Hung glass canopy. Its edge stays more than 1.6 m inland of the shore along the whole front. */
export const AWNING = { x0: PE, x1: PL - PE, z: 1.2, y0: 5.15, y1: 4.8 };
/** Pool in the front frame. z1 is the infinity edge, just behind the low river parapet. */
export const BASIN = { x0: PE + 1.2, x1: PL - PE - 1.2, z0: -6.9, z1: GZ - 0.75 };
/** Low solid edge over the restaurant and the glass above it. */
export const LIP = { t: 0.3, h: 0.35, glass: 1.1 };
export const front = (x: number, z: number): V => FRONT.at(x, z);
/** Doorway centre in each pavilion, offset toward the restaurant. */
export const DOORS = [PE * 0.62, PL - PE * 0.62];
/** Rooms inside the pavilions and the depth of their side window behind the front. */
export const LOBBY = { back: -7.6, ceil: 5.2 };
export const SIDE_WIN = 4.9;

/** Parasols on the hotel side of the pool and at its ends, each over a pair of loungers [x, z, facing]. */
const ROW = BASIN.z0 - 2.0;
export const PARASOLS: [number, number, number][] = [
  ...[0.1, 0.3, 0.52, 0.71, 0.9].map((t): [number, number, number] => [BASIN.x0 + (BASIN.x1 - BASIN.x0) * t, ROW - 0.35, 0]),
  [PE - 1.6, -5.0, Math.PI / 2], [PL - PE + 1.6, -5.2, -Math.PI / 2],
];
/** Loungers in pairs under each parasol [x, z, facing]. */
export const LOUNGERS: [number, number, number][] = PARASOLS.flatMap(([x, z, r]) => [-0.62, 0.62].map((d): [number, number, number] => {
  const f = r ? 0.1 : 0.35;
  return [x + Math.cos(r) * d + Math.sin(r) * f, z - Math.sin(r) * d + Math.cos(r) * f, r];
}));
export const DECK_PALMS: V[] = [[3.4, -2.5], [PL - 3.2, -2.6]];

// ---------- river terrace ----------
/** Pale planters along the front of the terrace [x0, x1], with gaps at the doors. */
export const BEDS: V[] = [[0.3, 1], [1, 2], [2.55, 3], [3, 4]].map(([a, e]): V => [PE + a * BAYW + 0.35, PE + e * BAYW - 0.35]);
export const BED = { z0: 0.5, z1: 0.98, h: 0.42 };
/** Potted plants on the terrace [x, z, kind]. */
export const POTS: [number, number, number][] = [
  [PE + BAYW, 0.74, 0], [PE + 2 * BAYW, 0.74, 1], [PE + 3 * BAYW, 0.74, 0], [PE + 4 * BAYW, 0.74, 1], [PE + 4.35 * BAYW, 0.74, 0],
  [PE + BAYW, -0.6, 1], [PE + 3 * BAYW, -0.6, 1], [PE + 4 * BAYW, -0.6, 3],
  [PE + 0.45, -0.75, 3], [PL - PE - 0.45, -0.75, 2],
  [DOORS[0] + 1.85, 0.4, 4], [DOORS[1] - 1.85, 0.4, 4], [DOORS[1] + 1.85, 0.4, 4],
];
/** Pot sizes by kind [radius, height]. */
export const POT_SIZE: V[] = [[0.26, 0.7], [0.24, 0.55], [0.3, 0.6], [0.28, 0.75], [0.26, 0.6]];
/** White trellis closing both ends of the terrace, each turning a short way along the front [x0, z0, x1, z1]. */
export const TRELLIS: [number, number, number, number][] = [
  [PE + 0.12, -0.2, PE + 0.12, 0.98], [PE + 0.12, 0.98, PE + 1.5, 0.98],
  [PL - PE - 0.12, -0.2, PL - PE - 0.12, 0.98], [PL - PE - 0.12, 0.98, PL - PE - 1.5, 0.98],
];
export const TRELLIS_H = 3.3;
/** Festoon bulbs under the canopy edge. */
export const FESTOON = { y: 4.5, z: AWNING.z - 0.25, sag: 0.28 };

// ---------- Town Restaurant ----------
/** Round timber columns between the bays. */
export const COLUMNS = { z: -4.3, r: 0.32 };
/** Raised buffet level behind a glass screen. */
export const BUFFET = { z: -7.5, y: 0.75, counter: -8.9, screen: 2.7 };
/** Curved beam edging the woven ceiling: its z at x. */
export const BEAM = { z: -6.2, amp: 0.8, len: 14, drop: 0.75 };
export const beamZ = (x: number) => BEAM.z + BEAM.amp * Math.sin(((x - PE) / BEAM.len) * Math.PI * 2);
/** Light of each bay [strength, warmth 0..1, offset of the main fitting along x]. */
export const BAY_LIGHT: [number, number, number][] = [[0.5, 0.3, 0.6], [1.0, 1.0, -0.7], [0.35, 0.6, 0.3], [1.6, 0.75, -0.3], [1.2, 0.15, 0.7]];
/** Main fittings over each bay [y, z]. */
export const PENDANTS: V[] = [[2.9, -3.6], [3.1, -6.0]];
/** Tables [x offset in bay widths from the north end, z, rotation, seats, kind]. */
export const TABLES: [number, number, number, number, number][] = [
  [0.3, -2.9, 0.1, 2, 0], [0.72, -3.3, 0.6, 4, 1], [0.45, -5.6, 0.0, 6, 2],
  [1.28, -3.1, 0.785, 4, 0], [1.75, -2.8, -0.1, 2, 0], [1.3, -5.8, 0.3, 6, 1],
  [2.25, -3.0, 0.0, 2, 0], [2.72, -3.4, 0.2, 4, 1], [2.5, -5.8, 1.5708, 6, 2],
  [3.3, -3.2, 0.785, 4, 0], [3.75, -3.0, 0.4, 4, 1], [3.72, -5.6, 0.9, 4, 1],
  [4.35, -3.1, 0.0, 6, 2], [4.78, -3.0, 0.15, 2, 0], [4.72, -5.7, 0.5, 4, 1],
];
export const tableX = (t: number) => PE + t * BAYW;

export const LAMP_H = 4.3;

/** Blue urns flanking the doors of the east front. */
export const URNS: V[] = [-39.9, -28.5, -17.1, 17.1, 28.5, 39.9].flatMap((s) => [[s - 1.9, 1.3], [s + 1.9, 1.3]] as V[]);
export const urnFloor = (s: number) => (s > -21.4 && s < NORTH_END ? FLOOR : WALK.y);
/** Height of urn soil above its floor. */
export const URN_TOP = 0.25 + 0.68;
/** Raised beds on the terrace [s0, s1, o0, o1]. */
export const PLANTERS: [number, number, number, number][] = [[-15.4, -12.6, 7.2, 13.6], [24.2, 30.4, 5.0, 6.0], [-20.8, -17, 4.6, 5.4]];
/** Point on the outer terrace edge and its outward normal. */
export function edgeAt(i: number, t: number): { p: V; d: V; n: V } {
  const a = EDGE[i], e = EDGE[i + 1], l = Math.hypot(e[0] - a[0], e[1] - a[1]), d: V = [(e[0] - a[0]) / l, (e[1] - a[1]) / l];
  return { p: [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t], d, n: [-d[1], d[0]] };
}
/** Garden path from the steps out to the public footway. */
const st = edgeAt(STEPS.edge, STEPS.at);
export const PATH: V[] = [[st.p[0] + st.n[0] * 0.8, st.p[1] + st.n[1] * 0.8], [st.p[0] + 3, gardenEdge(st.p[0] + 3) + 0.5]];
/** In-ground uplights on the terrace [s, y, o]. */
export const UPLIGHTS: [number, number, number][] = [[-10.0, FLOOR, 5.0], [-10.0, FLOOR, 13.4], [11.0, FLOOR, 5.0], [11.0, FLOOR, 13.4], [-5, FLOOR, 9.6], [6, FLOOR, 9.6], [14.0, FLOOR, 13.2], [21.2, FLOOR, 13.2], [21.2, FLOOR, 7.0]];
export const DECK_POTS: V[] = [[1.5, -5.5], [1.6, -9.4], [PL - 1.5, -5.6], [PL - 1.4, -10.2]];
