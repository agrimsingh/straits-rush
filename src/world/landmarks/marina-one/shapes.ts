import type { MeshBuilder, Surf } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';

/** Emit a flat quad whose winding is chosen to face `out`. UV = [u0, v0, u1, v1]; a→b along u, a→d along v. */
export function face(b: MeshBuilder, s: Surf, a: Vec3, bb: Vec3, c: Vec3, d: Vec3, out: Vec3, uv?: readonly [number, number, number, number]) {
  let e1x = c[0] - a[0], e1y = c[1] - a[1], e1z = c[2] - a[2];
  let e2x = d[0] - bb[0], e2y = d[1] - bb[1], e2z = d[2] - bb[2];
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  e1x = bb[0] - a[0]; e1y = bb[1] - a[1]; e1z = bb[2] - a[2];
  e2x = d[0] - a[0]; e2y = d[1] - a[1]; e2z = d[2] - a[2];
  const u0 = uv ? uv[0] : 0, v0 = uv ? uv[1] : 0;
  const u1 = uv ? uv[2] : Math.hypot(e1x, e1y, e1z), v1 = uv ? uv[3] : Math.hypot(e2x, e2y, e2z);
  b.begin(s);
  const i0 = b.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0);
  const i1 = b.vert(bb[0], bb[1], bb[2], nx, ny, nz, u1, v0);
  const i2 = b.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1);
  const i3 = b.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1);
  if (flip) { b.tri(i0, i2, i1); b.tri(i0, i3, i2); } else { b.tri(i0, i1, i2); b.tri(i0, i2, i3); }
}

/** One facade plane of a rectangle in the current frame: maps (along, y, outward) to xyz. */
export interface Side {
  len: number;
  out: Vec3;
  p: (u: number, y: number, o?: number) => Vec3;
}

/** Side running from (x0,z0) to (x1,z1); `out` is the outward xz direction. */
export function side(x0: number, z0: number, x1: number, z1: number, ox: number, oz: number): Side {
  const len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
  return { len, out: [ox, 0, oz], p: (u, y, o = 0) => [x0 + dx * u + ox * o, y, z0 + dz * u + oz * o] };
}

/** The four sides of an axis-aligned rectangle: n (-z), s (+z), w (-x), e (+x). */
export function sides(x0: number, z0: number, x1: number, z1: number) {
  return {
    n: side(x1, z0, x0, z0, 0, -1),
    s: side(x0, z1, x1, z1, 0, 1),
    w: side(x0, z0, x0, z1, -1, 0),
    e: side(x1, z1, x1, z0, 1, 0),
  };
}

/** Flat panel on a side with metric uvs (v = y). */
export function panel(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y0: number, y1: number, o = 0, top1 = y1, uo = 0) {
  face(b, s, f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, top1, o), f.p(u0, y1, o), f.out, [u0 + uo, y0, u1 + uo, y1]);
}

/** Side from a to c whose outward normal lies on the given hand: 1 = right of travel seen from above, -1 = left. */
export function edge(a: Vec2, c: Vec2, hand: 1 | -1): Side {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
  return side(a[0], a[1], c[0], c[1], (-(c[1] - a[1]) / l) * hand, ((c[0] - a[0]) / l) * hand);
}

export const pathLength = (p: readonly Vec2[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

/** Smooth-shaded skin between rows of equal-length polylines. `hand` as in edge(). */
export function skin(b: MeshBuilder, s: Surf, rows: readonly { y: number; p: readonly Vec2[] }[], hand: 1 | -1, width = pathLength(rows[0].p), u0 = 0) {
  b.begin(s);
  const n = rows[0].p.length;
  const ids = rows.map((r, j) => {
    const lo = rows[Math.max(0, j - 1)], hi = rows[Math.min(rows.length - 1, j + 1)];
    return r.p.map((q, i) => {
      const a = r.p[Math.max(0, i - 1)], c = r.p[Math.min(n - 1, i + 1)];
      const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const ox = (-dz / l) * hand, oz = (dx / l) * hand;
      const lean = ((hi.p[i][0] - lo.p[i][0]) * ox + (hi.p[i][1] - lo.p[i][1]) * oz) / Math.max(hi.y - lo.y, 1e-3);
      return b.vert(q[0], r.y, q[1], ox, -lean, oz, u0 + (width * i) / (n - 1), r.y);
    });
  });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const A = ids[j][i], B = ids[j][i + 1], C = ids[j + 1][i + 1], D = ids[j + 1][i];
    if (hand > 0) { b.tri(A, B, C); b.tri(A, C, D); } else { b.tri(A, C, B); b.tri(A, D, C); }
  }
}

/** Band between an inner and an outer polyline: outer face, top, and optionally underside and inner face. */
export function band(b: MeshBuilder, s: Surf, inner: readonly Vec2[], outer: readonly Vec2[], y: number, h: number, hand: 1 | -1, full = true, top: Surf = s) {
  skin(b, s, [{ y, p: outer }, { y: y + h, p: outer }], hand);
  if (full) skin(b, s, [{ y, p: inner }, { y: y + h, p: inner }], hand > 0 ? -1 : 1);
  for (let i = 0; i < inner.length - 1; i++) {
    const q = (yy: number, out: Vec3, m: Surf) => face(b, m, [inner[i][0], yy, inner[i][1]], [inner[i + 1][0], yy, inner[i + 1][1]], [outer[i + 1][0], yy, outer[i + 1][1]], [outer[i][0], yy, outer[i][1]], out);
    q(y + h, [0, 1, 0], top);
    if (full) q(y, [0, -1, 0], s);
  }
}

export const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];
export const along = (f: Side, k = 1): Vec3 => { const a = f.p(0, 0), c = f.p(1, 0); return [(c[0] - a[0]) * k, 0, (c[2] - a[2]) * k]; };
const back = (f: Side): Vec3 => [-f.out[0], 0, -f.out[2]];
export const edges = (p: readonly Vec2[], hand: 1 | -1) => p.slice(1).map((q, i) => edge(p[i], q, hand));
export const fit = (len: number, cw: number) => Math.max(1, Math.round(len / cw)) * cw;
export const levels = (y0: number, y1: number, step: number) => { const n = Math.max(1, Math.round((y1 - y0) / step)); return Array.from({ length: n + 1 }, (_, i) => y0 + ((y1 - y0) * i) / n); };

/** Horizontal rectangle in plan. */
export const flat = (b: MeshBuilder, s: Surf, x0: number, z0: number, x1: number, z1: number, y: number, down = false) =>
  face(b, s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], down ? DOWN : UP, [x0, z0, x1, z1]);

/** Glazed panel whose uvs hold a whole number of cells. */
export function glazed(b: MeshBuilder, s: Surf, f: Side, y0: number, y1: number, o = 0, cw = 1.5, u0 = 0, u1 = f.len, seed = 0) {
  face(b, s, f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, y1, o), f.p(u0, y1, o), f.out, [seed, y0, seed + fit(u1 - u0, cw), y1]);
}
/** Horizontal face on a side. */
export const deck = (b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y: number, o0: number, o1: number, down = false) =>
  face(b, s, f.p(u0, y, o0), f.p(u1, y, o0), f.p(u1, y, o1), f.p(u0, y, o1), down ? DOWN : UP, [u0, o0, u1, o1]);
/** Cheek across a side at u, facing along +u (k=1) or -u. */
export const cheek = (b: MeshBuilder, s: Surf, f: Side, u: number, y0: number, y1: number, o0: number, o1: number, k: 1 | -1) =>
  face(b, s, f.p(u, y0, o0), f.p(u, y0, o1), f.p(u, y1, o1), f.p(u, y1, o0), along(f, k), [o0, y0, o1, y1]);

/** Box standing on a side between depths o0 and o1. `skip` drops faces: t top, b bottom, l left, r right, f front; `rear` adds the back. */
export function slabOn(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, skip = '', rear = false) {
  if (!skip.includes('f')) panel(b, s, f, u0, u1, y0, y1, o1);
  if (!skip.includes('l')) cheek(b, s, f, u0, y0, y1, o0, o1, -1);
  if (!skip.includes('r')) cheek(b, s, f, u1, y0, y1, o0, o1, 1);
  if (!skip.includes('t')) deck(b, s, f, u0, u1, y1, o0, o1);
  if (!skip.includes('b')) deck(b, s, f, u0, u1, y0, o0, o1, true);
  if (rear) face(b, s, f.p(u0, y0, o0), f.p(u1, y0, o0), f.p(u1, y1, o0), f.p(u0, y1, o0), back(f), [u0, y0, u1, y1]);
}
/** Cheap vertical fin: two cheeks meeting in a ridge. */
export function fin(b: MeshBuilder, s: Surf, f: Side, u: number, y0: number, y1: number, o: number, w: number, d: number) {
  const a = along(f), h = w / 2;
  for (const k of [-1, 1]) face(b, s, f.p(u + k * h, y0, o), f.p(u, y0, o + d), f.p(u, y1, o + d), f.p(u + k * h, y1, o), [a[0] * k + f.out[0] * 0.5, 0, a[2] * k + f.out[2] * 0.5], [u, y0, u + d, y1]);
}
/** Horizontal strip with a raised front: front, and sloped top and bottom. */
export function strip(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, y0: number, y1: number, o: number, d: number) {
  const e = Math.min(d, (y1 - y0) * 0.3);
  face(b, s, f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, y0 + e, o + d), f.p(u0, y0 + e, o + d), [f.out[0], -1, f.out[2]], [u0, y0, u1, y0 + e]);
  panel(b, s, f, u0, u1, y0 + e, y1 - e, o + d);
  face(b, s, f.p(u0, y1 - e, o + d), f.p(u1, y1 - e, o + d), f.p(u1, y1, o), f.p(u0, y1, o), [f.out[0], 1, f.out[2]], [u0, y1 - e, u1, y1]);
}
/** Extrude a profile [out, y] along a side from u0 to u1. The profile runs clockwise seen with `out` to the right. */
export function profile(b: MeshBuilder, s: Surf, f: Side, u0: number, u1: number, prof: readonly Vec2[], ends = false) {
  let v = 0;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [o0, y0] = prof[i], [o1, y1] = prof[i + 1], l = Math.hypot(o1 - o0, y1 - y0) || 1;
    const no = -(y1 - y0) / l, ny = (o1 - o0) / l;
    face(b, s, f.p(u0, y0, o0), f.p(u1, y0, o0), f.p(u1, y1, o1), f.p(u0, y1, o1), [f.out[0] * no, ny, f.out[2] * no], [u0, v, u1, v + l]);
    v += l;
  }
  if (ends) for (const [u, k] of [[u0, -1], [u1, 1]] as const) for (let i = 1; i + 1 < prof.length; i++)
    tri(b, s, f.p(u, prof[0][1], prof[0][0]), f.p(u, prof[i][1], prof[i][0]), f.p(u, prof[i + 1][1], prof[i + 1][0]), along(f, k));
}
export function tri(b: MeshBuilder, s: Surf, a: Vec3, c: Vec3, d: Vec3, out: Vec3, both = false) {
  const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-9) return;
  n = n.map((x) => x / l);
  const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
  const emit = (fl: boolean) => {
    const k = fl ? -1 : 1;
    b.begin(s);
    const [i, j, m] = [a, c, d].map((p) => b.vert(p[0], p[1], p[2], n[0] * k, n[1] * k, n[2] * k, p[0] + p[2], p[1]));
    if (fl) b.tri(i, m, j); else b.tri(i, j, m);
  };
  emit(flip);
  if (both) emit(!flip);
}

/** Thin sheet along a polyline between two offsets in height, welded for cheap louvre blades. */
export function sheet(b: MeshBuilder, s: Surf, A: readonly Vec3[], B: readonly Vec3[], hint: (i: number) => Vec3, both = false) {
  const n = A.length;
  const N: Vec3[] = A.map((a, i) => {
    const p = A[Math.max(0, i - 1)], q = A[Math.min(n - 1, i + 1)], c = B[i];
    const t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let x = t[1] * w[2] - t[2] * w[1], y = t[2] * w[0] - t[0] * w[2], z = t[0] * w[1] - t[1] * w[0];
    const l = Math.hypot(x, y, z) || 1, h = hint(i), k = (x * h[0] + y * h[1] + z * h[2] < 0 ? -1 : 1) / l;
    x *= k; y *= k; z *= k;
    return [x, y, z];
  });
  const m = n >> 1, wid = Math.hypot(B[m][0] - A[m][0], B[m][1] - A[m][1], B[m][2] - A[m][2]);
  for (const k of both ? [1, -1] : [1]) {
    b.begin(s);
    let u = 0, pa = 0, pb = 0;
    for (let i = 0; i < n; i++) {
      if (i) u += Math.hypot(A[i][0] - A[i - 1][0], A[i][1] - A[i - 1][1], A[i][2] - A[i - 1][2]);
      const ia = b.vert(A[i][0], A[i][1], A[i][2], N[i][0] * k, N[i][1] * k, N[i][2] * k, u, A[i][1]);
      const ib = b.vert(B[i][0], B[i][1], B[i][2], N[i][0] * k, N[i][1] * k, N[i][2] * k, u, A[i][1] + wid);
      if (i) {
        const put = (i0: number, i1: number, i2: number, a: Vec3, c: Vec3, d: Vec3) => {
          const t = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
          const g = (t[1] * w[2] - t[2] * w[1]) * N[i - 1][0] + (t[2] * w[0] - t[0] * w[2]) * N[i - 1][1] + (t[0] * w[1] - t[1] * w[0]) * N[i - 1][2];
          if (g * k > 0) b.tri(i0, i1, i2); else b.tri(i0, i2, i1);
        };
        put(pa, ia, ib, A[i - 1], A[i], B[i]);
        put(pa, ib, pb, A[i - 1], B[i], B[i - 1]);
      }
      pa = ia; pb = ib;
    }
  }
}
/** Outward normals of a polyline. */
export const normals = (p: readonly Vec2[], hand: 1 | -1): Vec3[] => p.map((_, i) => {
  const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
  return [(-(c[1] - a[1]) / l) * hand, 0, ((c[0] - a[0]) / l) * hand];
});
export const mix2 = (a: Vec2, c: Vec2, t: number): [number, number] => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
