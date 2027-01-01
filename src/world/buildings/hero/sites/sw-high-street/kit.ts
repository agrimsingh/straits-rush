// Geometry helpers: site grid, swept paths and small solids.
import { at, frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { triangulate } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';

/** Site grid: u runs south-east along North Boat Quay from the west corner, v runs south-west toward the river. */
export const O: Vec2 = [-476.3, -779.0];
const L0 = Math.hypot(-392 - O[0], -726.2 - O[1]);
export const U: Vec2 = [(-392 - O[0]) / L0, (-726.2 - O[1]) / L0];
export const V: Vec2 = [-U[1], U[0]];
export const P = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
/** Frame on the grid facing the river: s = u, d = v. */
export const GRID: HeroFrame = { o: O, t: U, n: V, len: 100 };
export const F = (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1));
export const ring = (pts: Vec2[]) => pts.map((p) => P(p[0], p[1]));
export const rectRing = (u0: number, v0: number, u1: number, v1: number) => ring([[u0, v1], [u1, v1], [u1, v0], [u0, v0]]);
/** Frame shifted within another. */
export const sub = (f: HeroFrame, s: number, d: number, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });
export const xz = (f: HeroFrame, s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const cylAt = (m: HeroMesh, f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 10, r1 = r, top = true) => { const p = xz(f, s, d); m.cyl(p[0], p[1], r, h0, h1, seg, r1, top); };
export const add3 = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len3 = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a: Vec3): Vec3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** Quad wound to face `toward`. */
export function face(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
  const n = cross3(sub3(b, a), sub3(d, a));
  if (dot3(n, toward) >= 0) m.quad(a, b, c, d); else m.quad(b, a, d, c);
}
export function facePoly(m: HeroMesh, p: Vec3[], toward: Vec3) {
  let n: Vec3 = [0, 0, 0];
  for (let i = 1; i < p.length - 1 && len3(n) < 1e-7; i++) n = cross3(sub3(p[i], p[0]), sub3(p[i + 1], p[0]));
  m.poly(dot3(n, toward) >= 0 ? p : p.slice().reverse());
}
/** Horizontal rectangle in a frame. */
export function flat(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
  if (down) m.quad(at(f, s0, h, d0), at(f, s1, h, d0), at(f, s1, h, d1), at(f, s0, h, d1), [s0, d0]);
  else m.quad(at(f, s0, h, d1), at(f, s1, h, d1), at(f, s1, h, d0), at(f, s0, h, d0), [s0, -d1]);
}
/** Side wall in a frame at s, facing +s (dir 1) or -s (dir -1). */
export function side(m: HeroMesh, f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  m.quad(at(f, s, h0, a), at(f, s, h0, b), at(f, s, h1, b), at(f, s, h1, a), [0, h0]);
}

/** Tube between two points. */
export function tube(m: HeroMesh, a: Vec3, b: Vec3, r: number, seg = 6, r1 = r, caps = false) {
  const ax = sub3(b, a), l = len3(ax); if (l < 1e-5) return;
  const t = norm3(ax), ref: Vec3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = norm3(cross3(ref, t)), y = cross3(t, x);
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], ca: Vec3[] = [], cb: Vec3[] = [];
  for (let k = 0; k <= seg; k++) {
    const g = (k / seg) * Math.PI * 2, n = add3([x[0] * Math.cos(g), x[1] * Math.cos(g), x[2] * Math.cos(g)], y, Math.sin(g));
    const p0 = add3(a, n, r), p1 = add3(b, n, r1);
    pos.push(p0, p1); nrm.push(n, n); uv.push([g * r, 0], [g * r, l]);
    if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); ca.push(p0); cb.push(p1); }
  }
  m.raw(pos, nrm, uv, idx);
  if (caps) { m.poly(cb); m.poly(ca.reverse()); }
}

/** Square-section beam between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number, hgt = w, caps = false) {
  const t = norm3(sub3(b, a)), ref: Vec3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = norm3(cross3(t, ref)), y = cross3(x, t);
  const c = (p: Vec3, i: number, j: number) => add3(add3(p, x, i * w / 2), y, j * hgt / 2);
  const q: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [i0, j0] = q[k], [i1, j1] = q[(k + 1) % 4];
    face(m, c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0), add3([x[0] * (i0 + i1), x[1] * (i0 + i1), x[2] * (i0 + i1)], y, j0 + j1));
  }
  if (caps) {
    facePoly(m, q.map(([i, j]) => c(b, i, j)), t);
    facePoly(m, q.map(([i, j]) => c(a, i, j)), [-t[0], -t[1], -t[2]]);
  }
}

/** Extrude a (d, h) profile along a frame. Profile runs bottom to top on the outside. */
export function extrude(m: HeroMesh, f: HeroFrame, s0: number, s1: number, prof: Vec2[], caps = false) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [d0, h0] = prof[k], [d1, h1] = prof[k + 1];
    m.quad(at(f, s0, h0, d0), at(f, s1, h0, d0), at(f, s1, h1, d1), at(f, s0, h1, d1), [s0, h0]);
  }
  if (caps) {
    const t = triangulate(prof);
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
      const tw: Vec3 = [f.t[0] * dir, 0, f.t[1] * dir];
      for (let k = 0; k < t.idx.length; k += 3) facePoly(m, [0, 1, 2].map((j) => { const q = t.pts[t.idx[k + j]]; return at(f, s, q[1], q[0]); }), tw);
    }
  }
}

/** Bank of angled louvre blades. */
export function louvres(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.16, depth = 0.14) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let k = 0; k < n; k++) {
    const h = h0 + k * p;
    m.quad(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + p * 0.9, d - depth), at(f, s0, h + p * 0.9, d - depth), [s0, h]);
    m.quad(at(f, s0, h + p * 0.9 - 0.02, d - depth), at(f, s1, h + p * 0.9 - 0.02, d - depth), at(f, s1, h - 0.02, d), at(f, s0, h - 0.02, d));
  }
}

/** Wall in a frame with rectangular openings [s0, h0, s1, h1] cut out. */
export function wallWith(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: number[][]) {
  const hs = holes.slice().sort((a, b) => a[0] - b[0]);
  let s = s0;
  for (const [a, b, c, e] of hs) {
    if (a > s + 1e-3) m.rect(f, s, h0, a, h1, d);
    if (b > h0 + 1e-3) m.rect(f, a, h0, c, b, d);
    if (e < h1 - 1e-3) m.rect(f, a, e, c, h1, d);
    s = c;
  }
  if (s1 > s + 1e-3) m.rect(f, s, h0, s1, h1, d);
}

export const BOX = SIDES.outer | SIDES.bottom;
export const ALL = SIDES.all;
export { at, frameOn, SIDES };

/** Cladding of separate panels with hairline joints over a backing. */
export function panels(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pw: number, ph: number, surfs: HeroSurface[], back: HeroSurface, seed = 0) {
  if (s1 - s0 < 0.05 || h1 - h0 < 0.05) return;
  const nx = Math.max(1, Math.round((s1 - s0) / pw)), ny = Math.max(1, Math.round((h1 - h0) / ph)), w = (s1 - s0) / nx, h = (h1 - h0) / ny, j = 0.015;
  m.use(back); m.rect(f, s0, h0, s1, h1, d - 0.03);
  for (let i = 0; i < nx; i++) for (let k = 0; k < ny; k++) {
    m.use(surfs[Math.floor(hash(seed, i, k) * surfs.length)]);
    m.rect(f, s0 + i * w + (i ? j : 0), h0 + k * h + (k ? j : 0), s0 + (i + 1) * w - (i < nx - 1 ? j : 0), h0 + (k + 1) * h - (k < ny - 1 ? j : 0), d);
  }
}

/** Box with chamfered front edges. `sides` selects the remaining faces as in `box`. */
export function bbox(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.03, sides: number = BOX) {
  b = Math.min(b, (s1 - s0) / 3, (h1 - h0) / 3, (d1 - d0) / 2);
  const Q = (s: number, h: number, d: number) => at(f, s, h, d), e = d1 - b, a0 = s0 + b, a1 = s1 - b, c0 = h0 + b, c1 = h1 - b;
  m.box(f, s0, h0, d0, s1, h1, e, sides & ~1);
  m.rect(f, a0, c0, a1, c1, d1);
  m.quad(Q(s0, h0, e), Q(s1, h0, e), Q(a1, c0, d1), Q(a0, c0, d1));
  m.quad(Q(a0, c1, d1), Q(a1, c1, d1), Q(s1, h1, e), Q(s0, h1, e));
  m.quad(Q(s0, h0, e), Q(a0, c0, d1), Q(a0, c1, d1), Q(s0, h1, e));
  m.quad(Q(a1, c0, d1), Q(s1, h0, e), Q(s1, h1, e), Q(a1, c1, d1));
}

/** Upright prism with chamfered vertical corners. */
export function post(m: HeroMesh, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h0: number, h1: number, b = 0.04, top = false) {
  b = Math.min(b, (s1 - s0) / 3, (d1 - d0) / 3);
  const r: Vec2[] = [[s0 + b, d1], [s1 - b, d1], [s1, d1 - b], [s1, d0 + b], [s1 - b, d0], [s0 + b, d0], [s0, d0 + b], [s0, d1 - b]];
  m.prism(r.map(([s, d]) => xz(f, s, d)), h0, h1, top);
}

/** Frame turned by `a` radians about (s, d) of another. */
export function turn(f: HeroFrame, s: number, d: number, a: number, len = 1): HeroFrame {
  const c = Math.cos(a), k = Math.sin(a), t: Vec2 = [f.t[0] * c - f.t[1] * k, f.t[0] * k + f.t[1] * c];
  return { o: xz(f, s, d), t, n: [-t[1], t[0]], len };
}

/** Cladding of separate cassettes standing `t` proud of a dark backing, so every joint has depth. */
export function cassettes(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pw: number, ph: number, surfs: HeroSurface[], back: HeroSurface, seed = 0, t = 0.06) {
  if (s1 - s0 < 0.05 || h1 - h0 < 0.05) return;
  const nx = Math.max(1, Math.round((s1 - s0) / pw)), ny = Math.max(1, Math.round((h1 - h0) / ph)), w = (s1 - s0) / nx, h = (h1 - h0) / ny, j = 0.02;
  m.use(back); m.rect(f, s0, h0, s1, h1, d - t);
  for (let i = 0; i < nx; i++) for (let k = 0; k < ny; k++) {
    m.use(surfs[Math.floor(hash(seed, i, k) * surfs.length)]);
    const o = (hash(seed + 9, i, k) - 0.5) * 0.012;
    m.box(f, s0 + i * w + (i ? j : 0), h0 + k * h + (k ? j : 0), d - t, s0 + (i + 1) * w - (i < nx - 1 ? j : 0), h0 + (k + 1) * h - (k < ny - 1 ? j : 0), d + o, 61);
  }
}

/** Louvre blades with a folded front lip. */
export function blades(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.3, depth = 0.25) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n, lip = Math.min(0.06, p * 0.2);
  for (let k = 0; k < n; k++) {
    const h = h0 + k * p;
    extrude(m, f, s0, s1, [[d - depth, h + p * 0.8 - 0.03], [d, h - 0.0], [d, h + lip], [d - depth, h + p * 0.85]]);
  }
}
