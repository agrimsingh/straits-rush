import * as THREE from 'three';
import { ringArea, type MeshBuilder, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import type { Roof } from './layout';

export type Height = number | Roof;
export const hAt = (h: Height, p: Vec2) => (typeof h === 'number' ? h : h(p[0], p[1]));

/** Counter-clockwise copy that keeps edge indices stable enough to classify by direction. */
export const ccw = (r: readonly Vec2[]): Vec2[] => (ringArea(r) < 0 ? r.slice().reverse() : r.slice());

export interface Side {
  /** Bottom edge a→b and top edge a'→b', left to right seen from outside. */
  a: Vec2; b: Vec2; a1: Vec2; b1: Vec2;
  y0a: number; y0b: number; y1a: number; y1b: number;
  /** Outward normal in plan. */
  n: Vec2; len: number; i: number;
}

export interface VolumeOpts {
  /** Plan at the top; defaults to the bottom plan. */
  top?: readonly Vec2[];
  roof?: Surface | false;
  floor?: Surface;
  rows?: number;
  each?: (s: Side, surf: Surface) => void;
}

export const mix2 = (a: Vec2, b: Vec2, k: number): [number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** Emit one wall quad strip with plan-anchored UVs so panes stay vertical on tapering faces. */
export function wallSide(b: MeshBuilder, s: Surface, d: Side, rows = 1, uOff = 0) {
  const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1];
  let ux = dx, uz = dz, l = Math.hypot(ux, uz);
  if (l < 0.01) { ux = d.b1[0] - d.a1[0]; uz = d.b1[1] - d.a1[1]; l = Math.hypot(ux, uz); }
  if (l < 0.01) return;
  ux /= l; uz /= l;
  const A = new THREE.Vector3(d.a[0], d.y0a, d.a[1]), B = new THREE.Vector3(d.b[0], d.y0b, d.b[1]);
  const C = new THREE.Vector3(d.b1[0], d.y1b, d.b1[1]), D = new THREE.Vector3(d.a1[0], d.y1a, d.a1[1]);
  const n = new THREE.Vector3().subVectors(C, A).cross(new THREE.Vector3().subVectors(D, B)).normalize();
  b.begin(s);
  let pa = -1, pb = -1;
  for (let r = 0; r <= rows; r++) {
    const k = r / rows, p = A.clone().lerp(D, k), q = B.clone().lerp(C, k);
    const i = b.vert(p.x, p.y, p.z, n.x, n.y, n.z, p.x * ux + p.z * uz + uOff, p.y);
    const j = b.vert(q.x, q.y, q.z, n.x, n.y, n.z, q.x * ux + q.z * uz + uOff, q.y);
    if (r) { b.tri(pa, pb, j); b.tri(pa, j, i); }
    pa = i; pb = j;
  }
}

/** Horizontal slice of a side between two heights. */
export function slice(d: Side, y0: number, y1: number, k0 = 0, k1 = 1): Side {
  const lo = (k: number) => d.y0a + (d.y0b - d.y0a) * k, hi = (k: number) => d.y1a + (d.y1b - d.y1a) * k;
  const at = (k: number, y: number) => mix2(mix2(d.a, d.b, k), mix2(d.a1, d.b1, k), (y - lo(k)) / Math.max(1e-3, hi(k) - lo(k)));
  const t0 = Math.min(y1, hi(k0)), t1 = Math.min(y1, hi(k1)), s0 = Math.max(y0, lo(k0)), s1 = Math.max(y0, lo(k1));
  return { ...d, a: at(k0, s0), b: at(k1, s1), a1: at(k0, t0), b1: at(k1, t1), y0a: s0, y0b: s1, y1a: t0, y1b: t1, len: d.len * (k1 - k0) };
}

/** Side moved outward by `o` metres. */
export function push(d: Side, o: number): Side {
  const m = (p: Vec2): Vec2 => [p[0] + d.n[0] * o, p[1] + d.n[1] * o];
  return { ...d, a: m(d.a), b: m(d.b), a1: m(d.a1), b1: m(d.b1) };
}

/** Capped polygon that may be sloped and concave. */
export function roofCap(b: MeshBuilder, s: Surface, ring: readonly Vec2[], h: Height, down = false, off = 0) {
  const r = ccw(ring);
  const tris = THREE.ShapeUtils.triangulateShape(r.map((p) => new THREE.Vector2(p[0], p[1])), []);
  let nx = 0, ny = 1, nz = 0;
  if (typeof h !== 'number') {
    const c = r[0], gx = h(c[0] + 1, c[1]) - h(c[0], c[1]), gz = h(c[0], c[1] + 1) - h(c[0], c[1]);
    const l = Math.hypot(gx, 1, gz); nx = -gx / l; ny = 1 / l; nz = -gz / l;
  }
  const sg = down ? -1 : 1;
  b.begin(s);
  const ids = r.map((p) => b.vert(p[0], hAt(h, p) + off, p[1], nx * sg, ny * sg, nz * sg, p[0], p[1]));
  for (const [i, j, k] of tris) {
    const A = r[i], B = r[j], C = r[k];
    const up = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]) > 0;
    if (up !== down) b.tri(ids[i], ids[j], ids[k]); else b.tri(ids[i], ids[k], ids[j]);
  }
}

export function sides(bot: readonly Vec2[], top: readonly Vec2[], y0: Height, y1: Height): Side[] {
  const B = ccw(bot), T = ringArea(bot) < 0 ? top.slice().reverse() : top;
  return B.map((a, i) => {
    const j = (i + 1) % B.length, b = B[j], a1 = T[i], b1 = T[j];
    let dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.01) { dx = b1[0] - a1[0]; dz = b1[1] - a1[1]; len = Math.hypot(dx, dz) || 1; }
    return { a, b, a1, b1, y0a: hAt(y0, a), y0b: hAt(y0, b), y1a: hAt(y1, a1), y1b: hAt(y1, b1), n: [-dz / len, dx / len], len, i };
  });
}

/** Prism with optional taper and sloped roof. `pick` chooses the surface per side. */
export function volume(b: MeshBuilder, plan: readonly Vec2[], y0: Height, y1: Height, pick: Surface | ((d: Side) => Surface | null), o: VolumeOpts = {}) {
  for (const d of sides(plan, o.top ?? plan, y0, y1)) {
    const s = typeof pick === 'function' ? pick(d) : pick;
    if (!s) continue;
    if (o.each) o.each(d, s);
    else wallSide(b, s, d, o.rows ?? 1, d.i * 15);
  }
  if (o.roof) roofCap(b, o.roof, o.top ?? plan, y1);
  if (o.floor) roofCap(b, o.floor, plan, y0, true);
}

/** Thin ledge projecting from a wall at height y. */
export function ledge(b: MeshBuilder, s: Surface, d: Side, y: number, depth: number, th: number) {
  const q = slice(d, y, y + th), o = push(q, depth);
  const P = (p: Vec2, h: number): Vec3 => [p[0], h, p[1]];
  b.quad(s, P(o.a, y), P(o.b, y), P(o.b, y + th), P(o.a, y + th));
  b.quad(s, P(o.a, y + th), P(o.b, y + th), P(q.b, y + th), P(q.a, y + th));
  b.quad(s, P(q.a, y), P(q.b, y), P(o.b, y), P(o.a, y));
}

export function coping(b: MeshBuilder, s: Surface, ring: readonly Vec2[], h: Height, w = 0.5) {
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    b.beam(s, [p[0], hAt(h, p), p[1]], [q[0], hAt(h, q), q[1]], w, w);
  }
}

/** Direction along a side and a point `u` metres from its left end, `o` metres outward. */
export function along(d: Side) {
  const dx = (d.b[0] - d.a[0]) / d.len, dz = (d.b[1] - d.a[1]) / d.len;
  return {
    rot: Math.atan2(-dz, dx),
    at: (u: number, y: number, o = 0): Vec3 => [d.a[0] + dx * u + d.n[0] * o, y, d.a[1] + dz * u + d.n[1] * o],
    top: (u: number) => d.y1a + ((d.y1b - d.y1a) * u) / d.len,
  };
}

/** Upright bar on a vertical side, without its back face and caps. */
export function bar(b: MeshBuilder, s: Surface, d: Side, u: number, y0: number, y1: number, w: number, o0: number, o1: number, back = false) {
  const { at } = along(d), l = u - w / 2, r = u + w / 2;
  b.quad(s, at(l, y0, o1), at(r, y0, o1), at(r, y1, o1), at(l, y1, o1));
  b.quad(s, at(l, y0, o0), at(l, y0, o1), at(l, y1, o1), at(l, y1, o0));
  b.quad(s, at(r, y0, o1), at(r, y0, o0), at(r, y1, o0), at(r, y1, o1));
  if (back) b.quad(s, at(r, y0, o0), at(l, y0, o0), at(l, y1, o0), at(r, y1, o0));
}

/** Horizontal bar between u0 and u1 on a vertical side. */
export function rail(b: MeshBuilder, s: Surface, d: Side, u0: number, u1: number, y: number, th: number, o0: number, o1: number, back = false) {
  const { at } = along(d), y1 = y + th;
  b.quad(s, at(u0, y, o1), at(u1, y, o1), at(u1, y1, o1), at(u0, y1, o1));
  b.quad(s, at(u0, y1, o1), at(u1, y1, o1), at(u1, y1, o0), at(u0, y1, o0));
  b.quad(s, at(u0, y, o0), at(u1, y, o0), at(u1, y, o1), at(u0, y, o1));
  if (back) b.quad(s, at(u1, y, o0), at(u0, y, o0), at(u0, y1, o0), at(u1, y1, o0));
}

/** Part of a vertical side, `u0`..`u1` metres along it, whose top follows the roofline and never drops below y0. */
export function gable(d: Side, y0: number, u0: number, u1: number): Side | null {
  const top = (u: number) => d.y1a + ((d.y1b - d.y1a) * u) / d.len;
  if (Math.max(top(u0), top(u1)) <= y0 + 0.05) return null;
  const cut = ((y0 - d.y1a) / (d.y1b - d.y1a)) * d.len;
  if (top(u0) < y0) u0 = cut;
  if (top(u1) < y0) u1 = cut;
  const a = mix2(d.a, d.b, u0 / d.len), c = mix2(d.a, d.b, u1 / d.len);
  return { ...d, a, b: c, a1: a, b1: c, y0a: y0, y0b: y0, y1a: Math.max(y0, top(u0)), y1b: Math.max(y0, top(u1)), len: u1 - u0 };
}

/** Fast quad with explicit normal and metric UVs. Call b.begin(s) first. */
export function face4(b: MeshBuilder, a: Vec3, c: Vec3, d: Vec3, e: Vec3, n: Vec3, u0 = 0, u1 = 1, v0 = a[1], v1 = d[1]) {
  const i = b.vert(a[0], a[1], a[2], n[0], n[1], n[2], u0, v0), j = b.vert(c[0], c[1], c[2], n[0], n[1], n[2], u1, v0);
  const k = b.vert(d[0], d[1], d[2], n[0], n[1], n[2], u1, v1), l = b.vert(e[0], e[1], e[2], n[0], n[1], n[2], u0, v1);
  b.tri(i, j, k); b.tri(i, k, l);
}

/** Parametric access to a tapering side: k runs 0..1 from left to right at any height. */
export function taper(d: Side) {
  const ux = (d.b[0] - d.a[0]) / d.len, uz = (d.b[1] - d.a[1]) / d.len;
  const lo = (k: number) => d.y0a + (d.y0b - d.y0a) * k, hi = (k: number) => d.y1a + (d.y1b - d.y1a) * k;
  const at = (k: number, y: number, o = 0): [number, number, number] => {
    const t = (y - lo(k)) / Math.max(1e-3, hi(k) - lo(k));
    const x0 = d.a[0] + (d.b[0] - d.a[0]) * k, z0 = d.a[1] + (d.b[1] - d.a[1]) * k;
    const x1 = d.a1[0] + (d.b1[0] - d.a1[0]) * k, z1 = d.a1[1] + (d.b1[1] - d.a1[1]) * k;
    return [x0 + (x1 - x0) * t + d.n[0] * o, y, z0 + (z1 - z0) * t + d.n[1] * o];
  };
  /** Position along the wall direction, as used by wallSide's u. */
  const u = (p: Vec3) => p[0] * ux + p[2] * uz;
  /** Range of k where the wall exists at height y. */
  const span = (y: number): [number, number] | null => {
    const a = d.y1a - y, c = d.y1b - y;
    if (a <= 0 && c <= 0) return null;
    if (a >= 0 && c >= 0) return [0, 1];
    const k = a / (a - c);
    return a > 0 ? [0, k] : [k, 1];
  };
  return { at, u, span, hi, lo, dir: [ux, 0, uz] as Vec3, n: [d.n[0], 0, d.n[1]] as Vec3 };
}

/** Horizontal member on a tapering side between k0 and k1. */
export function fin(b: MeshBuilder, T: ReturnType<typeof taper>, k0: number, k1: number, y: number, th: number, o0: number, o1: number, top = true) {
  const a = T.at(k0, y, o1), c = T.at(k1, y, o1), a1 = T.at(k0, y + th, o1), c1 = T.at(k1, y + th, o1);
  const i0 = T.at(k0, y, o0), i1 = T.at(k1, y, o0), u0 = T.u(a), u1 = T.u(c);
  face4(b, a, c, c1, a1, T.n, u0, u1);
  face4(b, i0, i1, c, a, [0, -1, 0], u0, u1, 0, o1 - o0);
  if (top) face4(b, a1, c1, T.at(k1, y + th, o0), T.at(k0, y + th, o0), [0, 1, 0], u0, u1, 0, o1 - o0);
}

/** Upright member following the side from k0 at y0 to k1 at y1. */
export function post(b: MeshBuilder, T: ReturnType<typeof taper>, k0: number, k1: number, y0: number, y1: number, w: number, o0: number, o1: number) {
  const [dx, , dz] = T.dir, h = w / 2;
  const P = (k: number, y: number, s: number, o: number): Vec3 => { const p = T.at(k, y, o); return [p[0] + dx * s, y, p[2] + dz * s]; };
  const u = T.u(T.at(k0, y0));
  face4(b, P(k0, y0, -h, o1), P(k0, y0, h, o1), P(k1, y1, h, o1), P(k1, y1, -h, o1), T.n, u, u + w);
  face4(b, P(k0, y0, -h, o0), P(k0, y0, -h, o1), P(k1, y1, -h, o1), P(k1, y1, -h, o0), [-dx, 0, -dz], u, u + 0.1);
  face4(b, P(k0, y0, h, o1), P(k0, y0, h, o0), P(k1, y1, h, o0), P(k1, y1, h, o1), [dx, 0, dz], u, u + 0.1);
}

/** Box in the frame of a vertical side: u along, o outward. */
export function slab(b: MeshBuilder, s: Surface, d: Side, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, o: { top?: boolean | Surface; bottom?: boolean; bevel?: number } = {}) {
  const A = along(d), p = A.at((u0 + u1) / 2, 0, (o0 + o1) / 2);
  b.block(s, p[0], y0, p[2], u1 - u0, y1 - y0, o1 - o0, { rotY: A.rot, ...o });
}

/** Wall quad in the frame of a vertical side with UVs in metres along it. */
export function pane(b: MeshBuilder, s: Surface, d: Side, u0: number, u1: number, y0: number, y1: number, o: number, flip = false) {
  const A = along(d), n: Vec3 = flip ? [-d.n[0], 0, -d.n[1]] : [d.n[0], 0, d.n[1]];
  b.begin(s);
  if (flip) face4(b, A.at(u1, y0, o), A.at(u0, y0, o), A.at(u0, y1, o), A.at(u1, y1, o), n, u1, u0);
  else face4(b, A.at(u0, y0, o), A.at(u1, y0, o), A.at(u1, y1, o), A.at(u0, y1, o), n, u0, u1);
}

/** Horizontal quad in the frame of a vertical side. */
export function deck(b: MeshBuilder, s: Surface, d: Side, u0: number, u1: number, y: number, o0: number, o1: number, down = false) {
  const A = along(d);
  b.begin(s);
  if (down) face4(b, A.at(u0, y, o0), A.at(u1, y, o0), A.at(u1, y, o1), A.at(u0, y, o1), [0, -1, 0], u0, u1, o0, o1);
  else face4(b, A.at(u0, y, o1), A.at(u1, y, o1), A.at(u1, y, o0), A.at(u0, y, o0), [0, 1, 0], u0, u1, o1, o0);
}

/** Cross wall at u, facing +u (dir 1) or -u. */
export function cheek(b: MeshBuilder, s: Surface, d: Side, u: number, y0: number, y1: number, o0: number, o1: number, dir: 1 | -1) {
  const A = along(d), dx = (d.b[0] - d.a[0]) / d.len, dz = (d.b[1] - d.a[1]) / d.len;
  const [p, q] = dir > 0 ? [o1, o0] : [o0, o1];
  b.begin(s);
  face4(b, A.at(u, y0, p), A.at(u, y0, q), A.at(u, y1, q), A.at(u, y1, p), [dx * dir, 0, dz * dir], p, q);
}
