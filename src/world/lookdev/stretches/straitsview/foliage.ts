// Real-time foliage baked from grown trees and hedges: trees regrown around their clumps and hedge
// shells under leaf cards. Built in chunks along the route with distance-based detail.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';

type V3 = [number, number, number];
/** `clumps` is flat x, y, z, radius per foliage clump: five per limb, then twenty around the leader. */
export interface TreeSpec { kind: 'tree' | 'tree2'; pos: V3; height: number; clear: number; crown: number; lean: V3; seed: number; clumps: number[]; at: number }
/** `lean` is the share of leaf cards kept on a bed seen through glazing; its far face then carries none. */
export interface BedSpec { kind: 'hedge' | 'broad'; height: number; inner: V3[]; outer: V3[]; at: number; lean?: number }
interface FoliageInput {
  tier: 'medium' | 'high' | 'ultra';
  trees: TreeSpec[];
  beds: BedSpec[];
  sunDir: V3;
  /** Defines vec3 bakedOut(vec3 radiance, vec3 worldPos). */
  glsl: string;
  uniforms: Record<string, THREE.IUniform>;
  /** Take shadows from the engine's sun cascades. The light field should then leave buildings out of its sun term. */
  live?: boolean;
  /** Further planting grown in groups of its own, one per list, sharing these materials. */
  extra?: { trees: TreeSpec[]; beds: BedSpec[] }[];
}

interface Card { uv: [number, number, number, number]; w: number; h: number; clusters: number; cover: number }

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [b[2] * a[1] - b[1] * a[2], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const UP: V3 = [0, 1, 0];

class Rng {
  private s: number;
  constructor(seed: number) { this.s = (seed * 2654435761 + 12345) >>> 0; }
  f() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.f(); }
  g(s = 1) { return (this.f() + this.f() + this.f() + this.f() - 2) * 1.732 * s; }
  g3(s = 1): V3 { return [this.g(s), this.g(s), this.g(s)]; }
  pick<T>(a: T[]) { return a[Math.floor(this.f() * a.length)]!; }
}

/** Light carried per vertex: sun visibility, sky, tint 0..1, bounced sun, metres to clear the canopy, share of sun kept. */
type Lit = [number, number, number, number, number?, number?];

class Soup {
  d: number[] = []; i: number[] = [];
  static S = 17;
  constructor(readonly o: V3) {}
  get n() { return this.d.length / Soup.S; }
  v(p: V3, n: V3, t: V3, u: number, v: number, l: Lit) {
    this.d.push(p[0] - this.o[0], p[1] - this.o[1], p[2] - this.o[2], n[0], n[1], n[2], t[0], t[1], t[2], u, v, l[0], l[1], l[2], l[3], l[4] ?? 0, l[5] ?? 1);
    return this.n - 1;
  }
  /** Quad centred on c. `shade` returns the normal and light at each corner. */
  card(c: V3, face: V3, hint: V3, cd: Card, k: number, shade: (p: V3) => [V3, Lit]) {
    let r = cross(hint, face); if (len(r) < 1e-3) r = cross([1, 0, 0], face);
    r = norm(r); const up = cross(face, r), hw = (cd.w * k) / 2, hh = (cd.h * k) / 2, [u0, v0, u1, v1] = cd.uv, i = this.n;
    for (const [x, y] of CORNERS) {
      const p = add(add(c, r, x * hw), up, y * hh), [n, l] = shade(p);
      this.v(p, n, r, x < 0 ? u0 : u1, y < 0 ? v1 : v0, l);
    }
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Shadow-only quad that the depth pass keeps facing the light. `aT` holds each corner's offset in the frame `B`. */
  facing(c: V3, face: V3, hint: V3, cd: Card, k: number, B: V3[]) {
    let r = cross(hint, face); if (len(r) < 1e-3) r = cross([1, 0, 0], face);
    r = norm(r); const up = cross(face, r), hw = (cd.w * k) / 2, hh = (cd.h * k) / 2, [u0, v0, u1, v1] = cd.uv, i = this.n;
    for (const [x, y] of CORNERS) {
      const o = add(mul(r, x * hw), up, y * hh);
      this.v(c, UP, [dot(o, B[0]!), dot(o, B[1]!), dot(o, B[2]!)], x < 0 ? u0 : u1, y < 0 ? v1 : v0, [0, 0, 0, 0]);
    }
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Tapered tube along a polyline. */
  tube(P: V3[], R: number[], sides: number, tile: number, lit: (p: V3) => Lit) {
    const i0 = this.n; let x: V3 = [0, 0, 0], v = 0;
    const rep = Math.max(0.15, (2 * Math.PI * R[0]!) / tile), ru = R[0]! > 0.08 ? Math.max(1, Math.round(rep)) : rep;
    P.forEach((p, j) => {
      const t = norm(sub(P[Math.min(j + 1, P.length - 1)]!, P[Math.max(j - 1, 0)]!));
      x = norm(j ? add(x, t, -dot(x, t)) : cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : UP));
      const y = cross(t, x), l = lit(p);
      if (j) v += len(sub(p, P[j - 1]!)) / tile;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), n = add(mul(x, c), y, sn);
        this.v(add(p, n, R[j]!), n, add(mul(x, -sn), y, c), (s / sides) * ru, -v, l);
      }
      if (j) for (let s = 0; s < sides; s++) { const a = i0 + (j - 1) * (sides + 1) + s, b = a + sides + 1; this.i.push(a, a + 1, b + 1, a, b + 1, b); }
    });
  }
  build() {
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Float32Array(this.d), Soup.S);
    for (const [k, s, o] of [['position', 3, 0], ['normal', 3, 3], ['aT', 3, 6], ['uv', 2, 9], ['aL', 4, 11], ['aS', 2, 15]] as const) g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, s, o));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/** Sky on faces +X -X +Y -Y +Z -Z (1 = open sky on an upward face), sun visibility, bounced sun. */
type Probe = number[];

const skyOn = (q: Probe, n: V3) =>
  n[0] * n[0] * q[n[0] > 0 ? 0 : 1]! + n[1] * n[1] * q[n[1] > 0 ? 2 : 3]! + n[2] * n[2] * q[n[2] > 0 ? 4 : 5]!;

const FACES: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const SKY: V3[] = Array.from({ length: 12 }, (_, i) => { const y = (i + 0.5) / 12, r = Math.sqrt(1 - y * y), a = i * 2.4; return [Math.cos(a) * r, y, Math.sin(a) * r]; });

/** Extinction per metre inside a clump. Loose enough that light reaches the hedges under the crowns. */
const LEAF_K = 0.32;

/** Light through the crowns of the planted trees, computed once on a 1 m grid. */
export class LightField {
  private x0: number; private y0: number; private z0: number;
  private nx: number; private ny: number; private nz: number;
  private dens: Float32Array;
  private vis: Float32Array;
  private out: Float32Array;
  private sky = new Map<number, Probe>();
  private w: number[][];
  /** Coarse map of open sky past buildings: 0..1 sun and sky. */
  constructor(trees: TreeSpec[], private sun: V3, private open: (x: number, y: number, z: number) => [number, number]) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const each = (f: (x: number, y: number, z: number, r: number) => void) => { for (const t of trees) for (let i = 0; i < t.clumps.length; i += 4) f(t.clumps[i]!, t.clumps[i + 1]!, t.clumps[i + 2]!, t.clumps[i + 3]!); };
    for (const t of trees) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a]!, t.pos[a]!); hi[a] = Math.max(hi[a]!, t.pos[a]! + (a === 1 ? t.height : 0)); }
    if (!trees.length) { lo.fill(0); hi.fill(1); }
    this.x0 = Math.floor(lo[0]! - 16); this.y0 = Math.floor(lo[1]! - 2); this.z0 = Math.floor(lo[2]! - 16);
    this.nx = Math.ceil(hi[0]! + 16 - this.x0); this.ny = Math.ceil(hi[1]! + 4 - this.y0); this.nz = Math.ceil(hi[2]! + 16 - this.z0);
    const N = this.nx * this.ny * this.nz;
    this.dens = new Float32Array(N); this.vis = new Float32Array(N).fill(-1); this.out = new Float32Array(N);
    each((x, y, z, r) => {
      for (let k = Math.floor(z - r); k <= z + r; k++) for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
        const d = Math.hypot(i + 0.5 - x, (j + 0.5 - y) / 0.8, k + 0.5 - z) / (r + 0.4);
        const c = this.cell(i, j, k);
        if (d < 1 && c >= 0) this.dens[c] = Math.min(2, this.dens[c]! + (1 - d * d) * 1.2);
      }
    });
    const h = Math.hypot(sun[0], sun[2]) || 1, key = norm([sun[0] / h, 0.55, sun[2] / h]);
    const rad = SKY.map((d) => 0.8 + 1.6 * Math.max(0, dot(d, key)) ** 6), up = SKY.reduce((s, d, i) => s + d[1] * rad[i]!, 0);
    this.w = SKY.map((d, i) => FACES.map((f, j) => ((j === 3 ? 0.25 : Math.max(0, (dot(d, f) + 0.25) / 1.25)) * rad[i]!) / up));
  }
  private cell(x: number, y: number, z: number) {
    const i = Math.floor(x - this.x0), j = Math.floor(y - this.y0), k = Math.floor(z - this.z0);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? -1 : (k * this.ny + j) * this.nx + i;
  }
  private tau(x: number, y: number, z: number, d: V3, from: number, to: number, step: number) {
    let s = 0;
    for (let t = from; t < to; t += step) {
      const yy = y + d[1] * t; if (yy >= this.y0 + this.ny) break;
      const c = this.cell(x + d[0] * t, yy, z + d[2] * t);
      if (c >= 0) s += this.dens[c]!;
    }
    return s * step;
  }
  /** Share of direct sun reaching a point. */
  sunAt(x: number, y: number, z: number) {
    const c = this.cell(x, y, z);
    if (c < 0) return this.open(x, y, z)[0];
    let v = this.vis[c]!;
    if (v < 0) {
      let s = 0, last = 0;
      for (let t = 0.8; t < 40; t += 1) {
        const yy = y + this.sun[1] * t; if (yy >= this.y0 + this.ny) break;
        const q = this.cell(x + this.sun[0] * t, yy, z + this.sun[2] * t), d = q < 0 ? 0 : this.dens[q]!;
        if (d > 0) { s += d; last = t; }
      }
      this.out[c] = last;
      v = this.vis[c] = this.open(x, y, z)[0] * Math.exp(-LEAF_K * s);
    }
    return v;
  }
  /** Metres toward the sun at which a ray from this point has left the crowns. */
  clearAt(x: number, y: number, z: number) {
    const c = this.cell(x, y, z);
    if (c < 0) return 0;
    this.sunAt(x, y, z);
    return this.out[c]!;
  }
  /** Upward sky visibility at a point with the crowns left out, on the scale of `at(p)[2]`. */
  openSky(p: V3) {
    const amb = this.open(p[0], p[1], p[2])[1];
    let v = 0; for (let i = 0; i < SKY.length; i++) v += amb * this.w[i]![2]!;
    return v;
  }
  at(p: V3): Probe {
    const c = this.cell(p[0], p[1], p[2]), key = c < 0 ? -1 : Math.floor((p[0] - this.x0) / 2) + 1024 * (Math.floor((p[1] - this.y0) / 2) + 64 * Math.floor((p[2] - this.z0) / 2));
    let q = key < 0 ? undefined : this.sky.get(key);
    if (!q) {
      q = [0, 0, 0, 0, 0, 0, 0, 0];
      const amb = this.open(p[0], p[1], p[2])[1];
      for (let i = 0; i < SKY.length; i++) {
        const v = amb * Math.exp(-0.16 * this.tau(p[0], p[1], p[2], SKY[i]!, 1.5, 18, 1.5));
        for (let j = 0; j < 6; j++) q[j]! += v * this.w[i]![j]!;
      }
      let b = 0; for (const d of FACES) b += this.sunAt(p[0] + d[0] * 5, p[1], p[2] + d[2] * 5) / 6;
      q[7] = b;
      if (key >= 0) this.sky.set(key, q);
    }
    const o = q.slice(); o[6] = this.sunAt(p[0], p[1], p[2]);
    return o;
  }
}

interface Detail { cards: number; twigs: boolean; sides: number; bed: number; cast?: boolean }
interface Ctx { cards: Record<string, Card[]>; sun: V3; frame: V3[]; light: LightField; barkTile: number }

/** Axes of the shadow camera looking down from `sun`, as the cascades orient it. */
function lightFrame(sun: V3): V3[] {
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(...sun).negate().normalize(), new THREE.Vector3(0, 0, -1));
  return [0, 1, 2].map((i) => new THREE.Vector3().setFromMatrixColumn(m, i).toArray() as V3);
}

interface Clump { p: V3; r: number }

function clumpsOf(t: TreeSpec): Clump[] {
  const out: Clump[] = [];
  for (let i = 0; i + 3 < t.clumps.length; i += 4) out.push({ p: [t.clumps[i]!, t.clumps[i + 1]!, t.clumps[i + 2]!], r: t.clumps[i + 3]! });
  return out;
}

function limb(S: Soup, X: Ctx, R: Rng, a: V3, b: V3, ra: number, rb: number, bend: number, n: number, sides: number, lit: (p: V3) => Lit) {
  const L = len(sub(b, a)), P: V3[] = [], rad: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, e = Math.sin(t * Math.PI), p = add(lerp(a, b, t), R.g3(bend * L * 0.2), e);
    p[1] += e * bend * L * 0.5; P.push(p); rad.push(ra + (rb - ra) * t);
  }
  S.tube(P, rad, sides, X.barkTile, lit);
  return P;
}

/** Clump layout of a grown street tree, after the generator the foliage was baked from. */
export function grow(pos: V3, height: number, crown: number, clear: number, kind: TreeSpec['kind'], lean: V3, seed: number, at: number): TreeSpec {
  const R = new Rng(seed * 7 + 3), ch = height - clear, cr = crown * 0.32, clumps: number[] = [];
  const fork = add(add(pos, UP, clear), lean, 0.15), cen = add(add(fork, UP, ch * 0.55), lean, 0.85);
  const tip = (p: V3) => clumps.push(p[0], p[1], p[2], cr);
  const nl = 4 + Math.floor(R.f() * 3), a0 = R.r(0, 6.28);
  for (let i = 0; i < nl; i++) {
    const a = a0 + (i / nl) * 6.28 + R.g(0.3), rad: V3 = [Math.cos(a), 0, Math.sin(a)];
    const st = add(fork, UP, -R.r(0, 1.2)), end = add(add(cen, rad, crown * R.r(0.5, 0.95)), UP, ch * R.r(-0.25, 0.3));
    for (let j = 0; j < 5; j++) tip(add(lerp(st, end, R.r(0.4, 0.8)), norm(add(add(mul(rad, 0.8), UP, R.r(-0.1, 1)), R.g3(0.5))), crown * R.r(0.35, 0.7)));
  }
  for (let j = 0; j < 14; j++) {
    const d = norm(R.g3()), k = R.r(0.5, 1); d[1] = d[1] * 0.8 + 0.1;
    tip(add(cen, [d[0] * crown * 0.85 * k, d[1] * ch * 0.42 * k, d[2] * crown * 0.85 * k]));
  }
  const top = add(add(pos, UP, height - ch * 0.15), lean);
  for (let j = 0; j < 6; j++) { const g = R.g3(); tip(add(lerp(fork, top, R.r(0.5, 1)), norm([g[0], g[1] * 0.3 + 0.4, g[2]]), crown * 0.4)); }
  return { kind, pos, height, clear, crown, lean, seed, clumps, at };
}

/** Trunk and limbs regrown to reach the given clumps, following the order `grow` emits them in. */
function tree(t: TreeSpec, wood: Soup, leaf: Soup, X: Ctx, D: Detail) {
  const R = new Rng(t.seed + 1), C = clumpsOf(t), r0 = 0.014 * t.height + 0.03, ch = t.height - t.clear;
  const fork = add(add(t.pos, UP, t.clear), t.lean, 0.15), cen = add(add(fork, UP, ch * 0.55), t.lean, 0.85);
  const wl = (p: V3): Lit => { const q = X.light.at(p); return [q[6]!, (q[0]! + q[1]! + q[4]! + q[5]!) / 4, 0.5, q[7]!, 0, 1]; }, trunk = wl;
  const seg = D.sides > 6 ? 4 : 2;
  wood.tube([add(t.pos, UP, -0.3), add(t.pos, UP, 0.1), add(t.pos, UP, 0.5)], [r0 * 1.5, r0 * 1.25, r0], D.sides, X.barkTile, trunk);
  limb(wood, X, R, add(t.pos, UP, 0.45), fork, r0, r0 * 0.8, 0.03, seg + 1, D.sides, trunk);

  const nl = (C.length - 20) / 5, ls = Math.max(4, D.sides >> 1);
  const branch = (from: V3, group: Clump[], ra: number, rb: number) => {
    const m = mul(group.reduce((s, c) => add(s, c.p), [0, 0, 0] as V3), 1 / group.length);
    const P = limb(wood, X, R, from, lerp(from, m, 0.95), ra, rb, 0.2, 4, ls, wl);
    if (D.twigs) for (const c of group) {
      let q = P[2]!; for (const k of [1, 2, 3]) if (len(sub(P[k]!, c.p)) < len(sub(q, c.p)) && k > 1) q = P[k]!;
      limb(wood, X, R, q, c.p, Math.min(r0 * 0.16, ra * 0.6), 0.012, 0.2, 2, 4, wl);
    }
  };
  if (Number.isInteger(nl) && nl >= 3 && nl <= 8) {
    for (let i = 0; i < nl; i++) branch(add(fork, UP, -R.r(0, 1.0)), C.slice(i * 5, i * 5 + 5), r0 * 0.5, r0 * 0.15);
    const top = add(add(t.pos, UP, t.height - ch * 0.15), t.lean), P = limb(wood, X, R, fork, top, r0 * 0.5, 0.03, 0.1, 4, ls, wl);
    if (D.twigs) for (const c of C.slice(C.length - 6)) limb(wood, X, R, P[R.f() < 0.5 ? 2 : 3]!, c.p, 0.05, 0.015, 0.2, 2, 4, wl);
  } else {
    // Unknown layout: one limb per sector.
    const sec: Clump[][] = [[], [], [], [], []];
    for (const c of C) sec[Math.floor(((Math.atan2(c.p[2] - cen[2], c.p[0] - cen[0]) / 6.2832 + 1) % 1) * 5)]!.push(c);
    for (const g of sec) if (g.length) branch(fork, g, r0 * 0.5, r0 * 0.15);
  }

  const face = X.cards[`${t.kind}_face`]!, side = X.cards[`${t.kind}_side`]!, big = X.cards[`${t.kind}_big`]!;
  for (const c of C) {
    const out = norm(sub(c.p, cen)), L = X.light.at(add(c.p, out, c.r * 0.5));
    if (D.cast) {
      // Cards facing the light, so the shade on the road matches the crown's bulk at any hour.
      for (let j = 0; j < D.cards; j++) {
        const p = add(c.p, R.g3(c.r * 0.45));
        leaf.facing(p, norm(add(X.sun, R.g3(0.35))), R.g3(), R.pick(big), (c.r / 1.45) * 0.75, X.frame);
      }
      continue;
    }
    const n = D.cards, whole = n <= 2;
    for (let j = 0; j < n; j++) {
      // Stratified directions around the clump.
      const yy = 1 - (2 * (j + R.f())) / n, a = j * 2.4 + R.f(), rr = Math.sqrt(1 - yy * yy);
      const o: V3 = [Math.cos(a) * rr, yy, Math.sin(a) * rr];
      const off: V3 = whole ? mul(o, c.r * 0.25) : mul([o[0], o[1] * 0.75, o[2]], c.r * R.r(0.45, 0.85));
      const p = add(c.p, off), d = norm(add(add(add(o, out, 0.6), UP, 0.25), R.g3(0.3)));
      const isSide = !whole && R.f() < 0.45, cd = R.pick(whole ? big : isSide ? side : face);
      // Thirteen clusters per clump, shared over the cards with some overlap for edge-on views.
      const k = whole ? (c.r / 1.45) * (n === 1 ? 1.25 : 1.1) : Math.sqrt(13 / n / cd.clusters) * 1.4 * R.r(0.9, 1.15);
      const f = whole ? norm(add([Math.cos(a + j * 1.57), 0.15, Math.sin(a + j * 1.57)], out, 0.3)) : isSide ? norm(cross(d, R.g3())) : norm(add(d, R.g3(0.5)));
      const tint = R.f();
      leaf.card(p, f, isSide ? d : add(UP, R.g3(0.4)), cd, k, (q) => {
        const l = norm(sub(q, c.p)), nn = norm(add(add(mul(norm(sub(q, cen)), 0.55), l, 0.45), UP, 0.12));
        const facing = dot(l, X.sun);
        return [nn, [Math.min(1, X.light.sunAt(q[0], q[1], q[2]) * (0.6 + 0.6 * Math.max(-0.6, facing))), skyOn(L, nn) * (1.05 + 0.25 * l[1]), tint, L[7]!, X.light.clearAt(q[0], q[1], q[2]), 0.5 + 0.3 * l[1]]];
      });
    }
  }
}

/** Rounded cross-section [across 0..1 from the inner edge, up, nAcross, nUp]. */
function profile(W: number, H: number, inset: number, k: number) {
  const w = W / 2 - inset, h = H - inset * 0.8, r = Math.min(0.3, w * 0.6, h * 0.5), out: number[][] = [[-w, 0, -1, 0]];
  for (const s of [-1, 1]) for (let i = 0; i < k; i++) {
    let a = (i / (k - 1)) * (Math.PI / 2); if (s > 0) a = Math.PI / 2 - a;
    out.push([s * (w - r + r * Math.cos(a)), h - r + r * Math.sin(a), s * Math.cos(a), Math.sin(a)]);
  }
  out.push([w, 0, 1, 0]);
  const arc = [0]; for (let j = 1; j < out.length; j++) arc.push(arc[j - 1]! + Math.hypot(out[j]![0]! - out[j - 1]![0]!, out[j]![1]! - out[j - 1]![1]!));
  return { out, arc };
}

function bed(b: BedSpec, idx: number, shell: Soup, leaf: Soup, X: Ctx, D: Detail) {
  const R = new Rng(100 + idx), H = b.height, N = b.inner.length;
  if (N < 2) return;
  const W = len(sub(b.outer[0]!, b.inner[0]!));
  const mid = b.inner.map((p, i) => lerp(p, b.outer[i]!, 0.5));
  // Probes just outside the inner face, above the top and outside the outer face.
  const probes = mid.map((p, i) => {
    const ax = norm(sub(b.outer[i]!, b.inner[i]!)), q = add(p, UP, H + 0.5);
    return [-1, 0, 1].map((e) => X.light.at(add(q, ax, e * (W / 2 + 0.8))));
  });
  const cum = [0]; for (let i = 1; i < N; i++) cum.push(cum[i - 1]! + len(sub(mid[i]!, mid[i - 1]!)));
  const frame = (i: number, t: number) => {
    const A = lerp(b.inner[i]!, b.inner[i + 1]!, t), B = lerp(b.outer[i]!, b.outer[i + 1]!, t), ax = norm(sub(B, A));
    return { c: lerp(A, B, 0.5), ax, f: norm(sub(mid[i + 1]!, mid[i]!)), s: cum[i]! + (cum[i + 1]! - cum[i]!) * t, L: probes[i]!.map((L, e) => L.map((v, k) => v + (probes[i + 1]![e]![k]! - v) * t)) };
  };
  type F = ReturnType<typeof frame>;
  const swell = (s: number) => 1 + 0.08 * Math.sin(s * 0.7) + 0.05 * Math.sin(s * 2.3);
  const at = (F: F, x: number, y: number): V3 => add(add(F.c, F.ax, x), UP, y * swell(F.s));
  const probe = (F: F, nx: number): Probe => { const A = F.L[1]!, B = F.L[nx < 0 ? 0 : 2]!, t = Math.abs(nx); return A.map((v, k) => v + (B[k]! - v) * t); };
  // Clipped hedges shade themselves more than crowns do.
  // Tint above 2 marks bed foliage, which takes its own gain.
  const lit = (L: Probe, n: V3, k: number, ks: number, tint = 0.5): Lit => [L[6]! * ks, skyOn(L, n) * k * 0.85, tint + 2, L[7]! * k * 0.5, 0, ks];
  const ao = (y: number) => 0.4 + 0.6 * Math.min(1, Math.max(0, y / H));

  // Shell.
  // The caster fills out toward the leaf cards around the shell, so the shadow meets the hedge.
  const fine = D.bed > 0.4, inset = Math.min(0.2, W * 0.15) * (D.cast ? 0.4 : 1), { out, arc } = profile(W, H, inset, fine ? 4 : 2), M = out.length;
  let prev = -1;
  const ring = (F: F) => {
    const i0 = shell.n;
    out.forEach((q, j) => { const n = add(mul(F.ax, q[2]!), UP, q[3]!); shell.v(at(F, q[0]!, q[1]!), n, F.f, F.s / 2, arc[j]! / 2, lit(probe(F, q[2]!), n, ao(q[1]!) * 0.75, 0.6)); });
    if (prev >= 0) for (let j = 0; j < M - 1; j++) { const a = prev + j, c = i0 + j; shell.i.push(a, c, c + 1, a, c + 1, a + 1); }
    prev = i0;
  };
  for (let i = 0; i < N - 1; i++) { ring(frame(i, 0)); if (fine) ring(frame(i, 0.5)); }
  ring(frame(N - 2, 1));
  for (const [F, sg] of [[frame(0, 0), -1], [frame(N - 2, 1), 1]] as const) {
    const n = mul(F.f, sg), c = shell.v(at(F, 0, H * 0.3), n, F.ax, 0, 0, lit(F.L[1]!, n, 0.5, 0.5));
    out.forEach((q, j) => { shell.v(at(F, q[0]!, q[1]!), n, F.ax, q[0]! / 2, q[1]! / 2, lit(F.L[1]!, n, ao(q[1]!) * 0.7, 0.5)); if (j) shell.i.push(c, c + j, c + j + 1); });
  }

  // Cards.
  if (D.cast) return;
  const sp = profile(W, H, inset * 0.8, 5), per = sp.arc[sp.arc.length - 1]!;
  const face = X.cards[`${b.kind}_face`]!, side = X.cards[`${b.kind}_side`]!, base = (b.kind === 'hedge' ? 11 : 6) * (b.lean ?? 1);
  const put = (F: F, c: V3, n: V3, k: number) => {
    const isSide = R.f() < 0.45, cd = R.pick(isSide ? side : face), tint = R.f(), L = probe(F, dot(n, F.ax)), s = Math.min(1, 0.55 + H * 0.5) * (b.kind === 'hedge' ? 0.75 : 0.85) * k * R.r(0.75, 1.05);
    const f = isSide ? norm(cross(n, R.g3())) : norm(add(n, R.g3(0.45)));
    leaf.card(c, f, isSide ? add(n, UP, 0.3) : R.g3(), cd, s, (q) => {
      const nn = norm(add(add(mul(n, 0.8), sub(q, c), 0.8), UP, 0.25)), y = q[1] - F.c[1];
      return [nn, lit(L, nn, ao(y) * (0.7 + 0.6 * tint), (0.3 + 0.8 * ao(y)) * (0.6 + 0.8 * tint), tint)];
    });
  };
  for (let i = 0; i < N - 1; i++) {
    const k = 1 / Math.sqrt(D.bed) * (b.lean ? 1.15 : 1), count = Math.round((cum[i + 1]! - cum[i]!) * per * base * D.bed);
    for (let m = 0; m < count; m++) {
      const F = frame(i, R.f()), a = R.r(0.1, b.lean ? per - H * 0.7 : per - 0.1);
      let j = 1; while (j < sp.arc.length - 1 && sp.arc[j]! < a) j++;
      const t = (a - sp.arc[j - 1]!) / (sp.arc[j]! - sp.arc[j - 1]! || 1), q = sp.out[j - 1]!.map((v, e) => v + (sp.out[j]![e]! - v) * t);
      put(F, add(at(F, q[0]!, q[1]!), R.g3(0.04)), norm(add(mul(F.ax, q[2]!), UP, q[3]!)), k);
    }
  }
  for (const [F, sg] of [[frame(0, 0), -1], [frame(N - 2, 1), 1]] as const) {
    const n = mul(F.f, sg);
    for (let m = 0; m < W * H * base * D.bed; m++) put(F, add(at(F, R.r(-0.4, 0.4) * W, R.r(0.15, 0.9) * H), n, 0.08), n, 1 / Math.sqrt(D.bed));
  }
}

/** `surface`: normal xy, occlusion, translucency. */
interface Tex { albedo: THREE.Texture; surface: THREE.Texture }

const VERT = /* glsl */ `
attribute vec3 aT; attribute vec4 aL; attribute vec2 aS;
varying vec3 vW, vN, vT; varying vec4 vL; varying vec2 vUv, vS;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vN = normal; vT = aT; vL = aL; vUv = uv; vS = aS;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** Leaf and bark response: radiance = albedo * irradiance / pi. */
const LIGHT = /* glsl */ `
uniform vec3 fSunDir, fSun, fSky; uniform vec4 fK, fK2; uniform vec2 uLeaf;
varying vec3 vW, vN, vT; varying vec4 vL; varying vec2 vUv, vS;
const float IPI = 0.31830989;
const vec3 TINT = vec3(1.6, 1.7, 0.6);
vec3 fNormal(vec4 s) { vec2 n = s.xy * 2.0 - 1.0; return vec3(n, sqrt(max(1.0 - dot(n, n), 0.02))); }
// The gains in fK start from a fit to Cycles renders of this foliage.
vec3 leafLight(vec3 alb, vec3 N, vec3 V, float ao, float tr, vec4 l) {
  float nl = dot(N, fSunDir);
  vec3 body = alb * ((1.0 - tr) + TINT * tr);
  float occ = ao * ao;
  vec3 amb = fSky * IPI * l.y * occ * fK.x;
  // Many leaf orientations share one texel, so the sun wraps around the crown normal.
  float wrap = clamp((nl + 0.6) / 1.6, 0.0, 1.0) * (0.8 + 0.5 * pow(max(dot(-V, fSunDir), 0.0), 2.0));
  vec3 E = fSun * IPI * l.x * wrap * mix(0.4, 1.0, ao) * fK.y;
  vec3 B = fSun * IPI * l.w * occ * fK.z;
  vec3 L = amb + E + B;
  vec3 c = body * L + (amb + B) * 0.015 * fK.w;
  return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.05) * uLeaf.x;
}`;

/** Sun visibility from the engine's four cascades: the first that holds the point, four taps. */
const LIVE = /* glsl */ `
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SUN_LIGHT_SHADOWS > 0
#define F_LIVE
struct SunLightShadow { float shadowIntensity; float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
uniform SunLightShadow sunLightShadows[NUM_SUN_LIGHT_SHADOWS];
uniform sampler2DShadow sunShadowMap[NUM_SUN_LIGHT_SHADOWS];
uniform mat4 sunShadowMatrix[4];
uniform vec4 sunShadowCascade[4];
float fLive(vec3 wp) {
  SunLightShadow L = sunLightShadows[0];
  if (L.shadowIntensity <= 0.0) return 1.0;
  for (int i = 0; i < 4; i++) {
    vec3 p = (sunShadowMatrix[i] * vec4(wp, 1.0)).xyz;
    vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25));
    if (max(q.x, q.y) < 0.235 && p.z > 0.0 && p.z < 1.0) {
      #ifdef USE_REVERSED_DEPTH_BUFFER
      p.z += sunShadowCascade[i].w * L.shadowBias;
      #else
      p.z -= sunShadowCascade[i].w * L.shadowBias;
      #endif
      vec2 o = L.shadowRadius / L.shadowMapSize;
      float s = texture(sunShadowMap[0], vec3(p.xy + o, p.z)) + texture(sunShadowMap[0], vec3(p.xy - o, p.z))
        + texture(sunShadowMap[0], vec3(p.xy + vec2(o.x, -o.y), p.z)) + texture(sunShadowMap[0], vec3(p.xy + vec2(-o.x, o.y), p.z));
      return mix(1.0, s * 0.25, L.shadowIntensity);
    }
  }
  return 1.0;
}
#endif
// x margin past the canopy, y and z offsets of the near lookup in crowns and on trunks and beds,
// w how far the crown shading worked out at load still holds.
uniform vec4 fSh;
vec4 fShade(vec4 l, vec3 N, bool low) {
  #ifdef F_LIVE
  if (low) {
    // Trunks and beds take the same shadow as the road beside them.
    float near = fLive(vW + fSunDir * fSh.z + N * 0.2);
    l.x = min(vS.y, 1.0) * mix(0.1, 1.0, near); l.w *= mix(0.5, 1.0, near);
    return l;
  }
  // Crowns keep their soft inner shading and take towers and other occluders from beyond the canopy.
  float vis = 0.0, far = 0.0;
  if (fSh.w > 0.0) { far = fLive(vW + fSunDir * (vS.x + fSh.x)); vis = l.x * far; }
  if (fSh.w < 1.0) {
    float near = fLive(vW + fSunDir * fSh.y + N * 0.2);
    vis = mix(min(1.0, vS.y * (0.9 + 0.6 * clamp(dot(N, fSunDir), -0.6, 1.0))) * mix(0.2, 1.0, near), vis, fSh.w);
    far = mix(mix(0.5, 1.0, near), far, fSh.w);
  }
  l.x = vis; l.w *= far;
  #endif
  return l;
}`;

/** fSun and fSky are irradiance in engine units, written by the host each frame. */
function lightUniforms(inp: FoliageInput) {
  return {
    fSunDir: { value: new THREE.Vector3(...inp.sunDir).normalize() },
    fSun: { value: new THREE.Vector3() },
    fSky: { value: new THREE.Vector3() },
    /** x sky, y sun, z bounced sun, w sheen. */
    fK: { value: new THREE.Vector4(0.27, 0.23, 0.06, 1) },
    /** x gain, y alpha cutoff. */
    uLeaf: { value: new THREE.Vector2(1, 0.4) },
    fSh: { value: new THREE.Vector4(3, 2.5, 0.8, 1) },
    /** x normal strength, y hedge gain, z alpha boost per mip, w bark gain. */
    fK2: { value: new THREE.Vector4(0.8, 0.9, 0.2, 0.45) },
  };
}

function foliageShader(kind: 'leaf' | 'shell' | 'bark', inp: FoliageInput, shared: Record<string, THREE.IUniform>, t: Tex) {
  const u: Record<string, THREE.IUniform> = { ...(inp.live ? THREE.UniformsUtils.clone(THREE.UniformsLib.lights) : {}), ...inp.uniforms, ...shared, tA: { value: t.albedo }, tS: { value: t.surface } };
  const body = kind === 'bark' ? `
  vec3 alb = texture2D(tA, vUv).rgb * fK2.w;
  vec4 L = fShade(vL, N0, true);
  vec3 c = alb * IPI * (fSun * max(dot(N, fSunDir), 0.0) * L.x + fSky * L.y * (0.8 + 0.4 * N.y) + fSun * L.w * fK.z) * uLeaf.x;` : `
  vec4 A = texture2D(tA, vUv); vec3 D = S.bba;
  ${kind === 'leaf' ? `vec2 tx = vUv * vec2(textureSize(tA, 0)); vec2 dx = dFdx(tx), dy = dFdy(tx);
  if (A.a * (1.0 + max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))) * fK2.z) < uLeaf.y) discard;
  A.rgb *= mix(vec3(0.86, 0.9, 0.92), vec3(1.14, 1.1, 1.08), fract(vL.z));` : ''}
  vec4 L = fShade(vL, N0, vL.z > 1.5);
  vec3 c = leafLight(A.rgb, N, V, D.r, D.b, L) * (vL.z > 1.5 ? fK2.y : 1.0);`;
  return new THREE.ShaderMaterial({
    name: 'foliage-' + kind, uniforms: u, lights: !!inp.live, side: kind === 'bark' ? THREE.FrontSide : THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `${inp.glsl}\n${LIGHT}\n${inp.live ? LIVE : 'vec4 fShade(vec4 l, vec3 N, bool low) { return l; }'}
uniform sampler2D tA, tS;
void main() {
  vec3 N0 = normalize(vN), V = normalize(cameraPosition - vW);
  vec3 T = normalize(vT - N0 * dot(vT, N0) + 1e-5), B = cross(N0, T);
  vec4 S = texture2D(tS, vUv); vec3 m = fNormal(S);
  vec3 N = normalize(T * m.x + B * m.y + N0 * (m.z / fK2.x));
  ${body}
  gl_FragColor = vec4(bakedOut(c, vW), 1.0);
}`,
  });
}

interface Kit { cards: Record<string, Card[]>; barkTile: number; textures: Record<string, { albedo: string; surface: string }> }
interface Tier { near: number; far: number; lods: [Detail, Detail, Detail]; px: number; casters: number }
const TIERS: Record<FoliageInput['tier'], Tier> = {
  medium: { near: 35, far: 90, px: 1536, casters: 3, lods: [{ cards: 6, twigs: false, sides: 8, bed: 0.6 }, { cards: 3, twigs: false, sides: 6, bed: 0.3 }, { cards: 2, twigs: false, sides: 4, bed: 0.1 }] },
  high: { near: 55, far: 120, px: 2048, casters: 3, lods: [{ cards: 9, twigs: true, sides: 10, bed: 1.0 }, { cards: 4, twigs: false, sides: 6, bed: 0.5 }, { cards: 2, twigs: false, sides: 5, bed: 0.15 }] },
  ultra: { near: 70, far: 130, px: 3072, casters: 3, lods: [{ cards: 9, twigs: true, sides: 12, bed: 1.1 }, { cards: 4, twigs: true, sides: 8, bed: 0.6 }, { cards: 2, twigs: false, sides: 6, bed: 0.25 }] },
};
const CHUNK = 60;
const KINDS = [['bark', 'bark', 'bark'], ['hedge', 'shell', 'hedge_shell'], ['broad', 'shell', 'broad_shell'], ['leaves', 'leaf', 'cards']] as const;

export async function buildFoliage(dir: string, inp: FoliageInput, light: LightField) {
  const tier = TIERS[inp.tier], kit = await assetIO.json<Kit>(dir + 'kit.json');
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);
  let bytes = 0;
  const load = async (f: string, srgb: boolean, wrap: boolean) => {
    let bmp = await createImageBitmap(new Blob([await assetIO.read(dir + f)]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const cap = srgb ? tier.px : tier.px / 2;
    if (bmp.width > cap) {
      const small = await createImageBitmap(bmp, { resizeWidth: cap, resizeHeight: cap, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      bmp.close(); bmp = small;
    }
    const t = own(new THREE.Texture(bmp)); t.flipY = false; t.needsUpdate = true; t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    bytes += bmp.width * bmp.height * 4 * 1.33;
    return t;
  };
  const T: Record<string, Tex> = Object.fromEntries(await Promise.all(Object.entries(kit.textures).map(async ([k, f]) => {
    const [albedo, surface] = await Promise.all([load(f.albedo, true, k !== 'cards'), load(f.surface, false, k !== 'cards')]);
    return [k, { albedo, surface }];
  })));
  const U = lightUniforms(inp), X: Ctx = { cards: kit.cards, sun: inp.sunDir, frame: lightFrame(inp.sunDir), light, barkTile: kit.barkTile };
  const mats = KINDS.map(([, kind, tex]) => own(foliageShader(kind, inp, U, T[tex]!)));
  // The shadow pass takes its alpha cutout from the mesh's own material.
  const depth = own(new THREE.MeshBasicMaterial({ map: T.cards!.albedo, alphaTest: 0.35, side: THREE.DoubleSide }));
  const solid = own(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const turn = own(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }));
  turn.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute vec3 aT;\n' + s.vertexShader.replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); mvPosition.xyz += aT; gl_Position = projectionMatrix * mvPosition;');
  };
  turn.customProgramCacheKey = () => 'foliage-caster-turn';
  const root = new THREE.Group(); root.name = 'straitsview-foliage';

  const groups = new Map<number, { trees: TreeSpec[]; beds: [BedSpec, number][]; to?: THREE.Group }>();
  const grp = (at: number) => { const k = Math.floor(at / CHUNK); let g = groups.get(k); if (!g) groups.set(k, (g = { trees: [], beds: [] })); return g; };
  for (const t of inp.trees) grp(t.at).trees.push(t);
  inp.beds.forEach((b, i) => grp(b.at).beds.push([b, i]));
  const extra = (inp.extra ?? []).map((x, i) => {
    const to = new THREE.Group(); root.add(to);
    if (x.trees.length || x.beds.length) groups.set(-1 - i, { trees: x.trees, beds: x.beds.map((b, j) => [b, 500 + j]), to });
    return to;
  });

  const chunks: { box: THREE.Box3; lods: THREE.Group[]; tris: number[]; cur: number }[] = [];
  for (const g of groups.values()) {
    const o: V3 = g.trees[0]?.pos ?? g.beds[0]![0].inner[0]!, box = new THREE.Box3(), v = new THREE.Vector3();
    const lods: THREE.Group[] = [], tris: number[] = [];
    tier.lods.forEach((D, li) => {
      const S = KINDS.map(() => new Soup(o));
      for (const t of g.trees) tree(t, S[0]!, S[3]!, X, D);
      for (const [b, i] of g.beds) bed(b, i, S[b.kind === 'hedge' ? 1 : 2]!, S[3]!, X, D);
      const G = new THREE.Group(); G.position.fromArray(o); let n = 0;
      S.forEach((s, k) => {
        if (!s.i.length) return;
        const geo = own(s.build()), m = new THREE.Mesh(geo, mats[k]); m.name = 'foliage-' + KINDS[k]![0]; m.userData.noReflection = true; m.receiveShadow = !!inp.live;
        G.add(m); n += s.i.length / 3;
      });
      G.visible = false; (g.to ?? root).add(G); lods.push(G); tris.push(n);
    });
    // Shadow-only copies cast into the same maps that shade karts and people.
    const C = [new Soup(o), new Soup(o), new Soup(o)], CD: Detail = { cards: 4, twigs: false, sides: 4, bed: 0, cast: true };
    for (const t of g.trees) tree(t, C[0]!, C[2]!, X, CD);
    for (const [b, i] of g.beds) bed(b, i, C[1]!, C[2]!, X, CD);
    C.forEach((s, k) => {
      if (!s.i.length) return;
      const c = new THREE.Mesh(own(s.build()), k === 2 ? depth : solid); c.position.fromArray(o); c.castShadow = true; c.name = 'foliage-caster';
      c.userData.shadowCascades = tier.casters; c.userData.noReflection = true;
      if (k === 2) { c.customDepthMaterial = turn; c.geometry.boundingSphere!.radius += 4; }
      c.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(c);
      (g.to ?? root).add(c);
    });
    for (const t of g.trees) box.expandByPoint(v.fromArray(t.pos));
    for (const [b] of g.beds) for (const p of b.inner) box.expandByPoint(v.fromArray(p));
    box.min.y -= 50; box.max.y += 50;
    chunks.push({ box, lods, tris, cur: -1 });
  }
  const stats = { tris: 0, draws: 0, texMB: Math.round(bytes / 1e6) };
  return {
    root, extra, stats, u: U,
    update(cam: THREE.Camera) {
      stats.tris = stats.draws = 0;
      for (const c of chunks) {
        const d = c.box.distanceToPoint(cam.position), l = d < tier.near ? 0 : d < tier.far ? 1 : d < 450 ? 2 : -1;
        if (l !== c.cur) { if (c.cur >= 0) c.lods[c.cur]!.visible = false; if (l >= 0) c.lods[l]!.visible = true; c.cur = l; }
        if (l >= 0) { stats.tris += c.tris[l]!; stats.draws += c.lods[l]!.children.length; }
      }
    },
    dispose() { root.removeFromParent(); for (const x of owned.splice(0)) x.dispose(); },
  };
}
