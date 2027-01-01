import type { MeshBuilder, Surface, Vec3 } from '../_kit/kit';

export type V3 = [number, number, number];
export const sub = (a: Vec3, b: Vec3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lrp = (a: Vec3, b: Vec3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface SkinOpts {
  /** Per-vertex uv; defaults to cumulative metres. */
  uv?: (i: number, j: number) => readonly [number, number];
  skip?: (i: number, j: number) => boolean;
  /** Normal hint for orientation; the skin is flipped if it faces away. */
  outward?: (p: Vec3) => Vec3;
  closeJ?: boolean;
  surfaceAt?: (i: number, j: number, which: 0 | 1) => Surface | null;
}

export function skinNormals(P: Vec3[][], closeJ = false, outward?: (p: Vec3) => Vec3): { N: V3[][]; flip: boolean } {
  const ni = P.length, nj = P[0].length;
  const N: V3[][] = [];
  let score = 0;
  for (let i = 0; i < ni; i++) {
    const row: V3[] = [];
    for (let j = 0; j < nj; j++) {
      const j0 = closeJ ? (j - 1 + nj - 1) % (nj - 1) : Math.max(0, j - 1), j1 = closeJ ? (j + 1) % (nj - 1) : Math.min(nj - 1, j + 1);
      const i0 = Math.max(0, i - 1), i1 = Math.min(ni - 1, i + 1);
      let di = sub(P[i1][j], P[i0][j]);
      if (len(di) < 1e-4) { const k = j < nj - 2 ? j + 1 : j - 1; di = sub(P[i1][k], P[i0][k]); }
      const n = norm(cross(di, sub(P[i][j1], P[i][j0])));
      if (outward) score += dot(n, outward(P[i][j]));
      row.push(n);
    }
    N.push(row);
  }
  const flip = score < 0;
  if (flip) for (const r of N) for (const n of r) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
  return { N, flip };
}

/** Smooth skin over P[i][j]. */
export function skin(b: MeshBuilder, s: Surface | null, P: Vec3[][], o: SkinOpts = {}) {
  const ni = P.length, nj = P[0].length;
  if (ni < 2 || nj < 2) return;
  const { N, flip } = skinNormals(P, o.closeJ, o.outward);
  let uv = o.uv;
  if (!uv) {
    const V: number[][] = P.map((r) => { const a = [0]; for (let j = 1; j < nj; j++) a.push(a[j - 1] + len(sub(r[j], r[j - 1]))); return a; });
    const U: number[][] = [P[0].map(() => 0)];
    for (let i = 1; i < ni; i++) U.push(P[i].map((p, j) => U[i - 1][j] + len(sub(p, P[i - 1][j]))));
    uv = (i, j) => [U[i][j], V[i][j]];
  }
  type Tri = [number, number, number, number, number, number];
  const groups = new Map<Surface, Tri[]>();
  const put = (sf: Surface | null, t: Tri) => { if (!sf) return; let g = groups.get(sf); if (!g) groups.set(sf, (g = [])); g.push(t); };
  const split = o.surfaceAt || !s;
  if (!split) {
    b.begin(s!);
    const id = P.map((r, i) => r.map((p, j) => { const n = N[i][j], t = uv!(i, j); return b.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); }));
    for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
      if (o.skip?.(i, j)) continue;
      const a = id[i][j], c = id[i + 1][j], d = id[i + 1][j + 1], e = id[i][j + 1];
      if (flip) { b.tri(a, d, c); b.tri(a, e, d); } else { b.tri(a, c, d); b.tri(a, d, e); }
    }
    return;
  }
  for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
    if (o.skip?.(i, j)) continue;
    put(o.surfaceAt!(i, j, 0), [i, j, i + 1, j, i + 1, j + 1]);
    put(o.surfaceAt!(i, j, 1), [i, j, i + 1, j + 1, i, j + 1]);
  }
  for (const [sf, tris] of groups) {
    b.begin(sf);
    const cache = new Map<number, number>();
    const v = (i: number, j: number) => {
      const k = i * nj + j; let id = cache.get(k);
      if (id === undefined) { const p = P[i][j], n = N[i][j], t = uv!(i, j); id = b.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); cache.set(k, id); }
      return id;
    };
    for (const t of tris) { const a = v(t[0], t[1]), c = v(t[2], t[3]), d = v(t[4], t[5]); if (flip) b.tri(a, d, c); else b.tri(a, c, d); }
  }
}

/** Flat-faced section swept through stations. Each station gives a centre, side axis and up axis. */
export function section(b: MeshBuilder, s: Surface, st: { p: Vec3; r: Vec3; u: Vec3; hw: number; hd: number; v?: number }[], prof: readonly (readonly [number, number])[], open = false, caps = false) {
  if (st.length < 2) return;
  b.begin(s);
  const E = open ? prof.length - 1 : prof.length;
  const at = (k: number, m: number): V3 => { const q = st[k], f = prof[m % prof.length]; return add(add(q.p, q.r, f[0] * q.hw), q.u, f[1] * q.hd); };
  let area = 0;
  for (let m = 0; m < prof.length; m++) { const f = prof[m], g = prof[(m + 1) % prof.length]; area += f[0] * g[1] - g[0] * f[1]; }
  const sg = area < 0 && !open ? -1 : 1;
  const ccw = dot(cross(st[0].r, st[0].u), sub(st[1].p, st[0].p)) * sg > 0;
  for (let m = 0; m < E; m++) {
    const f = prof[m], g = prof[(m + 1) % prof.length];
    let A = -1, B = -1, along = 0;
    for (let k = 0; k < st.length; k++) {
      const q = st[k];
      if (k) along += len(sub(q.p, st[k - 1].p));
      const ex = ((g[0] - f[0]) * q.hw), ey = ((g[1] - f[1]) * q.hd);
      const n = norm(add(add([0, 0, 0], q.r, ey * sg), q.u, -ex * sg));
      const a = at(k, m), c = at(k, m + 1), v = q.v ?? along;
      const i0 = b.vert(a[0], a[1], a[2], n[0], n[1], n[2], 0, v), i1 = b.vert(c[0], c[1], c[2], n[0], n[1], n[2], Math.hypot(ex, ey), v);
      if (k) { if (ccw) { b.tri(A, B, i1); b.tri(A, i1, i0); } else { b.tri(A, i1, B); b.tri(A, i0, i1); } }
      A = i0; B = i1;
    }
  }
  if (caps) for (const k of [0, st.length - 1]) {
    const t = norm(k ? sub(st[k].p, st[k - 1].p) : sub(st[0].p, st[1].p));
    plate(b, s, prof.map((_, m) => at(k, m)), t);
  }
}

/** Flat convex polygon facing along hint. */
export function plate(b: MeshBuilder, s: Surface, pts: Vec3[], hint: Vec3) {
  let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  if (pts.length > 3) n = norm(cross(sub(pts[2], pts[0]), sub(pts[3], pts[1])));
  const flip = dot(n, hint) < 0;
  if (flip) n = [-n[0], -n[1], -n[2]];
  b.begin(s);
  const ax = Math.abs(n[1]) > 0.7;
  const id = pts.map((p) => b.vert(p[0], p[1], p[2], n[0], n[1], n[2], ax ? p[0] : p[0] * n[2] - p[2] * n[0], ax ? p[2] : p[1]));
  for (let i = 1; i < id.length - 1; i++) if (flip) b.tri(id[0], id[i + 1], id[i]); else b.tri(id[0], id[i], id[i + 1]);
}

/** Cheap triangular rod. */
export function rod(b: MeshBuilder, s: Surface, a: Vec3, c: Vec3, r: number) {
  const t = norm(sub(c, a));
  const x = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = cross(t, x), L = len(sub(c, a));
  b.begin(s);
  const ids: number[] = [];
  for (let k = 0; k < 3; k++) {
    const an = (k * 2.0944), n = add(add([0, 0, 0], x, Math.cos(an)), y, Math.sin(an));
    const p = add(a, n, r), q = add(c, n, r);
    ids.push(b.vert(p[0], p[1], p[2], n[0], n[1], n[2], k * r, 0), b.vert(q[0], q[1], q[2], n[0], n[1], n[2], k * r, L));
  }
  for (let k = 0; k < 3; k++) { const i = k * 2, j = ((k + 1) % 3) * 2; b.tri(ids[i], ids[j], ids[j + 1]); b.tri(ids[i], ids[j + 1], ids[i + 1]); }
}

/** Lumpy blob for foliage and boulders. */
export function blob(b: MeshBuilder, s: Surface, c: Vec3, r: Vec3, n = 6, lump = 0.25, seed = 0, cut = 0.5) {
  const P: V3[][] = [];
  const nv = Math.max(3, Math.round(n * 0.6));
  for (let i = 0; i <= nv; i++) {
    const ph = -Math.PI / 2 * (cut > 0 ? 1 - cut : 1) + (i / nv) * (Math.PI - (Math.PI / 2) * cut);
    const row: V3[] = [];
    for (let j = 0; j <= n; j++) {
      const th = ((j % n) / n) * Math.PI * 2 + seed;
      const k = i === nv || i === 0 ? 1 : 1 + lump * (Math.sin(seed * 3.1 + (j % n) * 2.3 + i * 1.7) * 0.6 + Math.sin(seed * 7.3 + (j % n) * 5.1 - i * 2.9) * 0.4);
      row.push([c[0] + Math.cos(ph) * Math.cos(th) * r[0] * k, c[1] + Math.sin(ph) * r[1] * k, c[2] + Math.cos(ph) * Math.sin(th) * r[2] * k]);
    }
    P.push(row);
  }
  skin(b, s, P, { closeJ: true, outward: (p) => sub(p, c) });
}
