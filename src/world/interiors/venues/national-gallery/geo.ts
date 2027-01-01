import { ShapeUtils, Vector2 } from 'three';
import { Batch, type Surf, type V3 } from '../../kit/batch';
import type { Rect } from '../../kit/atlas';
import type { P2 } from './layout';

/** Patterns understood by the venue material. */
export const P = {
  plain: 0, grain: 1, ashlar: 2, rust: 3, slab: 4, plank: 5, parquet: 6, wood: 7, marble: 8, deco: 9, metal: 10, plaster: 11,
  window: 12, books: 13, soffit: 14, leather: 15, fabric: 16, down: 17, day: 18, flute: 19, panel: 20, leaf: 21, tread: 22, glow: 23, coffer: 24, step: 25, vent: 26, balus: 27, tile: 28,
} as const;
const cache = new Map<string, Surf>();
export function S(c: number, r = 0.6, p = 0, m = 0, e = 0): Surf {
  const k = `${c},${r},${p},${m},${e}`;
  let s = cache.get(k);
  if (!s) cache.set(k, (s = { c, r, p, m, e }));
  return s;
}
export type Light = [number, number, number, number];

/**
 * Quad that faces roughly along `n`, whatever the winding.
 */
export function face(b: Batch, a: V3, c1: V3, c: V3, d: V3, n: V3, uv?: [number, number, number, number], su = 1, sv = 1) {
  const ux = c1[0] - a[0], uy = c1[1] - a[1], uz = c1[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const f = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  return f >= 0 ? b.quad(a, c1, c, d, uv, su, sv) : b.quad(c1, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]], su, sv);
}

/** Grid surface. uvs optional; normals from finite differences, oriented along `n`. */
export function grid(b: Batch, nu: number, nv: number, f: (u: number, v: number) => V3, n: V3 | ((u: number, v: number) => V3),
  uv?: (u: number, v: number, p: V3) => P2, lit?: (u: number, v: number, p: V3) => Light) {
  const base = b.count, e = 1e-3, keep = b.light;
  let agree = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, p = f(u, v);
    const a = f(Math.max(0, u - e), v), c = f(Math.min(1, u + e), v), d = f(u, Math.max(0, v - e)), g = f(u, Math.min(1, v + e));
    const ax = c[0] - a[0], ay = c[1] - a[1], az = c[2] - a[2], bx = g[0] - d[0], by = g[1] - d[1], bz = g[2] - d[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const w = typeof n === 'function' ? n(u, v) : n;
    const s = nx * w[0] + ny * w[1] + nz * w[2];
    agree += s;
    if (s < 0) { nx = -nx; ny = -ny; nz = -nz; }
    if (nx * nx + ny * ny + nz * nz < 1e-16) [nx, ny, nz] = w;
    const t = uv ? uv(u, v, p) : [p[0] + p[1], p[2]];
    if (lit) b.light = lit(u, v, p);
    b.vert(p[0], p[1], p[2], nx, ny, nz, t[0], t[1]);
  }
  b.light = keep;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = base + j * (nu + 1) + i, m = k + nu + 1;
    if (agree >= 0) { b.tri(k, k + 1, m + 1); b.tri(k, m + 1, m); } else { b.tri(k, m + 1, k + 1); b.tri(k, m, m + 1); }
  }
}

/** Horizontal polygon with holes. */
export function cap(b: Batch, ring: P2[], y: number, up = true, holes: P2[][] = []) {
  const v = (r: P2[]) => r.map((p) => new Vector2(p[0], p[1]));
  const all = [ring, ...holes].flat();
  const tris = ShapeUtils.triangulateShape(v(ring), holes.map(v));
  const base = b.count;
  for (const p of all) b.vert(p[0], y, p[1], 0, up ? 1 : -1, 0, p[0], p[1]);
  for (const [i, j, k] of tris) {
    const A = all[i], B = all[j], C = all[k];
    const cr = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]); // y of cross
    if ((cr > 0) === up) b.tri(base + i, base + j, base + k); else b.tri(base + i, base + k, base + j);
  }
}

/** Box with chamfered vertical and top edges. */
export function rbox(b: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.03, bottom = false) {
  c = Math.min(c, (x1 - x0) / 3, (y1 - y0) / 2.5, (z1 - z0) / 3);
  if (c < 0.004) return b.box(x0, y0, z0, x1, y1, z1, bottom ? '' : 'y');
  const o: P2[] = [[x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c], [x0 + c, z0]];
  const t: P2[] = o.map(([x, z]) => [x + (x < (x0 + x1) / 2 ? c * 0.7 : -c * 0.7) * (x === x0 || x === x1 ? 1.2 : 0.3), z + (z < (z0 + z1) / 2 ? 1 : -1) * c * (z === z0 || z === z1 ? 0.85 : 0.25)]);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (let i = 0; i < 8; i++) {
    const a = o[i], d = o[(i + 1) % 8], e = t[(i + 1) % 8], f = t[i];
    const n: V3 = [(a[0] + d[0]) / 2 - mx, 0, (a[1] + d[1]) / 2 - mz];
    face(b, [a[0], y0, a[1]], [d[0], y0, d[1]], [d[0], y1 - c, d[1]], [a[0], y1 - c, a[1]], n);
    face(b, [a[0], y1 - c, a[1]], [d[0], y1 - c, d[1]], [e[0], y1, e[1]], [f[0], y1, f[1]], [n[0], Math.hypot(n[0], n[2]), n[2]]);
  }
  const fan = (r: P2[], y: number, s: number) => {
    const k = b.vert(r[0][0], y, r[0][1], 0, s, 0, r[0][0], r[0][1]);
    for (let i = 1; i < 8; i++) b.vert(r[i][0], y, r[i][1], 0, s, 0, r[i][0], r[i][1]);
    for (let i = 1; i < 7; i++) s > 0 ? b.tri(k, k + i + 1, k + i) : b.tri(k, k + i, k + i + 1);
  };
  fan(t, y1, 1);
  if (bottom) fan(o, y0, -1);
  return b;
}

/** Sign quad in local XY facing +Z, centred on x, standing on y. */
export const decal = (b: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number) =>
  b.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], r);

/** Batches that one builder writes into. Transforms apply to all of them. */
export class Kit {
  /** Structure. */ readonly a: Batch;
  /** Small props, culled at distance. */ readonly d: Batch;
  /** Translucent glazing. */ readonly g: Batch;
  /** Atlas signage. */ readonly t: Batch;
  readonly all: Batch[];
  constructor(a = new Batch(), d = new Batch(), g = new Batch(), t = new Batch()) { this.a = a; this.d = d; this.g = g; this.t = t; this.all = [a, d, g, t]; }
  *steps(x: number, y: number, z: number, ry: number, g: Generator<void>) { for (const b of this.all) b.push(x, y, z, ry); yield* g; for (const b of this.all) b.pop(); }
  at(x: number, y: number, z: number, ry: number, f: () => void) { for (const b of this.all) b.push(x, y, z, ry); f(); for (const b of this.all) b.pop(); }
  lit(l: Light | null) { for (const b of this.all) b.light = l; }
}

/**
 * Closed tube through rings. `ring(j)` gives centre and two half axes; `sq` < 1 squares the section.
 * Rings run along the direction of cross(ax, bx) for outward faces. Ends close when a radius is 0.
 */
export interface Ring { c: V3; a: V3; b: V3 }
export function loft(b: Batch, rings: Ring[], seg: number, sq = 1, wob?: (i: number, j: number) => number, caps = 0) {
  const base = b.count, n = rings.length, pts: number[] = [];
  const sp = (v: number) => (sq === 1 ? v : Math.sign(v) * Math.pow(Math.abs(v), sq));
  for (let j = 0; j < n; j++) {
    const { c, a, b: e } = rings[j];
    for (let i = 0; i < seg; i++) {
      const t = ((i + (sq === 1 ? 0 : 0.5)) / seg) * Math.PI * 2, k = wob ? wob(i, j) : 1, u = sp(Math.cos(t)) * k, v = sp(Math.sin(t)) * k;
      pts.push(c[0] + a[0] * u + e[0] * v, c[1] + a[1] * u + e[1] * v, c[2] + a[2] * u + e[2] * v);
    }
  }
  const at = (i: number, j: number) => (Math.max(0, Math.min(n - 1, j)) * seg + ((i + seg) % seg)) * 3;
  // orientation: outward if cross(a, b) points along the path
  const r0 = rings[0], r1 = rings[n - 1], m = rings[n >> 1];
  const cx = m.a[1] * m.b[2] - m.a[2] * m.b[1], cy = m.a[2] * m.b[0] - m.a[0] * m.b[2], cz = m.a[0] * m.b[1] - m.a[1] * m.b[0];
  const o = cx * (r1.c[0] - r0.c[0]) + cy * (r1.c[1] - r0.c[1]) + cz * (r1.c[2] - r0.c[2]) >= 0 ? 1 : -1;
  let len = 0;
  const per = (Math.hypot(...m.a) + Math.hypot(...m.b)) * 3.14;
  for (let j = 0; j < n; j++) {
    if (j) len += Math.hypot(rings[j].c[0] - rings[j - 1].c[0], rings[j].c[1] - rings[j - 1].c[1], rings[j].c[2] - rings[j - 1].c[2]);
    for (let i = 0; i <= seg; i++) {
      const p = at(i, j), l = at(i - 1, j), r = at(i + 1, j), d = at(i, j - 1), u = at(i, j + 1);
      const ax = pts[r] - pts[l], ay = pts[r + 1] - pts[l + 1], az = pts[r + 2] - pts[l + 2], bx = pts[u] - pts[d], by = pts[u + 1] - pts[d + 1], bz = pts[u + 2] - pts[d + 2];
      let nx = (ay * bz - az * by) * o, ny = (az * bx - ax * bz) * o, nz = (ax * by - ay * bx) * o;
      if (nx * nx + ny * ny + nz * nz < 1e-14) { const s = j ? 1 : -1; nx = (r1.c[0] - r0.c[0]) * s; ny = (r1.c[1] - r0.c[1]) * s; nz = (r1.c[2] - r0.c[2]) * s; }
      b.vert(pts[p], pts[p + 1], pts[p + 2], nx, ny, nz, (i / seg) * per, len);
    }
  }
  const tri = (i: number, j: number, k: number) => (o > 0 ? b.tri(i, j, k) : b.tri(i, k, j));
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const k = base + j * (seg + 1) + i, q = k + seg + 1; tri(k, k + 1, q + 1); tri(k, q + 1, q); }
  if (caps & 1) for (let i = 1; i < seg - 1; i++) tri(base, base + i + 1, base + i);
  if (caps & 2) { const e = base + (n - 1) * (seg + 1); for (let i = 1; i < seg - 1; i++) tri(e, e + i, e + i + 1); }
}
/** Vertical stack of elliptical rings [y, rx, rz, dx?, dz?]. */
export const stack = (rows: number[][], x = 0, y = 0, z = 0): Ring[] => rows.map(([h, rx, rz, dx = 0, dz = 0]) => ({ c: [x + dx, y + h, z + dz], a: [rx, 0, 0], b: [0, 0, rz] }));
/** Tube of varying radius through points [x, y, z, r]. */
export function limb(b: Batch, p: number[][], seg: number, flat = 1, caps = 0) {
  let prev: V3 | null = null;
  const rings: Ring[] = p.map((q, i) => {
    const s = p[Math.max(0, i - 1)], e = p[Math.min(p.length - 1, i + 1)];
    let dx = e[0] - s[0], dy = e[1] - s[1], dz = e[2] - s[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // carry the section frame along the path
    let ax: number, ay: number, az: number;
    if (prev) { const d = prev[0] * dx + prev[1] * dy + prev[2] * dz; ax = prev[0] - dx * d; ay = prev[1] - dy * d; az = prev[2] - dz * d; }
    else if (Math.abs(dz) > 0.9) { ax = 1 - dx * dx; ay = -dx * dy; az = -dx * dz; }
    else { ax = dy; ay = -dx; az = 0; }
    const k = Math.hypot(ax, ay, az) || 1; ax /= k; ay /= k; az /= k; prev = [ax, ay, az];
    const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax, r = q[3], f = r * flat;
    return { c: [q[0], q[1], q[2]], a: [ax * r, ay * r, az * r], b: [bx * f, by * f, bz * f] };
  });
  loft(b, rings, seg, 1, undefined, caps);
}
/** Smooth ellipsoid. */
export function blob(b: Batch, x: number, y: number, z: number, rx: number, ry: number, rz: number, seg = 10, rows = 6) {
  const r: number[][] = [];
  for (let j = 0; j <= rows; j++) { const t = (j / rows - 0.5) * Math.PI, c = Math.max(0.02, Math.cos(t)); r.push([Math.sin(t) * ry, rx * c, rz * c]); }
  loft(b, stack(r, x, y, z), seg);
}

/** Straight moulding along local X from x0 to x1; profile [out (+Z), y][] rising. */
export function mould(b: Batch, x0: number, x1: number, prof: P2[], z = 0, ends = true) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], l = Math.hypot(o1 - o0, y1 - y0);
    if (l < 1e-6) continue;
    face(b, [x0, y0, z + o0], [x1, y0, z + o0], [x1, y1, z + o1], [x0, y1, z + o1], [0, -(o1 - o0) / l, (y1 - y0) / l], [x0, y0 + o0, x1, y1 + o1]);
  }
  if (!ends) return;
  const ring: P2[] = [[0, prof[0][1]], ...prof, [0, prof[prof.length - 1][1]]].filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-5) as P2[];
  b.push(x1, 0, z, Math.PI / 2); b.poly(ring.map(([o, y]) => [-o, y])); b.pop();
  b.push(x0, 0, z, -Math.PI / 2); b.poly(ring); b.pop();
}

/** Surface of revolution over an arc. Angle 0 is +X, increasing toward +Z. Rising profile faces outward. */
export function turn(b: Batch, cx: number, cz: number, prof: P2[], a0 = 0, a1 = Math.PI * 2, seg = 48, smooth = false) {
  const nrm = (k: number): P2 => { const dr = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };

  for (let k = 0; k < prof.length - 1; k++) {
    const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0);
    if (l < 1e-6) continue;
    const n = nrm(k); let n0 = n, n1 = n;
    const avg = (m: P2): P2 => (m[0] * n[0] + m[1] * n[1] > 0.6 ? [m[0] + n[0], m[1] + n[1]] : n);
    if (smooth) { if (k > 0) n0 = avg(nrm(k - 1)); if (k < prof.length - 2) n1 = avg(nrm(k + 1)); }
    const base = b.count, rm = Math.max(r0, r1);
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a);
      b.vert(cx + c * r0, y0, cz + s * r0, c * n0[0], n0[1], s * n0[0], a * rm, y0 + (Math.abs(n[1]) > 0.7 ? r0 : 0));
      b.vert(cx + c * r1, y1, cz + s * r1, c * n1[0], n1[1], s * n1[0], a * rm, y1 + (Math.abs(n[1]) > 0.7 ? r1 : 0));
    }

    for (let i = 0; i < seg; i++) { const j = base + i * 2; b.tri(j, j + 1, j + 3); b.tri(j, j + 3, j + 2); }
  }
}
/** Flat annular sector. */
export const annulus = (b: Batch, cx: number, cz: number, r0: number, r1: number, y: number, up = true, a0 = 0, a1 = Math.PI * 2, seg = 48) =>
  turn(b, cx, cz, up ? [[r1, y], [r0, y]] : [[r0, y], [r1, y]], a0, a1, seg);
/** Rotation that turns local +Z toward angle a. */
export const facing = (a: number) => Math.atan2(Math.cos(a), Math.sin(a));

/** Fluted shaft. */
export function fluted(b: Batch, x: number, y: number, z: number, r0: number, r1: number, h: number, n = 16, rows = 2, a0 = 0, a1 = Math.PI * 2) {
  const per = 4, N = n * per, base = b.count, depth = [0, 0.07, 0.1, 0.07];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, r = r0 + (r1 - r0) * t * t * 0.6 + (r1 - r0) * t * 0.4;
    for (let i = 0; i <= N; i++) {
      const a = a0 + ((a1 - a0) * i) / N, q = i % per, rr = r * (1 - depth[q]);
      const tilt = q === 1 ? 0.7 : q === 3 ? -0.7 : 0, na = a + tilt;
      b.vert(x + Math.cos(a) * rr, y + h * t, z + Math.sin(a) * rr, Math.cos(na), 0.02, Math.sin(na), a * r, y + h * t);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) { const k = base + j * (N + 1) + i, m = k + N + 1; b.tri(k, m, m + 1); b.tri(k, m + 1, k + 1); }
}

/** Wall in local XY at z with rectangular holes [x0,y0,x1,y1]. */
export function wall(b: Batch, x0: number, x1: number, y0: number, y1: number, holes: number[][] = [], z = 0) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[2]])].filter((v) => v >= x0 && v <= x1))].sort((a, c) => a - c);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], c = xs[i + 1], m = (a + c) / 2;
    if (c - a < 1e-4) continue;
    let y = y0;
    const put = (p: number, q: number) => { if (q - p > 1e-4) b.quad([a, p, z], [c, p, z], [c, q, z], [a, q, z], [a, p, c, q]); };
    for (const h of holes.filter((h) => h[0] <= m && h[2] >= m).sort((p, q) => p[1] - q[1])) { put(y, Math.min(y1, h[1])); y = Math.max(y, h[3]); }
    put(y, y1);
  }
}
/** Reveals of a rectangular hole going back to -d. */
export function reveal(b: Batch, x0: number, y0: number, x1: number, y1: number, d: number, sill = true, top = true) {
  face(b, [x0, y0, 0], [x0, y0, -d], [x0, y1, -d], [x0, y1, 0], [1, 0, 0]);
  face(b, [x1, y0, 0], [x1, y0, -d], [x1, y1, -d], [x1, y1, 0], [-1, 0, 0]);
  if (top) face(b, [x0, y1, 0], [x1, y1, 0], [x1, y1, -d], [x0, y1, -d], [0, -1, 0]);
  if (sill) face(b, [x0, y0, 0], [x1, y0, 0], [x1, y0, -d], [x0, y0, -d], [0, 1, 0]);
}
export const pane = (b: Batch, x0: number, y0: number, x1: number, y1: number, z: number, uv?: [number, number, number, number]) =>
  b.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv ?? [x0, y0, x1, y1]);

/** Outline of a round-headed opening. */
export function archPts(cx: number, y0: number, w: number, h: number, n = 10): P2[] {
  const r = w / 2, s = y0 + h - r, p: P2[] = [[cx - r, y0], [cx + r, y0]];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; p.push([cx + Math.cos(a) * r, s + Math.sin(a) * r]); }
  return p;
}
/** Fill the spandrels of an arch hole and line its reveal. */
export function archHole(b: Batch, cx: number, y0: number, w: number, h: number, d: number, n = 10, sill = true) {
  const r = w / 2, s = y0 + h - r;
  reveal(b, cx - r, y0, cx + r, s, d, sill, false);
  for (const side of [-1, 1]) {
    const pts: P2[] = [[cx + side * r, y0 + h]];
    for (let i = 0; i <= n / 2; i++) { const a = (i / n) * Math.PI; pts.push([cx + side * Math.cos(a) * r, s + Math.sin(a) * r]); }
    b.poly(pts, 0);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI, c = ((i + 1) / n) * Math.PI, m = (a + c) / 2;
    face(b, [cx + Math.cos(a) * r, s + Math.sin(a) * r, 0], [cx + Math.cos(c) * r, s + Math.sin(c) * r, 0], [cx + Math.cos(c) * r, s + Math.sin(c) * r, -d], [cx + Math.cos(a) * r, s + Math.sin(a) * r, -d], [-Math.cos(m), -Math.sin(m), 0]);
  }
}
/** Band around an arch head. */
export function archivolt(b: Batch, cx: number, s: number, r: number, w: number, d: number, n = 12, z = 0) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI, c = ((i + 1) / n) * Math.PI, m = (a + c) / 2;
    const q = (t: number, rr: number, zz: number): V3 => [cx + Math.cos(t) * rr, s + Math.sin(t) * rr, zz];
    face(b, q(a, r, z + d), q(a, r + w, z + d), q(c, r + w, z + d), q(c, r, z + d), [0, 0, 1]);
    face(b, q(a, r, z), q(c, r, z), q(c, r, z + d), q(a, r, z + d), [-Math.cos(m), -Math.sin(m), 0]);
    face(b, q(a, r + w, z), q(c, r + w, z), q(c, r + w, z + d), q(a, r + w, z + d), [Math.cos(m), Math.sin(m), 0]);
  }
}

/** Smoothly rounded box: a superellipsoid-like cushion. */
export function soft(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, k = 0.35, seg = 12) {
  const e = Math.min(h, w, d) * 0.25;
  loft(b, stack([[0, w / 2 - e, d / 2 - e], [e, w / 2, d / 2], [h - e, w / 2, d / 2], [h, w / 2 - e, d / 2 - e]], x, y, z), seg, k, undefined, 3);
}
/** Catmull-Rom resampling of a limb path. */
export function curve(p: number[][], n: number) {
  const out: number[][] = [], m = p.length - 1;
  for (let i = 0; i <= n; i++) {
    const t = Math.min(m - 1e-6, (i / n) * m), j = Math.floor(t), u = t - j;
    const a = p[Math.max(0, j - 1)], b = p[j], c = p[j + 1], d = p[Math.min(m, j + 2)];
    out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)));
  }
  return out;
}
/** Horizontal rectangle of a Box2. */
export const slab = (b: Batch, r: { x0: number; x1: number; z0: number; z1: number }, y: number, down = false) => b.floor(r.x0, r.z0, r.x1, r.z1, y, 100, down);
/** Solid from a Box2. */
export const solid = (b: Batch, r: { x0: number; x1: number; z0: number; z1: number }, y0: number, y1: number, skip = '') => b.box(r.x0, y0, r.z0, r.x1, y1, r.z1, skip);
