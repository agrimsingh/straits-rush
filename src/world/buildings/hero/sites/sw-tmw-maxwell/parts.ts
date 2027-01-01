// Shared pieces: boxes in plan coordinates, balustrades, netting, planting and site clutter.
import type { Vec2, Vec3 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { M } from './look';
import { N } from './plan';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Frame perpendicular to f at s, covering d..d+len; faces +s when dir > 0. */
export const across = (f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame =>
  dir > 0 ? frameOn(xz(f, s, d + len), xz(f, s, d)) : frameOn(xz(f, s, d), xz(f, s, d + len));
/** Frame moved outward by d. */
export const shift = (f: HeroFrame, d: number, s0 = 0, s1 = f.len): HeroFrame => frameOn(xz(f, s0, d), xz(f, s1, d));

/** Box in plan coordinates. Sides: 1 north, 2 south, 4 east, 8 west, 16 top, 32 bottom. */
export const blk = (k: Kit, u0: number, v0: number, h0: number, u1: number, v1: number, h1: number, sides = 31) => k.box(N, u0, h0, -v1, u1, h1, -v0, sides);
export const flatAt = (k: Kit, u0: number, v0: number, u1: number, v1: number, h: number, down = false) => k.floor(N, u0, -v1, u1, -v0, h, down);
export const at3 = (k: Kit, u: number, v: number, h: number): Vec3 => k.p(N, u, h, -v);

/** Balustrade of upright bars along a frame, optionally sloping from h0 at s0 to h1 at s1. */
export function rail(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1 = h0, d = 0, H = 1.15) {
  if (s1 - s0 < 0.2) return;
  if (k.far) { k.use(M.railFar); k.quad(k.p(f, s0, h0, d), k.p(f, s1, h1, d), k.p(f, s1, h1 + H * 0.8, d), k.p(f, s0, h0 + H * 0.8, d)); return; }
  k.use(M.rail); k.weave(f, [[s0, h0], [s1, h1], [s1, h1 + H], [s0, h0 + H]], d, 1.4, 0.002);
  k.use(M.steel);
  k.bar(f, s0, h0 + H, s1, h1 + H, 0.07, d - 0.04, d + 0.04);
  if (!k.near) return;
  k.bar(f, s0, h0 + 0.08, s1, h1 + 0.08, 0.05, d - 0.03, d + 0.03);
  const n = Math.max(1, Math.round((s1 - s0) / 1.8));
  for (let i = 0; i <= n; i++) { const t = i / n, s = s0 + (s1 - s0) * t, h = h0 + (h1 - h0) * t; k.box(f, s - 0.03, h, d - 0.03, s + 0.03, h + H, d + 0.03, 13); }
}

/** Draped sheet of debris netting. `lo` and `hi` give its bottom and top along the run (t in 0..1). */
export function drape(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, lo: (t: number) => number, hi: (t: number) => number, surf: HeroSurface = M.net, bulge = 0.25, seed = 1) {
  const len = s1 - s0, H = Math.abs(hi(0.5) - lo(0.5));
  const see = surf === M.net && !k.far;
  const nu = k.near ? Math.max(2, Math.round(len / 0.8)) : k.far ? 2 : Math.max(2, Math.round(len / 2.5));
  const nv = k.near ? Math.max(2, Math.round(H / 0.9)) : 1;
  const G: Vec3[][] = [];
  for (let j = 0; j <= nv; j++) {
    const row: Vec3[] = [], w = j / nv;
    for (let i = 0; i <= nu; i++) {
      const t = i / nu, s = s0 + len * t, a = lo(t), b = hi(t);
      const sag = k.near ? bulge * 0.6 * Math.sin(Math.PI * w) * (0.7 + 0.3 * Math.sin(s * 1.1 + seed)) + 0.03 * Math.sin(s * 2.6 + w * 4 + seed * 2) : 0;
      row.push(k.p(f, s, a + (b - a) * w, d + sag));
    }
    G.push(row);
  }
  if (see) {
    // See-through mesh, doubled where sheets overlap.
    k.use(M.netScreen); k.grid(G, out(f), false, 12);
    k.use(M.net);
    const band = (t0: number, t1: number, w0: number, w1: number) => {
      const m = Math.max(1, Math.ceil(((t1 - t0) * len) / 2));
      const q = (t: number, w: number) => k.p(f, s0 + len * t, lo(t) + (hi(t) - lo(t)) * w, d + (k.near ? bulge * 0.6 * Math.sin(Math.PI * w) + 0.04 : 0.03));
      for (let i = 0; i < m; i++) { const a = t0 + ((t1 - t0) * i) / m, b = t0 + ((t1 - t0) * (i + 1)) / m; k.quad(q(a, w0), q(b, w0), q(b, w1), q(a, w1)); }
    };
    if (H > 3) {
      band(0, 1, 0.47, 0.51);
      const t = 0.3 + ((seed * 0.37) % 0.4); band(t, Math.min(1, t + 0.3 / len), 0, 1);
    }
    return;
  }
  k.use(surf);
  if (k.near) k.grid(G, out(f), true);
  else for (let i = 0; i < nu; i++) { k.quad(G[0][i], G[0][i + 1], G[1][i + 1], G[1][i]); if (!k.far) k.quadT(G[0][i], G[0][i + 1], G[1][i + 1], G[1][i], out(f, -1)); }
}

/** Slender young conifer in a planter, about 3.5 m tall. */
export function tree(k: Kit, f: HeroFrame, s: number, h: number, d: number, size = 1, v = 0) {
  if (k.far) { k.use(M.leaf); k.box(f, s - 0.35 * size, h + 0.8, d - 0.35, s + 0.35 * size, h + 3.2 * size, d + 0.35, 31); return; }
  const [x, , z] = k.p(f, s, 0, d);
  if (!k.near) {
    k.use(M.leaf);
    k.cyl(x, z, 0.3 * size, h + 0.4 * size, h + 1.2 * size, 6, 0.5 * size, false);
    k.cyl(x, z, 0.5 * size, h + 1.2 * size, h + 2.5 * size, 6, 0.4 * size, false);
    k.cyl(x, z, 0.4 * size, h + 2.5 * size, h + 3.4 * size, 6, 0.14 * size);
    return;
  }
  const m = k.mod(`tree${v % 3}`, (q) => {
    q.use(M.trunk); q.cyl(0, 0, 0.07, 0, 1.2, 5, 0.05, false);
    q.use(M.leaf);
    q.blob([0, 2.0, 0], 0.36, 1.45, 0.36, 8, 0.15);
    for (let i = 0; i < 16; i++) {
      const t = i / 15, a = i * 2.4 + v, y = 0.9 + t * 2.6, r = 0.34 * Math.sin(Math.PI * (0.25 + t * 0.68));
      q.blob([Math.cos(a) * r * 0.75, y, Math.sin(a) * r * 0.75], r * 0.8, r * 0.9, r * 0.8, 6, 0.25, a);
    }
  });
  k.place(m, f, s, h, d, v * 1.7, size);
}

/** Low clump of shrubs. */
export function shrub(k: Kit, f: HeroFrame, s: number, h: number, d: number, v = 0) {
  if (!k.near) return;
  const m = k.mod(`shrub${v % 2}`, (q) => {
    q.use(M.leaf);
    for (let i = 0; i < 6; i++) { const a = i * 2.4 + v; q.blob([Math.cos(a) * 0.35, 0.25 + (i % 3) * 0.08, Math.sin(a) * 0.3], 0.32, 0.26, 0.32, 6, 0.4, a); }
  });
  k.place(m, f, s, h, d, v * 1.3);
}

/** Pallet of wrapped materials. */
export function pallet(k: Kit, f: HeroFrame, s: number, h: number, d: number, v = 0) {
  if (!k.near) return;
  const m = k.mod(`pallet${v % 3}`, (q) => {
    const L = LOCAL, H = [0.7, 1.1, 0.45][v % 3];
    q.use(M.ply); q.box(L, -0.6, 0, -0.5, 0.6, 0.14, 0.5, 31);
    q.use([M.wrap, M.ply, { mat: 'paint', tint: '#7c8a90', rough: 0.8 }][v % 3] as HeroSurface);
    q.box(L, -0.55, 0.14, -0.45, 0.55, 0.14 + H, 0.45, 31);
  });
  k.place(m, f, s, h, d, (v % 5) * 0.3);
}

/** Bay of tube scaffolding against a frame, standing between d and d + 1. */
export function scaffold(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number) {
  if (k.far) return;
  if (!k.near) {
    const nl = Math.max(1, Math.round((h1 - h0) / 2));
    k.use(M.reveal); for (let j = 1; j <= nl; j++) { const h = h0 + ((h1 - h0) * j) / nl; k.rect(f, s0, h - 0.06, s1, h + 0.03, d + 1); }
    return;
  }
  const nb = Math.max(1, Math.round((s1 - s0) / 2.2)), nl = Math.max(1, Math.round((h1 - h0) / 2));
  k.use(M.galv);
  for (let i = 0; i <= nb; i++) for (const e of [d, d + 1]) k.stick(f, [s0 + ((s1 - s0) * i) / nb, h0, e], [s0 + ((s1 - s0) * i) / nb, h1 + 0.8, e], 0.035, 4);
  for (let j = 1; j <= nl; j++) {
    const h = h0 + ((h1 - h0) * j) / nl;
    k.stick(f, [s0, h + 1, d + 1], [s1, h + 1, d + 1], 0.03, 4);
    k.stick(f, [s0, h, d + 1], [s1, h, d + 1], 0.03, 4);
  }
  k.use(M.ply);
  for (let j = 1; j <= nl; j++) { const h = h0 + ((h1 - h0) * j) / nl; k.box(f, s0, h - 0.05, d + 0.05, s1, h, d + 0.95, 49); }
}
