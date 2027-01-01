import { BufferAttribute, BufferGeometry, Vector2, ShapeUtils } from 'three';
import { Batch, type Surf, type V3 } from '../../kit/batch';
import type { Rect } from '../../kit/atlas';
import type { P2 } from './layout';

/** Surface patterns understood by the venue material (16..31). */
export const P = {
  plain: 0, grain: 1, marble: 16, marbleDark: 17, panel: 18, slat: 19, stone: 20, wood: 21, metal: 22,
  window: 23, carpet: 24, stripe: 15, check: 14, leaf: 25, plaster: 26, downlight: 27, leather: 28, plank: 29, goods: 30, fabric: 31, tileGrid: 9, tread: 10, louvre: 12, paving: 13,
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

/** Left-hand normals (in plan, rotating direction (x,z) to (-z,x)) averaged along a path. */
export function normals(p: P2[]): P2[] {
  const closed = p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-6;
  const dir = (a: P2, c: P2): P2 => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
  return p.map((q, i) => {
    const a = i > 0 ? p[i - 1] : closed ? p[p.length - 2] : null, c = i < p.length - 1 ? p[i + 1] : closed ? p[1] : null;
    const d0 = a ? dir(a, q) : dir(q, c!), d1 = c ? dir(q, c) : d0;
    let nx = -(d0[1] + d1[1]), nz = d0[0] + d1[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const k = 1 / Math.max(0.5, -d0[1] * nx + d0[0] * nz);
    return [nx * k, nz * k];
  });
}
export const offset = (p: P2[], o: number): P2[] => { const n = normals(p); return p.map((q, i) => [q[0] + n[i][0] * o, q[1] + n[i][1] * o]); };

/** Sweep a profile [offset, y][] along a plan path. The front faces along normals() for a rising profile. */
export function sweep(b: Batch, p: P2[], prof: P2[], smooth = true, flip = false) {
  const N = normals(p);
  for (let k = 0; k < prof.length - 1; k++) {
    const [o0, y0] = prof[k], [o1, y1] = prof[k + 1];
    const l = Math.hypot(o1 - o0, y1 - y0); if (l < 1e-6) continue;
    let no = (y1 - y0) / l, ny = -(o1 - o0) / l;
    if (flip) { no = -no; ny = -ny; }
    let len = 0; const base = b.count;
    for (let i = 0; i < p.length; i++) {
      if (i) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      const n = N[i], nl = Math.hypot(n[0], n[1]);
      if (!smooth && i < p.length - 1) {
        const q = p[i + 1], m = N[i + 1], seg = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]);
        const P3 = (a: P2, nn: P2, o: number, y: number): V3 => [a[0] + nn[0] * o, y, a[1] + nn[1] * o];
        face(b, P3(p[i], n, o0, y0), P3(q, m, o0, y0), P3(q, m, o1, y1), P3(p[i], n, o1, y1), [-(q[1] - p[i][1]) * no, ny, (q[0] - p[i][0]) * no], [len, o0 + y0, len + seg, o1 + y1]);
        continue;
      }
      if (!smooth) continue;
      b.vert(p[i][0] + n[0] * o0, y0, p[i][1] + n[1] * o0, (n[0] / nl) * no, ny, (n[1] / nl) * no, len, y0 + o0);
      b.vert(p[i][0] + n[0] * o1, y1, p[i][1] + n[1] * o1, (n[0] / nl) * no, ny, (n[1] / nl) * no, len, y1 + o1);
    }
    if (smooth) for (let i = 0; i < p.length - 1; i++) {
      const j = base + i * 2;
      if (!flip) { b.tri(j, j + 2, j + 3); b.tri(j, j + 3, j + 1); } else { b.tri(j, j + 3, j + 2); b.tri(j, j + 1, j + 3); }
    }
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

/** Centred bevelled box. */
export const slabBox = (b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, c = 0.02) => rbox(b, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, c);

/** Sign quad in local XY facing +Z, centred on x, standing on y. */
export const decal = (b: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number) =>
  b.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], r);

/** Batches that one builder writes into. Transforms apply to all of them. */
export class Kit {
  /** Structure. */ readonly a: Batch;
  /** Small props, culled at distance. */ readonly d: Batch;
  /** Translucent glazing. */ readonly g: Batch;
  /** Atlas signage. */ readonly t: Batch;
  /** Distant stand-ins for `d`, when the host swaps levels of detail. */ readonly f: Batch | null;
  readonly all: Batch[];
  constructor(a = new Batch(), d = new Batch(), g = new Batch(), t = new Batch(), f: Batch | null = null) { this.a = a; this.d = d; this.g = g; this.t = t; this.f = f; this.all = f ? [a, d, g, t, f] : [a, d, g, t]; }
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
  const rings: Ring[] = p.map((q, i) => {
    const s = p[Math.max(0, i - 1)], e = p[Math.min(p.length - 1, i + 1)];
    let dx = e[0] - s[0], dy = e[1] - s[1], dz = e[2] - s[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // reference axis
    let ax = dy, ay = -dx, az = 0;
    if (Math.abs(dz) > 0.9) { ax = 1; ay = 0; az = 0; }
    const k = Math.hypot(ax, ay, az) || 1; ax /= k; ay /= k; az /= k;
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

/** Soft rounded box standing on y, with smooth shading. */
export function soft(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, e = 0.03, seg = 12) {
  const a = w / 2, c = d / 2; e = Math.min(e, a * 0.8, c * 0.8, h * 0.45);
  loft(b, stack([[0, a - e * 0.6, c - e * 0.6], [e * 0.5, a, c], [h - e, a, c], [h - e * 0.25, a - e * 0.4, c - e * 0.4], [h, a - e * 1.1, c - e * 1.1]], x, y, z), seg, 0.3, undefined, 2);
}

/** Batch with room reserved up front, so growth doesn't stall a slice. */
export function sized(verts: number) {
  const b = new Batch();
  b.pos.reserve(verts * 3); b.nor.reserve(verts * 3); b.uv.reserve(verts * 2); b.colr.reserve(verts * 3); b.surf.reserve(verts * 4);
  b.idx = new Uint32Array(verts * 5);
  return b;
}

/** Build geometry in slices, with a default light for vertices that carry none. */
export function* bake(b: Batch): Generator<void, BufferGeometry> {
  const g = new BufferGeometry(), n = b.count, N = 1 << 15;
  g.setAttribute('position', new BufferAttribute(b.pos.out(), 3));
  g.setAttribute('normal', new BufferAttribute(b.nor.out(), 3));
  g.setAttribute('uv', new BufferAttribute(b.uv.out(), 2));
  g.setAttribute('color', new BufferAttribute(b.colr.out(), 3));
  yield;
  const s = b.surf.a, s8 = new Uint8Array(n * 4), l8 = new Uint8Array(n * 4), lit = b.lit;
  new Uint32Array(l8.buffer).fill(new Uint32Array(new Uint8Array([102, 255, 60, 51]).buffer)[0]);
  for (let i = 0; i < n * 4; i += 4) {
    s8[i] = s[i] * 255; s8[i + 1] = s[i + 1] * 255; s8[i + 2] = Math.min(255, s[i + 2] * 32); s8[i + 3] = s[i + 3] * 8;
    if (i % (N * 4) === N * 4 - 4) yield;
  }
  const c8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < lit.length; i += 5) {
    const o = lit[i] * 4;
    l8[o] = c8(lit[i + 1] * 255); l8[o + 1] = c8(lit[i + 2] * 255); l8[o + 2] = c8(lit[i + 3] * 100); l8[o + 3] = c8(lit[i + 4] * 255);
    if (i % (N * 5) === N * 5 - 5) yield;
  }
  g.setAttribute('aSurf', new BufferAttribute(s8, 4, true));
  g.setAttribute('aLight', new BufferAttribute(l8, 4, true));
  g.setIndex(new BufferAttribute(b.idx.slice(0, b.ni), 1));
  yield;
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
