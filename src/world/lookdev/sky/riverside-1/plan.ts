// Plan and proportions of Riverside Point, 30 Merchant Road. The outline follows the mapped parts;
// storey heights come from a camera fitted to a photograph across the river; window rhythm and the
// recent repaint were read from street photographs.

export type V2 = [number, number];
export const BUILDING = 'w45070916';
export const ORIGIN: V2 = [-975, -690];

/** South corner, the direction along Merchant Road toward the north-west, and the direction toward the river. */
const O: V2 = [-918.24, -622.07];
const U: V2 = [-0.71685, -0.69722], V: V2 = [0.69722, -0.71685];
export const at = (u: number, v: number): V2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];

/** Heights above ground in metres. */
export const H = {
  plinth: 0.35, open: 3.9, band: 4.7,
  a0: 5.8, a1: 8.5, b0: 10.3, b1: 12.5,
  parapet: 14.3, floor: 13.4, c1: 16.9,
  arch: 17.8, eave: 21.6, apex: 26.2,
  endEave: 21.8, endApex: 26.0,
};
/** Tower stages: shaft top, gallery top, drum top, spire tip, and the foot and crown of the shaft windows. */
export const TW = { top: 20.0, gal: 23.5, drum: 27.8, tip: 37.3, s0: 6.8, s1: 17.6 };
/** Heights of the uplights on the piers. */
export const LAMPS = [H.a0 - 0.5, H.parapet + 0.3];
export const SETBACK = 1.3, ARCADE = 3.0, PIER = 1.1;

/** A bay between two lines across the block: [road side, river side] at its south-east and north-west ends. */
export interface Bay { se: [V2, V2]; nw: [V2, V2] }
const cut = (u0: number, v0: number, u1: number, v1: number): [V2, V2] => [at(u0, v0), at(u1, v1)];

const C = {
  c0: cut(0, 0, 0.4, 12.0), c1: cut(15.8, 0, 16.3, 12.2),
  c1r: cut(15.8, 0, 16.8, 21.5), c2: cut(32.3, -0.3, 32.6, 18.4), c3: cut(49.6, -1.2, 50.7, 15.0), c4: cut(66.8, -1.8, 67.9, 13.4),
  c5: cut(72.3, -3.3, 73.4, 14.0), c6: cut(102.3, -6.4, 102.4, 16.4),
  c7: cut(108.4, -6.6, 109.6, 15.6), c8: cut(124.5, -8.8, 126.7, 20.5), c9: cut(142.2, -11.5, 144.3, 25.0), c10: cut(159.5, -13.6, 161.5, 28.5),
};
export const END: Bay = { se: C.c0, nw: C.c1 };
export const BAYS: Bay[] = [{ se: C.c1r, nw: C.c2 }, { se: C.c2, nw: C.c3 }, { se: C.c3, nw: C.c4 }, { se: C.c7, nw: C.c8 }, { se: C.c8, nw: C.c9 }, { se: C.c9, nw: C.c10 }];
export const LINKS: Bay[] = [{ se: C.c4, nw: C.c5 }, { se: C.c6, nw: C.c7 }];
export const ATRIUM: Bay = { se: C.c5, nw: C.c6 };
/** Octagonal entrance tower in the corner between the end block and the first bay. */
export const TOWER = { c: at(11.8, 19.6), r: 5.8, turn: Math.atan2(V[1], V[0]) };

/** Window spans as shares of the clear width between piers. */
export type Span = [number, number];
export const MARGIN = 1.5;
export const LAYOUT: { a: Span[]; b: Span[]; c: Span[]; arch: number }[] = [
  // Gabled bay.
  { a: [[0.03, 0.29], [0.355, 0.465], [0.535, 0.645], [0.71, 0.97]], b: [[0.03, 0.13], [0.18, 0.28], [0.36, 0.64], [0.72, 0.82], [0.87, 0.97]], c: [[0.08, 0.31], [0.385, 0.615], [0.69, 0.92]], arch: 0.4 },
  // South-east end.
  { a: [[0.06, 0.46], [0.54, 0.94]], b: [[0.1, 0.25], [0.32, 0.47], [0.53, 0.68], [0.75, 0.9]], c: [[0.08, 0.47], [0.53, 0.92]], arch: 0.35 },
  // Eave side of the end block.
  { a: [[0.03, 0.14], [0.2, 0.31], [0.37, 0.48], [0.54, 0.65], [0.72, 0.97]], b: [[0.03, 0.13], [0.18, 0.28], [0.36, 0.62], [0.7, 0.8], [0.86, 0.96]], c: [[0.08, 0.36], [0.62, 0.92]], arch: 0 },
];
/** Rise of the fan window for a face of width w; the end gable carries a rounder one set higher. */
export const END_ARCH = { lift: 1.0, k: 0.74 };
export const BAY_ARCH = { k: 0.62, max: 4.2 };
export const archRise = (w: number, k: number, lay = 0) => (lay === 1 ? w * k * END_ARCH.k : Math.min(w * k * BAY_ARCH.k, BAY_ARCH.max));
export const archBase = (lay: number) => H.arch + (lay === 1 ? END_ARCH.lift : 0);

export const COLOUR = {
  white: '#c6c7c3', red: '#8e5260', stone: '#a69c9c', base: '#a3928a', frame: '#6a7074', louvre: '#a8925f',
  roof: '#9a5044', spire: '#7d9a9e', steel: '#5d6a6c', awning: '#2c4a80', glass: '#2a3640',
};

export interface Look { white: number; red: number; glass: number; fill: number; room: number; wall: number; wash: number; ao: number }
export const LOOK: Look = { white: 1, red: 1, glass: 1, fill: 0.07, room: 1.3, wall: 0.04, wash: 0.9, ao: 1 };
