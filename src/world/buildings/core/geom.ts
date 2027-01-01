import type { OBB, Vec2, Hex } from './types';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const headingOf = (nx: number, nz: number) => Math.atan2(-nx, -nz);
export const bearingOf = (nx: number, nz: number) => ((Math.atan2(nx, -nz) * 180) / Math.PI + 360) % 360;

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0 || 1; }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)); } // inclusive
  chance(p: number) { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  fork(k: number | string) { return new Rng((this.s ^ (typeof k === 'string' ? hashStr(k) : Math.imul(k + 1, 0x9e3779b1))) >>> 0); }
}

// ---------- colour ----------
export function hexToRgb(h: Hex): [number, number, number] {
  let s = h.startsWith('#') ? h.slice(1) : h;
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const v = parseInt(s, 16);
  return Number.isFinite(v) ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : [128, 128, 128];
}
export function rgbToHex(r: number, g: number, b: number): Hex {
  const c = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}
export function mixHex(a: Hex, b: Hex, t: number): Hex { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)); }
export function shadeHex(a: Hex, k: number): Hex { const A = hexToRgb(a); return rgbToHex(A[0] * k, A[1] * k, A[2] * k); }
export function jitterHex(a: Hex, rng: Rng, amt = 8): Hex {
  const A = hexToRgb(a), l = rng.range(-amt, amt);
  return rgbToHex(A[0] + l + rng.range(-amt, amt) * 0.4, A[1] + l, A[2] + l + rng.range(-amt, amt) * 0.4);
}

// ---------- polygons ----------
/** Signed area; positive when the ring follows the geo convention (CCW seen from above). */
export function signedArea(p: Vec2[]): number {
  let s = 0;
  for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; s += b[0] * a[1] - a[0] * b[1]; }
  return s / 2;
}
export const area = (p: Vec2[]) => Math.abs(signedArea(p));
export function orient(p: Vec2[], hole = false): Vec2[] { return (signedArea(p) < 0) !== hole ? p.slice().reverse() : p; }

export function centroid(p: Vec2[]): Vec2 {
  let x = 0, z = 0, s = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], k = a[0] * b[1] - b[0] * a[1];
    s += k; x += (a[0] + b[0]) * k; z += (a[1] + b[1]) * k;
  }
  if (Math.abs(s) < 1e-9) { x = z = 0; for (const q of p) { x += q[0]; z += q[1]; } return [x / p.length, z / p.length]; }
  return [x / (3 * s), z / (3 * s)];
}

export function bbox(p: Vec2[]): [number, number, number, number] {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const q of p) { if (q[0] < a) a = q[0]; if (q[1] < b) b = q[1]; if (q[0] > c) c = q[0]; if (q[1] > d) d = q[1]; }
  return [a, b, c, d];
}

export function pointInPoly(x: number, z: number, p: Vec2[], holes?: Vec2[][]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i], b = p[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  if (inside && holes) for (const h of holes) if (pointInPoly(x, z, h)) return false;
  return inside;
}

export function distToSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
export function distToRing(x: number, z: number, p: Vec2[]): number {
  let d = Infinity;
  for (let i = 0, n = p.length; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; d = Math.min(d, distToSeg(x, z, a[0], a[1], b[0], b[1])); }
  return d;
}

/** Distance along a ray to the first crossing of the ring, skipping hits closer than eps. */
export function rayRing(x: number, z: number, dx: number, dz: number, p: Vec2[], eps = 0.01): number {
  let best = Infinity;
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const rx = a[0] - x, rz = a[1] - z;
    const t = (rx * ez - rz * ex) / den, u = (rx * dz - rz * dx) / den;
    if (t > eps && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

export function convexHull(pts: Vec2[]): Vec2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Vec2[] = [], up: Vec2[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

export function obb(p: Vec2[]): OBB {
  const h = convexHull(p);
  let best = Infinity, ux = 1, uz = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); if (l < 1e-6) continue;
    dx /= l; dz /= l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of h) { const u = q[0] * dx + q[1] * dz, v = -q[0] * dz + q[1] * dx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const ar = (u1 - u0) * (v1 - v0);
    if (ar < best - 1e-6) { best = ar; ux = dx; uz = dz; }
  }
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const q of h) { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
  const c: Vec2 = [cu * ux - cv * uz, cu * uz + cv * ux];
  return hu >= hv ? { c, u: [ux, uz], v: [-uz, ux], hu, hv } : { c, u: [-uz, ux], v: [-ux, -uz], hu: hv, hv: hu };
}
export function obbPoint(o: OBB, u: number, v: number): Vec2 { return [o.c[0] + o.u[0] * u + o.v[0] * v, o.c[1] + o.u[1] * u + o.v[1] * v]; }
export function obbCorners(o: OBB, grow = 0): Vec2[] {
  const a = o.hu + grow, b = o.hv + grow;
  return orient([obbPoint(o, -a, -b), obbPoint(o, a, -b), obbPoint(o, a, b), obbPoint(o, -a, b)]);
}

/** Merge near-duplicate and collinear vertices. */
export function cleanRing(p: Vec2[], tol = 0.15): Vec2[] {
  let r: Vec2[] = [];
  for (const q of p) { const l = r[r.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > tol) r.push(q); }
  while (r.length > 3 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) <= tol) r.pop();
  for (let pass = 0; pass < 3; pass++) {
    const out: Vec2[] = [];
    const n = r.length;
    for (let i = 0; i < n; i++) {
      const a = out.length ? out[out.length - 1] : r[n - 1], b = r[i], c = r[(i + 1) % n];
      if (n - (i - out.length) > 3 && distToSeg(b[0], b[1], a[0], a[1], c[0], c[1]) < tol) continue;
      out.push(b);
    }
    if (out.length === r.length || out.length < 3) break;
    r = out;
  }
  return r.length >= 3 ? r : p;
}

export function simplify(p: Vec2[], tol: number): Vec2[] {
  if (p.length <= 4) return p;
  let far = 0, fd = -1;
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(p.length); keep[0] = keep[far] = 1;
  const rec = (i: number, j: number) => {
    const a = p[i], b = p[j % p.length]; let md = tol, mi = -1;
    for (let k = i + 1; k < j; k++) { const d = distToSeg(p[k][0], p[k][1], a[0], a[1], b[0], b[1]); if (d > md) { md = d; mi = k; } }
    if (mi >= 0) { keep[mi] = 1; rec(i, mi); rec(mi, j); }
  };
  rec(0, far); rec(far, p.length);
  const r = p.filter((_, i) => keep[i]);
  return r.length >= 3 ? r : p;
}

/** Mitred offset. Positive d shrinks the solid (outer ring moves in, holes grow). May self-intersect on deep insets. */
export function inset(p: Vec2[], d: number): Vec2[] {
  const n = p.length, out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    let e1x = b[0] - a[0], e1z = b[1] - a[1], e2x = c[0] - b[0], e2z = c[1] - b[1];
    const l1 = Math.hypot(e1x, e1z) || 1, l2 = Math.hypot(e2x, e2z) || 1;
    e1x /= l1; e1z /= l1; e2x /= l2; e2z /= l2;
    // inward = -outward = (dz, -dx)
    const n1x = e1z, n1z = -e1x, n2x = e2z, n2z = -e2x;
    const k = 1 / Math.max(0.35, 1 + n1x * n2x + n1z * n2z);
    out.push([b[0] + (n1x + n2x) * k * d, b[1] + (n1z + n2z) * k * d]);
  }
  return out;
}

/** Inset that falls back to scaling about the centroid when the mitre collapses. */
export function safeInset(p: Vec2[], d: number): Vec2[] {
  if (d === 0) return p;
  const r = inset(p, d), a0 = signedArea(p), a1 = signedArea(r);
  let ok = a0 * a1 > 0 && (d < 0 || Math.abs(a1) < Math.abs(a0));
  if (ok && d > 0) for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length;
    if ((p[j][0] - p[i][0]) * (r[j][0] - r[i][0]) + (p[j][1] - p[i][1]) * (r[j][1] - r[i][1]) < 0 && Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]) > 3 * d) { ok = false; break; }
  }
  if (ok) return r;
  const c = centroid(p), rad = Math.sqrt(Math.abs(a0) / Math.PI), k = clamp(1 - d / rad, 0.15, 2);
  return p.map((q) => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
}

/** Offset each edge independently (positive = inward). Useful for setting back only street edges. */
export function offsetEdges(p: Vec2[], d: number[]): Vec2[] {
  const n = p.length;
  const L = p.map((a, i) => {
    const b = p[(i + 1) % n]; let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return [a[0] + dz * d[i], a[1] - dx * d[i], dx, dz];
  });
  return p.map((q, i) => {
    const A = L[(i + n - 1) % n], B = L[i], da = d[(i + n - 1) % n], db = d[i];
    const den = A[2] * B[3] - A[3] * B[2];
    let x: number, z: number;
    const lim = Math.max(Math.abs(da), Math.abs(db)) * 2.5 + 0.01;
    if (Math.abs(den) < 0.2) { const m = Math.max(da, db); x = q[0] + B[3] * m; z = q[1] - B[2] * m; }
    else { const t = ((B[0] - A[0]) * B[3] - (B[1] - A[1]) * B[2]) / den; x = A[0] + A[2] * t; z = A[1] + A[3] * t; }
    const dd = Math.hypot(x - q[0], z - q[1]);
    if (dd > lim) { x = q[0] + ((x - q[0]) / dd) * lim; z = q[1] + ((z - q[1]) / dd) * lim; }
    return [x, z] as Vec2;
  });
}

/** Liang-style half-plane clip keeping the side where dot(p - o, n) >= 0. */
export function clipRing(p: Vec2[], ox: number, oz: number, nx: number, nz: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const da = (a[0] - ox) * nx + (a[1] - oz) * nz, db = (b[0] - ox) * nx + (b[1] - oz) * nz;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

// ---------- triangulation (ear clipping with hole bridging) ----------
interface EN { i: number; x: number; y: number; prev: EN; next: EN }
function mkList(pts: Vec2[], start: number, ccw: boolean): EN[] {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  const nodes = pts.map((q, i) => ({ i: start + i, x: q[0], y: q[1] }) as EN);
  if ((s > 0) !== ccw) nodes.reverse();
  link(nodes);
  return nodes;
}
function link(nodes: EN[]) { for (let i = 0; i < nodes.length; i++) { nodes[i].next = nodes[(i + 1) % nodes.length]; nodes[i].prev = nodes[(i + nodes.length - 1) % nodes.length]; } }
const cross = (a: EN, b: EN, c: EN) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function segsCross(a: EN, b: EN, c: EN, d: EN) {
  const same = (p: EN, q: EN) => p.x === q.x && p.y === q.y;
  if (same(a, c) || same(a, d) || same(b, c) || same(b, d)) return false;
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
function bridge(outer: EN[], hole: EN[], others: EN[][]): EN[] {
  let hi = 0; for (let i = 1; i < hole.length; i++) if (hole[i].x > hole[hi].x) hi = i;
  const h = hole[hi];
  const cand = outer.map((o, i) => ({ i, d: (o.x - h.x) ** 2 + (o.y - h.y) ** 2 })).sort((a, b) => a.d - b.d);
  let oi = cand[0].i;
  for (const c of cand.slice(0, 60)) {
    const o = outer[c.i]; let ok = true;
    for (const ring of [outer, hole, ...others]) { for (let k = 0; k < ring.length && ok; k++) if (segsCross(h, o, ring[k], ring[(k + 1) % ring.length])) ok = false; if (!ok) break; }
    if (ok) { oi = c.i; break; }
  }
  const o = outer[oi];
  const mid: EN[] = [];
  for (let k = 0; k <= hole.length; k++) { const q = hole[(hi + k) % hole.length]; mid.push({ i: q.i, x: q.x, y: q.y } as EN); }
  mid.push({ i: o.i, x: o.x, y: o.y } as EN);
  const res = [...outer.slice(0, oi + 1), ...mid, ...outer.slice(oi + 1)];
  link(res);
  return res;
}

export interface Tri { pts: Vec2[]; idx: number[] } // idx into pts; triangles face up (+Y) in three.js
/** Triangulate a polygon with holes. Returned triangles wind counter-clockwise seen from +Y. */
export function triangulate(poly: Vec2[], holes: Vec2[][] = []): Tri {
  const pts = poly.slice();
  const out: number[] = [];
  if (poly.length < 3) return { pts, idx: out };
  if (poly.length === 3 && !holes.length) return { pts, idx: signedArea(poly) > 0 ? [0, 1, 2] : [0, 2, 1] };
  // Work in a frame where CCW in (x,y) is downward in 3D; flip at emit.
  let list = mkList(poly, 0, true);
  const hl: EN[][] = [];
  for (const h of holes) if (h.length >= 3) { hl.push(mkList(h, pts.length, false)); pts.push(...h); }
  const mx = (l: EN[]) => Math.max(...l.map((q) => q.x));
  hl.sort((a, b) => mx(b) - mx(a));
  for (let k = 0; k < hl.length; k++) list = bridge(list, hl[k], hl.slice(k + 1));
  let n = list.length, e = list[0], fails = 0;
  const emit = (a: EN, b: EN, c: EN) => out.push(a.i, c.i, b.i);
  const remove = (q: EN) => { q.prev.next = q.next; q.next.prev = q.prev; n--; };
  while (n > 3) {
    const a = e.prev, b = e, c = e.next, cr = cross(a, b, c);
    let ear = cr > 1e-10;
    if (Math.abs(cr) <= 1e-10) { remove(b); e = c; fails = 0; continue; }
    if (ear) {
      const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y);
      for (let q = c.next; q !== a; q = q.next) {
        if (q.x < x0 || q.x > x1 || q.y < y0 || q.y > y1) continue;
        if ((q.x === a.x && q.y === a.y) || (q.x === c.x && q.y === c.y)) continue;
        if (cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0) { ear = false; break; }
      }
    }
    if (ear || fails > n) {
      emit(a, b, c); remove(b); e = ear ? b.next : c; fails = 0;
      if (n > 3 && ear) e = a;
      continue;
    }
    e = e.next; fails++;
  }
  if (n === 3) emit(e.prev, e, e.next);
  return { pts, idx: out };
}
