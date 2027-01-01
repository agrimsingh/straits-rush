// Shading carried in vertex colour, so that relief on the Robinson Road frontages still reads under flat dusk light.
import { mixHex, shadeHex } from '../../../core/geom';
import type { Frame } from '../../../core/sink';
import type { Hex, Vec2 } from '../../../core/types';
import type { Pen } from './pen';

/** One corner of a shaded facet: tone multiplier and night glow. */
export type Tone = [number, number];

/** Upright facet between two plan points [s, d], left to right seen from outside. Corners run bottom-left,
 *  bottom-right, top-right, top-left. */
export function facet(P: Pen, f: Frame, a: Vec2, b: Vec2, h0: number, h1: number, col: Hex, t: [Tone, Tone, Tone, Tone]) {
  const ds = b[0] - a[0], dd = b[1] - a[1], l = Math.hypot(ds, dd);
  if (l < 1e-4 || h1 - h0 < 1e-4) return;
  const g = P.g, ns = -dd / l, nd = ds / l, nx = f.tx * ns + f.nx * nd, nz = f.tz * ns + f.nz * nd, vo = f.y - g.groundY;
  const V = (q: Vec2, h: number, u: number, [k, e]: Tone) => {
    g.color(shadeHex(col, k)); g.glow(e);
    return g.vtx(f.x + f.tx * q[0] + f.nx * q[1], f.y + h, f.z + f.tz * q[0] + f.nz * q[1], nx, 0, nz, a[0] + u, vo + h, 1);
  };
  const i = V(a, h0, 0, t[0]); V(b, h0, l, t[1]); V(b, h1, l, t[2]); V(a, h1, 0, t[3]);
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}

/** Facet with one tone at the foot and another at the head. */
export const facetV = (P: Pen, f: Frame, a: Vec2, b: Vec2, h0: number, h1: number, col: Hex, lo: Tone, hi: Tone = lo) => facet(P, f, a, b, h0, h1, col, [lo, lo, hi, hi]);

/** Facet shading from `ka` at its left edge to `kb` at its right. */
export const facetH = (P: Pen, f: Frame, a: Vec2, b: Vec2, h0: number, h1: number, col: Hex, ka: number, kb: number, e = 0, top = 1) =>
  facet(P, f, a, b, h0, h1, col, [[ka, e], [kb, e], [kb * top, e], [ka * top, e]]);

/** Upright walls along a plan outline, each facet toned by the way it faces. `side` > 0 lights facets turned
 *  toward +s. Points deeper than `front` darken by `deep` per metre. */
export function folds(P: Pen, f: Frame, pts: Vec2[], h0: number, h1: number, col: Hex, o: { side?: number; turn?: number; deep?: number; front?: number; glow?: number; top?: number; glow1?: number; foot?: number } = {}) {
  const { side = 0.15, turn = 0.2, deep = 0.25, front = 0, glow = 0, top = 1, glow1 = glow, foot = 1 } = o;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], ds = b[0] - a[0], dd = b[1] - a[1], l = Math.hypot(ds, dd);
    if (l < 1e-4) continue;
    const ns = -dd / l, nd = ds / l, k = 1 - turn * (1 - Math.max(0, nd)) + side * ns;
    const K = (q: Vec2) => Math.max(0.3, k * (1 - deep * Math.max(0, front - q[1])));
    const ka = K(a), kb = K(b), lo = Math.max(glow > 0.2 ? 0.2 : 0, glow * k), hi = Math.max(glow1 > 0.2 ? 0.2 : 0, glow1 * k);
    facet(P, f, a, b, h0, h1, col, [[ka * foot, lo], [kb * foot, lo], [kb * top, hi], [ka * top, hi]]);
  }
}

/** Projecting upright with shaded cheeks. */
export function pier(P: Pen, f: Frame, s0: number, s1: number, h0: number, h1: number, back: number, d: number, col: Hex, glow = 0, cheek = 0.72, c = 0) {
  const e = glow * cheek;
  facetH(P, f, [s0, back], [s0, d - c], h0, h1, col, cheek * 0.7, cheek, e);
  facetH(P, f, [s1, d - c], [s1, back], h0, h1, col, cheek * 1.08, cheek * 0.75, e);
  if (c > 0) {
    facetV(P, f, [s0, d - c], [s0 + c, d], h0, h1, col, [0.86, glow * 0.86]);
    facetV(P, f, [s1 - c, d], [s1, d - c], h0, h1, col, [1.08, glow]);
  }
  facetV(P, f, [s0 + c, d], [s1 - c, d], h0, h1, col, [1, glow]);
}

/** Beam of a grazing light on a wall at depth `d`, from the fitting at `h` along `len` (negative falls downward).
 *  The surface under it should keep its own glow at 0.2 or more, so that the two shade alike. */
export function graze(P: Pen, f: Frame, s: number, h: number, d: number, w: number, len: number, col: Hex, warm: Hex, e0: number, e1: number, k = 1) {
  const g = P.g, rows = P.near ? [0, 0.12, 0.35, 0.65, 1] : [0, 0.4, 1];
  const V = (u: number, t: number, q: number) => {
    g.color(shadeHex(mixHex(col, warm, q * 0.7), k * (1 + 0.12 * q))); g.glow(e0 + (e1 - e0) * q);
    const x = s + u, y = h + len * t;
    return g.vtx(f.x + f.tx * x + f.nx * d, f.y + y, f.z + f.tz * x + f.nz * d, f.nx, 0, f.nz, x, y, 1);
  };
  let prev = -1;
  for (const t of rows) {
    const q = (1 - t) ** 1.8, hw = w * (0.45 + 0.55 * Math.min(1, t * 2.5));
    const i = V(-hw, t, 0); V(0, t, q); V(hw, t, 0);
    if (prev >= 0) for (const o of [0, 1]) {
      const a = prev + o, b = prev + o + 1, c = i + o + 1, e = i + o;
      if (len > 0) { g.tri(a, b, c); g.tri(a, c, e); } else { g.tri(a, c, b); g.tri(a, e, c); }
    }
    prev = i;
  }
  g.glow(0);
}
