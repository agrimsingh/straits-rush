// Shared meshing helpers for understory generators. Pure TypeScript.
import { GeoBuilder, Rng, add, anyPerp, clamp01, cross, dot, len, madd, mix, mul, norm, rotate, sub, type Surf, type V3 } from '../../core/build';
import type { AtlasCell, AtlasManifest } from '../../core/model';
import fallback from './manifest.json';

export const ATLAS = 'understory/leaves';
export type Manifest = AtlasManifest & { cellStats?: Record<string, { cover: number; mean: V3 }> };
export const FALLBACK = fallback as unknown as Manifest;

export const UP: V3 = [0, 1, 0];
export const TAU = Math.PI * 2;
export const GOLD = 2.39996;
/** Direction at azimuth a and elevation e above horizontal. */
export const az = (a: number, e = 0): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface Vol { c: V3; r: V3 }

export class Kit {
  g = new GeoBuilder();
  H = 1.5;
  /** Volume that bends normals outward. */
  vol: Vol = { c: [0, 0.5, 0], r: [1, 1, 1] };
  /** Optional custom outward field. */
  field?: (p: V3) => V3;
  bendAt: (p: V3) => number = (p) => clamp01(p[1] / this.H);
  floor = 0.02;
  tint: V3 = [1, 1, 1];
  phase = 0;
  ao = 1;
  /** Economy mode for beds made of many small components. */
  cheap = false;
  private nc = 0;
  
  constructor(public lod: number, public man: Manifest, public seed: string) {}

  r(salt: string | number) { return new Rng(`${this.seed}/${salt}`); }
  /** Pick the LOD0, LOD1 or LOD2 value. */
  L<T>(a: T, b: T, c: T): T { return this.lod === 0 ? a : this.lod === 1 ? b : c; }
  cell(n: string): AtlasCell { const c = this.man.cells[n]; if (!c) throw new Error('missing cell ' + n); return c; }
  /** Keep every `stride`-th element at coarser LODs. */
  keep(i: number, b = 3, c = 8) { return this.lod === 0 || i % (this.lod === 1 ? b : c) === 0; }
  vary(r: Rng, base: V3 = [1, 1, 1], k = 1): V3 {
    const v = 1 + r.gauss() * 0.08 * k, h = r.gauss() * 0.07 * k;
    return [base[0] * v * (1 + h), base[1] * v, base[2] * v * (1 - h)];
  }
  branch(r: Rng, base: V3 = [1, 1, 1]) { this.phase = r.next(); this.tint = this.vary(r, base); }

  out(p: V3): V3 {
    if (this.field) return this.field(p);
    const { c, r } = this.vol, d: V3 = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]];
    return norm([d[0], d[1] + 0.55, d[2]]);
  }
  surf(p: V3, reach: number, osc = 1, fl = 0.5): Surf {
    return { tint: this.tint, ao: this.ao * (0.85 + 0.15 * reach), bend: this.bendAt(p), phase: this.phase, flutter: reach * fl, osc: reach * osc };
  }
  place(p: V3): V3 { return p[1] < this.floor ? [p[0], this.floor, p[2]] : p; }

  /**
   * Spray card growing from `at` along `dir`, facing roughly `face`.
   * LOD0 cards get a centre ridge so they hold volume.
   */
  spray(name: string, at: V3, dir: V3, face: V3, r: Rng, size: number, o: { ridge?: boolean; tilt?: number; centred?: boolean; osc?: number } = {}) {
    const c = this.cell(name);
    const up = norm(dir);
    let right = cross(up, face);
    right = len(right) < 1e-3 ? anyPerp(up) : norm(right);
    const n = cross(right, up);
    const k = size / Math.max(c.sizeM[0], c.sizeM[1]);
    const w = c.sizeM[0] * k, h = c.sizeM[1] * k;
    const ps = c.pivot[0], pt = o.centred ? 0.5 : c.pivot[1];
    const mir = r.chance(0.5) ? -1 : 1;
    const jit = r.dir(), tk = o.tilt ?? 0.45;
    const [u0, v0, u1, v1] = c.rect;
    const O = c.outline!;
    const sg = dot(n, this.out(madd(at, up, h * 0.4))) < 0 ? -1 : 1;
    const fn = mul(n, sg);
    const ridge = this.lod === 0 && o.ridge !== false && O.length === 6 && (!this.cheap || this.nc++ % 4 === 0) ? h * 0.09 : 0;
    const P = (s: number, t: number, lift = 0) => this.place(madd(madd(madd(at, right, (s - ps) * w * mir), up, (t - pt) * h), fn, lift));
    const V = (s: number, t: number, lift = 0, reach = 0) => {
      const p = P(s, t, lift);
      let on = this.out(p);
      if (ridge) on = madd(on, right, (s - 0.5) * mir * 0.5);
      const nn = norm(madd(madd(on, fn, tk), jit, 0.18));
      return this.g.vert(p, nn, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, this.surf(p, reach, o.osc ?? 0.8));
    };
    const t0 = O[0][1], t1 = O[2][1], tm = O[1][1];
    const rc = (t: number) => clamp01((t - pt) / Math.max(0.2, t1 - pt));
    const ids: number[] = [];
    const order = mir > 0 ? O.map((_, i) => i) : O.map((_, i) => i).reverse();
    if (ridge) {
      // outline: bottom-right, mid-right, top-right, top-left, mid-left, bottom-left
      for (const [s, t] of O) ids.push(V(s, t, 0, 0.3 + 0.7 * rc(t)));
      const m = V(0.5, tm, ridge, 0.4);
      for (let i = 0; i < 6; i++) mir > 0 ? this.g.tri(m, ids[i], ids[(i + 1) % 6]) : this.g.tri(m, ids[(i + 1) % 6], ids[i]);
    } else if (this.lod === 2 && O.length === 6) {
      // Collapse to the cheapest enclosing quad.
      const q: [number, number][] = [[Math.max(O[0][0], O[1][0], O[2][0]), t0], [Math.max(O[0][0], O[1][0], O[2][0]), t1], [Math.min(O[3][0], O[4][0], O[5][0]), t1], [Math.min(O[3][0], O[4][0], O[5][0]), t0]];
      for (const [s, t] of q) ids.push(V(s, t, 0, rc(t)));
      mir > 0 ? this.g.quad(ids[0], ids[1], ids[2], ids[3]) : this.g.quad(ids[3], ids[2], ids[1], ids[0]);
    } else {
      for (const i of order) ids.push(V(O[i][0], O[i][1], 0, 0.2 + 0.8 * rc(O[i][1])));
      for (let i = 1; i < ids.length - 1; i++) this.g.tri(ids[0], ids[i], ids[i + 1]);
    }
  }

  /**
   * Bent panel over a cell's content box, used for solid cores. `at(u, v)` maps 0..1 to model space;
   * `crop` trims the ragged rim so panels overlap solidly.
   */
  panel(name: string, cols: number, rows: number, at: (u: number, v: number) => V3, crop: [number, number, number, number] = [0, 0, 1, 1], flip = false) {
    const c = this.cell(name), O = c.outline!;
    let s0 = 1, s1 = 0, t0 = 1, t1 = 0;
    for (const [s, t] of O) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const [u0, v0, u1, v1] = c.rect, base = this.g.count;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const u = i / cols, v = j / rows, p = this.place(at(u, v));
      const cu = crop[0] + (crop[2] - crop[0]) * (flip ? 1 - u : u), cv = crop[1] + (crop[3] - crop[1]) * v;
      const s = s0 + (s1 - s0) * cu, t = t0 + (t1 - t0) * cv;
      this.g.vert(p, this.out(p), u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, this.surf(p, 0.2, 0.3, 0));
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const q = base + j * (cols + 1) + i; this.g.quad(q, q + 1, q + cols + 2, q + cols + 1); }
  }

  /** Natural size of a cell in metres. */
  nat(name: string) { const c = this.cell(name); return Math.max(c.sizeM[0], c.sizeM[1]); }

  /** LOD-aware spray: same placement at LOD0, enlarged distant composite or enlarged cell later. */
  tuft(name: string, at: V3, dir: V3, face: V3, r: Rng, scale = 1, lodName = name, o: { ridge?: boolean; centre?: V3; max?: number } = {}) {
    const s0 = this.nat(name) * scale;
    if (this.lod === 0) return this.spray(name, at, dir, face, r, s0, { ridge: o.ridge });
    const ln = 'lod-cluster.' + lodName, use = this.man.cells[ln] ? ln : name;
    let size = s0 * (this.lod === 1 ? 1.55 : 2.4);
    if (o.max) size = Math.min(size, o.max);
    const c = o.centre ?? madd(at, norm(dir), s0 * 0.5);
    this.spray(use, c, dir, face, r, size, { centred: true });
  }

  /** Thin stem using the neutral strip in the foliage atlas. */
  stem(pts: V3[], r0: number, r1: number, col: V3 = GREEN, sides = 3) {
    if (this.cheap) { if (this.lod) return; pts = [pts[0], pts[pts.length - 1]]; sides = 3; }
    const c = this.cell('stem');
    const [u0, v0, u1, v1] = c.rect;
    let n = anyPerp(norm(sub(pts[1], pts[0])));
    const base = this.g.count;
    for (let i = 0; i < pts.length; i++) {
      const f = i / (pts.length - 1), rad = r0 + (r1 - r0) * f;
      const t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      n = norm(madd(n, t, -dot(n, t)));
      const b = cross(t, n);
      const s: Surf = { tint: mul(mix(col, mul(col, 1.25), f), 1 / 0.3), ao: this.ao, bend: this.bendAt(pts[i]), phase: this.phase, flutter: 0, osc: 0 };
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * TAU, d = add(mul(n, Math.cos(a)), mul(b, Math.sin(a)));
        this.g.vert(madd(pts[i], d, rad), d, u0 + (u1 - u0) * (k / sides), v0 + (v1 - v0) * f, s);
      }
      if (i) for (let k = 0; k < sides; k++) { const q = base + (i - 1) * (sides + 1) + k; this.g.quad(q, q + 1, q + sides + 2, q + sides + 1); }
    }
  }

  /**
   * Curved single leaf attached at the cell pivot. `len` is the length of the visible blade.
   * `rise` is launch elevation, `fall` total downward bend in radians.
   */
  blade(name: string, at: V3, a: number, length: number, o: { rise?: number; fall?: number; roll?: number; fold?: number; segs?: number; cols?: number; wide?: number; twist?: number; own?: number } = {}) {
    const c = this.cell(name), O = c.outline!;
    let tmax = 0; for (const q of O) tmax = Math.max(tmax, q[1]);
    const tmin = Math.min(...O.map((q) => q[1]));
    const full = length / (tmax - tmin);
    const k = full / c.sizeM[1], W = c.sizeM[0] * k * (o.wide ?? 1);
    let segs = o.segs ?? this.L(5, 3, 1), cols = o.cols ?? this.L(2, 1, 1);
    if (this.cheap) { segs = Math.max(1, segs - 1); if (length < 0.45) cols = 1; }
    const fw = az(a), side0 = cross(fw, UP);
    const rise = o.rise ?? 0.9, fall = o.fall ?? 0.9;
    const N = 12, spine: V3[] = [[0, 0, 0]], es: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, e = rise - fall * Math.pow(t, 1.3);
      es.push(e);
      if (i < N) spine.push(madd(spine[i], az(a, e), full / N));
    }
    const at3 = (t: number): [V3, number] => { const f = Math.min(N - 1e-4, Math.max(0, t * N)), i = Math.floor(f), u = f - i; return [mix(spine[i], spine[i + 1], u), es[i] + (es[i + 1] - es[i]) * u]; };
    // Span of visible content at a given t.
    const span = (t: number, half: number): [number, number] => {
      let lo = 0.5, hi = 0.5;
      for (const q of O) { if (Math.abs(q[1] - t) <= half * 1.05) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); } }
      for (let i = 0; i < O.length; i++) {
        const A = O[i], B = O[(i + 1) % O.length];
        for (const tt of [t - half, t, t + half]) if ((A[1] - tt) * (B[1] - tt) <= 0 && A[1] !== B[1]) { const s = A[0] + ((B[0] - A[0]) * (tt - A[1])) / (B[1] - A[1]); lo = Math.min(lo, s); hi = Math.max(hi, s); }
      }
      const m = Math.max(0.5 - lo, hi - 0.5); return [0.5 - m, 0.5 + m];
    };
    const org = at3(c.pivot[1] - tmin)[0];
    const dt = (tmax - tmin) / segs, [u0, v0, u1, v1] = c.rect, base = this.g.count;
    for (let j = 0; j <= segs; j++) {
      const t = tmin + dt * j, [sp, e] = at3(t - tmin), d = az(a, e);
      const roll = (o.roll ?? 0) + (o.twist ?? 0) * (j / segs);
      const side = rotate(side0, d, -roll), nrm = norm(cross(side, d));
      const p0 = add(at, sub(sp, org));
      let [lo, hi] = span(t, dt);
      if (segs === 1 || cols === 1 && this.lod === 2) [lo, hi] = span(0.5, 1);
      for (let i = 0; i <= cols; i++) {
        const s = lo + ((hi - lo) * i) / cols, x = (s - 0.5) * W;
        const fold = o.fold ?? 0.2;
        const p = this.place(madd(madd(p0, side, x), nrm, Math.abs(x) * fold));
        const fnn = norm(madd(nrm[1] < -0.2 ? mul(nrm, -1) : nrm, side, -Math.sign(x) * fold * 0.8 * (i === cols / 2 ? 0 : 1)));
        const nn = norm(mix(fnn, this.out(p), 1 - (o.own ?? 0.5)));
        this.g.vert(p, [nn[0], nn[1] + 0.15, nn[2]], u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, this.surf(p, j / segs, 0.8, 0.35));
      }
      if (j) for (let i = 0; i < cols; i++) { const q = base + (j - 1) * (cols + 1) + i; this.g.quad(q, q + 1, q + cols + 2, q + cols + 1); }
    }
  }
}

export const GREEN: V3 = [0.08, 0.13, 0.04];
export const WOOD: V3 = [0.14, 0.105, 0.07];
export const GREY: V3 = [0.16, 0.13, 0.1];
