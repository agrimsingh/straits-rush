import { lift, offsetRing, ringCCW, type MeshBuilder, type Ring, type Surf, type Vec2, type Vec3 } from '../_kit/kit';

/** Flat convex polygon facing `n`, with metric UVs. */
export function face(b: MeshBuilder, s: Surf, p: readonly Vec3[], n: Vec3) {
  b.begin(s);
  const flat = Math.abs(n[1]) > 0.7, l = Math.hypot(n[0], n[2]) || 1, tx = n[2] / l, tz = -n[0] / l;
  const i = p.map((q) => b.vert(q[0], q[1], q[2], n[0], n[1], n[2], flat ? q[0] : q[0] * tx + q[2] * tz, flat ? -q[2] : q[1]));
  const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  const c = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
  for (let k = 1; k < i.length - 1; k++) c > 0 ? b.tri(i[0], i[k], i[k + 1]) : b.tri(i[0], i[k + 1], i[k]);
}

export const P3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
export const mix2 = (p: Vec2, q: Vec2, t: number): Vec2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
export const dist2 = (p: Vec2, q: Vec2) => Math.hypot(q[0] - p[0], q[1] - p[1]);

/** Flat strip of half width w between two points. */
export function strip(b: MeshBuilder, s: Surf, p: Vec2, q: Vec2, w: number, y: number) {
  const l = dist2(p, q), nx = (-(q[1] - p[1]) / l) * w, nz = ((q[0] - p[0]) / l) * w;
  face(b, s, [[p[0] - nx, y, p[1] - nz], [q[0] - nx, y, q[1] - nz], [q[0] + nx, y, q[1] + nz], [p[0] + nx, y, p[1] + nz]], [0, 1, 0]);
}

/** Prism with a chamfered top edge up close. */
export function slab(b: MeshBuilder, s: Surf, ring: Ring, y0: number, y1: number, bevel = 0.03, top: Surf | false = s, smooth = 0) {
  if (!b.near) { b.extrude(s, ring, y0, y1, { top, smooth }); return; }
  b.extrude(s, ring, y0, y1 - bevel, { top: false, smooth });
  b.loft(s, [lift(ring, y1 - bevel), lift(offsetRing(ring, -bevel), y1)], { smooth, smoothAlong: false, capEnd: top });
}

/** Skin between two matched rings, facing up and away from `to` (or toward it when `inward`). */
export function band(b: MeshBuilder, s: Surf, from: Ring, y0: number, to: Ring, y1: number, tilt = 0) {
  const A = ringCCW(from), B = ringCCW(to), n = A.length;
  b.begin(s);
  let u = 0;
  const w = dist2(A[0], B[0]) + Math.abs(y1 - y0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, l = dist2(A[i], A[j]) || 1e-6;
    // outward normal of a CCW ring
    const ox = -(A[j][1] - A[i][1]) / l, oz = (A[j][0] - A[i][0]) / l;
    const ny = tilt === 2 ? 0 : 1, k = tilt === 2 ? -1 : tilt;
    const V = (p: Vec2, y: number, uu: number, v: number) => b.vert(p[0], y, p[1], ox * k, ny, oz * k, uu, v);
    const a = V(A[i], y0, u, 0), c = V(A[j], y0, u + l, 0), d = V(B[j], y1, u + l, w), e = V(B[i], y1, u, w);
    b.tri(a, c, d); b.tri(a, d, e);
    u += l;
  }
}

/** Walled bed: chamfered rim around a recessed fill. */
export function bed(b: MeshBuilder, s: Surf, fill: Surf, ring: Ring, y0: number, y1: number, rim: number, smooth = 0) {
  if (!b.near) { b.extrude(s, ring, y0, y1, { top: fill, smooth }); return; }
  const bv = 0.025, top = offsetRing(ring, -bv), inner = offsetRing(ring, -rim);
  b.extrude(s, ring, y0, y1 - bv, { top: false, smooth });
  band(b, s, ring, y1 - bv, top, y1, 1);
  band(b, s, top, y1, inner, y1);
  band(b, s, inner, y1, inner, y1 - 0.08, 2);
  b.cap(fill, inner, y1 - 0.07);
}

/** Points spaced about `step` apart along a polyline, with the unit direction there. */
export function every(line: readonly Vec2[], step: number, inset = 0): { p: Vec2; d: Vec2 }[] {
  const out: { p: Vec2; d: Vec2 }[] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], c = line[i], l = dist2(a, c), m = Math.max(1, Math.round((l - 2 * inset) / step));
    for (let j = 0; j < m; j++) out.push({ p: mix2(a, c, (inset + ((j + 0.5) / m) * (l - 2 * inset)) / l), d: [(c[0] - a[0]) / l, (c[1] - a[1]) / l] });
  }
  return out;
}
