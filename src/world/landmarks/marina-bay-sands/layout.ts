// Shared parametric layout of the hotel towers and SkyPark. Pure data, no three.js.
import type { Vec3 } from '../_kit/meta';

export type P2 = [number, number];
export type P3 = [number, number, number];

export const ORIGIN: Vec3 = [700, 4, -80];
/** World x/z to local. */
export const W = (x: number, z: number): P2 => [x - 700, z + 80];

// The whole resort follows an arc about a centre out in the bay.
// s = metres northward along the arc from the SkyPark's south tip; d = metres east (outward) of the centreline.
const CX = 369.7 - 700, CZ = -288.9 + 80;
export const R0 = 538;
const A0 = (41.8 * Math.PI) / 180;
export const sOf = (deg: number) => ((41.8 - deg) * Math.PI * R0) / 180;
export const LEN = sOf(5.5);
export const DECK = 191;

export function P(s: number, d: number, y: number): P3 {
  const a = A0 - s / R0, r = R0 + d;
  return [CX + Math.cos(a) * r, y, CZ + Math.sin(a) * r];
}
export function P2d(s: number, d: number): P2 { const p = P(s, d, 0); return [p[0], p[2]]; }
/** rotationY for a frame whose +x points east (outward) and -z points north. */
export const rotAt = (s: number) => -(A0 - s / R0);
export function arcRing(s0: number, s1: number, d0: number, d1: number, n = 4): P2[] {
  const a: P2[] = [], b: P2[] = [];
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; a.push(P2d(s, d0)); b.unshift(P2d(s, d1)); }
  return [...a, ...b];
}

// ---------- towers ----------
export const TOP = 172;      // top of the main facade
export const PLANT = 75;     // level-23 plant floor (bottom)
export const HALF = 30.5;    // half length of a slab

export interface Tower {
  id: number; s: number;
  /** northward shift of the east slab */
  shift: number;
  /** control rows [y, westOuter, westInner, eastInner, eastOuter] */
  k: number[][];
  /** dark core band on the west facade, as bay indices from the north end (0..11) */
  core: [number, number];
}

const D0 = -2;
const rows = (r: number[][]) => r.map(([y, ...v]) => [y, ...v.map((q) => q + D0)]);

export const TOWERS: Tower[] = [
  { id: 1, s: sOf(37.4), shift: -4, core: [4, 6], k: rows([
    [0, -15, 0.5, 30, 44.5], [20, -13.5, 0.3, 21.5, 36], [40, -12.7, 0.2, 14, 28], [60, -12.5, 0, 8.5, 22.5],
    [80, -12.6, -0.2, 4.6, 18.6], [100, -13, -0.4, 2.6, 16.6], [120, -13.7, -0.6, 1.6, 15.8], [145, -14.8, -0.8, 1, 16], [176, -16.5, -1, 0.6, 18.5]]) },
  { id: 2, s: sOf(26.1), shift: -3, core: [3, 6], k: rows([
    [0, -17, -3.5, 15, 28.5], [20, -16, -3, 11.3, 24.8], [40, -15, -2.5, 8, 21.5], [60, -14.2, -2, 5.4, 18.9],
    [80, -13.7, -1.7, 3.5, 17.2], [100, -13.6, -1.5, 2.2, 16.2], [120, -14, -1.4, 1.4, 15.6], [145, -15, -1.4, 0.8, 15.8], [176, -16.5, -1.4, 0.4, 17.5]]) },
  { id: 3, s: sOf(15.1), shift: 2.5, core: [3, 6], k: rows([
    [0, -20.5, -7, 12, 25.5], [20, -19.3, -6, 9, 22.5], [40, -18.2, -5, 6.8, 20.3], [60, -17, -4, 4.4, 17.9],
    [80, -15.9, -3.1, 2.4, 16.2], [100, -15.3, -2.4, 1.1, 15.4], [120, -15.3, -1.9, 0.5, 15.2], [145, -15.9, -1.8, 0.1, 15.6], [176, -17, -1.7, 0, 17.3]]) },
];

/** Catmull-Rom evaluation of a tower section at height y. */
export function section(t: Tower, y: number): number[] {
  const k = t.k, n = k.length;
  const yy = Math.min(TOP, Math.max(0, y));
  let i = 0;
  while (i < n - 2 && k[i + 1][0] < yy) i++;
  const a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], e = k[Math.min(n - 1, i + 2)];
  const h = c[0] - b[0], u = (yy - b[0]) / h;
  const out: number[] = [];
  for (let j = 1; j < 5; j++) {
    const m0 = (c[j] - a[j]) / (c[0] - a[0]), m1 = (e[j] - b[j]) / (e[0] - b[0]);
    const u2 = u * u, u3 = u2 * u;
    out.push((2 * u3 - 3 * u2 + 1) * b[j] + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * c[j] + (u3 - u2) * h * m1);
  }
  return out;
}

// ---------- SkyPark plan ----------
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function table(t: number[][], x: number) {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) {
    const u = (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
    return lerp(t[i - 1][1], t[i][1], u);
  }
  return t[t.length - 1][1];
}
const WEST: number[][] = [[0, -11], [1.5, -15], [4.5, -18.5], [7, -19], [257, -19], [278, -17.6], [292, -15.8], [310, -13.3], [324, -10.6], [332, -8], [337, -5.2], [339.6, -3], [LEN, -0.8]];
const EAST: number[][] = [[0, 12], [1.5, 16], [4.5, 19], [7, 19.5], [290, 19.3], [310, 18.4], [323, 15.6], [330.5, 12.6], [335.5, 9.6], [338.6, 6.4], [340.3, 3.6], [LEN, 1.4]];
export const edgeW = (s: number) => table(WEST, s);
export const edgeE = (s: number) => table(EAST, s);
/** Hull depth below the deck. */
export const hullDepth = (s: number) => table([[0, 3], [1.5, 6.5], [4.5, 9.6], [9, 11.3], [285, 11.3], [300, 10.4], [312, 8], [323, 5.6], [332, 3.4], [338, 1.9], [LEN, 1]], s);

// Drive strip along the deck, following the planned skyline-glide line.
export const STRIP_W = 12;
export const stripD = (s: number) => table([[0, 6], [20, 4.4], [50, 2.5], [100, 1.4], [130, 1.2], [180, 1.4], [210, 2], [260, 2], [300, 1], [LEN, 0.2]], s);
export const S_LAND = 8;
export const S_LAUNCH0 = 308;
export const S_LAUNCH = sOf(6.5);
export const POOL0 = sOf(34.1), POOL1 = sOf(18.5);

/** Link walls between towers: [height at south end, height at north end]. */
export const LINKS: [number, number][] = [[47, 40], [33, 27]];

/** Lift cores rising through the deck over towers 1 and 3. */
export const CORES: { s: number; d: number }[] = [{ s: TOWERS[0].s + 6, d: -11 }, { s: TOWERS[2].s + 6, d: -11 }];
export const CORE_H = 10;
/** Eastern deck pavilions [s0, s1, solar roof]. */
export const PAVILIONS: [number, number, boolean][] = [[12, 72, false], [258, 284, true]];
export const PAV_H = 4;
/** Southern restaurant on the west side [s0, s1]. */
export const PAV_SW: [number, number] = [12, 34];
export const GARDEN_W: [number, number] = [269, 288];
export const GARDEN_E: [number, number] = [72, 258];
export const POOL_IN = -12;
export const eIn = (s: number) => stripD(s) + STRIP_W / 2 + 2;
export const eOut = (s: number) => edgeE(s) - 1.6;
export const wIn = (s: number) => stripD(s) - STRIP_W / 2 - 2;
export const wOut = (s: number) => edgeW(s) + 2;

/** Round lobby pavilion north-west of tower 1. */
export const LOBBY_PAV = P2d(TOWERS[0].s + HALF + 4, section(TOWERS[0], 0)[1] - 6.5);
