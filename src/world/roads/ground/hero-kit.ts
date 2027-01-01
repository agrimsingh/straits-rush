import { hash, lerp } from '../kit/geom';
import { MeshBuilder, type MeshData } from '../kit/mesh';
import type { Flat2 } from '../kit/types';
import { H, H_GLOW, use, type Tint } from './hero-surf';

/** A path sampled for masonry: positions and unit normals pointing left of travel. */
export class Track {
  readonly cum: number[] = [0];
  readonly len: number;
  private nx: number[] = []; private nz: number[] = [];
  constructor(readonly pts: Flat2, readonly closed = false) {
    const n = pts.length / 2, P = (i: number) => { const k = closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)); return [pts[k * 2], pts[k * 2 + 1]]; };
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) { const a = P(i), b = P(i + 1); this.cum.push(this.cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    this.len = this.cum[segs];
    for (let i = 0; i < n; i++) {
      const a = P(i - 1), c = P(i), b = P(i + 1);
      let ux = c[0] - a[0], uz = c[1] - a[1], vx = b[0] - c[0], vz = b[1] - c[1];
      const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
      if (lu > 1e-6) { ux /= lu; uz /= lu; } else { ux = vx / (lv || 1); uz = vz / (lv || 1); }
      if (lv > 1e-6) { vx /= lv; vz /= lv; } else { vx = ux; vz = uz; }
      let tx = ux + vx, tz = uz + vz; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const k = 1 / Math.max(0.5, tx * ux + tz * uz);
      this.nx.push(tz * k); this.nz.push(-tx * k);
    }
  }
  /** [x, z, nx, nz] at distance s. */
  at(s: number): number[] {
    const n = this.pts.length / 2, c = this.cum;
    s = this.closed ? ((s % this.len) + this.len) % this.len : Math.max(0, Math.min(this.len, s));
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (c[mid] <= s) lo = mid; else hi = mid; }
    const i = lo, j = (lo + 1) % n, t = (s - c[lo]) / (c[hi] - c[lo] || 1), p = this.pts;
    return [lerp(p[i * 2], p[j * 2], t), lerp(p[i * 2 + 1], p[j * 2 + 1], t), lerp(this.nx[i], this.nx[j], t), lerp(this.nz[i], this.nz[j], t)];
  }
  /** Stations from s0 to s1, keeping the path's own corners. */
  span(s0: number, s1: number): number[] {
    const o = [s0];
    for (const c of this.cum) if (c > s0 + 0.02 && c < s1 - 0.02) o.push(c);
    o.push(s1);
    return o;
  }
  pos(s: number, l: number, y: number) { const q = this.at(s); return [q[0] + q[2] * l, y, q[1] + q[3] * l]; }
}

/** Quad with per-corner occlusion and extra; faces toward (hx, hy, hz). */
export function quad(m: MeshBuilder, a: number[], b: number[], c: number[], d: number[], hx: number, hy: number, hz: number, uv: number[], ao?: number[], ex?: number[]) {
  const ex0 = c[0] - a[0], ey0 = c[1] - a[1], ez0 = c[2] - a[2], fx = d[0] - b[0], fy = d[1] - b[1], fz = d[2] - b[2];
  let nx = ey0 * fz - ez0 * fy, ny = ez0 * fx - ex0 * fz, nz = ex0 * fy - ey0 * fx;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-10) return;
  const f = nx * hx + ny * hy + nz * hz < 0 ? -1 : 1; nx *= f / l; ny *= f / l; nz *= f / l;
  const A = m.ao, G = m.glow, i = m.vertexCount, P = [a, b, c, d];
  for (let k = 0; k < 4; k++) {
    if (ao) m.ao = A * ao[k];
    if (ex) m.glow = ex[k];
    m.v(P[k][0], P[k][1], P[k][2], nx, ny, nz, uv[k * 2], uv[k * 2 + 1]);
  }
  m.ao = A; m.glow = G;
  if (f > 0) { m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3); } else { m.tri(i, i + 2, i + 1); m.tri(i, i + 3, i + 2); }
}

export interface ExtrudeOpts { caps?: boolean; foot?: number; uo?: number; ao?: number[]; base?: (s: number) => number; smooth?: boolean }

/**
 * Extrude a section [[lat, y], ...] from right to left over the top between s0 and s1.
 * `foot` is the height grime is measured from; `base` lifts the section along the path.
 */
export function extrude(m: MeshBuilder, T: Track, s0: number, s1: number, prof: number[][], o: ExtrudeOpts = {}) {
  const S = T.span(s0, s1), Q = S.map((s) => T.at(s)), B = S.map((s) => (o.base ? o.base(s) : 0));
  const foot = o.foot ?? 0, uo = o.uo ?? 0;
  const P = (i: number, k: number) => [Q[i][0] + Q[i][2] * prof[k][0], B[i] + prof[k][1], Q[i][1] + Q[i][3] * prof[k][0]];
  let run = 0;
  for (let k = 0; k + 1 < prof.length; k++) {
    const dl = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1], L = Math.hypot(dl, dy);
    if (L < 1e-5) continue;
    const nl = -dy / L, ny = dl / L, a0 = o.ao?.[k] ?? 1, a1 = o.ao?.[k + 1] ?? 1;
    const e0 = prof[k][1] - foot, e1 = prof[k + 1][1] - foot;
    for (let i = 0; i + 1 < S.length; i++) {
      const u0 = S[i] + uo, u1 = S[i + 1] + uo;
      quad(m, P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1), Q[i][2] * nl, ny, Q[i][3] * nl, [u0, run + uo, u1, run + uo, u1, run + L + uo, u0, run + L + uo], [a0, a0, a1, a1], [e0, e0, e1, e1]);
    }
    run += L;
  }
  if (o.caps === false) return;
  const lo = Math.min(...prof.map((p) => p[1]));
  for (const [i, sg] of [[0, -1], [S.length - 1, 1]]) {
    const q = Q[i], tx = -q[3] * sg, tz = q[2] * sg;
    for (let k = 0; k + 1 < prof.length; k++) {
      const [l0, y0] = prof[k], [l1, y1] = prof[k + 1];
      if (l1 - l0 < 1e-4) continue;
      const at = (l: number, y: number) => [q[0] + q[2] * l, B[i] + y, q[1] + q[3] * l];
      quad(m, at(l0, lo), at(l1, lo), at(l1, y1), at(l0, y0), tx, 0, tz, [l0 + uo, lo, l1 + uo, lo, l1 + uo, y1, l0 + uo, y0], undefined, [lo - foot, lo - foot, y1 - foot, y0 - foot]);
    }
  }
}

/** Chamfered rectangular section. */
export const chamfer = (l0: number, l1: number, y0: number, y1: number, c = 0.02, under = false) =>
  under ? [[l0 + c, y0], [l0, y0 + c], [l0, y1 - c], [l0 + c, y1], [l1 - c, y1], [l1, y1 - c], [l1, y0 + c], [l1 - c, y0]]
    : [[l0, y0], [l0, y1 - c], [l0 + c, y1], [l1 - c, y1], [l1, y1 - c], [l1, y0]];

/** Split [s0, s1] into units near `len`, with an optional half-unit start. */
export function units(s0: number, s1: number, len: number, half = false) {
  const n = Math.max(1, Math.round((s1 - s0) / len)), u = (s1 - s0) / n, out: [number, number][] = [];
  let a = s0;
  if (half && n > 1) { out.push([a, a + u / 2]); a += u / 2; }
  while (a < s1 - u * 0.75) { out.push([a, a + u]); a += u; }
  out.push([a, s1]);
  return out;
}

const scale = (t: Tint, k: number): Tint => (typeof t === 'number' ? t * k : [t[0] * k, t[1] * k, t[2] * k]);

/** A run of separate chamfered units (copings, kerbs, treads). */
export function course(m: MeshBuilder, T: Track, s0: number, s1: number, prof: number[][], id: number, len: number, o: ExtrudeOpts & { tint?: Tint; seed?: number; vary?: number; gap?: number; half?: boolean } = {}) {
  const g = (o.gap ?? 0.008) / 2, seed = o.seed ?? 0;
  units(s0, s1, len, o.half).forEach(([a, b], i) => {
    use(m, id, scale(o.tint ?? 1, 1 + (hash(seed * 977 + i, 5) - 0.5) * (o.vary ?? 0.14)));
    extrude(m, T, a + g, b - g, prof, { ...o, uo: hash(seed * 977 + i, 6) * 9 });
  });
}

/**
 * One bevelled facing block on a wall. `side` -1 faces right of travel, +1 left. `l` is the face plane.
 */
export function block(m: MeshBuilder, T: Track, s0: number, s1: number, l: number, side: number, y0: number, y1: number, depth: number, bev: number, foot: number, uo: number, ends = true) {
  const A = T.at(s0), B = T.at(s1), C = T.at(s0 + bev), D = T.at(s1 - bev);
  const P = (q: number[], d: number, y: number) => [q[0] + q[2] * (l - side * d), y, q[1] + q[3] * (l - side * d)];
  const ox = A[2] * side, oz = A[3] * side, tx = -A[3], tz = A[2];
  const f0 = P(C, 0, y0 + bev), f1 = P(D, 0, y0 + bev), f2 = P(D, 0, y1 - bev), f3 = P(C, 0, y1 - bev);
  const b0 = P(A, depth, y0), b1 = P(B, depth, y0), b2 = P(B, depth, y1), b3 = P(A, depth, y1);
  const u0 = s0 + uo, u1 = s1 + uo, v0 = y0 + uo, v1 = y1 + uo, e0 = y0 - foot, e1 = y1 - foot;
  quad(m, f0, f1, f2, f3, ox, 0, oz, [u0, v0, u1, v0, u1, v1, u0, v1], undefined, [e0, e0, e1, e1]);
  const r = 0.55;
  quad(m, b0, b1, f1, f0, ox, -1, oz, [u0, v0 - bev, u1, v0 - bev, u1, v0, u0, v0], [r, r, 1, 1], [e0, e0, e0, e0]);
  quad(m, f3, f2, b2, b3, ox, 1, oz, [u0, v1, u1, v1, u1, v1 + bev, u0, v1 + bev], [1, 1, r, r], [e1, e1, e1, e1]);
  if (ends) {
    quad(m, b0, f0, f3, b3, ox - tx, 0, oz - tz, [u0 - bev, v0, u0, v0, u0, v1, u0 - bev, v1], [r, 1, 1, r], [e0, e0, e1, e1]);
    quad(m, f1, b1, b2, f2, ox + tx, 0, oz + tz, [u1, v0, u1 + bev, v0, u1 + bev, v1, u1, v1], [1, r, r, 1], [e0, e0, e1, e1]);
  }
}

export interface MasonryOpts { id?: number; tint?: Tint; course?: number; len?: number; depth?: number; seed?: number; vary?: number; foot?: number; jitter?: number; cheap?: boolean; backing?: boolean; ends?: boolean }

/** Coursed masonry facing between heights y0 and y1 over a recessed mortar backing. */
export function masonry(m: MeshBuilder, T: Track, s0: number, s1: number, l: number, side: number, y0: number, y1: number, o: MasonryOpts = {}) {
  const id = o.id ?? H.ashlar, depth = o.depth ?? 0.02, seed = o.seed ?? 0, foot = o.foot ?? y0, tint = o.tint ?? 1;
  const S = T.span(s0, s1);
  if (o.cheap) {
    use(m, id === H.seawall ? H.coursesWet : id === H.ashlar ? H.courses : id, tint);
    for (let i = 0; i + 1 < S.length; i++) {
      const q = T.at(S[i]);
      quad(m, T.pos(S[i], l, y0), T.pos(S[i + 1], l, y0), T.pos(S[i + 1], l, y1), T.pos(S[i], l, y1), q[2] * side, 0, q[3] * side, [S[i], y0, S[i + 1], y0, S[i + 1], y1, S[i], y1], [0.8, 0.8, 1, 1], [y0 - foot, y0 - foot, y1 - foot, y1 - foot]);
    }
    return;
  }
  const back = l - side * (depth + 0.004);
  // split at bends so no block cuts across a corner
  for (let i = 1; i + 1 < S.length; i++) {
    const p = T.at(S[i - 1]), c = T.at(S[i]), n = T.at(S[i + 1]);
    const ux = c[0] - p[0], uz = c[1] - p[1], vx = n[0] - c[0], vz = n[1] - c[1];
    if ((ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1) < 0.9995) {
      masonry(m, T, s0, S[i], l, side, y0, y1, o);
      masonry(m, T, S[i], s1, l, side, y0, y1, { ...o, seed: seed + 101 });
      return;
    }
  }
  const rows = Math.max(1, Math.round((y1 - y0) / (o.course ?? 0.3))), h = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    units(s0, s1, o.len ?? 0.9, r % 2 === 1).forEach(([a, b], i) => {
      // each backing piece follows its own block's chord, so bends never swallow a face
      const q = T.at(a);
      use(m, id === H.seawall || id === H.concreteWet ? H.mortarWet : H.mortar, 1, 0.6);
      if (o.backing !== false) quad(m, T.pos(a, back, y0 + r * h), T.pos(b, back, y0 + r * h), T.pos(b, back, y0 + (r + 1) * h), T.pos(a, back, y0 + (r + 1) * h), q[2] * side, 0, q[3] * side, [a, y0 + r * h, b, y0 + r * h, b, y0 + (r + 1) * h, a, y0 + (r + 1) * h]);
      const k = seed * 7919 + r * 131 + i;
      use(m, id, scale(tint, 1 + (hash(k, 1) - 0.5) * (o.vary ?? 0.2)), r === 0 ? 0.92 : 1);
      const out = (hash(k, 2) - 0.5) * (o.jitter ?? 0.008);
      block(m, T, a + 0.005, b - 0.005, l + side * out, side, y0 + r * h + 0.005, y0 + (r + 1) * h - 0.005, depth + out, Math.min(0.018, h * 0.08), foot, hash(k, 3) * 11, o.ends ?? true);
    });
  }
}

/** Solid chamfered block centred at (x, z), long axis along (dx, dz). */
export function slab(m: MeshBuilder, x: number, z: number, dx: number, dz: number, len: number, wid: number, y0: number, y1: number, c = 0.02, foot = y0) {
  const T = new Track([x - (dx * len) / 2, z - (dz * len) / 2, x + (dx * len) / 2, z + (dz * len) / 2]);
  extrude(m, T, 0, len, chamfer(-wid / 2, wid / 2, y0, y1, c), { foot, uo: (x * 0.37 + z * 0.61) % 7 });
}

export const circle = (x: number, z: number, r: number, n = 24, a0 = 0): Flat2 => {
  const o: number[] = [];
  // counter-clockwise from above, so the left normal points inward
  for (let i = 0; i < n; i++) { const a = a0 - (i / n) * Math.PI * 2; o.push(x + Math.cos(a) * r, z + Math.sin(a) * r); }
  return o;
};

/** Lathe around a vertical axis; prof = [[r, y], ...] from bottom outside upward. */
export function lathe(m: MeshBuilder, x: number, y: number, z: number, prof: number[][], n = 16) {
  for (let k = 0; k + 1 < prof.length; k++) {
    const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], dr = r1 - r0, dy = y1 - y0, L = Math.hypot(dr, dy) || 1;
    const nr = dy / L, ny = -dr / L, b = m.vertexCount;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      m.v(x + c * r0, y + y0, z + s * r0, c * nr, ny, s * nr, a * r0, y0);
      m.v(x + c * r1, y + y1, z + s * r1, c * nr, ny, s * nr, a * r1, y1);
      if (i < n) { const q = b + i * 2; m.tri(q, q + 1, q + 3); m.tri(q, q + 3, q + 2); }
    }
  }
}

/** Flat disc facing up. */
export function disc(m: MeshBuilder, x: number, y: number, z: number, r: number, n = 20) {
  const c = m.v(x, y, z, 0, 1, 0, x, z);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    m.v(px, y, pz, 0, 1, 0, px, pz);
    if (i < n) m.tri(c, c + 2 + i, c + 1 + i);
  }
}

/** Side of the chunks that switch detail independently. */
export const CHUNK = 64;
export interface Chunk { x: number; z: number; near: MeshBuilder; far: MeshBuilder; half: number; lit: [number, number][]; litFar: [number, number][] }

/** Collects built work per chunk at two levels of detail. */
export class Chunks {
  readonly map = new Map<number, Chunk>();
  /** Triangles of near detail built so far. */
  used = 0;
  constructor(readonly detail: boolean, readonly size = CHUNK) {}
  /** Build one object into its chunk. `make` is called once per level with `cheap`. */
  add(x: number, z: number, make: (m: MeshBuilder, cheap: boolean) => void, lit = false) {
    const S = this.size, i = Math.floor(x / S), j = Math.floor(z / S), k = i * 1000 + j;
    let c = this.map.get(k);
    if (!c) this.map.set(k, (c = { x: (i + 0.5) * S, z: (j + 0.5) * S, near: new MeshBuilder(), far: new MeshBuilder(), half: S / 2, lit: [], litFar: [] }));
    if (this.detail) {
      const v = c.near.vertexCount, t = c.near.triCount;
      make(c.near, false);
      this.used += c.near.triCount - t;
      if (lit) c.lit.push([v, c.near.vertexCount]);
    }
    const v = c.far.vertexCount;
    make(c.far, true);
    if (lit) c.litFar.push([v, c.far.vertexCount]);
  }
}

/** Finished mesh of one level of a chunk. */
export function chunkMesh(c: Chunk, near: boolean): MeshData {
  const d = (near ? c.near : c.far).build();
  for (const [a, b] of near ? c.lit : c.litFar) for (let i = a; i < b; i++) d.surf[i * 2] += H_GLOW;
  return d;
}
