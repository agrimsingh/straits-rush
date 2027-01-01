// Low-allocation helpers on top of the kit builder.
import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';

const TAU = Math.PI * 2;

/** Straight round member between two points, optionally tapered. */
export function rod(b: MeshBuilder, s: Surf, a: Vec3, c: Vec3, r0: number, seg = 6, r1 = r0, caps = false) {
  let dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
  const L = Math.hypot(dx, dy, dz) || 1;
  dx /= L; dy /= L; dz /= L;
  // u = d × ref, v = d × u
  const rx = Math.abs(dy) > 0.9 ? 1 : 0, ry = 1 - rx;
  let ux = -dz * ry, uy = dz * rx, uz = dx * ry - dy * rx;
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
  b.begin(s);
  let p0 = -1, p1 = -1;
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * TAU, ct = Math.cos(t), st = Math.sin(t);
    const nx = ux * ct + vx * st, ny = uy * ct + vy * st, nz = uz * ct + vz * st;
    const i0 = b.vert(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, 0, t * r0);
    const i1 = b.vert(c[0] + nx * r1, c[1] + ny * r1, c[2] + nz * r1, nx, ny, nz, L, t * r0);
    if (i > 0) { b.tri(p0, i0, i1); b.tri(p0, i1, p1); }
    p0 = i0; p1 = i1;
  }
  if (caps) for (const [p, r, k] of [[a, r0, -1], [c, r1, 1]] as const) {
    const f = b.vert(p[0], p[1], p[2], dx * k, dy * k, dz * k, 0, 0);
    let prev = -1;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * TAU, ct = Math.cos(t) * r, st = Math.sin(t) * r;
      const j = b.vert(p[0] + ux * ct + vx * st, p[1] + uy * ct + vy * st, p[2] + uz * ct + vz * st, dx * k, dy * k, dz * k, ct, st);
      if (i > 0) { if (k > 0) b.tri(f, prev, j); else b.tri(f, j, prev); }
      prev = j;
    }
  }
}

/** Revolve a profile of [radius, z] about the Z axis of the current frame. Profile runs from -z to +z. */
export function revolveZ(b: MeshBuilder, s: Surf, prof: readonly Vec2[], seg: number, a0 = 0, a1 = TAU) {
  b.begin(s);
  for (let k = 0; k < prof.length - 1; k++) {
    const [r0, z0] = prof[k], [r1, z1] = prof[k + 1];
    const l = Math.hypot(r1 - r0, z1 - z0) || 1;
    const nr = (z1 - z0) / l, nz = -(r1 - r0) / l;
    let p0 = -1, p1 = -1;
    for (let i = 0; i <= seg; i++) {
      const t = a0 + ((a1 - a0) * i) / seg, ct = Math.cos(t), st = Math.sin(t);
      const nx = ct * nr, ny = st * nr;
      const i0 = b.vert(ct * r0, st * r0, z0, nx, ny, nz, z0, t * r0);
      const i1 = b.vert(ct * r1, st * r1, z1, nx, ny, nz, z1, t * r0);
      if (i > 0) { b.tri(p0, i0, i1); b.tri(p0, i1, p1); }
      p0 = i0; p1 = i1;
    }
  }
}

/** Revolve a closed or open profile [radial offset, z] around the hub. Profile runs counter-clockwise in (r, z). */
export function hoop(b: MeshBuilder, s: Surf, R: number, prof: readonly Vec2[], seg: number, o: { a0?: number; a1?: number; cy?: number; smooth?: boolean } = {}) {
  const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, cy = o.cy ?? 0;
  const M = prof.length;
  let area = 0;
  for (let i = 0; i < M; i++) { const p = prof[i], q = prof[(i + 1) % M]; area += p[0] * q[1] - q[0] * p[1]; }
  const P = area < 0 ? prof.slice().reverse() : prof;
  const en = P.map((p, i) => { const q = P[(i + 1) % M], dr = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dr, dz) || 1; return [dz / l, -dr / l]; });
  b.begin(s);
  for (let e = 0; e < M; e++) {
    const p = P[e], q = P[(e + 1) % M];
    const nA = o.smooth ? [p[0] - mid(P, 0), p[1] - mid(P, 1)] : en[e], nB = o.smooth ? [q[0] - mid(P, 0), q[1] - mid(P, 1)] : en[e];
    let i0 = -1, i1 = -1;
    for (let i = 0; i <= seg; i++) {
      const t = a0 + ((a1 - a0) * i) / seg, c = Math.cos(t), sn = Math.sin(t), u = t * R;
      const j0 = b.vert(c * (R + p[0]), cy + sn * (R + p[0]), p[1], c * nA[0], sn * nA[0], nA[1], u, e);
      const j1 = b.vert(c * (R + q[0]), cy + sn * (R + q[0]), q[1], c * nB[0], sn * nB[0], nB[1], u, e + 1);
      if (i > 0) { b.tri(i0, j0, j1); b.tri(i0, j1, i1); }
      i0 = j0; i1 = j1;
    }
  }
}
const mid = (P: readonly Vec2[], k: 0 | 1) => P.reduce((a, p) => a + p[k], 0) / P.length;

export const circle = (r: number, cz: number, n: number, cr = 0, rot = 0): Vec2[] =>
  Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * TAU; return [cr + Math.cos(a) * r, cz + Math.sin(a) * r]; });

export const rect = (r0: number, r1: number, z0: number, z1: number): Vec2[] => [[r0, z0], [r1, z0], [r1, z1], [r0, z1]];

/** Quad strip between two polylines of equal length; faces along (a→next) × (a→b). */
export function strip(b: MeshBuilder, s: Surf, A: readonly Vec3[], B: readonly Vec3[], closed = true, smooth = true) {
  b.begin(s);
  const n = A.length, segs = closed ? n : n - 1;
  const fn: number[][] = [];
  for (let i = 0; i < segs; i++) {
    const p = A[i], q = A[(i + 1) % n], r = B[i];
    const ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], fx = r[0] - p[0], fy = r[1] - p[1], fz = r[2] - p[2];
    const x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx, l = Math.hypot(x, y, z) || 1;
    fn.push([x / l, y / l, z / l]);
  }
  const vn = (i: number) => {
    const a = fn[closed ? (i + segs - 1) % segs : Math.max(0, i - 1)], c = fn[closed ? i % segs : Math.min(segs - 1, i)];
    return [a[0] + c[0], a[1] + c[1], a[2] + c[2]];
  };
  let acc = 0;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n, p = A[i], q = A[j], r = B[j], t = B[i];
    const n0 = smooth ? vn(i) : fn[i], n1 = smooth ? vn(i + 1) : fn[i];
    const flat = Math.abs(fn[i][1]) > 0.9;
    const nx = acc + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const V = (v: Vec3, N: number[], u: number) => b.vert(v[0], v[1], v[2], N[0], N[1], N[2], flat ? v[0] : u, flat ? -v[2] : v[1]);
    const a = V(p, n0, acc), c = V(q, n1, nx), d = V(r, n1, nx), e = V(t, n0, acc);
    b.tri(a, c, d); b.tri(a, d, e);
    acc = nx;
  }
}

export interface BandPt { a: Vec3; b: Vec3; u: number; va: number; vb: number; across?: boolean }

/** Strip joining a and b at each sample, facing along (a→next a) × (a→b). UVs are explicit. */
export function band(b: MeshBuilder, s: Surf, P: readonly BandPt[], ny: number) {
  b.begin(s);
  let pa = -1, pb = -1;
  for (const { a, b: c, u, va, vb, across } of P) {
    const ia = b.vert(a[0], a[1], a[2], 0, ny, 0, u, va), ib = b.vert(c[0], c[1], c[2], 0, ny, 0, across ? 1 : u, vb);
    if (pa >= 0) { b.tri(pa, ia, ib); b.tri(pa, ib, pb); }
    pa = ia; pb = ib;
  }
}

/** Smooth vertical wall with explicit arc-length u. Faces right of a→c when flipped is false (as strip from y0 to y1). */
export function arcWall(b: MeshBuilder, s: Surf, pts: readonly Vec2[], u: readonly number[], y0: number, y1: number, flip = false, rows = 1) {
  b.begin(s);
  const n = pts.length;
  let prev: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], k = flip ? -1 : 1;
    const nx = -(q[1] - p[1]) * k, nz = (q[0] - p[0]) * k;
    const col = Array.from({ length: rows + 1 }, (_, r) => { const y = y0 + ((y1 - y0) * r) / rows; return b.vert(pts[i][0], y, pts[i][1], nx, 0, nz, u[i], y); });
    if (i) for (let r = 0; r < rows; r++) {
      const A = prev[r], B = col[r], C = col[r + 1], D = prev[r + 1];
      if (flip) { b.tri(A, C, B); b.tri(A, D, C); } else { b.tri(A, B, C); b.tri(A, C, D); }
    }
    prev = col;
  }
}

/** Quad facing along `n` whatever its winding. */
export function face(b: MeshBuilder, s: Surf, p: readonly Vec3[], n: Vec3) {
  const [a, c, d, e] = p;
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
  b.begin(s);
  const flat = Math.abs(n[1]) > 0.7, l = Math.hypot(n[0], n[2]) || 1;
  const id = [a, c, d, e].map((q) => b.vert(q[0], q[1], q[2], n[0], n[1], n[2], flat ? q[0] : (q[0] * n[2] - q[2] * n[0]) / l, flat ? -q[2] : q[1]));
  if (flip) { b.tri(id[0], id[2], id[1]); b.tri(id[0], id[3], id[2]); } else { b.tri(id[0], id[1], id[2]); b.tri(id[0], id[2], id[3]); }
}

/** Vertical quad between two plan points, facing toward `out` (a direction). */
export const pane = (b: MeshBuilder, s: Surf, a: Vec2, c: Vec2, y0: number, y1: number, out: Vec2) => {
  let nx = -(c[1] - a[1]), nz = c[0] - a[0];
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  if (nx * out[0] + nz * out[1] < 0) { nx = -nx; nz = -nz; }
  face(b, s, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], [nx, 0, nz]);
};

/** Cheap axis-aligned box in the current frame. `skip` lists omitted faces: t(op) b(ottom) f(ront +z) k(back) l(-x) r(+x). */
export function cube(b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b') {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  b.begin(s);
  const q = (nx: number, ny: number, nz: number, P: number[][]) => {
    const id = P.map(([x, y, z]) => b.vert(x, y, z, nx, ny, nz, ny ? x : nx ? z : x, ny ? z : y));
    b.tri(id[0], id[1], id[2]); b.tri(id[0], id[2], id[3]);
  };
  if (!skip.includes('f')) q(0, 0, 1, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  if (!skip.includes('k')) q(0, 0, -1, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]);
  if (!skip.includes('r')) q(1, 0, 0, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]);
  if (!skip.includes('l')) q(-1, 0, 0, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
  if (!skip.includes('t')) q(0, 1, 0, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]);
  if (!skip.includes('b')) q(0, -1, 0, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
}

/** Box centred on (x, z) standing at y. */
export const blk = (b: MeshBuilder, s: Surf, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'b') => cube(b, s, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip);

/**
 * Sweep an open profile of [outward offset, y] along a plan polyline whose outside is on the right of travel.
 * The profile runs from bottom to top on the outside.
 */
export function moulding(b: MeshBuilder, s: Surf, pts: readonly Vec2[], prof: readonly Vec2[], closed = false, caps = false) {
  const n = pts.length;
  const N = pts.map((_, i) => {
    const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], c = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l];
  });
  const P = (i: number, o: number, y: number): Vec3 => [pts[i][0] + N[i][0] * o, y, pts[i][1] + N[i][1] * o];
  const segs = closed ? n : n - 1;
  let v = 0;
  b.begin(s);
  for (let e = 0; e < prof.length - 1; e++) {
    const [o0, y0] = prof[e], [o1, y1] = prof[e + 1], l = Math.hypot(o1 - o0, y1 - y0) || 1;
    const no = (y1 - y0) / l, ny = -(o1 - o0) / l;
    let u = 0, pa = -1, pb = -1;
    for (let k = 0; k <= segs; k++) {
      const i = k % n;
      if (k) { const j = (k - 1) % n; u += Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); }
      const A = P(i, o0, y0), B = P(i, o1, y1), nx = N[i][0] * no, nz = N[i][1] * no;
      const ia = b.vert(A[0], A[1], A[2], nx, ny, nz, u, y0 + v), ib = b.vert(B[0], B[1], B[2], nx, ny, nz, u, y0 + v + l);
      if (k) { b.tri(pa, ia, ib); b.tri(pa, ib, pb); }
      pa = ia; pb = ib;
    }
    v += l;
  }
  if (caps && !closed) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
    const dx = pts[i][0] - pts[j][0], dz = pts[i][1] - pts[j][1], l = Math.hypot(dx, dz) || 1;
    const Q = prof.map(([o, y]) => P(i, o, y));
    for (let k = 1; k < Q.length - 1; k++) face(b, s, [Q[0], Q[k], Q[k + 1], Q[k + 1]], [dx / l, 0, dz / l]);
  }
}

/** Rectangular rail along a path between offsets o0 and o1. */
export const rail = (b: MeshBuilder, s: Surf, pts: readonly Vec2[], o0: number, o1: number, y0: number, y1: number, bottom = true, closed = false) =>
  moulding(b, s, pts, [...(bottom ? [[o0, y0] as Vec2] : []), [o1, y0], [o1, y1], [o0, y1]], closed);
