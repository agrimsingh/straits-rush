// Shared modelling helpers for the Tanjong Pagar skyline. Heights are metres above the building's ground.
import { orient } from '../../../core/geom';
import type { Building, Hex, Part, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMat, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type {} from '../../traced/api';
import { REGIONS } from './regions';
import type { Region, RegionName } from './regions';

/** Overall night levels. `city` is the glow that keeps plain cladding readable after dark. */
export const NIGHT = { gain: 1, city: 0.02, lit: 0.9 };
export const CITY: Hex = '#dfe6f2';

/** Plain cladding catching a little city light. */
export const clad = (tint: Hex, k = 1, mat: HeroMat = 'paint', o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat, tint, rough: 0.7, metal: 0, wear: 0.1, detail: 0.3, glow: +(NIGHT.city * k * NIGHT.gain).toFixed(4), glowColor: CITY, ...o });
/** Cladding washed by a fixture. */
export const washed = (tint: Hex, glow: number, glowColor: Hex, mat: HeroMat = 'paint'): HeroSurface =>
  ({ mat, tint, rough: 0.7, metal: 0, wear: 0, detail: 0.2, glow: +(glow * NIGHT.gain).toFixed(4), glowColor });
export const lamp = (glowColor: Hex, glow: number, tint: Hex = '#8a8c8e'): HeroSurface =>
  ({ mat: 'emissive', tint, glow: +(glow * NIGHT.gain).toFixed(4), glowColor, wear: 0 });

export type Tex = RegionName | Region;
const reg = (t: Tex): Region => (typeof t === 'string' ? REGIONS[t] : t);
export const skin = (name: Tex, k = 1, metal = 0): HeroSurface => {
  const R = reg(name);
  return { mat: 'paint', glowColor: R.g, metal, traced: R.cut ? { cut: true, ghost: true, vertex: 0.2 } : { emit: +(R.k * k * NIGHT.gain).toFixed(3), vertex: 0.25, contact: 0.3 } };
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Atlas UV of a point given in the region's own metres (x right, y absolute height in the elevation). */
export function uvOf(name: Tex, x: number, y: number): Vec2 {
  const R = reg(name);
  const u = Math.min(1, Math.max(0, x / R.w)), v = Math.min(1, Math.max(0, (y - R.y) / R.h));
  return [R.r[0] + (R.r[2] - R.r[0]) * u, R.r[1] + (R.r[3] - R.r[1]) * v];
}

interface Batch { s: HeroSurface; pos: Vec3[]; n: Vec3[]; uv: Vec2[]; idx: number[] }

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  private batches = new Map<string, Batch>();
  constructor(c: HeroCtx, b?: Building) { this.m = c.m; this.lod = c.lod; this.g = b?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) { this.m.use(s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) { this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides); }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) {
    if (s1 - s0 > 0.05 && h1 - h0 > 0.05) this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w.lit ? { ...w, lit: +(w.lit * NIGHT.lit).toFixed(3) } : w);
  }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(orient(r), this.g + h, down); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  /** Horizontal rectangle in a frame. */
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.m.quad(D, C, B, A); else this.m.quad(A, B, C, D);
  }
  /** Wall across the frame at s, facing +s when dir > 0. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.m.quad(this.p(f, s, h0, a), this.p(f, s, h0, b), this.p(f, s, h1, b), this.p(f, s, h1, a));
  }
  /** Thin member between two points, drawn as two crossed double-sided strips or a square tube. */
  beam(a: Vec3, b: Vec3, w: number) {
    const t = nrm(sub(b, a)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u), r = w / 2;
    const C = (p: Vec3, i: number, j: number): Vec3 => [p[0] + (u[0] * i + v[0] * j) * r, p[1] + (u[1] * i + v[1] * j) * r, p[2] + (u[2] * i + v[2] * j) * r];
    const K: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = K[i], [i1, j1] = K[(i + 1) % 4];
      this.m.quad(C(a, i0, j0), C(a, i1, j1), C(b, i1, j1), C(b, i0, j0));
    }
  }

  /** Flat two-sided member lying in the plane whose normal is n. */
  ribbon(a: Vec3, b: Vec3, w: number, n: Vec3) {
    const o = nrm(crs(sub(b, a), n)), r = w / 2, O = (p: Vec3, i: number): Vec3 => [p[0] + o[0] * r * i, p[1] + o[1] * r * i, p[2] + o[2] * r * i];
    this.m.quad(O(a, -1), O(a, 1), O(b, 1), O(b, -1)); this.m.quad(O(a, 1), O(a, -1), O(b, -1), O(b, 1));
  }
  /** Lumpy clump of foliage. */
  clump(c: Vec3, r: number, squash: number, seed: number) {
    const n = this.far ? 5 : 7, rows = this.far ? 2 : 3;
    const P = (i: number, j: number): Vec3 => {
      const a = ((i % n) / n) * Math.PI * 2 + seed, e = (j / rows - 0.5) * Math.PI * 0.9, q = r * (0.8 + 0.4 * hash(seed, i % n, j));
      return [c[0] + Math.cos(a) * Math.cos(e) * q, c[1] + Math.sin(e) * q * squash, c[2] - Math.sin(a) * Math.cos(e) * q];
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) this.m.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1));
    this.m.poly(Array.from({ length: n }, (_, i) => P(i, rows)));
  }
  tree(x: number, z: number, h: number, H: number, seed: number, leaf: HeroSurface) {
    if (!this.far) { this.use(clad('#5a5048', 1)); this.m.cyl(x, z, 0.25, this.g + h, this.g + h + H * 0.65, 4, 0.18, false); }
    this.use(leaf);
    this.clump([x, this.g + h + H * 0.72, z], H * 0.32, 0.75, seed);
    if (!this.far) this.clump([x + Math.cos(seed) * H * 0.22, this.g + h + H * 0.62, z + Math.sin(seed) * H * 0.22], H * 0.22, 0.75, seed + 3);
  }

  /** Textured quad, corners counter-clockwise from bottom-left; `q` in region metres. */
  tq(s: HeroSurface, name: Tex, P: Vec3[], q: Vec2[], N?: Vec3[]) {
    const key = JSON.stringify(s);
    let B = this.batches.get(key);
    if (!B) this.batches.set(key, (B = { s, pos: [], n: [], uv: [], idx: [] }));
    const n = nrm(crs(sub(P[1], P[0]), sub(P[3], P[0]))), o = B.pos.length;
    for (let i = 0; i < 4; i++) { B.pos.push(P[i]); B.n.push(N ? N[i] : n); B.uv.push(uvOf(name, q[i][0], q[i][1])); }
    // Start on the second corner so a lone quad keeps its own UVs.
    B.idx.push(o + 1, o + 2, o + 3, o + 1, o + 3, o);
  }
  /** Rectangle of an elevation. By default the elevation spans the frame and keeps its own heights. */
  tr(name: Tex, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, o: { x0?: number; x1?: number; y0?: number; y1?: number; k?: number; metal?: number; flip?: boolean } = {}) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    const R = reg(name);
    let x0 = o.x0 ?? (s0 / f.len) * R.w, x1 = o.x1 ?? (s1 / f.len) * R.w;
    if (o.flip) { x0 = R.w - x0; x1 = R.w - x1; }
    const y0 = o.y0 ?? h0, y1 = o.y1 ?? h1;
    this.tq(skin(name, o.k ?? 1, o.metal ?? 0), name, [this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }
  /** Whole elevation stretched over a rectangle. */
  tfit(name: Tex, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, k = 1) {
    const R = reg(name);
    this.tr(name, f, s0, h0, s1, h1, d, { x0: 0, x1: R.w, y0: R.y, y1: R.y + R.h, k });
  }
  /** Textured horizontal rectangle; the region's x runs along s and its y from d1 back to d0. */
  tflat(name: Tex, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down: boolean, x0: number, x1: number, k = 1) {
    const R = reg(name), a = R.y, b = R.y + R.h;
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.tq(skin(name, k), name, [D, C, B, A], [[x0, b], [x1, b], [x1, a], [x0, a]]);
    else this.tq(skin(name, k), name, [A, B, C, D], [[x0, a], [x1, a], [x1, b], [x0, b]]);
  }
  light(f: HeroFrame, s: number, h: number, d: number, color: Hex, intensity: number, range: number) {
    if (this.near) this.m.light({ pos: this.p(f, s, h, d), color, intensity, range, spill: false });
  }
  flush() {
    for (const B of this.batches.values()) { this.m.use(B.s); this.m.raw(B.pos, B.n, B.uv, B.idx); }
    this.batches.clear();
  }
}

export const hash = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
export const on = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
/** Whether a face looks toward the race camera on Neil Road. */
export const seen = (f: HeroFrame, min = -0.1) => { const [x, z] = on(f, f.len / 2), dx = -1040 - x, dz = 210 - z; return (f.n[0] * dx + f.n[1] * dz) / (Math.hypot(dx, dz) || 1) > min; };

export const frames = (r: Vec2[]): HeroFrame[] => { const o = orient(r); return o.map((a, i) => frameOn(a, o[(i + 1) % o.length])); };
export const part = (b: Building, id: string): Part => b.parts.find((p) => p.id === id) ?? b.parts[b.main];

/** Rectangle around an oriented box, as four frames starting with the one facing most toward `dir`. */
export function boxFrames(c: Vec2, u: Vec2, hu: number, hv: number, dir: Vec2 = [0, -1]): HeroFrame[] {
  const v: Vec2 = [-u[1], u[0]], P = (a: number, b: number): Vec2 => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
  const F = frames([P(-hu, -hv), P(hu, -hv), P(hu, hv), P(-hu, hv)]);
  let best = 0;
  F.forEach((f, i) => { if (f.n[0] * dir[0] + f.n[1] * dir[1] > F[best].n[0] * dir[0] + F[best].n[1] * dir[1]) best = i; });
  return [...F.slice(best), ...F.slice(0, best)];
}
export const ringOf = (F: HeroFrame[]): Vec2[] => F.map((f) => f.o);
/** Frame moved inward by d and trimmed at both ends. */
export const insetFrame = (f: HeroFrame, d: number, trim = d): HeroFrame => frameOn([f.o[0] - f.n[0] * d + f.t[0] * trim, f.o[1] - f.n[1] * d + f.t[1] * trim], [f.o[0] - f.n[0] * d + f.t[0] * (f.len - trim), f.o[1] - f.n[1] * d + f.t[1] * (f.len - trim)]);

/** Plain glazed base for floors the chase camera rarely sees. */
export function podium(k: Kit, r: Vec2[], h0: number, h1: number, wall: Hex, w: Partial<HeroWindow> = {}, roof: Hex = '#6e6e6c') {
  for (const f of frames(r)) {
    if (f.len < 4) { k.use(clad(wall)); k.rect(f, 0, h0, f.len, h1); continue; }
    k.pane(f, 0, h0, f.len, h1 - 1, 0, { room: 'office', lit: 0.6, cell: [4, 4.2], litShare: 0.35, kelvin: 3600, tint: '#46525c', frame: [0.2, 0.35], frameColor: wall, ...w });
    k.use(clad(wall)); k.rect(f, 0, h1 - 1, f.len, h1);
  }
  k.use(clad(roof, 0.6, 'roof')); k.cap(r, h1);
}
