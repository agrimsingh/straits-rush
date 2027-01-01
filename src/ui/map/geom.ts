/** Small 2D geometry helpers in world x/z. Polylines are flat arrays [x0, z0, x1, z1, ...]. */
export type Line = Float32Array | number[];
export type Pt = readonly [number, number];
export interface Box { x0: number; z0: number; x1: number; z1: number }

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** Heading convention: 0 faces north (-z), positive turns left. */
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function flatten(pts: readonly Pt[]): Float32Array {
  const o = new Float32Array(pts.length * 2);
  for (let i = 0; i < pts.length; i++) { o[i * 2] = pts[i][0]; o[i * 2 + 1] = pts[i][1]; }
  return o;
}

export function bbox(l: Line, b: Box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }): Box {
  for (let i = 0; i < l.length; i += 2) {
    const x = l[i], z = l[i + 1];
    if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x;
    if (z < b.z0) b.z0 = z; if (z > b.z1) b.z1 = z;
  }
  return b;
}
export const inBox = (b: Box, x: number, z: number, m = 0) => x >= b.x0 - m && x <= b.x1 + m && z >= b.z0 - m && z <= b.z1 + m;
export const overlaps = (a: Box, b: Box) => a.x0 <= b.x1 && a.x1 >= b.x0 && a.z0 <= b.z1 && a.z1 >= b.z0;

/** Cumulative length at each vertex. */
export function cumulative(l: Line): Float32Array {
  const c = new Float32Array(l.length / 2);
  for (let i = 1; i < c.length; i++) c[i] = c[i - 1] + Math.hypot(l[i * 2] - l[i * 2 - 2], l[i * 2 + 1] - l[i * 2 - 1]);
  return c;
}
export interface Along { x: number; z: number; dx: number; dz: number; i: number }
/** Point and unit direction at distance `s` along a polyline. */
export function along(l: Line, c: Line, s: number, out: Along = { x: 0, z: 0, dx: 0, dz: -1, i: 0 }): Along {
  const n = c.length;
  if (n < 2) { out.x = l[0] ?? 0; out.z = l[1] ?? 0; return out; }
  s = clamp(s, 0, c[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
  const seg = c[hi] - c[lo] || 1, t = (s - c[lo]) / seg;
  const ax = l[lo * 2], az = l[lo * 2 + 1], dx = l[hi * 2] - ax, dz = l[hi * 2 + 1] - az;
  out.x = ax + dx * t; out.z = az + dz * t; out.dx = dx / seg; out.dz = dz / seg; out.i = lo;
  return out;
}

export interface Proj { x: number; z: number; d: number; s: number; i: number }
export function project(l: Line, c: Line, x: number, z: number, out: Proj = { x: 0, z: 0, d: Infinity, s: 0, i: 0 }): Proj {
  out.d = Infinity;
  let best = Infinity;
  for (let i = 0; i + 3 < l.length; i += 2) {
    const ax = l[i], az = l[i + 1], dx = l[i + 2] - ax, dz = l[i + 3] - az, L2 = dx * dx + dz * dz;
    const t = L2 ? clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1) : 0;
    const px = ax + dx * t, pz = az + dz * t, d2 = (px - x) ** 2 + (pz - z) ** 2;
    if (d2 < best) { best = d2; out.x = px; out.z = pz; out.i = i / 2; out.s = c[i / 2] + (c[i / 2 + 1] - c[i / 2]) * t; }
  }
  out.d = Math.sqrt(best);
  return out;
}

export function inRing(x: number, z: number, l: Line) {
  let inside = false;
  for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
    const xi = l[i], zi = l[i + 1], xj = l[j], zj = l[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** Join segments of the same group whose ends meet, preferring straight continuation. */
export function chain(parts: Line[], tol = 1.5): Float32Array[] {
  const key = (x: number, z: number) => `${Math.round(x / tol)},${Math.round(z / tol)}`;
  const ends = new Map<string, number[]>();
  const add = (k: string, e: number) => { const a = ends.get(k); if (a) a.push(e); else ends.set(k, [e]); };
  parts.forEach((p, i) => { if (p.length >= 4) { add(key(p[0], p[1]), i * 2); add(key(p[p.length - 2], p[p.length - 1]), i * 2 + 1); } });
  const used = new Uint8Array(parts.length);
  const get = (e: number) => {
    const p = parts[e >> 1], a = Array.from(p);
    if (e & 1) for (let i = 0, j = a.length - 2; i < j; i += 2, j -= 2) { [a[i], a[j]] = [a[j], a[i]]; [a[i + 1], a[j + 1]] = [a[j + 1], a[i + 1]]; }
    return a;
  };
  const extend = (a: number[]) => {
    for (;;) {
      const n = a.length, x = a[n - 2], z = a[n - 1];
      let dx = x - a[n - 4], dz = z - a[n - 3]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      let best: number[] | null = null, be = -1, bs = 0.55;
      for (const e of ends.get(key(x, z)) ?? []) {
        if (used[e >> 1]) continue;
        const b = get(e); let ex = b[2] - b[0], ez = b[3] - b[1]; const M = Math.hypot(ex, ez) || 1; ex /= M; ez /= M;
        const s = dx * ex + dz * ez;
        if (s > bs) { bs = s; best = b; be = e; }
      }
      if (!best) return;
      used[be >> 1] = 1;
      for (let i = 2; i < best.length; i++) a.push(best[i]);
    }
  };
  const out: Float32Array[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (used[i] || parts[i].length < 4) continue;
    used[i] = 1;
    const a = Array.from(parts[i]); extend(a);
    for (let u = 0, v = a.length - 2; u < v; u += 2, v -= 2) { [a[u], a[v]] = [a[v], a[u]]; [a[u + 1], a[v + 1]] = [a[v + 1], a[u + 1]]; }
    extend(a);
    out.push(Float32Array.from(a));
  }
  return out;
}

/** Uniform grid over items with boxes. */
export class Grid<T extends { b: Box }> {
  private cells = new Map<number, T[]>();
  constructor(readonly size = 128) {}
  private k(i: number, j: number) { return (i + 2048) * 4096 + (j + 2048); }
  add(t: T) {
    const s = this.size;
    for (let i = Math.floor(t.b.x0 / s); i <= Math.floor(t.b.x1 / s); i++)
      for (let j = Math.floor(t.b.z0 / s); j <= Math.floor(t.b.z1 / s); j++) {
        const k = this.k(i, j), c = this.cells.get(k);
        if (c) c.push(t); else this.cells.set(k, [t]);
      }
  }
  near(x: number, z: number, r: number): T[] {
    const s = this.size, i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s), j0 = Math.floor((z - r) / s), j1 = Math.floor((z + r) / s);
    if (i0 === i1 && j0 === j1) return this.cells.get(this.k(i0, j0)) ?? [];
    const out = new Set<T>();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const t of this.cells.get(this.k(i, j)) ?? []) out.add(t);
    return [...out];
  }
  at(x: number, z: number): T[] { return this.cells.get(this.k(Math.floor(x / this.size), Math.floor(z / this.size))) ?? []; }
}

/** Douglas-Peucker simplification of a flat polyline. */
export function simplify(l: Line, tol: number): Float32Array {
  const n = l.length / 2;
  if (n < 3) return Float32Array.from(l);
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    const ax = l[a * 2], az = l[a * 2 + 1], dx = l[b * 2] - ax, dz = l[b * 2 + 1] - az, L2 = dx * dx + dz * dz;
    let bi = -1, bd = tol;
    for (let i = a + 1; i < b; i++) {
      const t = L2 ? clamp(((l[i * 2] - ax) * dx + (l[i * 2 + 1] - az) * dz) / L2, 0, 1) : 0;
      const d = Math.hypot(l[i * 2] - ax - dx * t, l[i * 2 + 1] - az - dz * t);
      if (d > bd) { bd = d; bi = i; }
    }
    if (bi > 0) { keep[bi] = 1; stack.push(a, bi, bi, b); }
  }
  const o: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) o.push(l[i * 2], l[i * 2 + 1]);
  return Float32Array.from(o);
}
