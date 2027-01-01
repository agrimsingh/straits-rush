// Modelling helpers for the grounds, in the current frame (x along, y up, z out).
import type { MeshBuilder, Surface, Vec2, Vec3 } from '../../_kit/kit';
import { blk, front, hash, horiz, oquad, side } from '../geom';
import type { Mats } from './mats';

export interface C { b: MeshBuilder; m: Mats; near: boolean; lod: number }

export const back = (b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number) =>
  b.quad(s, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, x0, y1]);

/** Free-standing box. `ch` chamfers the top edges up close. */
export function box(c: C, s: Surface, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, ch = 0, bottom = false) {
  const b = c.b;
  if (ch > 0 && c.near) {
    const t = y1 - ch;
    blk(b, s, x0, x1, y0, t, z0, z1, bottom ? 'bk' : 'k');
    const i: Vec3[] = [[x0 + ch, y1, z1 - ch], [x1 - ch, y1, z1 - ch], [x1 - ch, y1, z0 + ch], [x0 + ch, y1, z0 + ch]];
    const o: Vec3[] = [[x0, t, z1], [x1, t, z1], [x1, t, z0], [x0, t, z0]];
    for (let k = 0; k < 4; k++) b.quad(s, o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k]);
    horiz(b, s, x0 + ch, x1 - ch, z0 + ch, z1 - ch, y1);
  } else blk(b, s, x0, x1, y0, y1, z0, z1, bottom ? 'tbk' : 'tk');
}
/** Box centred on (x, z). */
export const post = (c: C, s: Surface, x: number, z: number, y0: number, y1: number, w: number, d = w, ch = 0) => box(c, s, x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2, ch);

/** Run a moulding profile [out, y] (bottom to top) along x, with end caps. */
export function run(c: C, s: Surface, x0: number, x1: number, z: number, prof: readonly Vec2[], caps = true) {
  const b = c.b;
  if (c.lod === 2) prof = [prof[0], [Math.max(...prof.map((p) => p[0])), prof[prof.length - 1][1]]];
  let v = 0;
  for (let i = 1; i < prof.length; i++) {
    const [o0, y0] = prof[i - 1], [o1, y1] = prof[i], l = Math.hypot(o1 - o0, y1 - y0);
    if (l < 1e-5) continue;
    b.quad(s, [x0, y0, z + o0], [x1, y0, z + o0], [x1, y1, z + o1], [x0, y1, z + o1], [x0, prof[0][1] + v, x1, prof[0][1] + v + l]);
    v += l;
  }
  if (!caps || c.lod === 2) return;
  const pts = (x: number): Vec3[] => prof.map(([o, y]) => [x, y, z + o]);
  b.poly(s, pts(x0)); b.poly(s, pts(x1).reverse());
}

/** Stepped cornice of projection d between y0 and y1. */
export const cornice = (y0: number, y1: number, d: number, lod: number): Vec2[] => {
  const h = y1 - y0;
  if (lod > 0) return [[0, y0], [d * 0.4, y0 + h * 0.1], [d, y0 + h * 0.4], [d, y1], [0, y1]];
  return [[0, y0], [d * 0.22, y0], [d * 0.22, y0 + h * 0.12], [d * 0.32, y0 + h * 0.16], [d * 0.36, y0 + h * 0.26], [d * 0.5, y0 + h * 0.36], [d * 0.86, y0 + h * 0.42],
    [d * 0.86, y0 + h * 0.72], [d * 0.94, y0 + h * 0.76], [d, y0 + h * 0.88], [d, y1], [0, y1]];
};

/** Reveals of an opening cut from z back to z - d. */
export function reveal(c: C, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, d: number, sill = true) {
  const b = c.b;
  side(b, s, x0, y0, y1, z - d, z, 1); side(b, s, x1, y0, y1, z - d, z, -1);
  horiz(b, s, x0, x1, z - d, z, y1, false);
  if (sill) horiz(b, s, x0, x1, z - d, z, y0);
}

/** Wall face with rectangular holes [x0, x1, y0, y1], which must not overlap in x. */
export function pierced(c: C, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, holes: readonly (readonly number[])[]) {
  let x = x0;
  for (const [a, e, lo, hi] of holes) {
    if (a > x) front(c.b, s, x, a, y0, y1, z);
    if (lo > y0) front(c.b, s, a, e, y0, lo, z);
    if (hi < y1) front(c.b, s, a, e, hi, y1, z);
    x = e;
  }
  if (x < x1) front(c.b, s, x, x1, y0, y1, z);
}

/** Thin member in the wall plane; flat beyond LOD0. */
export function member(c: C, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, d = 0.06) {
  if (!c.near) { front(c.b, s, x0, x1, y0, y1, z + d); return; }
  front(c.b, s, x0, x1, y0, y1, z + d);
  if (x1 - x0 < y1 - y0) { side(c.b, s, x0, y0, y1, z, z + d, -1); side(c.b, s, x1, y0, y1, z, z + d, 1); }
  else { horiz(c.b, s, x0, x1, z, z + d, y1); horiz(c.b, s, x0, x1, z, z + d, y0, false); }
}

/** Two-sided flat quad. */
export function both(c: C, s: Surface, p: Vec3[]) {
  c.b.quad(s, p[0], p[1], p[2], p[3]);
  c.b.quad(s, p[1], p[0], p[3], p[2]);
}

/** Vertical panel between two plan points, visible from both sides. */
export function panel(c: C, s: Surface, a: Vec2, e: Vec2, y0: number, y1: number) {
  const l = Math.hypot(e[0] - a[0], e[1] - a[1]);
  const A: Vec3 = [a[0], y0, a[1]], B: Vec3 = [e[0], y0, e[1]], D: Vec3 = [e[0], y1, e[1]], E: Vec3 = [a[0], y1, a[1]];
  c.b.quad(s, A, B, D, E, [0, y0, l, y1]); c.b.quad(s, B, A, E, D, [l, y0, 0, y1]);
}

/** Diagonal lattice screen in the plane z. */
export function lattice(c: C, x0: number, x1: number, y0: number, y1: number, z: number, pitch = 0.42) {
  const { b, m } = c;
  if (!c.near) { panel(c, m.lattice, [x0, z], [x1, z], y0, y1); return; }
  const w = x1 - x0, h = y1 - y0, t = 0.035;
  for (const k of [1, -1]) for (let o = -h + pitch / 2; o < w; o += pitch) {
    const a0 = Math.max(0, o), a1 = Math.min(w, o + h);
    if (a1 - a0 < 0.1) continue;
    const X = (a: number) => (k > 0 ? x0 + a : x1 - a);
    const p: Vec3 = [X(a0), y0 + a0 - o, z], q: Vec3 = [X(a1), y0 + a1 - o, z];
    const zz = z + k * 0.012;
    both(c, m.white, [[p[0] - t, p[1], zz], [p[0] + t, p[1], zz], [q[0] + t, q[1], zz], [q[0] - t, q[1], zz]]);
    // Upper edge of the slat.
    oquad(b, m.white, [[p[0] - t * k, p[1], zz - 0.012], [q[0] - t * k, q[1], zz - 0.012], [q[0] - t * k, q[1], zz + 0.012], [p[0] - t * k, p[1], zz + 0.012]], [-k, 1, 0]);
  }
  for (const y of [y0, y1 - 0.07]) box(c, m.white, x0, x1, y, y + 0.07, z - 0.04, z + 0.04, 0, true);
}

/** Work in a frame running from a to e, with +z to the right of travel. */
export function edge(c: C, a: Vec2, e: Vec2, fn: (len: number) => void) {
  const dx = e[0] - a[0], dz = e[1] - a[1];
  c.b.at(a[0], 0, a[1], Math.atan2(-dz, dx), () => fn(Math.hypot(dx, dz)));
}

/** Low-poly ball. */
export function ball(c: C, s: Surface, p: Vec3, r: number, seg = 6) {
  if (c.lod > 0) { c.b.lathe(s, [[0, -r], [r, 0], [0, r]], p[0], p[1], p[2], 4); return; }
  c.b.ellipsoid(s, p, r, seg, 4);
}

/** Turned baluster standing at (x, y, z). */
export function baluster(c: C, s: Surface, x: number, y: number, z: number, h: number, r: number, seg = 6) {
  const p: Vec2[] = seg < 6 ? [[0.75, 0], [1, 0.28], [0.45, 0.78], [0.75, 1]] : [[0.8, 0], [1, 0.22], [0.92, 0.38], [0.45, 0.72], [0.45, 0.86], [0.8, 1]];
  c.b.lathe(s, p.map(([a, e]) => [a * r, e * h] as Vec2), x, y, z, seg);
}

/** Free-standing moulded rail along x, centred on z. */
export function mouldedRail(c: C, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, w: number) {
  if (!c.near) { box(c, s, x0, x1, y0, y1, z - w / 2, z + w / 2, 0, true); return; }
  const h = y1 - y0, a = w / 2;
  const half: Vec2[] = [[a * 0.7, 0], [a * 0.7, h * 0.25], [a, h * 0.45], [a, h * 0.8], [a * 0.8, h]];
  const prof: Vec2[] = [...half, ...half.slice().reverse().map(([u, v]) => [-u, v] as Vec2)];
  c.b.sweep(s, [[x0, y0, z], [x1, y0, z]], prof);
}

/** Rusticated wall of modelled courses on the plane z, between x0 and x1. Courses line up with the hotel base. */
export function courses(c: C, x0: number, x1: number, y0: number, y1: number, z: number, pitch = 1.05, d = 0.05) {
  if (x1 - x0 < 0.02 || y1 - y0 < 0.02) return;
  if (!c.near) { front(c.b, c.m.rustic, x0, x1, y0, y1, z); return; }
  const g = 0.03, prof: Vec2[] = [[0, y0]];
  for (let y = 0.75 + Math.max(0, Math.ceil((y0 + 0.15 - 0.75) / pitch)) * pitch; y < y1 - 0.15; y += pitch) prof.push([0, y - g * 1.6], [-d, y - g], [-d, y + g], [0, y + g * 1.6]);
  prof.push([0, y1]);
  run(c, c.m.course, x0, x1, z, prof, false);
}

/** Cut-out leaf cluster centred on p, spanning ±u and ±v. `dome` lifts its centre along n by that share of its size. */
export function cluster(c: C, s: Surface, p: Vec3, u: Vec3, v: Vec3, n: Vec3, seed: number, dome = 0) {
  const b = c.b, o = 4 * (1 + (Math.floor(seed) % 40)), l = Math.hypot(n[0], n[1], n[2]);
  const N = [n[0] / l, n[1] / l, n[2] / l], lift = dome * Math.hypot(u[0], u[1], u[2]);
  b.begin(s);
  const at = (i: number, j: number, k: number) => {
    const q = [0, 1, 2].map((a) => p[a] + u[a] * i + v[a] * j + N[a] * k);
    const m = [0, 1, 2].map((a) => N[a] + (dome ? (u[a] * i + v[a] * j) * 0.8 : 0));
    return b.vert(q[0], q[1], q[2], m[0], m[1], m[2], o + i, j);
  };
  const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => at(i, j, 0));
  if (!dome) { b.tri(id[0], id[1], id[2]); b.tri(id[0], id[2], id[3]); return; }
  const mid = at(0, 0, lift);
  for (let k = 0; k < 4; k++) b.tri(id[k], id[(k + 1) % 4], mid);
}

/** Loose mound of leaf clusters over a rectangle. */
export function mound(c: C, x0: number, x1: number, z0: number, z1: number, y: number, r: number, gap: number, seed: number, bloom = 0.1) {
  let k = seed * 31;
  const R = () => hash(k++);
  for (let x = x0; x <= x1; x += gap) for (let z = z0; z <= z1; z += gap) {
    const a = R() * 6.283, t = 0.3 + R() * 0.75, s = r * (0.8 + R() * 0.5), ca = Math.cos(a), sa = Math.sin(a);
    const u: Vec3 = [ca * s, 0, sa * s], v: Vec3 = [-sa * Math.cos(t) * s, Math.sin(t) * s, ca * Math.cos(t) * s];
    cluster(c, R() < bloom ? c.m.bloom : c.m.vine, [x + (R() - 0.5) * gap, y + R() * r * 0.45, z + (R() - 0.5) * gap], u, v, [sa * 0.8, 1, -ca * 0.8], k, 0.4);
  }
}

export { blk, front, hash, horiz, oquad, side };
