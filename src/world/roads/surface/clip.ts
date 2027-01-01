// Convex polygon clipping. Rings are flat arrays with a fixed vertex stride, wound with
// positive area in (x, z). Extra channels after x, z are interpolated linearly along edges.
import type { Rect } from '../kit/types';

/** x, z, y, u, v, d, w */
export const ST = 7;
export type Ring = number[];

export function area(r: ArrayLike<number>, st = ST): number {
  let a = 0;
  const n = r.length;
  for (let i = 0; i < n; i += st) {
    const j = i + st === n ? 0 : i + st;
    a += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return a / 2;
}

export function reverseRing(r: Ring, st = ST): Ring {
  const o: number[] = new Array(r.length);
  for (let i = 0, j = r.length - st; i < r.length; i += st, j -= st) for (let k = 0; k < st; k++) o[i + k] = r[j + k];
  return o;
}

export function ringBox(r: ArrayLike<number>, st = ST): Rect {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < r.length; i += st) {
    const x = r[i], z = r[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return { minX: x0, minZ: z0, maxX: x1, maxZ: z1 };
}

export const hit = (a: Rect, b: Rect) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

/** Convex ring with positive winding, or null when degenerate. */
export function convex(r: Ring): Ring | null {
  const a = area(r);
  if (Math.abs(a) < 1e-4) return null;
  return a < 0 ? reverseRing(r) : r;
}

export function isConvex(r: Ring): boolean {
  const n = r.length;
  for (let i = 0; i < n; i += ST) {
    const j = (i + ST) % n, k = (j + ST) % n;
    if ((r[j] - r[i]) * (r[k + 1] - r[j + 1]) - (r[j + 1] - r[i + 1]) * (r[k] - r[j]) < -1e-7) return false;
  }
  return true;
}

/** Push the convex pieces of a quad given as 4 vertices in order. */
export function pushQuad(out: Ring[], q: Ring) {
  const c = convex(q);
  if (!c) {
    // bow-tie quads can have near zero area
    const t1 = convex(q.slice(0, 3 * ST)), t2 = convex([...q.slice(0, ST), ...q.slice(2 * ST)]);
    let turned = false;
    for (let i = 0; i < 4; i++) {
      const a = i * ST, b = ((i + 1) % 4) * ST, d = ((i + 2) % 4) * ST;
      const s = (q[b] - q[a]) * (q[d + 1] - q[b + 1]) - (q[b + 1] - q[a + 1]) * (q[d] - q[b]);
      if (Math.abs(s) > 1e-3) turned = true;
    }
    if (turned && t1 && t2) out.push(t1, t2);
    return;
  }
  if (isConvex(c)) { out.push(c); return; }
  // split along the diagonal that yields two valid triangles on the same side
  for (const o of [0, 1]) {
    const v = (i: number) => c.slice(((i + o) % 4) * ST, ((i + o) % 4) * ST + ST);
    const t1 = [...v(0), ...v(1), ...v(2)], t2 = [...v(0), ...v(2), ...v(3)];
    if (area(t1) >= 0 && area(t2) >= 0) {
      for (const t of [t1, t2]) if (area(t) > 1e-4) out.push(t);
      return;
    }
  }
  // self-intersecting: keep the two positive lobes
  const t1 = convex(c.slice(0, 3 * ST));
  if (t1) out.push(t1);
}

export function inside(r: ArrayLike<number>, x: number, z: number, eps = 0): boolean {
  const n = r.length;
  for (let i = 0; i < n; i += ST) {
    const j = i + ST === n ? 0 : i + ST;
    const ex = r[j] - r[i], ez = r[j + 1] - r[i + 1];
    const c = ex * (z - r[i + 1]) - ez * (x - r[i]);
    if (c < 0 && (eps === 0 || c < -eps * Math.sqrt(ex * ex + ez * ez))) return false;
  }
  return true;
}

/** Keep the part of convex ring r where (nx*(x-px)+nz*(z-pz)) >= 0. */
export function keep(r: Ring, px: number, pz: number, nx: number, nz: number): Ring | null {
  const n = r.length;
  // Vertices on the plane (within rounding noise) count as kept and spawn no crossing point,
  // otherwise a shared edge can drop both of its vertices.
  const E = 1e-6;
  let anyIn = false, anyOut = false;
  for (let i = 0; i < n; i += ST) {
    const d = nx * (r[i] - px) + nz * (r[i + 1] - pz);
    if (d > E) anyIn = true; else if (d < -E) anyOut = true;
  }
  if (!anyOut) return r;
  if (!anyIn) return null;
  const o: number[] = [];
  for (let i = 0; i < n; i += ST) {
    const j = i + ST === n ? 0 : i + ST;
    let a = nx * (r[i] - px) + nz * (r[i + 1] - pz), b = nx * (r[j] - px) + nz * (r[j + 1] - pz);
    if (a > -E && a < E) a = 0;
    if (b > -E && b < E) b = 0;
    if (a >= 0) for (let k = 0; k < ST; k++) o.push(r[i + k]);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) {
      const t = a / (a - b);
      for (let k = 0; k < ST; k++) o.push(r[i + k] + (r[j + k] - r[i + k]) * t);
    }
  }
  return o.length >= 3 * ST ? o : null;
}

/** Separating axis test for two convex rings; true when they overlap by more than eps. */
export function overlaps(a: Ring, b: Ring, eps = 0.002): boolean {
  return !separated(a, b, eps) && !separated(b, a, eps);
}
function separated(a: Ring, b: Ring, eps: number): boolean {
  const n = a.length;
  for (let i = 0; i < n; i += ST) {
    const j = i + ST === n ? 0 : i + ST;
    const px = a[i], pz = a[i + 1];
    let nx = pz - a[j + 1], nz = a[j] - px;
    const l = Math.sqrt(nx * nx + nz * nz);
    if (l < 1e-9) continue;
    nx /= l; nz /= l;
    let far = -Infinity;
    for (let k = 0; k < b.length; k += ST) {
      const d = nx * (b[k] - px) + nz * (b[k + 1] - pz);
      if (d > far) { far = d; if (far > eps) break; }
    }
    if (far <= eps) return true;
  }
  return false;
}

/** Intersection of convex ring r with convex clip c (attributes from r). */
export function intersect(r: Ring, c: Ring): Ring | null {
  let cur: Ring | null = r;
  const n = c.length;
  for (let i = 0; i < n && cur; i += ST) {
    const j = i + ST === n ? 0 : i + ST;
    let nx = c[i + 1] - c[j + 1], nz = c[j] - c[i];
    const l = Math.sqrt(nx * nx + nz * nz);
    if (l < 1e-9) continue;
    cur = keep(cur, c[i], c[i + 1], nx / l, nz / l);
  }
  return cur;
}

/**
 * Remove convex clip c from convex ring r, appending the remainder to out.
 * When `into` is given, the removed part is appended there.
 */
export function subtract(r: Ring, c: Ring, out: Ring[], into?: Ring[]) {
  if (!overlaps(r, c)) { out.push(r); return; }
  let cur: Ring | null = r;
  const n = c.length;
  // Cut longest edges first to reduce slivers.
  let order = edgeOrder(c);
  if (!into) {
    // Use the single cut that removes least beyond the clip polygon when one suffices.
    let bestI = -1, spare = Infinity;
    const total = area(r);
    let exact = -1;
    for (let q = 0; q < order.length && q < 6; q++) {
      const i = order[q], j = i + ST === n ? 0 : i + ST;
      let nx = c[i + 1] - c[j + 1], nz = c[j] - c[i];
      const l = Math.sqrt(nx * nx + nz * nz);
      nx /= l; nz /= l;
      const o = keep(r, c[i], c[i + 1], -nx, -nz);
      if (!o || o === r) continue;
      if (exact < 0) { const q = intersect(r, c); exact = q ? area(q) : 0; if (exact < 1e-7) break; }
      const s = total - exact - area(o);
      if (s < spare) { spare = s; bestI = i; }
      if (s < 1e-5) break;
    }
    if (bestI >= 0) {
      if (spare < 1e-4) order = [bestI];
      else order = [bestI, ...order.filter((i) => i !== bestI)];
    }
  }
  for (const i of order) {
    if (!cur) break;
    const j = (i + ST) % n;
    let nx = c[i + 1] - c[j + 1], nz = c[j] - c[i];
    const l = Math.sqrt(nx * nx + nz * nz);
    if (l < 1e-9) continue;
    nx /= l; nz /= l;
    const o = keep(cur, c[i], c[i + 1], -nx, -nz);
    if (!o) continue;
    const inn: Ring | null = o === cur ? null : keep(cur, c[i], c[i + 1], nx, nz);
    if (area(o) > 2e-5) out.push(o);
    cur = inn;
  }
  if (into && cur && area(cur) > 2e-5) into.push(cur);
}

const orders = new WeakMap<Ring, number[]>();
function edgeOrder(c: Ring): number[] {
  let idx = orders.get(c);
  if (idx) return idx;
  const n = c.length;
  idx = [];
  const len = (i: number) => { const j = (i + ST) % n; return (c[j] - c[i]) ** 2 + (c[j + 1] - c[i + 1]) ** 2; };
  // ignore hairline edges, whose direction is unreliable
  for (let i = 0; i < n; i += ST) if (len(i) > 1e-4) idx.push(i);
  idx.sort((a, b) => len(b) - len(a));
  orders.set(c, idx);
  return idx;
}

/** Parameter interval [t0, t1] of segment a->b inside convex ring c grown by eps. */
export function segInside(ax: number, az: number, bx: number, bz: number, c: Ring, eps: number, res: number[]): boolean {
  let t0 = 0, t1 = 1;
  const n = c.length, dx = bx - ax, dz = bz - az;
  for (let i = 0; i < n; i += ST) {
    const j = i + ST === n ? 0 : i + ST;
    let nx = c[i + 1] - c[j + 1], nz = c[j] - c[i];
    const l = Math.sqrt(nx * nx + nz * nz);
    if (l < 1e-9) continue;
    nx /= l; nz /= l;
    const f = nx * (ax - c[i]) + nz * (az - c[i + 1]) + eps, g = nx * dx + nz * dz;
    if (Math.abs(g) < 1e-12) { if (f < 0) return false; continue; }
    const t = -f / g;
    if (g > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 >= t1) return false;
  }
  res[0] = t0; res[1] = t1;
  return true;
}

/** Remove [a, b] from a sorted list of kept intervals stored flat. */
export function cutInterval(list: number[], a: number, b: number): number[] {
  const o: number[] = [];
  for (let i = 0; i < list.length; i += 2) {
    const s = list[i], e = list[i + 1];
    if (b <= s || a >= e) { o.push(s, e); continue; }
    if (a > s) o.push(s, a);
    if (b < e) o.push(b, e);
  }
  return o;
}

/** Evaluate channel k of a convex ring at an interior point (fan barycentric, same split as meshing). */
export function sampleRing(r: Ring, x: number, z: number, k: number): number {
  const n = r.length;
  for (let i = ST; i + ST < n; i += ST) {
    const j = i + ST;
    const ax = r[i] - r[0], az = r[i + 1] - r[1], bx = r[j] - r[0], bz = r[j + 1] - r[1], px = x - r[0], pz = z - r[1];
    const den = ax * bz - az * bx;
    if (den < 1e-12) continue;
    const u = (px * bz - pz * bx) / den, v = (ax * pz - az * px) / den;
    if ((u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) || j + ST === n) {
      return r[k] + (r[i + k] - r[k]) * u + (r[j + k] - r[k]) * v;
    }
  }
  return r[k];
}

// ---------- general polygons (stride 2)

export function area2(r: ArrayLike<number>) { return area(r, 2); }

/**
 * Decompose a polygon with holes into convex parts (stride 2, positive winding).
 * Vertical slabs between vertex x positions, then greedy merging of neighbours.
 */
export function decompose(outer: ArrayLike<number>, holes: ArrayLike<number>[] = []): number[][] {
  const quick = holes.length ? null : convex2(outer);
  if (quick) return [quick];
  const tri = holes.length ? null : earcut(outer);
  if (tri) return mergeConvex(tri.pts, tri.idx);
  return slabs([outer, ...holes]);
}

function convex2(r: ArrayLike<number>): number[] | null {
  const a = area2(r);
  if (Math.abs(a) < 1e-4 || r.length < 6) return null;
  const c = a < 0 ? reverseRing(Array.from(r), 2) : Array.from(r);
  const n = c.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, k = (j + 2) % n;
    if ((c[j] - c[i]) * (c[k + 1] - c[j + 1]) - (c[j + 1] - c[i + 1]) * (c[k] - c[j]) < -1e-6) return null;
  }
  return c;
}

/** Ear clipping of a simple ring. Returns null when the ring looks self-intersecting. */
export function earcut(ring: ArrayLike<number>): { pts: number[]; idx: number[] } | null {
  const src = area2(ring) < 0 ? reverseRing(Array.from(ring), 2) : Array.from(ring);
  const pts: number[] = [];
  for (let i = 0; i < src.length; i += 2) {
    const m = pts.length;
    if (m && Math.abs(pts[m - 2] - src[i]) + Math.abs(pts[m - 1] - src[i + 1]) < 1e-5) continue;
    pts.push(src[i], src[i + 1]);
  }
  let n = pts.length / 2;
  if (n > 1 && Math.abs(pts[0] - pts[2 * n - 2]) + Math.abs(pts[1] - pts[2 * n - 1]) < 1e-5) { pts.length -= 2; n--; }
  if (n < 3 || n > 600) return null;
  const V = Array.from({ length: n }, (_, i) => i), idx: number[] = [];
  const cr = (a: number, b: number, c: number) => (pts[b * 2] - pts[a * 2]) * (pts[c * 2 + 1] - pts[a * 2 + 1]) - (pts[b * 2 + 1] - pts[a * 2 + 1]) * (pts[c * 2] - pts[a * 2]);
  let i = 0, stall = 0;
  while (V.length > 3) {
    const m = V.length;
    i %= m;
    const a = V[(i + m - 1) % m], b = V[i], c = V[(i + 1) % m];
    const s = cr(a, b, c);
    if (Math.abs(s) < 1e-8) { V.splice(i, 1); stall = 0; continue; }
    let ear = s > 0;
    if (ear) for (let k = 0; k < m; k++) {
      const p = V[k];
      if (p === a || p === b || p === c) continue;
      if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) { ear = false; break; }
    }
    if (ear) { idx.push(a, b, c); V.splice(i, 1); stall = 0; continue; }
    i++;
    if (++stall > m) return null;
  }
  if (cr(V[0], V[1], V[2]) > 1e-8) idx.push(V[0], V[1], V[2]);
  return { pts, idx };
}

function mergeConvex(pts: number[], idx: number[]): number[][] {
  const polys = new Map<number, number[]>(), owner = new Map<number, number>();
  const N = pts.length / 2, key = (a: number, b: number) => a * N + b;
  const reg = (id: number, p: number[]) => { polys.set(id, p); p.forEach((a, k) => owner.set(key(a, p[(k + 1) % p.length]), id)); };
  for (let t = 0; t < idx.length; t += 3) reg(t, [idx[t], idx[t + 1], idx[t + 2]]);
  const turn = (a: number, b: number, c: number) => (pts[b * 2] - pts[a * 2]) * (pts[c * 2 + 1] - pts[b * 2 + 1]) - (pts[b * 2 + 1] - pts[a * 2 + 1]) * (pts[c * 2] - pts[b * 2]);
  // merge across the longest diagonals first
  const diag: number[] = [];
  for (let k of owner.keys()) if (owner.has(key(k % N, Math.floor(k / N))) && Math.floor(k / N) < k % N) diag.push(k);
  const len = (k: number) => { const a = Math.floor(k / N), b = k % N; return (pts[a * 2] - pts[b * 2]) ** 2 + (pts[a * 2 + 1] - pts[b * 2 + 1]) ** 2; };
  diag.sort((p, q) => len(q) - len(p));
  for (const k of diag) {
    const a = Math.floor(k / N), b = k % N, i = owner.get(k), j = owner.get(key(b, a));
    if (i === undefined || j === undefined || i === j) continue;
    const P = polys.get(i)!, Q = polys.get(j)!;
    // P: ...pa a b pb...   Q: ...qb b a qa...
    const ia = P.indexOf(a), jb = Q.indexOf(b);
    if (P[(ia + 1) % P.length] !== b || Q[(jb + 1) % Q.length] !== a) continue;
    const pa = P[(ia + P.length - 1) % P.length], pb = P[(ia + 2) % P.length];
    const qb = Q[(jb + Q.length - 1) % Q.length], qa = Q[(jb + 2) % Q.length];
    if (turn(pa, a, qa) < 0 || turn(qb, b, pb) < 0) continue;
    const M: number[] = [];
    for (let s = 0; s < P.length; s++) M.push(P[(ia + 1 + s) % P.length]);
    for (let s = 2; s < Q.length; s++) M.push(Q[(jb + s) % Q.length]);
    polys.delete(j); owner.delete(k); owner.delete(key(b, a));
    reg(i, M);
  }
  return [...polys.values()].map((p) => p.filter((v, k) => {
    const a = p[(k + p.length - 1) % p.length], b = p[(k + 1) % p.length];
    return (pts[v * 2] - pts[a * 2]) ** 2 + (pts[v * 2 + 1] - pts[a * 2 + 1]) ** 2 > 1e-8 && turn(a, v, b) > 1e-7;
  }).flatMap((v) => [pts[v * 2], pts[v * 2 + 1]])).filter((r) => r.length >= 6);
}

function slabs(rings: ArrayLike<number>[]): number[][] {
  const E: number[] = [], xs: number[] = [];
  for (const r of rings) for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    xs.push(r[i]);
    if (r[i] === r[j]) continue;
    if (r[i] < r[j]) E.push(r[i], r[i + 1], r[j], r[j + 1]); else E.push(r[j], r[j + 1], r[i], r[i + 1]);
  }
  xs.sort((a, b) => a - b);
  const out: number[][] = [];
  const zAt = (e: number, x: number) => E[e + 1] + ((E[e + 3] - E[e + 1]) * (x - E[e])) / (E[e + 2] - E[e]);
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], xm = (x0 + x1) / 2;
    if (x1 - x0 < 1e-4) continue;
    const act: number[] = [];
    for (let e = 0; e < E.length; e += 4) if (E[e] <= xm && E[e + 2] >= xm) act.push(e);
    act.sort((a, b) => zAt(a, xm) - zAt(b, xm));
    for (let k = 0; k + 1 < act.length; k += 2) {
      const p = act[k], q = act[k + 1];
      out.push([x0, zAt(p, x0), x1, zAt(p, x1), x1, zAt(q, x1), x0, zAt(q, x0)]);
    }
  }
  return out;
}

/** Widen a stride-2 ring to stride ST. */
export function widen(r: ArrayLike<number>, f?: (x: number, z: number, o: number[]) => void): Ring {
  const o: number[] = [];
  for (let i = 0; i < r.length; i += 2) {
    if (f) f(r[i], r[i + 1], o); else o.push(r[i], r[i + 1], 0, r[i], -r[i + 1], 0, 0);
  }
  return o;
}

export function hull(p: number[]): number[] {
  const ids = Array.from({ length: p.length / 2 }, (_, i) => i).sort((a, b) => p[a * 2] - p[b * 2] || p[a * 2 + 1] - p[b * 2 + 1]);
  const cr = (a: number, b: number, c: number) => (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]);
  const half = (l: number[]) => { const h: number[] = []; for (const i of l) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], i) <= 0) h.pop(); h.push(i); } h.pop(); return h; };
  return [...half(ids), ...half(ids.reverse())].flatMap((i) => [p[i * 2], p[i * 2 + 1]]);
}

/** Uniform bucket grid over a bounded or unbounded area. */
export class Buckets<T> {
  readonly cells = new Map<number, T[]>();
  constructor(readonly size: number) {}
  key(i: number, j: number) { return (i + 8192) * 16384 + (j + 8192); }
  add(b: Rect, v: T, pad = 0) {
    const s = this.size;
    for (let i = Math.floor((b.minX - pad) / s), i1 = Math.floor((b.maxX + pad) / s); i <= i1; i++)
      for (let j = Math.floor((b.minZ - pad) / s), j1 = Math.floor((b.maxZ + pad) / s); j <= j1; j++) {
        const k = this.key(i, j), c = this.cells.get(k);
        if (c) c.push(v); else this.cells.set(k, [v]);
      }
  }
  at(x: number, z: number): T[] | undefined { return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))); }
}
