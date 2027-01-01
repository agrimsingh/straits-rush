/**
 * Modelling helpers for karts. Every helper returns a Geo in kart space (or local space for
 * primitives) with smooth, seam-free normals and UVs in metres.
 *
 * Segment counts passed to helpers describe LOD 0. While the kit builds a lower LOD they are
 * scaled down automatically, so one modelling function serves all three LODs.
 */
import * as THREE from 'three';
import type { V3 } from '../../core/fit';

export type { V3 };
export type V2 = readonly [number, number];
export type P3 = [number, number, number];
export type Num = number | ((t: number) => number);

// ---------- detail scaling ----------
let detail = 1;
let autoScale = true;
/** Run `fn` with helper tessellation multiplied by `k`. */
export function withDetail<T>(k: number, fn: () => T): T {
  const prev = detail; detail = k;
  try { return fn(); } finally { detail = prev; }
}
/** Run `fn` without automatic segment scaling. */
export function exact<T>(fn: () => T): T {
  const prev = autoScale; autoScale = false;
  try { return fn(); } finally { autoScale = prev; }
}
export const detailLevel = () => detail;
let hero = false;
/** Run `fn` as a hero build: extra fittings and softer edges. */
export function withHero<T>(on: boolean, fn: () => T): T {
  const prev = hero; hero = on;
  try { return fn(); } finally { hero = prev; }
}
export const isHero = () => hero;
/** Scale a LOD 0 segment count for the LOD being built. */
export function segs(n: number, min = 2): number {
  if (!autoScale || detail === 1) return Math.max(1, Math.round(n));
  return Math.max(Math.min(n, min), Math.round(n * detail));
}

// ---------- small vector helpers ----------
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a: V3, b: V3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a: V3, b: V3, t: number): P3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const madd = (a: V3, b: V3, k: number): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const val = (n: Num, t: number) => (typeof n === 'number' ? n : n(t));

/** Any unit vector perpendicular to d. */
export function perp(d: V3, hint: V3 = [0, 1, 0]): P3 {
  let c = cross(hint, d);
  if (len(c) < 1e-4) c = cross([1, 0, 0], d);
  if (len(c) < 1e-4) c = cross([0, 0, 1], d);
  return norm(c);
}

// ---------- curves ----------
/**
 * C2 interpolation through [x, y] keys (clamped-free natural cubic spline).
 * `monotone` trades C2 for no overshoot.
 */
export function curve(keys: readonly V2[], opts: { monotone?: boolean } = {}): (x: number) => number {
  const n = keys.length;
  if (n === 1) return () => keys[0][1];
  const xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const h: number[] = [], d: number[] = [];
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / h[i]); }
  const m = new Array<number>(n).fill(0);
  if (n === 2) m[0] = m[1] = d[0];
  else if (opts.monotone) {
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) continue;
      const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
    m[0] = d[0]; m[n - 1] = d[n - 2];
  } else {
    // Natural spline second derivatives -> tangents.
    const c = new Array<number>(n).fill(0), cp = new Array<number>(n).fill(0), dp = new Array<number>(n).fill(0);
    for (let i = 1; i < n - 1; i++) {
      const a = h[i - 1], b = 2 * (h[i - 1] + h[i]), cc = h[i], r = 6 * (d[i] - d[i - 1]);
      const den = b - a * cp[i - 1];
      cp[i] = cc / den; dp[i] = (r - a * dp[i - 1]) / den;
    }
    for (let i = n - 2; i > 0; i--) c[i] = dp[i] - cp[i] * c[i + 1];
    for (let i = 0; i < n - 1; i++) m[i] = d[i] - (h[i] * (2 * c[i] + c[i + 1])) / 6;
    m[n - 1] = d[n - 2] + (h[n - 2] * c[n - 2]) / 6;
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const t = (x - xs[i]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

/**
 * Curves for a table of stations. `stations([0, 1, 2], { w: [..], h: [..] })` returns
 * `{ w(x), h(x) }`, handy for bodies whose sections vary along Z.
 */
export function stations<K extends string>(xs: readonly number[], table: Record<K, readonly number[]>, opts: { monotone?: boolean } = {}): Record<K, (x: number) => number> {
  const out = {} as Record<K, (x: number) => number>;
  for (const k of Object.keys(table) as K[]) out[k] = curve(xs.map((x, i) => [x, table[k][i]] as V2), opts);
  return out;
}

/** Interpolating spline through points of any dimension, evaluated at t in 0..1. */
export function spline(pts: readonly (readonly number[])[], opts: { closed?: boolean; tension?: number } = {}): (t: number) => number[] {
  const dim = pts[0].length, n = pts.length, closed = !!opts.closed, k = 1 - (opts.tension ?? 0);
  const at = (i: number) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const segN = closed ? n : n - 1;
  const span = (a: readonly number[], b: readonly number[]) => { let s = 0; for (let i = 0; i < dim; i++) s += (a[i] - b[i]) ** 2; return Math.max(1e-6, Math.sqrt(Math.sqrt(s))); };
  const tan: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), t: number[] = [];
    for (let j = 0; j < dim; j++) {
      if (!closed && i === 0) t.push(c[j] - b[j]);
      else if (!closed && i === n - 1) t.push(b[j] - a[j]);
      else if (k === 0) t.push(0);
      else { const l1 = span(a, b), l2 = span(b, c); t.push(((b[j] - a[j]) * (l2 / l1) + (c[j] - b[j]) * (l1 / l2)) / (l1 + l2)); }
    }
    tan.push(t);
  }
  const spans: number[] = [];
  for (let i = 0; i < segN; i++) spans.push(span(at(i), at(i + 1)));
  const tang = (i: number, j: number, s: number) => {
    const ii = closed ? i % n : i;
    return !closed && (ii === 0 || ii === n - 1) ? tan[ii][j] : tan[ii][j] * s * k;
  };
  return (t: number) => {
    let u = closed ? (t - Math.floor(t)) * segN : clamp01(t) * segN;
    const i = Math.min(segN - 1, Math.floor(u)); u -= i;
    const a = at(i), b = at(i + 1), u2 = u * u, u3 = u2 * u, out = new Array<number>(dim);
    for (let j = 0; j < dim; j++) {
      out[j] = (2 * u3 - 3 * u2 + 1) * a[j] + (u3 - 2 * u2 + u) * tang(i, j, spans[i]) + (-2 * u3 + 3 * u2) * b[j] + (u3 - u2) * tang(i + 1, j, spans[i]);
    }
    return out;
  };
}

/** Sample a smooth path through points. */
export function path(pts: readonly V3[], n = 16, opts: { closed?: boolean; tension?: number } = {}): P3[] {
  const f = spline(pts, opts), c = segs(n, opts.closed ? 6 : 2), out: P3[] = [];
  for (let i = 0; i <= (opts.closed ? c - 1 : c); i++) out.push(f(i / c) as P3);
  return out;
}

/** Rounded polyline: fillet each interior corner with radius r. Works in 2D or 3D. */
export function fillet<T extends readonly number[]>(pts: readonly T[], r: number | readonly number[], steps = 4, closed = false): number[][] {
  const n = pts.length, dim = pts[0].length, st = segs(steps, 1), out: number[][] = [];
  const d = (a: readonly number[], b: readonly number[]) => { let s = 0; for (let i = 0; i < dim; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (!closed && (i === 0 || i === n - 1)) { out.push([...p]); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const la = d(a, p), lb = d(b, p), rr = Math.min(typeof r === 'number' ? r : r[i], la * 0.49, lb * 0.49);
    if (rr <= 1e-6) { out.push([...p]); continue; }
    for (let s = 0; s <= st; s++) {
      const t = s / st, q: number[] = [];
      for (let j = 0; j < dim; j++) {
        const A = p[j] + ((a[j] - p[j]) * rr) / la, B = p[j] + ((b[j] - p[j]) * rr) / lb;
        q.push((1 - t) ** 2 * A + 2 * t * (1 - t) * p[j] + t * t * B);
      }
      out.push(q);
    }
  }
  return out;
}

/** Superellipse point. e = 2 circle, larger is squarer. */
export function superellipse(a: number, rx: number, ry: number, e = 2): [number, number] {
  const c = Math.cos(a), s = Math.sin(a), p = 2 / e;
  return [rx * Math.sign(c) * Math.abs(c) ** p, ry * Math.sign(s) * Math.abs(s) ** p];
}

// ---------- Geo ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

/** Indexed triangle soup. Transforms mutate and return `this`; use clone() to keep the original. */
export class Geo {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  /** Optional per-vertex multiplier on baked AO. */
  ao: number[] | null = null;
  /** Optional signed distance (m) for shader two-tone splits and pinstripes. */
  split: number[] | null = null;
  /** Optional independent signed distance (m) for panel shut lines at zero. */
  cut: number[] | null = null;
  /** Optional per-vertex weight of the second bone (0..1) when added with `bone2`. */
  w2: number[] | null = null;

  get count() { return this.pos.length / 3; }
  get triangles() { return this.idx.length / 3; }
  vertex(p: V3, n: V3, u = 0, v = 0): number {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); return this; }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); return this; }
  p(i: number): P3 { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  n(i: number): P3 { return [this.nrm[i * 3], this.nrm[i * 3 + 1], this.nrm[i * 3 + 2]]; }

  clone(): Geo {
    const g = new Geo();
    g.pos = this.pos.slice(); g.nrm = this.nrm.slice(); g.uv = this.uv.slice(); g.idx = this.idx.slice();
    g.ao = this.ao?.slice() ?? null; g.split = this.split?.slice() ?? null; g.cut = this.cut?.slice() ?? null; g.w2 = this.w2?.slice() ?? null;
    return g;
  }
  /** Append another Geo. */
  merge(...list: Geo[]): Geo {
    for (const g of list) {
      const o = this.count;
      for (const [k, d] of [['ao', 1], ['split', 1], ['cut', 1], ['w2', 0]] as const) {
        if (this[k] || g[k]) {
          const dst = this[k] ?? (this[k] = new Array<number>(o).fill(d));
          for (let i = 0; i < g.count; i++) dst.push(g[k]?.[i] ?? d);
        }
      }
      for (const x of g.pos) this.pos.push(x);
      for (const x of g.nrm) this.nrm.push(x);
      for (const x of g.uv) this.uv.push(x);
      for (const x of g.idx) this.idx.push(x + o);
    }
    return this;
  }
  apply(m: THREE.Matrix4): Geo {
    const e = m.elements, nm = new THREE.Matrix3().getNormalMatrix(m).elements;
    for (let i = 0; i < this.pos.length; i += 3) {
      const x = this.pos[i], y = this.pos[i + 1], z = this.pos[i + 2];
      this.pos[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      this.pos[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      this.pos[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = this.nrm[i], b = this.nrm[i + 1], c = this.nrm[i + 2];
      const nx = nm[0] * a + nm[3] * b + nm[6] * c, ny = nm[1] * a + nm[4] * b + nm[7] * c, nz = nm[2] * a + nm[5] * b + nm[8] * c;
      const l = Math.hypot(nx, ny, nz) || 1;
      this.nrm[i] = nx / l; this.nrm[i + 1] = ny / l; this.nrm[i + 2] = nz / l;
    }
    if (m.determinant() < 0) this.flipWinding();
    return this;
  }
  move(x: number | V3, y = 0, z = 0): Geo {
    const [a, b, c] = typeof x === 'number' ? [x, y, z] : x;
    for (let i = 0; i < this.pos.length; i += 3) { this.pos[i] += a; this.pos[i + 1] += b; this.pos[i + 2] += c; }
    return this;
  }
  /** Euler rotation in radians (XYZ). */
  rot(x: number, y = 0, z = 0): Geo { return this.apply(_m.makeRotationFromEuler(_e.set(x, y, z, 'XYZ'))); }
  scale(x: number | V3, y?: number, z?: number): Geo {
    const s: V3 = typeof x === 'number' ? [x, y ?? x, z ?? x] : x;
    return this.apply(_m.makeScale(s[0], s[1], s[2]));
  }
  /** Rotate local axis `from` onto `dir` and move the origin to `at`. */
  orient(from: V3, dir: V3, at: V3 = [0, 0, 0]): Geo {
    _q.setFromUnitVectors(_v.set(from[0], from[1], from[2]).normalize(), _s.set(dir[0], dir[1], dir[2]).normalize());
    return this.apply(_m.compose(_v.set(at[0], at[1], at[2]), _q, _s.set(1, 1, 1)));
  }
  /** Place with an explicit frame: local X, Y, Z map to x, y, z. */
  frame(x: V3, y: V3, z: V3, at: V3 = [0, 0, 0]): Geo {
    _m.set(x[0], y[0], z[0], at[0], x[1], y[1], z[1], at[1], x[2], y[2], z[2], at[2], 0, 0, 0, 1);
    return this.apply(_m);
  }
  private flipWinding() { for (let i = 0; i < this.idx.length; i += 3) { const t = this.idx[i + 1]; this.idx[i + 1] = this.idx[i + 2]; this.idx[i + 2] = t; } }
  /** Mirrored copy across x = 0. */
  mirrored(): Geo { return this.clone().scale(-1, 1, 1); }
  /** This plus its mirror. */
  both(): Geo { return this.merge(this.mirrored()); }
  flip(): Geo { for (let i = 0; i < this.nrm.length; i++) this.nrm[i] = -this.nrm[i]; this.flipWinding(); return this; }
  /** Make an open surface visible from both sides. */
  doubleSided(): Geo { return this.merge(this.clone().flip()); }

  /** Deform positions. Normals follow the local Jacobian of the deformation. */
  warp(f: (p: P3) => V3, eps = 1e-3): Geo {
    for (let i = 0; i < this.count; i++) {
      const p = this.p(i), n = this.n(i), q = f(p);
      const t1 = perp(n), t2 = cross(n, t1);
      const a = sub(f(madd(p, t1, eps)), q), b = sub(f(madd(p, t2, eps)), q);
      const m = cross(a, b), nn = len(m) > 1e-12 ? norm(m) : n;
      this.pos[i * 3] = q[0]; this.pos[i * 3 + 1] = q[1]; this.pos[i * 3 + 2] = q[2];
      this.nrm[i * 3] = nn[0]; this.nrm[i * 3 + 1] = nn[1]; this.nrm[i * 3 + 2] = nn[2];
    }
    return this;
  }
  offset(d: number): Geo { for (let i = 0; i < this.pos.length; i++) this.pos[i] += this.nrm[i] * d; return this; }
  mapUv(f: (p: P3, uv: [number, number], n: P3) => V2): Geo {
    for (let i = 0; i < this.count; i++) { const r = f(this.p(i), [this.uv[i * 2], this.uv[i * 2 + 1]], this.n(i)); this.uv[i * 2] = r[0]; this.uv[i * 2 + 1] = r[1]; }
    return this;
  }
  scaleUv(s: number, t = s): Geo { for (let i = 0; i < this.uv.length; i += 2) { this.uv[i] *= s; this.uv[i + 1] *= t; } return this; }
  /** Multiply AO by f(p, n, uv). */
  shade(f: number | ((p: P3, n: P3, uv: [number, number]) => number)): Geo {
    const a = this.ao ?? (this.ao = new Array<number>(this.count).fill(1));
    for (let i = 0; i < a.length; i++) a[i] *= typeof f === 'number' ? f : f(this.p(i), this.n(i), [this.uv[i * 2], this.uv[i * 2 + 1]]);
    return this;
  }
  /**
   * Panel shut lines drawn where f(p) crosses zero, independent of `field`. For several cuts
   * along one axis use `shutCuts(x, [a, b, c])`.
   */
  shutlines(f: (p: P3, n: P3, uv: [number, number]) => number): Geo {
    this.cut = [];
    for (let i = 0; i < this.count; i++) this.cut.push(f(this.p(i), this.n(i), [this.uv[i * 2], this.uv[i * 2 + 1]]));
    return this;
  }
  /** Signed distance field in metres used by PartOpts.split / stripe / seam. */
  field(f: (p: P3, n: P3, uv: [number, number]) => number): Geo {
    this.split = [];
    for (let i = 0; i < this.count; i++) this.split.push(f(this.p(i), this.n(i), [this.uv[i * 2], this.uv[i * 2 + 1]]));
    return this;
  }
  /** Weight of PartOpts.bone2 per vertex. */
  weights(f: (p: P3, uv: [number, number]) => number): Geo {
    this.w2 = [];
    for (let i = 0; i < this.count; i++) this.w2.push(clamp01(f(this.p(i), [this.uv[i * 2], this.uv[i * 2 + 1]])));
    return this;
  }

  /** Recompute smooth normals, welding by position across UV seams. Edges sharper than creaseDeg stay hard. */
  smoothNormals(creaseDeg = 180): Geo {
    const P = this.pos, n = this.count, key = new Int32Array(n), map = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`;
      let g = map.get(k); if (g === undefined) map.set(k, (g = map.size)); key[i] = g;
    }
    const T = this.triangles, fn: P3[] = [];
    for (let t = 0; t < T; t++) { const a = this.p(this.idx[t * 3]); fn.push(cross(sub(this.p(this.idx[t * 3 + 1]), a), sub(this.p(this.idx[t * 3 + 2]), a))); }
    if (creaseDeg >= 180) {
      const acc = new Float64Array(map.size * 3);
      for (let i = 0; i < this.idx.length; i++) { const g = key[this.idx[i]] * 3, f = fn[(i / 3) | 0]; acc[g] += f[0]; acc[g + 1] += f[1]; acc[g + 2] += f[2]; }
      for (let i = 0; i < n; i++) { const g = key[i] * 3, v: P3 = [acc[g], acc[g + 1], acc[g + 2]]; const r = len(v) > 1e-14 ? norm(v) : this.n(i); this.nrm[i * 3] = r[0]; this.nrm[i * 3 + 1] = r[1]; this.nrm[i * 3 + 2] = r[2]; }
      return this;
    }
    const cos = Math.cos((creaseDeg * Math.PI) / 180), un = fn.map(norm), around: number[][] = [];
    for (let i = 0; i < this.idx.length; i++) (around[key[this.idx[i]]] ??= []).push((i / 3) | 0);
    const out = new Geo(), seen = new Map<string, number>();
    for (let i = 0; i < this.idx.length; i++) {
      const v = this.idx[i], t = (i / 3) | 0; let s: P3 = [0, 0, 0];
      for (const o of around[key[v]]) if (dot(un[o], un[t]) >= cos) s = add(s, fn[o]);
      s = norm(s);
      const k = `${v}:${Math.round(s[0] * 200)},${Math.round(s[1] * 200)},${Math.round(s[2] * 200)}`;
      let j = seen.get(k);
      if (j === undefined) {
        j = out.vertex(this.p(v), s, this.uv[v * 2], this.uv[v * 2 + 1]); seen.set(k, j);
        for (const c of ['ao', 'split', 'cut', 'w2'] as const) if (this[c]) (out[c] ??= []).push(this[c]![v]);
      }
      out.idx.push(j);
    }
    Object.assign(this, out);
    return this;
  }
  bounds(): { min: P3; max: P3 } {
    const min: P3 = [Infinity, Infinity, Infinity], max: P3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.pos.length; i++) { const k = i % 3; if (this.pos[i] < min[k]) min[k] = this.pos[i]; if (this.pos[i] > max[k]) max[k] = this.pos[i]; }
    return { min, max };
  }
}

/** Import a three.js BufferGeometry (e.g. from a glTF). */
export function fromBufferGeometry(g: THREE.BufferGeometry, matrix?: THREE.Matrix4): Geo {
  if (!g.attributes.normal) { g = g.clone(); g.computeVertexNormals(); }
  const o = new Geo(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) o.vertex([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
  if (g.index) for (let i = 0; i < g.index.count; i++) o.idx.push(g.index.getX(i)); else for (let i = 0; i < p.count; i++) o.idx.push(i);
  if (matrix) o.apply(matrix);
  return o;
}

// ---------- parametric surfaces ----------
export interface SurfaceOpts {
  /** [u0, u1] and [v0, v1] sub-ranges. */
  u?: V2; v?: V2;
  wrapU?: boolean; wrapV?: boolean;
  /** Flip the facing. Default normal = dU x dV. */
  flip?: boolean;
  /** Flip automatically so the normal at the patch centre points along this vector. */
  face?: V3;
  /** Keep triangles whose centre (u, v, p) passes. */
  keep?: (u: number, v: number, p: P3) => boolean;
  /** UV mapping. Default: arc length in metres. */
  uv?: (u: number, v: number, p: P3) => V2;
  /** Explicit sample positions (overrides nu / nv), e.g. to densify tight bends. */
  us?: readonly number[]; vs?: readonly number[];
  /** Push along the normal (m). */
  lift?: number;
}
export type SurfFn = (u: number, v: number) => V3;

const samples = (r: V2 | undefined, n: number) => { const [a, b] = r ?? [0, 1]; return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

/** Normal of a parametric function (dU x dV). */
export function surfNormal(f: SurfFn, u: number, v: number, e = 2e-3, lo: V2 = [-Infinity, -Infinity], hi: V2 = [Infinity, Infinity]): P3 {
  const u0 = Math.max(lo[0], u - e), u1 = Math.min(hi[0], u + e), v0 = Math.max(lo[1], v - e), v1 = Math.min(hi[1], v + e);
  return norm(cross(sub(f(u1, v), f(u0, v)), sub(f(u, v1), f(u, v0))));
}

/**
 * Tessellate any parametric surface. Normals come from the function itself, so reflections
 * stay smooth at low tessellation and adjacent sub-patches match exactly.
 * Cache nothing per call: `f` is evaluated several times per vertex.
 */
export function surface(f: SurfFn, nu: number, nv: number, o: SurfaceOpts = {}): Geo {
  const us = o.us ?? samples(o.u, segs(nu, o.wrapU ? 6 : 1)), vs = o.vs ?? samples(o.v, segs(nv, o.wrapV ? 6 : 1));
  const NU = us.length, NV = vs.length;
  const du = (us[NU - 1] - us[0]), dv = (vs[NV - 1] - vs[0]);
  const eu = Math.abs(du) * 0.004 || 1e-3, ev = Math.abs(dv) * 0.004 || 1e-3;
  const g = new Geo();
  const P: P3[] = [], N: P3[] = [];
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const u = us[i], v = vs[j];
    const p = f(u, v); P.push([p[0], p[1], p[2]]);
    let a = sub(f(u + eu, v), f(u - eu, v)), b = sub(f(u, v + ev), f(u, v - ev));
    if (len(a) < 1e-7) { const vv = v + (j < NV / 2 ? 1 : -1) * dv * 0.01; a = sub(f(u + eu, vv), f(u - eu, vv)); b = sub(f(u, vv + ev), f(u, vv - ev)); }
    else if (len(b) < 1e-7) { const uu = u + (i < NU / 2 ? 1 : -1) * du * 0.01; a = sub(f(uu + eu, v), f(uu - eu, v)); b = sub(f(uu, v + ev), f(uu, v - ev)); }
    N.push(norm(cross(a, b)));
  }
  let flip = !!o.flip !== (du * dv < 0);
  if (o.face) { const c = N[((NV / 2) | 0) * NU + ((NU / 2) | 0)]; flip = dot(c, o.face) < 0; }
  const along = new Float64Array(NU), across = new Float64Array(NV);
  const jm = (NV / 2) | 0, im = (NU / 2) | 0;
  for (let i = 1; i < NU; i++) along[i] = along[i - 1] + len(sub(P[jm * NU + i], P[jm * NU + i - 1]));
  for (let j = 1; j < NV; j++) across[j] = across[j - 1] + len(sub(P[j * NU + im], P[(j - 1) * NU + im]));
  for (let j = 0, k = 0; j < NV; j++) for (let i = 0; i < NU; i++, k++) {
    const n = flip ? mul(N[k], -1) : N[k];
    const t: V2 = o.uv ? o.uv(us[i], vs[j], P[k]) : [along[i], across[j]];
    g.vertex(o.lift ? madd(P[k], n, o.lift) : P[k], n, t[0], t[1]);
  }
  const orient = (flip !== (du * dv < 0)) ? 1 : 0;
  const ok = (i: number, j: number) => !o.keep || o.keep((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2, mix3(P[j * NU + i], P[(j + 1) * NU + i + 1], 0.5));
  for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NU - 1; i++) {
    if (!ok(i, j)) continue;
    const a = j * NU + i, b = a + 1, c = a + NU + 1, d = a + NU;
    if (orient) g.quad(a, d, c, b); else g.quad(a, b, c, d);
  }
  return dropDegenerate(g);
}

function dropDegenerate(g: Geo): Geo {
  const out: number[] = [], P = g.pos;
  const same = (a: number, b: number) => Math.abs(P[a * 3] - P[b * 3]) + Math.abs(P[a * 3 + 1] - P[b * 3 + 1]) + Math.abs(P[a * 3 + 2] - P[b * 3 + 2]) < 1e-7;
  for (let i = 0; i < g.idx.length; i += 3) {
    const a = g.idx[i], b = g.idx[i + 1], c = g.idx[i + 2];
    if (!same(a, b) && !same(b, c) && !same(a, c)) out.push(a, b, c);
  }
  g.idx = out;
  return g;
}

/** A parametric surface object with convenient sampling. */
export interface Surface {
  f: SurfFn;
  /** Point on the surface, optionally lifted along the outward normal. */
  at(u: number, v: number, lift?: number): P3;
  normal(u: number, v: number): P3;
  /** Tessellate all or part of it. */
  mesh(nu: number, nv: number, o?: SurfaceOpts): Geo;
  /** Points along a straight line in (u, v), e.g. for trim tubes. */
  line(a: V2, b: V2, n?: number, lift?: number): P3[];
}
export function defineSurface(f: SurfFn, o: { flip?: boolean; face?: V3; center?: V2; wrapV?: boolean; wrapU?: boolean; domain?: [number, number, number, number] } = {}): Surface {
  const [u0, u1, v0, v1] = o.domain ?? [0, 1, 0, 1];
  const eu = (u1 - u0) * 0.003, ev = (v1 - v0) * 0.003;
  const raw = (u: number, v: number) => {
    const cu = o.wrapU ? u : Math.min(u1 - eu * 2, Math.max(u0 + eu * 2, u)), cv = o.wrapV ? v : Math.min(v1 - ev * 2, Math.max(v0 + ev * 2, v));
    return norm(cross(sub(f(cu + eu, cv), f(cu - eu, cv)), sub(f(cu, cv + ev), f(cu, cv - ev))));
  };
  const c = o.center ?? [(u0 + u1) / 2, (v0 + v1) / 2];
  const flip = o.face ? dot(raw(c[0], c[1]), o.face) < 0 : !!o.flip;
  const normal = (u: number, v: number): P3 => (flip ? mul(raw(u, v), -1) : raw(u, v));
  const at = (u: number, v: number, lift = 0): P3 => { const p = f(u, v); return lift ? madd(p, normal(u, v), lift) : [p[0], p[1], p[2]]; };
  const clampF: SurfFn = (u, v) => f(o.wrapU ? u : Math.min(u1, Math.max(u0, u)), o.wrapV ? v : Math.min(v1, Math.max(v0, v)));
  return {
    f, at, normal,
    mesh(nu, nv, m = {}) {
      const g = surface(clampF, nu, nv, { ...m, u: m.u ?? [u0, u1], v: m.v ?? [v0, v1], wrapU: m.wrapU ?? (o.wrapU && !m.u), wrapV: m.wrapV ?? (o.wrapV && !m.v), flip: flip !== !!m.flip });
      return g;
    },
    line(a, b, n = 24, lift = 0) { const k = segs(n, 2); return Array.from({ length: k + 1 }, (_, i) => at(mix(a[0], b[0], i / k), mix(a[1], b[1], i / k), lift)); },
  };
}

/**
 * Curvature-continuous (C2) cubic B-spline surface from a control grid `net[i][j]`.
 * u runs along i and v along j, both in 0..1. Open ends are clamped to the edge rows.
 * The surface is pulled toward the controls without passing through interior ones.
 * With `wrapV` each row closes on itself.
 */
export function bsplineSurface(net: readonly (readonly V3[])[], o: { wrapV?: boolean } = {}): SurfFn {
  const ni = net.length, nj = net[0].length, wrap = !!o.wrapV;
  // Pad by reflecting control points so the surface ends on the first and last control.
  const C: Float64Array[] = [];
  const J = wrap ? nj + 3 : nj + 2;
  const pick = (n: readonly V3[], j: number): V3 => (wrap ? n[(j + nj) % nj] : j < 0 ? sub(mul(n[0], 2), n[1]) : j >= nj ? sub(mul(n[nj - 1], 2), n[nj - 2]) : n[j]);
  for (const n of net) {
    const out = new Float64Array(J * 3);
    for (let j = 0; j < J; j++) out.set(pick(n, j - 1), j * 3);
    C.push(out);
  }
  const refl = (a: Float64Array, b: Float64Array) => a.map((x, k) => 2 * x - b[k]);
  C.unshift(refl(C[0], C[1])); C.push(refl(C[C.length - 1], C[C.length - 2]));
  return (u, v) => {
    const uu = clamp01(u) * (ni - 1), i = Math.min(ni - 2, Math.floor(uu)), s = uu - i;
    const vv = wrap ? (v - Math.floor(v)) * nj : clamp01(v) * (nj - 1), j = Math.min((wrap ? nj : nj - 1) - 1, Math.floor(vv)), t = vv - j;
    const s2 = s * s, s3 = s2 * s, t2 = t * t, t3 = t2 * t, ms = 1 - s, mt = 1 - t;
    const w0 = (ms * ms * ms) / 6, w1 = (3 * s3 - 6 * s2 + 4) / 6, w2 = (-3 * s3 + 3 * s2 + 3 * s + 1) / 6, w3 = s3 / 6;
    const q0 = (mt * mt * mt) / 6, q1 = (3 * t3 - 6 * t2 + 4) / 6, q2 = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, q3 = t3 / 6;
    const out: P3 = [0, 0, 0], k0 = j * 3;
    for (let k = 0; k < 3; k++) {
      const e = (r: Float64Array) => r[k0 + k] * q0 + r[k0 + 3 + k] * q1 + r[k0 + 6 + k] * q2 + r[k0 + 9 + k] * q3;
      out[k] = e(C[i]) * w0 + e(C[i + 1]) * w1 + e(C[i + 2]) * w2 + e(C[i + 3]) * w3;
    }
    return out;
  };
}

/** Coons patch from four boundary curves (each t in 0..1, u along bottom/top, v along left/right). */
export function coons(bottom: (t: number) => V3, top: (t: number) => V3, left: (t: number) => V3, right: (t: number) => V3): SurfFn {
  const a = bottom(0), b = bottom(1), c = top(0), d = top(1);
  return (u, v) => {
    const B = bottom(u), T = top(u), L = left(v), R = right(v), out: P3 = [0, 0, 0];
    for (let k = 0; k < 3; k++) out[k] = (1 - v) * B[k] + v * T[k] + (1 - u) * L[k] + u * R[k] - ((1 - u) * (1 - v) * a[k] + u * (1 - v) * b[k] + (1 - u) * v * c[k] + u * v * d[k]);
    return out;
  };
}

/**
 * Loft through cross-sections with equal point counts. Sections are smoothed both along and
 * across. Returns a Surface (u along sections, v around each).
 */
export function loftSurface(sections: readonly (readonly V3[])[], o: { closed?: boolean; tension?: number; flat?: boolean } = {}): Surface {
  const closed = o.closed ?? true, m = sections[0].length;
  const rails: ((t: number) => number[])[] = [];
  for (let j = 0; j < m; j++) rails.push(spline(sections.map((s) => s[j]), { tension: o.tension }));
  let cu = NaN, ring: ((t: number) => number[]) | null = null;
  const f: SurfFn = (u, v) => {
    if (u !== cu) { cu = u; ring = spline(rails.map((r) => r(u)), { closed, tension: o.flat ? 1 : o.tension }); }
    return ring!(v) as P3;
  };
  // Face outward: compare with the centroid of the middle section.
  const mid = sections[(sections.length / 2) | 0];
  const c = mul(mid.reduce<P3>((s, p) => add(s, p), [0, 0, 0]), 1 / m);
  return defineSurface(f, { wrapV: closed, center: [0.5, 0.3], face: closed ? sub(f(0.5, 0.3), c) : undefined });
}

export function loft(sections: readonly (readonly V3[])[], nu: number, nv: number, o: { closed?: boolean; tension?: number; caps?: boolean; flat?: boolean; flip?: boolean; face?: V3 } = {}): Geo {
  const s = loftSurface(sections, o);
  const g = s.mesh(nu, nv, o.face ? { face: o.face } : { flip: o.flip });
  if (o.caps) {
    const c0 = centroid(sections[0]), c1 = centroid(sections[sections.length - 1]);
    const ring = (u: number) => { const k = segs(nv, 6); return Array.from({ length: k }, (_, i) => s.at(u, i / k)); };
    g.merge(cap(ring(0), sub(c0, c1)), cap(ring(1), sub(c1, c0)));
  }
  return g;
}

export const centroid = (pts: readonly V3[]): P3 => mul(pts.reduce<P3>((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length);

/** Flat fan cap over a closed convex-ish ring, facing `toward`. */
export function cap(ring: readonly V3[], toward: V3): Geo {
  const c = centroid(ring), g = new Geo();
  let n: P3 = [0, 0, 0];
  for (let i = 0; i < ring.length; i++) n = add(n, cross(sub(ring[i], c), sub(ring[(i + 1) % ring.length], c)));
  const flip = dot(n, toward) < 0;
  n = norm(flip ? mul(n, -1) : n);
  const t1 = perp(n), t2 = cross(n, t1);
  g.vertex(c, n, 0, 0);
  for (const p of ring) g.vertex(p, n, dot(sub(p, c), t1), dot(sub(p, c), t2));
  for (let i = 0; i < ring.length; i++) { const a = 1 + i, b = 1 + ((i + 1) % ring.length); if (flip) g.tri(0, b, a); else g.tri(0, a, b); }
  return g;
}

// ---------- sweeps ----------
export interface SweepOpts {
  /** Cross-section in (side, up) metres, counter-clockwise. Default circle of `radius`. */
  profile?: readonly V2[];
  closed?: boolean;
  caps?: boolean;
  /** Preferred up direction for the frame. */
  up?: V3 | ((t: number, p: P3) => V3);
  /** Scale of (side, up) along the path. */
  scale?: (t: number) => V2;
  /** Hard edges between profile segments. */
  flat?: boolean;
}

/** Sweep a 2D profile along a polyline using rotation-minimising frames. UV = (around, along). */
export function sweep(pts: readonly V3[], radius: Num, radial = 10, o: SweepOpts = {}): Geo {
  const closedPath = !!o.closed;
  const P: P3[] = [];
  for (const p of pts) if (!P.length || len(sub(p, P[P.length - 1])) > 1e-6) P.push([p[0], p[1], p[2]]);
  if (closedPath && len(sub(P[0], P[P.length - 1])) > 1e-6) P.push(P[0]);
  const n = P.length, g = new Geo();
  if (n < 2) return g;
  const rs = segs(radial, Math.min(radial, 5));
  const prof: V2[] = o.profile ? [...o.profile] : Array.from({ length: rs }, (_, i) => { const a = (i / rs) * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as V2; });
  // Ensure CCW.
  let area = 0;
  for (let i = 0; i < prof.length; i++) { const a = prof[i], b = prof[(i + 1) % prof.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) prof.reverse();
  const L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + len(sub(P[i], P[i - 1])));
  const T = P.map((_, i) => {
    const a = i === 0 ? (closedPath ? P[n - 2] : P[0]) : P[i - 1], b = i === n - 1 ? (closedPath ? P[1] : P[n - 1]) : P[i + 1];
    const d1 = i === 0 && !closedPath ? norm(sub(b, P[0])) : norm(sub(P[i], a)), d2 = i === n - 1 && !closedPath ? d1 : norm(sub(b, P[i]));
    return norm(add(d1, d2));
  });
  const upAt = (i: number): V3 => (typeof o.up === 'function' ? o.up(L[i] / L[n - 1], P[i]) : o.up ?? [0, 1, 0]);
  const S: P3[] = [], U: P3[] = [];
  let side = perp(T[0], upAt(0));
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      if (typeof o.up === 'function') side = perp(T[i], upAt(i));
      else {
        const s2 = madd(side, T[i], -dot(side, T[i]));
        side = len(s2) > 1e-5 ? norm(s2) : perp(T[i]);
      }
    }
    S.push(side); U.push(cross(T[i], side));
  }
  const m = prof.length;
  const pn = prof.map((p, j) => {
    const a = prof[(j + m - 1) % m], b = prof[(j + 1) % m];
    const e1 = norm([p[0] - a[0], p[1] - a[1], 0]), e2 = norm([b[0] - p[0], b[1] - p[1], 0]);
    return norm([e1[1] + e2[1], -(e1[0] + e2[0]), 0]);
  });
  const pl = [0];
  for (let j = 1; j <= m; j++) pl.push(pl[j - 1] + Math.hypot(prof[j % m][0] - prof[j - 1][0], prof[j % m][1] - prof[j - 1][1]));
  const scaleAt = (i: number): V2 => { const t = L[i] / L[n - 1]; if (o.scale) return o.scale(t); const r = o.profile ? 1 : val(radius, t); return [r, r]; };
  const point = (i: number, j: number): P3 => { const s = scaleAt(i), q = prof[j % m]; return madd(madd(P[i], S[i], q[0] * s[0]), U[i], q[1] * s[1]); };
  const r0 = o.profile ? 1 : val(radius, 0);
  if (o.flat) {
    for (let j = 0; j < m; j++) {
      const a = prof[j], b = prof[(j + 1) % m], e = norm([b[1] - a[1], a[0] - b[0], 0]), base = g.count;
      for (let i = 0; i < n; i++) {
        const nn = norm(madd(mul(S[i], e[0]), U[i], e[1]));
        g.vertex(point(i, j), nn, pl[j] * r0, L[i]); g.vertex(point(i, j + 1), nn, pl[j + 1] * r0, L[i]);
        if (i) g.quad(base + i * 2 - 2, base + i * 2 - 1, base + i * 2 + 1, base + i * 2);
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const s = scaleAt(i);
      for (let j = 0; j <= m; j++) {
        const q = pn[j % m];
        g.vertex(point(i, j), norm(madd(mul(S[i], q[0] * (s[1] || 1)), U[i], q[1] * (s[0] || 1))), pl[j] * r0, L[i]);
      }
      if (i) for (let j = 0; j < m; j++) { const a = (i - 1) * (m + 1) + j, b = a + m + 1; g.quad(a, a + 1, b + 1, b); }
    }
  }
  if ((o.caps ?? true) && !closedPath) {
    const ring = (i: number) => Array.from({ length: m }, (_, j) => point(i, j));
    g.merge(cap(ring(0), mul(T[0], -1)), cap(ring(n - 1), T[n - 1]));
  }
  return g;
}

/** Tube along a polyline. */
export const tube = (pts: readonly V3[], radius: Num, radial = 10, o: SweepOpts = {}) => sweep(pts, radius, radial, o);
/** Tube smoothed through control points. */
export const pipe = (pts: readonly V3[], radius: Num, n = 16, radial = 10, o: SweepOpts = {}) => sweep(path(pts, n, { closed: o.closed }), radius, radial, o);
/** Straight strut between two points. */
export const strut = (a: V3, b: V3, r: Num, radial = 8, o: SweepOpts = {}) => sweep([a, b], r, radial, o);

/** Rounded rectangle profile centred at the origin. */
export function rectProfile(w: number, h: number, r = Math.min(w, h) * 0.25, steps = 3): [number, number][] {
  const x = w / 2, y = h / 2;
  return fillet([[x, -y], [x, y], [-x, y], [-x, -y]], r, steps, true) as [number, number][];
}
export function ellipseProfile(rx: number, ry: number, n = 16, e = 2): [number, number][] {
  const k = segs(n, 6);
  return Array.from({ length: k }, (_, i) => superellipse((i / k) * Math.PI * 2, rx, ry, e));
}

// ---------- lathe ----------
export interface LatheOpts {
  /** Profile corners sharper than this stay hard. Default 50. */
  crease?: number;
  /** Smooth the profile through its points with this many samples (0 = keep). */
  smooth?: number;
  start?: number; arc?: number;
}
/**
 * Revolve [radius, y] points about +Y. List points bottom-to-top on the outside for outward
 * normals. UV = (around in metres, along profile in metres).
 */
export function lathe(profile: readonly V2[], radial = 24, o: LatheOpts = {}): Geo {
  let pr: V2[] = [...profile];
  if (o.smooth) { const f = spline(profile), k = segs(o.smooth, 4); pr = Array.from({ length: k + 1 }, (_, i) => { const q = f(i / k); return [Math.max(0, q[0]), q[1]] as V2; }); }
  const arc = o.arc ?? Math.PI * 2, st = o.start ?? 0, R = segs(radial, Math.min(radial, 8)), g = new Geo();
  const cosC = Math.cos(((o.crease ?? 50) * Math.PI) / 180);
  const sn: [number, number][] = [], L = [0];
  let rmax = 0;
  for (const p of pr) rmax = Math.max(rmax, p[0]);
  for (let i = 0; i < pr.length - 1; i++) {
    const dx = pr[i + 1][0] - pr[i][0], dy = pr[i + 1][1] - pr[i][1], l = Math.hypot(dx, dy) || 1e-9;
    sn.push([dy / l, -dx / l]); L.push(L[i] + l);
  }
  const vn = (i: number, s: number): [number, number] => {
    const a = sn[s], other = s === i ? sn[i - 1] : sn[i];
    if (other && a[0] * other[0] + a[1] * other[1] > cosC) { const x = a[0] + other[0], y = a[1] + other[1], l = Math.hypot(x, y); return [x / l, y / l]; }
    return a;
  };
  const ringAt = (i: number, n: [number, number]) => {
    const b = g.count;
    for (let j = 0; j <= R; j++) {
      const a = st + (arc * j) / R, c = Math.cos(a), s = Math.sin(a);
      g.vertex([pr[i][0] * c, pr[i][1], -pr[i][0] * s], [n[0] * c, n[1], -n[0] * s], (a - st) * rmax, L[i]);
    }
    return b;
  };
  let prev = -1;
  for (let i = 0; i < pr.length - 1; i++) {
    if (L[i + 1] - L[i] < 1e-8) continue;
    const hard = i > 0 && sn[i - 1][0] * sn[i][0] + sn[i - 1][1] * sn[i][1] <= cosC;
    const a = prev < 0 || hard ? ringAt(i, vn(i, i)) : prev;
    const b = ringAt(i + 1, vn(i + 1, i));
    for (let j = 0; j < R; j++) g.quad(a + j, a + j + 1, b + j + 1, b + j);
    prev = b;
  }
  return dropDegenerate(g);
}

/** Bevelled cylinder from y = 0 to y = h. */
export function cyl(r: number, h: number, o: { bevel?: number; r2?: number; radial?: number; steps?: number; open?: boolean } = {}): Geo {
  const r2 = o.r2 ?? r, b = o.bevel ?? Math.min(r, h) * 0.12, st = o.steps ?? 2;
  const pts = fillet([[0, 0], [r, 0], [r2, h], [0, h]], b, st) as [number, number][];
  return lathe(o.open ? pts.slice(1, -1) : pts, o.radial ?? 20);
}
/** Faceted prism, e.g. a bolt head. */
export function prism(r: number, h: number, sides = 6, bevel = r * 0.15): Geo {
  return exact(() => lathe([[r, 0], [r, h - bevel], [r - bevel, h], [0, h]], sides, { crease: 10 })).smoothNormals(20);
}
/** Torus in the XZ plane. */
export function torus(R: number, r: number, radial = 32, tubular = 8, arc = Math.PI * 2, start = 0): Geo {
  const k = segs(tubular, 4);
  // Walk the section clockwise when viewed in (r, y) from the inner-bottom so normals face out.
  const prof: V2[] = Array.from({ length: k + 1 }, (_, i) => { const a = Math.PI + (i / k) * Math.PI * 2; return [R + r * Math.cos(a), r * Math.sin(a)] as V2; });
  return lathe(prof, radial, { arc, start, crease: 180 });
}
export function sphere(r: number | V3, radial = 20, rings = 12): Geo {
  const k = segs(rings, 4), prof: V2[] = [];
  const s: V3 = typeof r === 'number' ? [r, r, r] : r, m = Math.max(...s);
  for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + (i / k) * Math.PI; prof.push([i === 0 || i === k ? 0 : Math.cos(a) * m, Math.sin(a) * m]); }
  const g = lathe(prof, radial, { crease: 180 }).scale(s[0] / m, s[1] / m, s[2] / m);
  return g;
}

/**
 * Box centred on the origin with rounded edges. Normals are analytic, so the flat faces
 * reflect cleanly.
 */
export function box(w: number, h: number, d: number, r = Math.min(w, h, d) * 0.15, steps = 3): Geo {
  const H: P3 = [w / 2, h / 2, d / 2];
  if (hero && r > 0) r = Math.max(r, Math.min(0.006, Math.min(w, h, d) * 0.2));
  r = Math.min(r, Math.min(...H));
  const st = r <= 0 ? 0 : segs(steps, 1);
  const axis = (k: number) => {
    const inner = H[k] - r, out: number[] = [];
    // Place samples so angles are even; positions before projection are on the outer box.
    for (let i = st; i >= 1; i--) out.push(-inner - r * Math.tan(((i / st) * Math.PI) / 4));
    out.push(-inner); if (inner > 1e-6) out.push(inner);
    for (let i = 1; i <= st; i++) out.push(inner + r * Math.tan(((i / st) * Math.PI) / 4));
    return out;
  };
  const ax = [axis(0), axis(1), axis(2)], g = new Geo();
  for (let k = 0; k < 3; k++) for (const s of [1, -1]) {
    const a = (k + 1) % 3, b = (k + 2) % 3, base = g.count, A = ax[a], B = ax[b];
    for (const vb of B) for (const va of A) {
      const q: P3 = [0, 0, 0]; q[k] = s * H[k]; q[a] = va; q[b] = vb;
      if (st === 0) { const n: P3 = [0, 0, 0]; n[k] = s; g.vertex(q, n, va, vb); continue; }
      const c = q.map((x, i) => Math.max(-(H[i] - r), Math.min(H[i] - r, x))) as P3;
      const n = norm(sub(q, c));
      g.vertex(madd(c, n, r), n, va, vb);
    }
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < A.length - 1; i++) {
      const i0 = base + j * A.length + i, i1 = i0 + 1, i2 = i0 + A.length + 1, i3 = i0 + A.length;
      if (s > 0) g.quad(i0, i1, i2, i3); else g.quad(i0, i3, i2, i1);
    }
  }
  return g;
}

/** Superellipsoid (soft rounded solid) centred at the origin. e1 vertical, e2 horizontal squareness. */
export function blob(rx: number, ry: number, rz: number, e1 = 2.5, e2 = e1, nu = 24, nv = 12): Geo {
  const f: SurfFn = (u, v) => {
    const [x, z] = superellipse(u * Math.PI * 2, 1, 1, e2), [c, y] = superellipse((v - 0.5) * Math.PI, 1, 1, e1);
    return [x * c * rx, y * ry, -z * c * rz];
  };
  return surface(f, nu, nv, { wrapU: true });
}

/**
 * Extrude a 2D outline (in XY, counter-clockwise or clockwise) along +Z from 0 to depth, with
 * a rounded bevel. Holes optional.
 */
export function extrude(outline: readonly V2[], depth: number, o: { bevel?: number; steps?: number; holes?: readonly (readonly V2[])[]; crease?: number } = {}): Geo {
  const area = (p: readonly V2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  const fix = (p: readonly V2[], ccw: boolean) => {
    const q = p.filter((a, i) => { const b = p[(i + p.length - 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-7; });
    return (area(q) > 0) !== ccw ? q.reverse() : q;
  };
  const loops = [fix(outline, true), ...(o.holes ?? []).map((h) => fix(h, false))];
  const bv = detail < 0.35 ? 0 : Math.min(o.bevel ?? depth * 0.2, depth / 2), st = bv > 0 ? segs(o.steps ?? 2, 1) : 0;
  const g = new Geo(), capLoops: THREE.Vector2[][] = [];
  const cosC = Math.cos(((o.crease ?? 45) * Math.PI) / 180);
  for (const L of loops) {
    const n = L.length;
    const en = L.map((a, i) => { const b = L[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
    const vn = L.map((_, i) => { const a = en[(i + n - 1) % n], b = en[i], x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    const inset = L.map((p, i) => { const k = 1 / Math.max(0.5, vn[i][0] * en[i][0] + vn[i][1] * en[i][1]); return Math.min(k, 2); });
    capLoops.push(L.map((p, i) => new THREE.Vector2(p[0] - vn[i][0] * bv * inset[i], p[1] - vn[i][1] * bv * inset[i])));
    const levels: [number, number, number, number][] = []; // inset, z, nOut, nZ
    for (let s = st; s >= 0 && st; s--) { const a = (s / st) * Math.PI / 2; levels.push([bv * (1 - Math.cos(a)), bv * (1 - Math.sin(a)), Math.cos(a), -Math.sin(a)]); }
    if (!st) levels.push([0, 0, 1, 0], [0, depth, 1, 0]);
    else for (let s = 0; s <= st; s++) { const a = (s / st) * Math.PI / 2; levels.push([bv * (1 - Math.cos(a)), depth - bv * (1 - Math.sin(a)), Math.cos(a), Math.sin(a)]); }
    let along = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, base = g.count, l = Math.hypot(L[j][0] - L[i][0], L[j][1] - L[i][1]);
      for (const [ins, z, no, nz] of levels) for (const k of [i, j]) {
        const prev = en[(k + n - 1) % n], sm = prev[0] * en[k][0] + prev[1] * en[k][1] > cosC ? vn[k] : en[i];
        g.vertex([L[k][0] - vn[k][0] * ins * inset[k], L[k][1] - vn[k][1] * ins * inset[k], z], norm([sm[0] * no, sm[1] * no, nz]), (k === i ? along : along + l), z);
      }
      for (let s = 0; s < levels.length - 1; s++) g.quad(base + s * 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
      along += l;
    }
  }
  const tris = THREE.ShapeUtils.triangulateShape(capLoops[0], capLoops.slice(1)), all = capLoops.flat();
  for (const [z, s] of [[depth, 1], [0, -1]]) {
    const b = g.count;
    for (const p of all) g.vertex([p.x, p.y, z], [0, 0, s], p.x, p.y);
    for (const [a, c, d] of tris) {
      const A = all[a], C = all[c], D = all[d], up = (C.x - A.x) * (D.y - A.y) - (D.x - A.x) * (C.y - A.y) > 0;
      if (up === s > 0) g.tri(b + a, b + c, b + d); else g.tri(b + a, b + d, b + c);
    }
  }
  return dropDegenerate(g);
}

/** Disc or annulus in the XZ plane facing +Y. UV runs -1..1 across the outer radius. */
export function disc(r: number, radial = 24, o: { inner?: number; rings?: number; dome?: number } = {}): Geo {
  const R = segs(radial, 8), K = segs(o.rings ?? 1, 1), r0 = o.inner ?? 0, g = new Geo(), dome = o.dome ?? 0;
  for (let k = 0; k <= K; k++) for (let j = 0; j < R; j++) {
    const rr = mix(r0, r, k / K), a = (j / R) * Math.PI * 2, x = Math.cos(a) * rr, z = -Math.sin(a) * rr, t = rr / r;
    g.vertex([x, dome * (1 - t * t), z], norm([(2 * dome * x) / (r * r), 1, (2 * dome * z) / (r * r)]), x / r, -z / r);
    if (k) { const a0 = (k - 1) * R + j, a1 = (k - 1) * R + ((j + 1) % R); g.quad(a0, a0 + R, a1 + R, a1); }
  }
  return dropDegenerate(g);
}

/**
 * A flat decal grid in the XY plane facing +Z with UV 0..1. Use `drape` to conform it.
 */
export function patch(w: number, h: number, n = 8): Geo {
  return surface((u, v) => [(u - 0.5) * w, (v - 0.5) * h, 0], n, Math.max(1, Math.round((n * h) / w)), { uv: (u, v) => [u, v] });
}

/** Ray-cast helper over one or more Geos, accelerated by a uniform grid. */
export function projector(...targets: Geo[]) {
  const g = new Geo().merge(...targets), T = g.triangles;
  const P = Float64Array.from(g.pos), N = g.nrm, I = Int32Array.from(g.idx);
  const tri = new Float64Array(T * 9);
  const { min, max } = g.bounds();
  const ext = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-3);
  const cell = ext / Math.max(4, Math.min(40, Math.round(Math.sqrt(T) / 2))), inv = 1 / cell;
  const lo = min.map((v) => v - 1e-5), dim = [0, 1, 2].map((k) => Math.floor((max[k] - lo[k] + 2e-5) * inv) + 1);
  const grid: number[][] = new Array(dim[0] * dim[1] * dim[2]);
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, r: number[] = [];
    for (let k = 0; k < 3; k++) {
      tri[t * 9 + k] = P[a + k]; tri[t * 9 + 3 + k] = P[b + k] - P[a + k]; tri[t * 9 + 6 + k] = P[c + k] - P[a + k];
      r[k] = Math.floor((Math.min(P[a + k], P[b + k], P[c + k]) - lo[k]) * inv); r[k + 3] = Math.floor((Math.max(P[a + k], P[b + k], P[c + k]) - lo[k]) * inv);
    }
    for (let z = r[2]; z <= r[5]; z++) for (let y = r[1]; y <= r[4]; y++) for (let x = r[0]; x <= r[3]; x++) (grid[x + y * dim[0] + z * dim[0] * dim[1]] ??= []).push(t);
  }
  const seen = new Int32Array(T); let stamp = 0;
  return {
    hit(from: V3, dir: V3): { p: P3; n: P3 } | null {
      const d = norm(dir), [dx, dy, dz] = d;
      let t0 = 0, t1 = Infinity;
      for (let k = 0; k < 3; k++) {
        const hi = lo[k] + dim[k] * cell;
        if (Math.abs(d[k]) < 1e-12) { if (from[k] < lo[k] || from[k] > hi) return null; continue; }
        let a = (lo[k] - from[k]) / d[k], b = (hi - from[k]) / d[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      }
      if (t0 > t1) return null;
      stamp++;
      const c = [0, 1, 2].map((k) => Math.max(0, Math.min(dim[k] - 1, Math.floor((from[k] + d[k] * t0 - lo[k]) * inv))));
      const st = d.map((v) => (v > 0 ? 1 : -1));
      const nx = [0, 1, 2].map((k) => (Math.abs(d[k]) < 1e-12 ? Infinity : (lo[k] + (c[k] + (st[k] > 0 ? 1 : 0)) * cell - from[k]) / d[k]));
      let best = Infinity, bt = -1, bu = 0, bv = 0;
      for (;;) {
        const list = grid[c[0] + c[1] * dim[0] + c[2] * dim[0] * dim[1]];
        if (list) for (const t of list) {
          if (seen[t] === stamp) continue; seen[t] = stamp;
          const o = t * 9, e1x = tri[o + 3], e1y = tri[o + 4], e1z = tri[o + 5], e2x = tri[o + 6], e2y = tri[o + 7], e2z = tri[o + 8];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-14) continue;
          const id = 1 / det, sx = from[0] - tri[o], sy = from[1] - tri[o + 1], sz = from[2] - tri[o + 2];
          const u = (sx * px + sy * py + sz * pz) * id; if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * id; if (v < 0 || u + v > 1) continue;
          const tt = (e2x * qx + e2y * qy + e2z * qz) * id;
          if (tt > 0 && tt < best) { best = tt; bt = t; bu = u; bv = v; }
        }
        const k = nx[0] < nx[1] ? (nx[0] < nx[2] ? 0 : 2) : (nx[1] < nx[2] ? 1 : 2);
        if (best <= nx[k] || nx[k] > t1) break;
        c[k] += st[k]; nx[k] += Math.abs(cell / d[k]);
        if (c[k] < 0 || c[k] >= dim[k]) break;
      }
      if (bt < 0) return null;
      const a = I[bt * 3] * 3, b = I[bt * 3 + 1] * 3, e = I[bt * 3 + 2] * 3, w = 1 - bu - bv;
      return { p: madd(from, d, best), n: norm([0, 1, 2].map((k) => N[a + k] * w + N[b + k] * bu + N[e + k] * bv) as P3) };
    },
  };
}

/**
 * Conform a decal (built by `patch`) onto target geometry. The decal is centred at `at`,
 * projected along -dir, with `up` as its top.
 */
export function drape(decal: Geo, target: ReturnType<typeof projector>, at: V3, normal: V3, up: V3 = [0, 1, 0], lift = 0.0015): Geo {
  const N = norm(normal), X = norm(cross(up, N)), Y = cross(N, X);
  for (let i = 0; i < decal.count; i++) {
    const q = decal.p(i), base = madd(madd(at, X, q[0]), Y, q[1]);
    const h = target.hit(madd(base, N, 0.3), mul(N, -1));
    const n = h ? (dot(h.n, N) < 0 ? mul(h.n, -1) : h.n) : N, p = madd(h ? h.p : base, n, lift + q[2]);
    decal.pos.splice(i * 3, 3, ...p); decal.nrm.splice(i * 3, 3, ...n);
  }
  return decal;
}

/**
 * Catmull-Clark subdivision of a quad/polygon cage. Faces list vertex indices
 * counter-clockwise seen from outside. Returns smoothed Geo.
 */
export function subdivide(verts: readonly V3[], faces: readonly (readonly number[])[], levels = 2, o: { sharpBoundary?: boolean } = {}): Geo {
  let V: P3[] = verts.map((v) => [v[0], v[1], v[2]]), F: number[][] = faces.map((f) => [...f]);
  const lv = detail < 0.4 ? Math.min(levels, 1) : levels;
  for (let l = 0; l < lv; l++) {
    const FP = F.map((f) => centroid(f.map((i) => V[i])));
    const E = new Map<number, { a: number; b: number; f: number[]; i: number }>();
    const ek = (a: number, b: number) => (a < b ? a * 1e7 + b : b * 1e7 + a);
    const VF: number[][] = V.map(() => []), VE: { o: number; e: { f: number[] } }[][] = V.map(() => []);
    F.forEach((f, fi) => f.forEach((a, k) => {
      VF[a].push(fi);
      const b = f[(k + 1) % f.length], key = ek(a, b);
      let e = E.get(key);
      if (!e) { E.set(key, (e = { a, b, f: [], i: 0 })); VE[a].push({ o: b, e }); VE[b].push({ o: a, e }); }
      e.f.push(fi);
    }));
    const NV: P3[] = V.map((p, i) => {
      const bd = VE[i].filter((x) => x.e.f.length === 1);
      if (bd.length) return o.sharpBoundary ? p : bd.length === 2 ? add(mul(p, 0.75), mul(add(V[bd[0].o], V[bd[1].o]), 0.125)) : p;
      const n = VE[i].length; if (!n) return p;
      const fa = centroid(VF[i].map((f) => FP[f])), ra = centroid(VE[i].map((x) => mix3(p, V[x.o], 0.5)));
      return mul(add(add(fa, mul(ra, 2)), mul(p, n - 3)), 1 / n);
    });
    const fo = NV.length; NV.push(...FP);
    for (const e of E.values()) { e.i = NV.length; NV.push(e.f.length === 2 ? centroid([V[e.a], V[e.b], FP[e.f[0]], FP[e.f[1]]]) : mix3(V[e.a], V[e.b], 0.5)); }
    const NF: number[][] = [];
    F.forEach((f, fi) => f.forEach((a, k) => {
      const b = f[(k + 1) % f.length], c = f[(k + f.length - 1) % f.length];
      NF.push([a, E.get(ek(a, b))!.i, fo + fi, E.get(ek(c, a))!.i]);
    }));
    V = NV; F = NF;
  }
  const g = new Geo();
  for (const v of V) g.vertex(v, [0, 1, 0], v[2], v[1] + v[0]);
  for (const f of F) for (let k = 1; k < f.length - 1; k++) g.tri(f[0], f[k], f[k + 1]);
  return g.smoothNormals();
}

/** Give an open surface thickness: adds an offset back face and edge walls. */
export function solidify(g: Geo, t: number, o: { back?: boolean } = {}): Geo {
  // Weld positions to find the boundary.
  const key = (i: number) => `${Math.round(g.pos[i * 3] * 1e4)},${Math.round(g.pos[i * 3 + 1] * 1e4)},${Math.round(g.pos[i * 3 + 2] * 1e4)}`;
  const ids = new Map<string, number>(), w = Array.from({ length: g.count }, (_, i) => { const k = key(i); if (!ids.has(k)) ids.set(k, i); return ids.get(k)!; });
  const edges = new Map<number, [number, number, number]>();
  for (let i = 0; i < g.idx.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = w[g.idx[i + k]], b = w[g.idx[i + ((k + 1) % 3)]], c = w[g.idx[i + ((k + 2) % 3)]];
    const rk = b * 1e7 + a;
    if (edges.has(rk)) edges.delete(rk); else edges.set(a * 1e7 + b, [a, b, c]);
  }
  const out = g.clone(), back = g.clone().offset(-t).flip();
  if (o.back ?? true) out.merge(back);
  const walls = new Geo();
  let s = 0;
  for (const [a, b] of edges.values()) {
    const A = g.p(a), B = g.p(b), A2 = madd(A, g.n(a), -t), B2 = madd(B, g.n(b), -t);
    const n = norm(cross(sub(B, A), g.n(a))), l = len(sub(B, A));
    const i0 = walls.vertex(A, n, s, 0), i1 = walls.vertex(A2, n, s, t), i2 = walls.vertex(B2, n, s + l, t), i3 = walls.vertex(B, n, s + l, 0);
    walls.quad(i0, i1, i2, i3); s += l;
  }
  return out.merge(walls.smoothNormals(50));
}

// ---------- panelled bodies ----------
/** Extrude a side profile given in (z, y) across X from x0 to x1. */
export function slab(profileZY: readonly V2[], x0: number, x1: number, o: { bevel?: number; steps?: number; holes?: readonly (readonly V2[])[]; crease?: number } = {}): Geo {
  return extrude(profileZY.map(([z, y]) => [-z, y] as V2), x1 - x0, { ...o, holes: o.holes?.map((h) => h.map(([z, y]) => [-z, y] as V2)) }).frame([0, 0, -1], [0, 1, 0], [1, 0, 0], [x0, 0, 0]);
}

/** Corrugated sheet in XY facing +Z, ribs running along Y. Trapezoidal profile. */
export function corrugated(w: number, h: number, pitch = 0.07, depth = 0.012): Geo {
  const g = new Geo();
  const ribs = Math.max(1, Math.round(w / pitch)), p = w / ribs;
  if (detail < 0.3) return surface((u, v) => [(u - 0.5) * w, (v - 0.5) * h, depth / 2], 1, 1);
  const prof: V2[] = [[0, 0], [0.3, 0], [0.5, 1], [0.8, 1], [1, 0]];
  for (let i = 0; i < ribs; i++) for (let k = 0; k < 4; k++) {
    const x0 = -w / 2 + (i + prof[k][0]) * p, x1 = -w / 2 + (i + prof[k + 1][0]) * p, z0 = prof[k][1] * depth, z1 = prof[k + 1][1] * depth;
    const n = norm([-(z1 - z0), 0, x1 - x0]);
    const a = g.vertex([x0, -h / 2, z0], n, x0, -h / 2); g.vertex([x1, -h / 2, z1], n, x1, -h / 2); g.vertex([x1, h / 2, z1], n, x1, h / 2); g.vertex([x0, h / 2, z0], n, x0, h / 2);
    g.quad(a, a + 1, a + 2, a + 3);
  }
  return g.smoothNormals(25);
}

/** Signed distance to the nearest of several cuts along one coordinate; sign alternates between panels. */
export function shutCuts(x: number, cuts: readonly number[]): number {
  let k = 0, d = Infinity;
  for (const c of cuts) { if (x > c) k++; d = Math.min(d, Math.abs(x - c)); }
  return k % 2 ? -d : d;
}

export interface PanelOpts {
  /** Knot indices where faces meet at a crease. `true` creases every knot. */
  crease?: readonly number[] | true;
  /** Subdivisions across each face between knots. */
  across?: number | readonly number[];
  /** Outward bulge of each face as a fraction of its width (negative hollows it). */
  crown?: number | readonly number[];
  closed?: boolean;
  /** Outward direction at the middle of an open body. */
  face?: V3;
}

/**
 * Lofted body through densely sampled sections (equal knot counts), split into one Geo per
 * face j (knot j to j + 1). Every vertex carries uv = (face + fraction across, fraction along),
 * which survives transforms, so livery fields can follow the form. Creases keep hard normals;
 * other knots blend.
 */
export function panels(sections: readonly (readonly V3[])[], o: PanelOpts = {}): Geo[] {
  const closed = o.closed ?? true, m = sections[0].length, faces = closed ? m : m - 1, R = sections.length;
  const per = (x: number | readonly number[] | undefined, j: number, d: number) => (typeof x === 'number' ? x : x?.[j] ?? d);
  const hard = (j: number) => o.crease === true || (Array.isArray(o.crease) && o.crease.includes(j)) || (!closed && (j === 0 || j === m - 1));
  const im = Math.max(0, (R - 1) >> 1), r0 = sections[im], mc = centroid(r0);
  let score = 0;
  for (let j = 0; j < faces; j++) score += dot(cross(sub(r0[(j + 1) % m], r0[j]), sub(sections[im + 1][j], r0[j])), closed ? sub(mix3(r0[j], r0[(j + 1) % m], 0.5), mc) : o.face ?? [0, 1, 0]);
  const sgn = score < 0 ? -1 : 1;
  const out: Geo[] = [], W: number[] = [];
  for (let j = 0; j < faces; j++) {
    const n = segs(per(o.across, j, 1), 1), cr = per(o.crown, j, 0), g = new Geo();
    W.push(n + 1);
    sections.forEach((r, i) => {
      const A = r[j], B = r[(j + 1) % m], e = sub(B, A);
      const along = sub(sections[Math.min(R - 1, i + 1)][j], sections[Math.max(0, i - 1)][j]);
      const N = mul(norm(cross(e, along)), sgn * len(e) * cr);
      for (let k = 0; k <= n; k++) { const t = k / n; g.vertex(madd(mix3(A, B, t), N, 4 * t * (1 - t)), [0, 1, 0], j + t, i / (R - 1)); }
    });
    for (let i = 0; i < R - 1; i++) for (let k = 0; k < n; k++) {
      const a = i * (n + 1) + k;
      if (sgn > 0) g.quad(a, a + 1, a + n + 2, a + n + 1); else g.quad(a, a + n + 1, a + n + 2, a + 1);
    }
    g.smoothNormals();
    out.push(g);
  }
  for (let j = 0; j < m; j++) {
    if (hard(j)) continue;
    const a = out[(j + faces - 1) % faces], b = out[j], wa = W[(j + faces - 1) % faces], wb = W[j];
    for (let i = 0; i < R; i++) {
      const ia = i * wa + wa - 1, ib = i * wb, N = norm(add(a.n(ia), b.n(ib)));
      for (let k = 0; k < 3; k++) { a.nrm[ia * 3 + k] = N[k]; b.nrm[ib * 3 + k] = N[k]; }
    }
  }
  return out;
}

/** Recessed opening: walls running inward from `rim` (a closed loop) plus a floor. Faces the opening. */
export function recess(rim: readonly V3[], into: V3, depth: number, shrink = 0.92): { walls: Geo; floor: Geo } {
  const c = centroid(rim), inner = rim.map((p) => madd(mix3(c, p, shrink), into, depth)), walls = new Geo();
  let s = 0;
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length, A = rim[i], B = rim[j], C = inner[j], D = inner[i], l = len(sub(B, A));
    let n = norm(cross(sub(B, A), sub(D, A)));
    const flip = dot(n, sub(c, A)) < 0; if (flip) n = mul(n, -1);
    const k = walls.vertex(A, n, s, 0); walls.vertex(B, n, s + l, 0); walls.vertex(C, n, s + l, depth); walls.vertex(D, n, s, depth);
    if (flip) walls.quad(k, k + 3, k + 2, k + 1); else walls.quad(k, k + 1, k + 2, k + 3);
    s += l;
  }
  return { walls: walls.shade((_, __, uv) => 1 - 0.5 * (uv[1] / depth)), floor: cap(inner, mul(into, -1)) };
}

/** Flat polygon facing `toward`, optionally triangulated in its dominant plane. UV from `uv`. */
export function poly(pts: readonly V3[], toward: V3, uv: (p: V3, i: number) => V2 = (p) => [p[0] + p[2], p[1]]): Geo {
  const g = new Geo(), c = centroid(pts);
  let n: P3 = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) n = add(n, cross(sub(pts[i], c), sub(pts[(i + 1) % pts.length], c)));
  const flip = dot(n, toward) < 0;
  n = norm(flip ? mul(n, -1) : n);
  const t1 = perp(n), t2 = cross(n, t1);
  pts.forEach((p, i) => { const q = uv(p, i); g.vertex(p, n, q[0], q[1]); });
  const tris = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(dot(p, t1), dot(p, t2))), []);
  for (const [a, b, d] of tris) {
    const up = dot(cross(sub(pts[b], pts[a]), sub(pts[d], pts[a])), n) > 0;
    if (up) g.tri(a, b, d); else g.tri(a, d, b);
  }
  return g;
}

/**
 * Sampling helper for `panels`: `n` sections between the first and last station, shaped by
 * monotone curves. `f(z, values)` returns the (x, y) knots of that section.
 */
export function sections<K extends string>(zs: readonly number[], table: Record<K, readonly number[]>, n: number, f: (z: number, v: Record<K, number>) => readonly V2[], extra: readonly number[] = []): P3[][] {
  const S = stations(zs, table, { monotone: true }), N = segs(n, 3);
  const keys = Object.keys(S) as K[];
  const all = [...Array.from({ length: N + 1 }, (_, i) => mix(zs[0], zs[zs.length - 1], i / N)), ...extra].sort((p, q) => p - q);
  const keep = all.filter((z, i) => i === 0 || z - all[i - 1] > 0.003 || (i === all.length - 1));
  return keep.map((z) => {
    const v = {} as Record<K, number>;
    for (const k of keys) v[k] = S[k](z);
    return f(z, v).map(([x, y]) => [x, y, z] as P3);
  });
}

/** New Geo combining copies of the given ones. */
export const joined = (...g: Geo[]) => new Geo().merge(...g);
/** Box-projected UVs in metres (u along the body on its sides). */
export const boxUv = (g: Geo) => g.mapUv((p, _, n) => (Math.abs(n[1]) > 0.6 ? [p[2], p[0]] : Math.abs(n[0]) > 0.6 ? [p[2], p[1] + p[0] * 0.2] : [p[0], p[1]]));
/** Extrude a plan outline given in (x, z) upward from y0 to y1. */
export const planSlab = (pts: readonly V2[], y0: number, y1: number, o: { bevel?: number; steps?: number; holes?: readonly (readonly V2[])[] } = {}): Geo =>
  extrude(pts.map(([x, z]) => [x, -z] as V2), y1 - y0, { bevel: 0.004, steps: 1, ...o, holes: o.holes?.map((h) => h.map(([x, z]) => [x, -z] as V2)) }).frame([1, 0, 0], [0, 0, -1], [0, 1, 0], [0, y0, 0]);
export const linspace = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
