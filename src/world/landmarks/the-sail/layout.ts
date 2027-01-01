// Plan and profile data for The Sail. Local frame = world x/z shifted so the origin sits at world (-30, 4, 220).
import type { Vec2, Vec3 } from '../_kit/meta';

export const ORIGIN: Vec3 = [-30, 4, 220];
export const FL = 3.2;

type Pt = [number, number];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Catmull-Rom style interpolation through sorted [x, y] keys. */
export function curve(k: readonly Vec2[], x: number): number {
  const n = k.length;
  if (x <= k[0][0]) return k[0][1];
  if (x >= k[n - 1][0]) return k[n - 1][1];
  let i = 0; while (k[i + 1][0] < x) i++;
  const p0 = k[Math.max(0, i - 1)], p1 = k[i], p2 = k[i + 1], p3 = k[Math.min(n - 1, i + 2)];
  const h = p2[0] - p1[0], t = (x - p1[0]) / h;
  const m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]), m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * h * m2;
}

/** A tower described along an axis s (0 at the leading end) with front (+t) and back (-t) facades. */
export interface Tower {
  o: Vec2; ax: Vec2; n: Vec2;
  len: number;
  front: (s: number) => number;
  back: (s: number) => number;
  /** Position of the leading edge at height y. */
  lead: (y: number) => number;
  /** Station of the end wall as a function of c (-1 back … +1 front). */
  end: (c: number) => number;
  reach: number;
  top: (s: number) => number;
}

function axis(o: Vec2, to: Vec2, sign: number) {
  const l = Math.hypot(to[0] - o[0], to[1] - o[1]), ax: Vec2 = [(to[0] - o[0]) / l, (to[1] - o[1]) / l];
  return { o, ax, n: [-ax[1] * sign, ax[0] * sign] as Vec2 };
}

const mbF: Vec2[] = [[0, 0.6], [6, 4], [15, 7.8], [26.4, 10.8], [39.6, 12.8], [50.5, 13.2], [61, 12], [72, 8.6], [80, 5.5]];
const mbB: Vec2[] = [[0, -0.6], [5, -7], [11, -12.4], [22, -13.5], [31, -12.9], [47, -11.1], [61.5, -8.4], [72, -7], [80, -6]];
const mbLead: Vec2[] = [[-7, 2.5], [0, 2.5], [60, -1], [140, -3.2], [195, -0.4], [245, 4.5], [250, 5]];
const mbEnd: Vec2[] = [[-7, 70], [80, 71.5], [160, 71], [232, 70]];

export const MB: Tower = {
  ...axis([51, -11.5], [-13, -43], 1),
  len: 71, reach: 24,
  front: (s) => curve(mbF, s), back: (s) => curve(mbB, s),
  lead: (y) => curve(mbLead, y),
  end: (c) => 71 + c * 3.5,
  top: (s) => (s < 26 ? 245 - 16.5 * (s / 26) ** 0.9 : s < 58 ? 227.5 - 3 * ((s - 26) / 32) ** 1.5 : 224.5 - 7 * Math.min(1.05, (s - 58) / 13)),
};
export const MB_SPINE = 27;
export const MB_CROWN = 217.6;
export const MB_BAR = 193.5;
export const MB_TERRACE = 144;
export const mbEndScale = (y: number) => curve(mbEnd, y) - 71;

// Central Park: s runs from the north-east end to the south-west; +t is the curved south-east face.
const cpF: Vec2[] = [[0, 9.2], [5, 10.4], [13, 11.4], [20, 12], [27, 12], [34, 11.4], [40, 10.4]];
const cpB: Vec2[] = [[0, -9.2], [6.5, -11], [15, -12], [22, -11.9], [28, -11.4], [34, -10.6], [40, -9.5]];
const cpLead: Vec2[] = [[-7, 0.5], [100, -1.5], [215, 1.5], [220, 1.7]];
export const CP: Tower = {
  ...axis([34.35, 11.25], [13.4, 41.2], -1),
  len: 38, reach: 14,
  front: (s) => curve(cpF, s), back: (s) => curve(cpB, s),
  lead: (y) => curve(cpLead, y),
  end: (c) => 38 + c * 2.5,
  top: (s) => (s < 11 ? lerp(215, 213, s / 11) : lerp(206, 198, ((s - 11) / 27) ** 1.3)),
};
export const CP_CROWN_S = 11;
export const CP_CROWN = 198.4;
export const CP_TERRACE = 112;

/** Map nominal station s and cross fraction c (-1 back, +1 front) at height y to local xz, pushed `out` metres along t. */
export function place(T: Tower, s: number, c: number, y: number, out = 0, endShift = 0): Pt {
  const w = Math.max(0, 1 - s / T.reach);
  const e = Math.max(0, (s - (T.len - 15)) / 15);
  const ss = s + T.lead(y) * w * w + (T.end(c) - T.len + endShift) * Math.min(1, e);
  const t = lerp(T.back(s), T.front(s), (c + 1) / 2) + out;
  return [T.o[0] + T.ax[0] * ss + T.n[0] * t, T.o[1] + T.ax[1] * ss + T.n[1] * t];
}
/** Coarse outline between stations for collision. */
export function outline(T: Tower, s0: number, s1: number, y: number, n = 5): Pt[] {
  const r: Pt[] = [];
  for (let i = 0; i <= n; i++) r.push(place(T, lerp(s0, s1, i / n), 1, y));
  for (let i = n; i >= 0; i--) r.push(place(T, lerp(s0, s1, i / n), -1, y));
  return r;
}
export const CP_ANNEX = { h: 28.8 };
export function annexRing(): Pt[] {
  const at = (s: number, t: number): Pt => [CP.o[0] + CP.ax[0] * s + CP.n[0] * t, CP.o[1] + CP.ax[1] * s + CP.n[1] * t];
  return [at(30, 13.5), at(38, 13.8), at(44, 11), at(46, 5), at(45, -4), at(40, -9), at(32, -8)];
}

// Podium from OSM w47345007, without the link bridge.
export const PODIUM_H = 25;
export const PASSAGE_H = 6;
export const PODIUM: Pt[] = [[-35.55, -15.99], [-52.07, 10.26], [-53.63, 18.44], [-52.63, 25.59], [-48.27, 33.55], [-9.51, 59.27], [-6.0, 61.59], [0.01, 60.26], [9.37, 55.45], [17, 51], [12, 46], [8.5, 34], [11, 24], [10.72, 16.38], [6.38, 4.18], [-1.83, -5.88], [-4.39, -8.19], [-14.83, -14.66], [-25.69, -16.32]];
/** Ground-level halves either side of the through passage w737227475, widened to 8 m. */
export const PASS_A: Pt = [10.7, 16.4], PASS_B: Pt = [-12.4, 60.4];
/** Clip a ring to one side of the passage line, keeping points beyond d metres on that side. */
function clip(r: Pt[], side: number, d = 4): Pt[] {
  const dx = PASS_B[0] - PASS_A[0], dz = PASS_B[1] - PASS_A[1], l = Math.hypot(dx, dz);
  const f = (p: Pt) => side * ((p[1] - PASS_A[1]) * dx - (p[0] - PASS_A[0]) * dz) / l - d;
  const out: Pt[] = [];
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], a = f(p), b = f(q);
    if (a >= 0) out.push(p);
    if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); }
  });
  return out;
}
export const PODIUM_WEST = clip(PODIUM, 1), PODIUM_EAST = clip(PODIUM, -1);
export const LINK: Pt[] = [[-0.8, -24.5], [4.6, -24], [-0.8, -3], [-5, -6.5]];
export const LINK_Y = 13;

export const COURTS: Pt[][] = [[[-34.9, 23.0], [-26.0, 4.2], [-34.0, -0.1], [-43.4, 18.7]], [[-25.4, 28.0], [-16.1, 8.6], [-24.6, 4.9], [-33.6, 23.8]]];
export const POOLS: Pt[][] = [[[-7.8, 42.6], [2.4, 20.1], [-7.3, 15.9], [-17.5, 37.9]], [[0.9, 16.1], [-1.5, 3.8], [-8.5, -3.4], [-18.1, -8.4], [-29.1, -8.1], [-31.8, -1.1]]];
