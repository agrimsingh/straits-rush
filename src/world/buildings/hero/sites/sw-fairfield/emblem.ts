// The church emblem on the Maxwell Road wall: a cross over a six-lobed fan, a five-petal flower and a dove.
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { M, paint } from './look';

type P = [number, number];

/** Closed Catmull-Rom outline. */
function smooth(c: P[], n: number): P[] {
  const o: P[] = [], L = c.length;
  for (let i = 0; i < L; i++) for (let j = 0; j < n; j++) {
    const a = c[(i + L - 1) % L], b = c[i], d = c[(i + 1) % L], e = c[(i + 2) % L], t = j / n;
    const f = (q: number) => 0.5 * (2 * b[q] + (d[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * d[q] + e[q]) * t * t * t);
    o.push([f(0), f(1)]);
  }
  return o;
}

/** Raised cut-out with thickness. */
function raise(k: Kit, f: HeroFrame, pts: P[], d0: number, d1: number, m: HeroSurface) {
  k.use(m); k.fill(f, pts, d1);
  if (!k.near) return;
  let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  const sg = a > 0 ? 1 : -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], ns = (q[1] - p[1]) * sg, nh = -(q[0] - p[0]) * sg;
    k.quadT(k.p(f, p[0], p[1], d0), k.p(f, q[0], q[1], d0), k.p(f, q[0], q[1], d1), k.p(f, p[0], p[1], d1), [f.t[0] * ns, nh, f.t[1] * ns]);
  }
}

// Traced from the emblem in centimetres, with the origin at the centre of the flower.
/** One half of the fan: inner tips of each lobe's two spokes and the centre of its head. */
const LOBES: [P, P, P][] = [[[-112, -44], [-116, 22], [-226, 12]], [[-116, 22], [-77, 82], [-160, 103]], [[-77, 82], [0, 108], [-58, 159]]];
const HEAD = 61;
/** Petals from back to front. */
const PETALS: P[][] = [
  [[-86, -26], [-92, -41], [-90, -55], [-80, -68], [-62, -74], [-54, -85], [-38, -94], [-20, -95], [-6, -85], [4, -70], [9, -52], [11, -31], [-40, -24]],
  [[42, 6], [58, 4], [76, -7], [88, -22], [92, -37], [88, -54], [76, -66], [60, -70], [52, -81], [36, -91], [18, -93], [5, -87], [8, -76], [14, -59], [17, -42], [17, -28]],
  [[52, 42], [57, 55], [58, 68], [68, 71], [82, 66], [92, 55], [96, 42], [95, 32], [104, 22], [108, 6], [104, -9], [92, -19], [80, -9], [62, 2], [40, 9], [45, 28]],
  [[-52, 65], [-66, 66], [-80, 57], [-88, 44], [-89, 28], [-98, 18], [-103, 2], [-101, -13], [-92, -23], [-72, -28], [-52, -27], [-38, -22], [-40, 18]],
  [[2, 4], [22, 15], [40, 33], [50, 55], [52, 74], [44, 87], [26, 93], [12, 92], [3, 89], [-8, 92], [-24, 92], [-40, 85], [-48, 70], [-47, 52], [-40, 35], [-24, 18]],
];
const DOVE: P[] = [[-68, 22], [-62, 30], [-54, 33], [-42, 31], [-32, 22], [-18, 12], [0, 4], [18, 12], [34, 24], [46, 39], [54, 42], [66, 39], [78, 30], [85, 19], [76, 14], [60, 9], [44, 6], [38, -7], [28, -20], [14, -30], [-4, -35], [-22, -33], [-36, -26], [-45, -15], [-51, -2], [-56, 11], [-62, 18]];
const CROSS: P[] = [[-7, 180], [7, 180], [7, 262], [48, 262], [48, 276], [7, 276], [7, 308], [-7, 308], [-7, 276], [-48, 276], [-48, 262], [-7, 262]];

/** Teardrop outline: thin spokes that swell into a heavy rounded head. */
function lobe(a: P, b: P, c: P, seg: number): P[] {
  const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(c[0] - m[0], c[1] - m[1]);
  const tang = (t: P, o: P, r: number, sg: number) => Math.atan2(t[1] - o[1], t[0] - o[0]) + sg * Math.acos(r / Math.hypot(t[0] - o[0], t[1] - o[1]));
  const head = (o: P, r: number): P[] => {
    const a0 = tang(a, o, r, -1); let a1 = tang(b, o, r, 1);
    while (a1 > a0) a1 -= Math.PI * 2;
    return Array.from({ length: seg + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / seg; return [o[0] + Math.cos(t) * r, o[1] + Math.sin(t) * r] as P; });
  };
  const tip = (t: P, w: number): P => { const q = Math.hypot(m[0] - t[0], m[1] - t[1]); return [t[0] + ((m[0] - t[0]) / q) * w, t[1] + ((m[1] - t[1]) / q) * w]; };
  const inner: P = [c[0] - ((c[0] - m[0]) / l) * 7, c[1] - ((c[1] - m[1]) / l) * 7];
  return [tip(a, -2), ...head(c, HEAD), tip(b, -2), tip(b, 3), ...head(inner, HEAD - 16).reverse(), tip(a, 3)];
}

/** (c, y) is the centre of the flower. At scale 1 the emblem is 5.7 m wide. */
export function emblem(k: Kit, f: HeroFrame, c: number, y: number, scale = 1) {
  const T = (p: P[]): P[] => p.map(([a, b]) => [c + (a * scale) / 100, y + (b * scale) / 100]);
  const n = k.near ? 3 : 1, seg = [14, 6, 3][k.lod], D = 0.12, flip = (p: P): P => [-p[0], p[1]];
  LOBES.forEach(([a, b, o], i) => {
    const d = D + (i % 2) * 0.01;
    raise(k, f, T(lobe(a, b, o, seg)), 0, d, M.blue);
    raise(k, f, T(lobe(flip(b), flip(a), flip(o), seg)), 0, d, M.blue);
  });
  raise(k, f, T(CROSS), 0, D + 0.01, M.blue);
  const thin = (p: P[]) => (k.far ? p.filter((_, i) => i % 3 === 0) : smooth(p, n));
  PETALS.forEach((p, i) => raise(k, f, T(thin(p)), 0, D + i * 0.015, i === 4 ? M.red : { ...M.red, tint: i % 2 ? '#a52f2c' : '#ad332f' }));
  raise(k, f, T(thin(DOVE)), D, D + 0.12, paint('#f4f2ee', { rough: 0.4, wear: 0.05, detail: 0.2 }));
}
