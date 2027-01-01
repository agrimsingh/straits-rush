import * as THREE from 'three';
import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';
import { dist } from './layout';

/** Flat convex polygon facing `n`, with metric UVs. */
export function face(b: MeshBuilder, s: Surf, p: readonly Vec3[], n: Vec3) {
  b.begin(s);
  const flat = Math.abs(n[1]) > 0.7, l = Math.hypot(n[0], n[2]) || 1, tx = n[2] / l, tz = -n[0] / l;
  const i = p.map((q) => b.vert(q[0], q[1], q[2], n[0], n[1], n[2], flat ? q[0] : q[0] * tx + q[2] * tz, flat ? -q[2] : q[1]));
  const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  const c = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
  for (let k = 1; k < i.length - 1; k++) c > 0 ? b.tri(i[0], i[k], i[k + 1]) : b.tri(i[0], i[k + 1], i[k]);
}

/** Upright rectangle in the XY plane at depth z, facing +Z. */
export const front = (b: MeshBuilder, s: Surf, x0: number, y0: number, x1: number, y1: number, z = 0) =>
  face(b, s, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1]);

/** Box in facade space from x0..x1, y0..y1, protruding from z0 to z1. */
export const bx = (b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bottom = false) =>
  b.box(s, [Math.min(x0, x1), y0, Math.min(z0, z1)], [Math.max(x0, x1), y1, Math.max(z0, z1)], { bottom });

/** Run fn in a facade frame: x from 0 at `a` to len at `c`, +Z toward (-dz, dx). */
export function along(b: MeshBuilder, a: Vec2, c: Vec2, fn: (len: number) => void) {
  const l = dist(a, c);
  // local +X = (c-a); three.js rotationY maps +X to (cos, -sin) and +Z to (sin, cos)
  b.at(a[0], 0, a[1], Math.atan2(-(c[1] - a[1]), c[0] - a[0]), () => fn(l));
}

/** Extrude a profile of [z, y] points along X. */
export function run(b: MeshBuilder, s: Surf, x0: number, x1: number, prof: readonly Vec2[], caps = true) {
  b.sweep(s, [[x0, 0, 0], [x1, 0, 0]], prof, { caps });
}

/** Recessed rectangular opening: reveals and back. */
export function recess(b: MeshBuilder, side: Surf, back: Surf, x0: number, y0: number, x1: number, y1: number, d: number, z = 0) {
  const k = z - d;
  front(b, back, x0, y0, x1, y1, k);
  face(b, side, [[x0, y0, z], [x0, y0, k], [x0, y1, k], [x0, y1, z]], [1, 0, 0]);
  face(b, side, [[x1, y0, z], [x1, y0, k], [x1, y1, k], [x1, y1, z]], [-1, 0, 0]);
  face(b, side, [[x0, y1, z], [x1, y1, z], [x1, y1, k], [x0, y1, k]], [0, -1, 0]);
  face(b, side, [[x0, y0, z], [x1, y0, z], [x1, y0, k], [x0, y0, k]], [0, 1, 0]);
}

export type Hole = [number, number, number, number];
/** Wall face with rectangular holes [x0, y0, x1, y1]. */
export function pierced(b: MeshBuilder, s: Surf, x0: number, y0: number, x1: number, y1: number, holes: Hole[], z = 0) {
  const hs = holes.slice().sort((p, q) => p[0] - q[0]);
  let x = x0;
  for (const [a, c, d, e] of hs) {
    if (a > x) front(b, s, x, y0, a, y1, z);
    if (c > y0) front(b, s, a, y0, d, c, z);
    if (e < y1) front(b, s, a, e, d, y1, z);
    x = d;
  }
  if (x < x1) front(b, s, x, y0, x1, y1, z);
}

/** Flat shape with holes in the XY plane facing +Z. */
export function shape(b: MeshBuilder, s: Surf, outer: readonly Vec2[], holes: readonly (readonly Vec2[])[], z = 0) {
  const v = (r: readonly Vec2[]) => r.map(([x, y]) => new THREE.Vector2(x, y));
  const tris = THREE.ShapeUtils.triangulateShape(v(outer), holes.map(v));
  const all = [...outer, ...holes.flat()];
  b.begin(s);
  const ids = all.map(([x, y]) => b.vert(x, y, z, 0, 0, 1, x, y));
  for (const [i, j, k] of tris) {
    const A = all[i], B = all[j], C = all[k];
    (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0 ? b.tri(ids[i], ids[j], ids[k]) : b.tri(ids[i], ids[k], ids[j]);
  }
}
export const circle = (x: number, y: number, r: number, n = 20): Vec2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);

/** Inner reveal of an opening outline, from z back to z-d. */
export function reveal(b: MeshBuilder, s: Surf, r: readonly Vec2[], d: number, z = 0) {
  const cx = r.reduce((a, p) => a + p[0], 0) / r.length, cy = r.reduce((a, p) => a + p[1], 0) / r.length;
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], mx = cx - (p[0] + q[0]) / 2, my = cy - (p[1] + q[1]) / 2, l = Math.hypot(mx, my) || 1;
    face(b, s, [[p[0], p[1], z], [q[0], q[1], z], [q[0], q[1], z - d], [p[0], p[1], z - d]], [mx / l, my / l, 0]);
  });
}

/** Temple column: square shaft, red moulded capital and base. */
export function column(b: MeshBuilder, shaft: Surf, cap: Surf, x: number, y: number, z: number, h: number, w = 0.4, capShare = 0.2) {
  if (!b.near) { b.block(shaft, x, y, z, w, h, w, { top: false }); return; }
  const c = h * capShare;
  b.block(cap, x, y, z, w * 1.35, 0.3, w * 1.35, { bevel: 0.04 });
  const part = (m: Surf, y0: number, hh: number, ww: number, d: number) => cbx(b, m, x - ww / 2, y0, z - d / 2, x + ww / 2, y0 + hh, z + d / 2, 0.04, true);
  part(shaft, y + 0.3, h - c - 0.25, w, w);
  part(cap, y + h - c, c * 0.32, w * 1.15, w * 1.15);
  part(cap, y + h - c * 0.7, c * 0.37, w * 1.4, w * 1.4);
  part(cap, y + h - c * 0.35, c * 0.35, w * 2.1, w * 1.5);
}

/** Like `bx`, with chamfered vertical and top edges up close. */
export function cbx(b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, e = 0.03, bottom = false) {
  const ax = Math.min(x0, x1), cx = Math.max(x0, x1), az = Math.min(z0, z1), cz = Math.max(z0, z1);
  const k = Math.min(e, (cx - ax) / 4, (cz - az) / 4, (y1 - y0) / 3);
  if (!b.near || k <= 0.002) { b.box(s, [ax, y0, az], [cx, y1, cz], { bottom }); return; }
  const ring = (i: number): Vec2[] => {
    const l = ax + i, r = cx - i, f = az + i, g = cz - i, c = k;
    return [[l + c, f], [r - c, f], [r, f + c], [r, g - c], [r - c, g], [l + c, g], [l, g - c], [l, f + c]];
  };
  const up = (r: Vec2[], y: number) => r.map(([x, z]): Vec3 => [x, y, z]);
  const o = ring(0), t = ring(k);
  b.extrude(s, o, y0, y1 - k, { top: false, bottom });
  b.loft(s, [up(o, y1 - k), up(t, y1)], { smooth: 0, smoothAlong: false });
  b.cap(s, t, y1);
}
