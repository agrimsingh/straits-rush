// Shared pure layout for the three MBFC towers and the Marina Bay Link Mall podium.
// Tower plans are authored in each tower's own frame (s, t) = (x, z); `rot` turns that frame into the landmark frame.
import type { Vec2, Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [156.75, 4, 384.55];

/** World x,z → landmark-local x,z. */
export const L = (x: number, z: number): [number, number] => [x - ORIGIN[0], z - ORIGIN[2]];

export interface TowerFrame {
  x: number; z: number; rot: number;
  at(s: number, t: number): [number, number];
  at3(s: number, y: number, t: number): [number, number, number];
  ring(r: readonly Vec2[]): [number, number][];
}
/** `deg` is the clockwise rotation (seen from above) of the plan's +s axis from east. */
function frame(wx: number, wz: number, deg: number): TowerFrame {
  const [x, z] = L(wx, wz), a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
  const at = (s: number, t: number): [number, number] => [x + s * c - t * sn, z + s * sn + t * c];
  return { x, z, rot: -a, at, at3: (s, y, t) => { const p = at(s, t); return [p[0], y, p[1]]; }, ring: (r) => r.map((p) => at(p[0], p[1])) };
}

export const F1 = frame(120.55, 278.4, 19.9);
export const F2 = frame(80.85, 346.63, 31.95);
export const F3 = frame(135.1, 413.3, 7.55);
/** Podium frame along the pool deck, between Tower 2 and Marina Bay Residences. */
export const FP = frame(180, 388, -44.5);

export type Roof = (s: number, t: number) => number;
/** Planar roof through (s0, h0, t0) falling `ds` and `dt` metres per metre. */
export const slope = (s0: number, h0: number, t0: number, ds: number, dt: number): Roof => (s, t) => h0 - ds * (s - s0) - dt * (t - t0);

// ---- Tower 1: open glass crown peaking at the north-west corner ----
export const T1 = {
  h: 186.1, deck: 149.3, soffit: 156, floor: 4.3,
  core: [[0, 4.5], [42.5, 4.5], [42.5, 41], [33, 50.5], [0, 50.5]] as Vec2[],
  roof: slope(0, 186.1, 4.5, 0.48, 0.37),
  /** Part of the core still under roof at the soffit. */
  crownFloor: [[0, 4.5], [42.5, 4.5], [42.5, 30.7], [27.2, 50.5], [0, 50.5]] as Vec2[],
  /** Glazed back wall of the top-floor terrace. */
  terraceBack: [[0, 4.5], [9, 4.5], [9, 8.5], [38.5, 8.5], [38.5, 31], [42.5, 31], [42.5, 41], [33, 50.5], [0, 50.5]] as Vec2[],
  terrace: [[9, 4.5], [42.5, 4.5], [42.5, 31], [38.5, 31], [38.5, 8.5], [9, 8.5]] as Vec2[],
  annex: (k: number): Vec2[] => {
    const w = 8 + 5.5 * k, e = 39.5 - 4.5 * k;
    return [[w, 0], [50.3, 0], [50.3, e], [42.3, e + 3.6], [42.3, 4.7], [w, 4.7]];
  },
  annexRoof: slope(50.3, 132, 0, -0.16, -0.14),
};

// ---- Tower 2: chamfered slab peaking at the east corner ----
export const T2 = {
  h: 245, crown: 224, floor: 4.25,
  core: [[0, 0], [37.3, 0], [52.8, 3.4], [52.8, 40.7], [15.5, 40.7], [0, 37.3]] as Vec2[],
  roof: slope(52.8, 245, 3.4, -0.125, 0.07),
  /** Lower high-rise wrap on the north-east and north-west faces. */
  upper: (k: number): Vec2[] => {
    const e = 47 - 10 * k;
    return [[-3, -3], [e, -3], [e, 0.2], [0.2, 0.2], [0.2, 30], [-3, 30]];
  },
  upperRoof: slope(-3, 205, -3, 0.1, -0.08),
  /** Low and mid-rise wrap on the north-west and south-west faces. */
  lower: (k: number): Vec2[] => {
    const n = 5 + 6 * k, e = 46 - 9 * k;
    return [[-9, n], [-2.8, n], [-2.8, 29.8], [0.2, 29.8], [0.2, 37.1], [15.5, 40.5], [e, 40.5], [e, 43.8], [-9, 43.8]];
  },
  lowerRoof: slope(-9, 162, 11, -0.08, -0.09),
};

// ---- Tower 3: two interlocking crowns around a 60.2 m square ----
const S3 = 60.2, I3 = 41.5;
export const T3 = {
  h: 239.7, size: S3, crown: 215.5, floor: 4.35, inner: I3,
  launchY: 213,
  /** North-west wing, its outer faces narrowing with height. */
  wingA: (k: number): Vec2[] => { const e = 50 - 8.5 * k; return [[0, 0], [e, 0], [I3, 18], [I3, I3], [18, I3], [0, e - 0.5]]; },
  roofA: slope(0, 239.7, 0, 0.1, 0.1),
  /** South-east wing, wrapping the inner corner of the north-west wing. */
  wingB: (k: number): Vec2[] => { const e = S3 - (50 - 9 * k), i = I3 + 0.1; return [[S3, S3], [e, S3], [e - 2, i], [i, i], [i, e - 2], [S3, e]]; },
  roofB: slope(S3, 231, S3, -0.14, -0.12),
  infillNE: [[40, 1.8], [S3 - 1.8, 1.8], [S3 - 1.8, 26], [I3 - 2, I3 - 2]] as Vec2[],
  infillSW: [[1.8, 40], [I3 - 2, I3 - 2], [26, S3 - 1.8], [1.8, S3 - 1.8]] as Vec2[],
  infillSWRoof: slope(1.8, 209, 44, 0.08, 0.08),
};

// ---- Podium ----
export const rect = (s0: number, t0: number, s1: number, t1: number): Vec2[] => [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];

/** Pool-deck block and garden pavilion in the podium frame (+s toward the north-east). */
export const POOL = { ring: rect(-14, -14, 38, 14), y: 12, water: rect(-4, -1, 32, 7) };
export const PAVILION = { ring: [[-6, -15], [26, -15], [30, -30], [22, -46], [7, -49], [2, -41.5], [-8, -35.5], [-22, -34], [-22, -24]] as Vec2[], roof: slope(-22, 19, -30, 0.12, 0) };
export const ARCADE = { ring: rect(26, -40, 38, -14), y: 8 };
export const MASTS: Vec2[] = [[40, -24], [43, -36], [47, -52]];
/** Upper clubhouse wedge between Towers 2 and 3, in the Tower 2 frame. */
export const CLUB = { ring: [[6, 42], [54, 36], [54, 10], [84, 2], [96, 28], [84, 34], [100, 66], [8, 68]] as Vec2[], y: 14, clear: 8 };
/** Covered drop-off through the clubhouse along driveway w303313041, splitting its ground floor in two.
 *  Returns where an edge meets the clubhouse side through (s0, t0) with gradient m. */
const drive = (s0: number, t0: number, m: number, o: number): Vec2 => { const c = 44.3 + o - 37.6 * 0.31, t = (t0 + m * (c - s0)) / (1 - m * 0.31); return [c + 0.31 * t, t]; };
export const CLUB_WEST: Vec2[] = [[6, 42], drive(6, 42, -0.125, -6), drive(8, 68, -2 / 92, -6), [8, 68]];
export const CLUB_EAST: Vec2[] = [drive(6, 42, -0.125, 6), [54, 36], [54, 10], [84, 2], [96, 28], [84, 34], [100, 66], drive(8, 68, -2 / 92, 6)];
export const CLUB_UP = { ring: [[56.5, 8], [86, 0], [98, 26], [78, 33]] as Vec2[], roof: slope(80, 30, 28, 0.05, -0.1) };
/** Drop-off canopy east of Tower 3, in the Tower 3 frame. */
export const DROPOFF3 = { ring: rect(59.8, 20, 75, 63), roof: slope(60, 20, 63, 0.25, -0.2) };
/** Paved ground of the complex, from the OSM outline w509003525 closed over the tower footprints. */
const SITE: Vec2[] = [[134.2, 467.1], [44, 408.8], [53, 390], [70, 360], [89.6, 333], [105, 305], [118.9, 282.7], [128, 281], [168.2, 295.4], [252.3, 345.6], [237.1, 360], [214.9, 370.9], [227.7, 393.2], [237.6, 387.8], [218, 425], [205, 478], [190, 486], [186, 484]];
export const PLAZA = SITE.map((p) => L(p[0], p[1]));

/** Flat canopies over entrances. */
export const CANOPIES: { F: TowerFrame; ring: Vec2[]; y: number; th: number; posts: Vec2[]; lean?: number }[] = [
  { F: F2, ring: rect(38, 67, 66, 80), y: 9, th: 0.6, posts: [[40, 79], [48, 79], [64, 79]] },
  { F: F2, ring: rect(-2, -12, 40, -3), y: 8, th: 0.4, posts: [[0, -11], [13, -11], [26, -11], [38, -11]], lean: 1.2 },
  // Cable-stayed drop-off canopy between Towers 1 and 2.
  { F: F1, ring: rect(6, 53, 34, 62), y: 8.5, th: 0.5, posts: [[8, 61], [20, 61], [32, 61]] },
];

/** skyline-glide's centreline past the west side, in world x, z with half width. */
const ROUTE: [number, number, number][] = [[201, 135, 12], [184, 160, 10.5], [124, 254, 9], [75, 318, 8.5], [11, 417, 8.5], [-117, 333, 9]];
/** Distance in metres from a landmark-local point to the edge of that route. */
export function routeClear(x: number, z: number) {
  x += ORIGIN[0]; z += ORIGIN[2];
  let best = 1e9;
  for (let i = 0; i + 1 < ROUTE.length; i++) {
    const a = ROUTE[i], c = ROUTE[i + 1], dx = c[0] - a[0], dz = c[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) - (a[2] + (c[2] - a[2]) * t));
  }
  return best;
}
