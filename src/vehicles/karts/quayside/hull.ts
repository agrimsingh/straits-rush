/**
 * Quayside hull: a curvature-continuous B-spline surface over a control net generated from
 * a few station curves. u runs nose to tail, v runs from the deck centre around the flank to
 * the keel (right half, v in 0..0.5 of the full closed section).
 */
import { bsplineSurface, clamp01, curve, defineSurface, mix, smooth, stations, type P3, type SurfFn } from '../kit';

// Broad, gently varying station curves keep reflections calm.
const Z = [-1.0, -0.86, -0.68, -0.52, -0.42, -0.3, -0.14, 0.06, 0.24, 0.38, 0.5, 0.66, 0.82, 0.96];
const S = stations(Z, {
  w: [0.33, 0.4, 0.425, 0.425, 0.45, 0.59, 0.665, 0.675, 0.64, 0.52, 0.46, 0.455, 0.45, 0.42],
  top: [0.42, 0.485, 0.53, 0.53, 0.51, 0.505, 0.5, 0.5, 0.5, 0.495, 0.485, 0.477, 0.468, 0.45],
  crest: [0.5, 0.57, 0.6, 0.565, 0.505, 0.49, 0.47, 0.465, 0.48, 0.495, 0.515, 0.6, 0.6, 0.54],
  cx: [0.26, 0.31, 0.325, 0.325, 0.36, 0.47, 0.525, 0.535, 0.51, 0.43, 0.375, 0.355, 0.35, 0.33],
  wy: [0.37, 0.41, 0.425, 0.41, 0.39, 0.37, 0.355, 0.355, 0.37, 0.39, 0.41, 0.44, 0.445, 0.41],
  bot: [0.23, 0.155, 0.135, 0.13, 0.125, 0.12, 0.12, 0.12, 0.122, 0.128, 0.135, 0.15, 0.175, 0.22],
});

export const FRONT = -1.03, BACK = 0.99;
const HALF = 12;

function half(z: number): [number, number][] {
  const w = S.w(z), top = S.top(z), cr = S.crest(z), cx = S.cx(z), wy = S.wy(z), bot = S.bot(z), lw = w * 0.9;
  const cock = smooth(-0.62, -0.32, z) * (1 - smooth(0.32, 0.62, z));
  const rear = smooth(0.3, 0.64, z);
  const vx = mix(mix(cx * 0.55, 0.2, rear), cx - 0.13, cock);
  const vy = mix(Math.min(top, cr) - mix(0.03, 0.004, rear), top - 0.008, cock);
  const k1 = vx * 0.58;
  const depth = wy - bot;
  return [
    [0, top],
    [k1, top - 0.008],
    [vx, vy],
    [mix(vx, cx, 0.55), mix(vy, cr, 0.8)],
    [cx, cr + 0.008],
    [mix(cx, w, 0.78), mix(cr, wy, 0.4)],
    [w + 0.008, wy],
    [mix(w, lw, 0.5) + 0.006, wy - depth * 0.38],
    [lw, wy - depth * 0.72],
    [lw * 0.86, bot + 0.004],
    [lw * 0.58, bot - 0.004],
    [lw * 0.28, bot - 0.006],
    [0, bot - 0.006],
  ];
}

function makeNet(): P3[][] {
  const rows: P3[][] = [];
  /** `lead` pushes the wing crests ahead of the centreline. `k` shrinks the section about its centre. */
  const push = (z: number, src: number, k = 1, ky = k, lean = 0, lead = 0) => {
    const h = half(src), c = mix(S.bot(src), S.top(src), 0.55);
    const right = h.map(([x, y], j) => {
      const Y = c + (y - c) * ky, wing = Math.exp(-(((j - 4.5) / 2) ** 2));
      return [x * k, Y, z + (c - Y) * lean - lead * wing] as P3;
    });
    rows.push([...right, ...right.slice(1, HALF).reverse().map((p) => [-p[0], p[1], p[2]] as P3)]);
  };
  const f0 = FRONT + 0.1, l0 = BACK - 0.05;
  push(FRONT + 0.03, f0, 0, 0, 0.2); push(FRONT + 0.035, f0, 0.4, 0.4, 0.2, 0.01); push(FRONT + 0.05, f0, 0.7, 0.68, 0.2, 0.03); push(FRONT + 0.07, f0, 0.88, 0.87, 0.2, 0.04);
  const N = 30;
  for (let i = 0; i <= N; i++) {
    const z = mix(f0, l0, i / N), nf = 1 - smooth(f0, f0 + 0.3, z), nr = smooth(l0 - 0.2, l0, z);
    push(z, z, 1, 1, 0.2 * nf - 0.15 * nr, 0.045 * nf);
  }
  push(BACK - 0.025, l0, 0.97, 0.95, -0.15); push(BACK - 0.008, l0, 0.88, 0.84, -0.15); push(BACK, l0, 0.7, 0.66, -0.15); push(BACK + 0.004, l0, 0.38, 0.38, -0.15); push(BACK + 0.005, l0, 0, 0, -0.15);
  return rows;
}

const full = bsplineSurface(makeNet(), { wrapV: true });
/** u 0..1 along, t 0..1 from deck centre to keel. */
export const hullF: SurfFn = (u, t) => { const p = full(u, t * 0.5); return [p[0], p[1], p[2]]; };
export const hull = defineSurface(hullF, { center: [0.5, 0.5], face: [1, 0, 0] });

// Tabulate z at the widest point so features can be placed by z.
const TBL = Array.from({ length: 401 }, (_, i) => hullF(i / 400, 0.5)[2]);
export function uAt(z: number): number {
  let a = 40, b = 352;
  while (b - a > 1) { const m = (a + b) >> 1; if (TBL[m] < z) a = m; else b = m; }
  return (a + clamp01((z - TBL[a]) / (TBL[b] - TBL[a]))) / 400;
}
/** t where the section at u reaches x on the deck. */
export function tForX(u: number, x: number): number {
  let a = 0, b = 5.5 / HALF;
  for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (hullF(u, m)[0] < x) a = m; else b = m; }
  return (a + b) / 2;
}
export function tForY(u: number, y: number): number {
  let a = 4 / HALF, b = 9 / HALF;
  for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (hullF(u, m)[1] > y) a = m; else b = m; }
  return (a + b) / 2;
}
export const atZT = (z: number, t: number, lift = 0) => hull.at(uAt(z), t, lift);
export const atZX = (z: number, x: number, lift = 0) => { const u = uAt(z); return hull.at(u, tForX(u, x), lift); };
export const crestT = 4 / HALF;
export const valleyT = 2 / HALF;
export const K = HALF;

/** Outer edge of the cream upper bodywork in section parameter t. */
export const deckEdge = curve([[-1.2, 0.17], [-0.9, 0.22], [-0.6, 0.29], [-0.3, 0.37], [0.2, 0.385], [0.6, 0.34], [1.2, 0.31]]);
