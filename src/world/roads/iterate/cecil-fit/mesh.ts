// Builds models in the format of cecil-bake's pack, so fitted pieces share its materials and draw calls.
import { scanIndex } from '../../../../render/materials/pbr/catalog';
import type { Model, Pack } from '../cecil-bake/pack';

export type V = [number, number, number];
export type UV = [number, number];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const mad = (a: V, b: V, k: number): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const UP: V = [0, 1, 0];

export class Rng {
  private s: number;
  constructor(seed: number) { this.s = (Math.imul(Math.floor(seed * 1000) | 0, 2654435761) ^ 0x9e3779b9) >>> 0; this.f(); this.f(); }
  f() { this.s = (this.s + 0x6d2b79f5) >>> 0; let t = this.s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  i(n: number) { return Math.min(n - 1, Math.floor(this.f() * n)); }
  pick<T>(l: readonly T[]): T { return l[this.i(l.length)]!; }
  /** Unit vector spread evenly over the sphere. */
  dir(): V { const y = this.r(-1, 1), a = this.r(0, 6.2832), q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q]; }
}

/** Material table shared by every fitted model. */
export class Mats {
  private ids = new Map<string, number>();
  constructor(readonly pack: Pack) { pack.mats.forEach((m, i) => this.ids.set(m.name, i)); }
  def(name: string, scan: string, hex: number, rough: number, metal: number, kind: number) {
    this.ids.set(name, this.pack.mats.length);
    this.pack.mats.push({ name, scan: Math.max(0, scanIndex(scan)), col: [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255], rough, metal, kind });
  }
  id(name: string) { const i = this.ids.get(name); if (i === undefined) throw new Error(`no material ${name}`); return i; }
  put(name: string, build: (m: Mesh) => void, length = 0) {
    for (const far of [false, true]) { const m = new Mesh(this, far); build(m); this.pack.models.set(name + (far ? '_far' : ''), m.done(length)); }
  }
}

const q8 = (v: number) => Math.round(clamp(v) * 255);
/** Width over height of each cell of the foliage sheet. */
export const ASPECT = [1.0, 1.0, 1.0, 1.0, 0.99, 1.0, 1.14, 1.13, 1.6, 1.6, 1.22, 1.11, 1.08, 1.03, 2.29, 1.04];

export class Mesh {
  pos: number[] = []; nrm: number[] = []; mat: number[] = []; aux: number[] = []; uv: number[] = []; ext: number[] = []; idx: number[] = [];
  private m = 0; private tone = 200;
  /** Occlusion and own light at a point of the model. */
  ao: (p: V, n: V) => number = (p, n) => (n[1] > 0.7 && p[1] < 0.05 ? 1 : 0.55 + 0.45 * clamp(p[1] / 0.5));
  light: (p: V, n: V) => number = () => 0;
  /** Extra per-vertex value handed to the fitted surface code. */
  extAt: ((p: V) => number) | null = null;
  /** Local frame: origin and the direction of +x on the ground. */
  private o: V = [0, 0, 0]; private c = 1; private s = 0;

  constructor(readonly mats: Mats, readonly far: boolean) {}

  use(name: string, tone = 1) { this.m = this.mats.id(name); this.tone = Math.min(255, Math.round(tone * 200)); return this; }
  lit(k: number | ((p: V, n: V) => number)) { this.light = typeof k === 'number' ? () => k : k; return this; }
  occ(k: number | ((p: V, n: V) => number)) { this.ao = typeof k === 'number' ? () => k : k; return this; }
  /** Places what follows at (x, y, z) with +x turned toward (dx, dz). */
  at(x: number, y: number, z: number, dx = 1, dz = 0) { const l = Math.hypot(dx, dz); this.o = [x, y, z]; this.c = dx / l; this.s = dz / l; return this; }
  home() { return this.at(0, 0, 0); }
  get origin() { return this.o[1]; }
  private P(p: V): V { return [this.o[0] + p[0] * this.c - p[2] * this.s, this.o[1] + p[1], this.o[2] + p[0] * this.s + p[2] * this.c]; }
  private N(n: V): V { return [n[0] * this.c - n[2] * this.s, n[1], n[0] * this.s + n[2] * this.c]; }

  vert(p: V, n: V, uv?: UV, ao?: number) {
    const q = this.P(p), w = this.N(n), i = this.mat.length;
    this.pos.push(q[0], q[1], q[2]); this.nrm.push(w[0], w[1], w[2]); this.mat.push(this.m);
    this.aux.push(q8(ao ?? this.ao(q, w)), q8(this.light(q, w) / 2), this.tone);
    this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0); this.ext.push(this.extAt ? this.extAt(p) : NaN);
    return i;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }

  /** Flat convex face looking along `out`. */
  poly(pts: V[], out: V, uv?: UV[]) {
    let n = norm(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)));
    const flip = dot(n, out) < 0;
    if (flip) n = mul(n, -1);
    const i0 = this.mat.length;
    pts.forEach((p, i) => this.vert(p, n, uv?.[i]));
    for (let i = 1; i + 1 < pts.length; i++) flip ? this.tri(i0, i0 + i + 1, i0 + i) : this.tri(i0, i0 + i, i0 + i + 1);
  }
  /** Quad split into cells, so light varies across it. */
  grid(a: V, b: V, c: V, d: V, out: V, nu: number, nv = 1) {
    const at = (u: number, v: number) => mix(mix(a, b, u), mix(d, c, u), v);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) this.poly([at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)], out);
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b') {
    [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)]; [y0, y1] = [Math.min(y0, y1), Math.max(y0, y1)]; [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
    const F: [string, V[], V][] = [
      ['b', [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],
      ['t', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]],
      ['f', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1]],
      ['k', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]],
      ['l', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],
      ['r', [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0]],
    ];
    for (const [k, q, n] of F) if (!skip.includes(k)) this.poly(q, n);
  }
  /** Smooth tube from a to b. */
  tube(a: V, b: V, r: number, r2 = r, n = 8, cap = false) {
    if (this.far) n = Math.min(n, 4);
    const d = norm(sub(b, a)), u = norm(cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0])), w = cross(d, u), i0 = this.mat.length;
    const ring = (i: number): V => { const t = (i / n) * 6.2832 + 0.4; return add(mul(u, Math.cos(t)), mul(w, Math.sin(t))); };
    for (let i = 0; i < n; i++) this.vert(mad(a, ring(i), r), ring(i));
    for (let i = 0; i < n; i++) this.vert(mad(b, ring(i), r2), ring(i));
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.tri(i0 + i, i0 + j, i0 + n + j); this.tri(i0 + i, i0 + n + j, i0 + n + i); }
    if (cap && !this.far) this.poly(Array.from({ length: n }, (_, i) => mad(b, ring(i), r2)), d);
  }
  /** Rectangular bar from a to b. */
  beam(a: V, b: V, w: number, h: number, side?: V) {
    const d = norm(sub(b, a));
    let u = side ?? cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0]);
    u = norm(mad(u, d, -dot(u, d)));
    const v = cross(d, u), C = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(mul(u, (i! * w) / 2), mul(v, (j! * h) / 2)));
    for (let i = 0; i < 4; i++) { const p = C[i]!, q = C[(i + 1) % 4]!; this.poly([add(a, p), add(b, p), add(b, q), add(a, q)], add(p, q)); }
  }
  /** Turned solid through (radius, height) pairs, bottom to top. `arc` limits it to part of a turn. */
  lathe(x: number, y: number, z: number, prof: [number, number][], n = 12, arc: [number, number] = [0, 6.2832], flat = false) {
    if (this.far) n = Math.max(3, Math.min(n, arc[1] - arc[0] > 6 ? 8 : 4));
    for (let k = 0; k + 1 < prof.length; k++) {
      const [r0, h0] = prof[k]!, [r1, h1] = prof[k + 1]!, dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh) || 1;
      const nr = dh / l, ny = -dr / l, i0 = this.mat.length;
      for (let i = 0; i <= n; i++) {
        const a = arc[0] + ((arc[1] - arc[0]) * i) / n, c = Math.cos(a), s = Math.sin(a);
        if (flat) {
          if (i === n) break;
          const b = arc[0] + ((arc[1] - arc[0]) * (i + 1)) / n, m = (a + b) / 2, c2 = Math.cos(b), s2 = Math.sin(b);
          this.poly([[x + c * r0, y + h0, z + s * r0], [x + c2 * r0, y + h0, z + s2 * r0], [x + c2 * r1, y + h1, z + s2 * r1], [x + c * r1, y + h1, z + s * r1]], [Math.cos(m) * nr, ny, Math.sin(m) * nr]);
          continue;
        }
        this.vert([x + c * r0, y + h0, z + s * r0], [c * nr, ny, s * nr]);
        this.vert([x + c * r1, y + h1, z + s * r1], [c * nr, ny, s * nr]);
      }
      if (!flat) for (let i = 0; i < n; i++) { const a = i0 + i * 2; this.tri(a, a + 1, a + 3); this.tri(a, a + 3, a + 2); }
    }
  }
  /** Flat picture centred at c; `right` is the reader's right. rect is [u0, v0, u1, v1]. */
  sign(rect: readonly number[], c: V, right: V, w: number, h: number, mat = 'sign') {
    const r = mul(norm(right), w / 2), u: V = [0, h / 2, 0], [u0, v0, u1, v1] = rect as [number, number, number, number];
    this.use(mat).poly([sub(sub(c, r), u), sub(add(c, r), u), add(add(c, r), u), add(sub(c, r), u)], cross(r, UP), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  disc(rect: readonly number[], c: V, right: V, R: number, n = 18, mat = 'sign') {
    const r = norm(right), [u0, v0, u1, v1] = rect as [number, number, number, number];
    const A = Array.from({ length: n }, (_, i) => (i / n) * 6.2832);
    this.use(mat).poly(A.map((a) => add(mad(c, r, Math.cos(a) * R), [0, Math.sin(a) * R, 0])), cross(r, UP),
      A.map((a): UV => [(u0 + u1) / 2 + ((u1 - u0) / 2) * 0.98 * Math.cos(a), (v0 + v1) / 2 + ((v1 - v0) / 2) * 0.98 * Math.sin(a)]));
  }
  /** Leaf card of cell i, centred at c or standing on it. */
  card(i: number, c: V, right: V, up: V, w: number, h: number, nrm: (p: V) => V, ao: (p: V) => number, base = false, flip = false) {
    const R = mul(right, w / 2), U = mul(up, h), o = base ? c : mad(c, U, -0.5);
    const P = [sub(o, R), add(o, R), add(add(o, R), U), add(sub(o, R), U)];
    let u0 = (i % 4) / 4, u1 = u0 + 0.25; const v1 = 1 - Math.floor(i / 4) / 4, v0 = v1 - 0.25;
    if (flip) [u0, u1] = [u1, u0];
    const T: UV[] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], i0 = this.mat.length;
    P.forEach((p, k) => this.vert(p, norm(nrm(p)), T[k], ao(p)));
    this.tri(i0, i0 + 1, i0 + 2); this.tri(i0, i0 + 2, i0 + 3);
  }
  /** Copies the faces of a baked model that `keep` accepts. */
  copy(src: Model, keep: (mat: string, p: V, n: V) => boolean = () => true, edit?: (i: number) => void) {
    const map = new Map<number, number>(), names = this.mats.pack.mats;
    for (let t = 0; t < src.idx.length; t += 3) {
      const a = src.idx[t]!;
      if (!keep(names[src.mat[a]!]!.name, [src.pos[a * 3]!, src.pos[a * 3 + 1]!, src.pos[a * 3 + 2]!], [src.nrm[a * 3]!, src.nrm[a * 3 + 1]!, src.nrm[a * 3 + 2]!])) continue;
      for (let k = 0; k < 3; k++) {
        const v = src.idx[t + k]!;
        let j = map.get(v);
        if (j === undefined) {
          j = this.mat.length; map.set(v, j);
          for (let c = 0; c < 3; c++) { this.pos.push(src.pos[v * 3 + c]!); this.nrm.push(src.nrm[v * 3 + c]!); this.aux.push(src.aux[v * 3 + c]!); }
          this.mat.push(src.mat[v]!); this.uv.push(src.uv[v * 2]!, src.uv[v * 2 + 1]!); this.ext.push(NaN);
          edit?.(j);
        }
        this.idx.push(j);
      }
    }
  }
  done(length = 0): Model {
    if (this.mat.length > 65535) throw new Error('fitted model too large');
    return { len: length, pos: new Float32Array(this.pos), nrm: new Float32Array(this.nrm), mat: new Uint8Array(this.mat), aux: new Uint8Array(this.aux), uv: new Float32Array(this.uv), idx: new Uint16Array(this.idx), ext: this.ext.some((e) => e === e) ? new Float32Array(this.ext) : undefined };
  }
}
