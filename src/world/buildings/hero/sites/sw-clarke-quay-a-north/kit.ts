// Modelling helpers for Clarke Quay Block A north. Heights are metres above ground.
import { Rng, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, LOCAL, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroPlaceOpts, HeroSurface, HeroWindow } from '../../api';
import { ART, OUTLINES } from './art';
import { NIGHT } from './look';

export type P2 = [number, number];
export type Hole = [number, number, number, number]; // s0 h0 s1 h1
/** A patch of run-off staining cut into a wall: columns of marks fading downward from h1. */
export interface Stain { f: HeroFrame; d: number; r: Hole; amt: number; pitch: number }
interface Pending { f: HeroFrame; r: Hole; d: number; holes: Hole[]; m: HeroSurface }
const same = (a: HeroFrame, b: HeroFrame) => Math.abs(a.o[0] - b.o[0]) + Math.abs(a.o[1] - b.o[1]) + Math.abs(a.t[0] - b.t[0]) + Math.abs(a.t[1] - b.t[1]) < 1e-3;

export const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom, ALL = SIDES.all;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  private cur: HeroSurface = { mat: 'plaster' };
  private walls: Pending[] = []; private stains: Stain[] = [];
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; this.rng = new Rng(1872); }
  /** Select a colour tile of the site atlas. */
  art(name: string, glow = 0, o: Partial<HeroSurface> = {}) {
    if (!ART[name]) throw new Error(`no atlas tile ${name}`);
    const s: HeroSurface = { mat: 'paint', tint: '#6a6460', sculpt: name, wear: 0, ...(glow ? { glow: +(glow * (o.indoor ? 1 : NIGHT.sign)).toFixed(3), glowColor: '#ffffff' } : {}), ...o };
    this.cur = s; this.m.use(s); return this;
  }
  /** Colour tile stretched over a rectangle. */
  pic(name: string, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, glow = 0, o?: Partial<HeroSurface>) { this.art(name, glow, o); this.rect(f, s0, h0, s1, h1, d); }
  /** Colour tile centred on (c, h), `ht` tall at its own aspect. */
  fit(name: string, f: HeroFrame, c: number, h: number, ht: number, d: number, glow = 0, o?: Partial<HeroSurface>) { const w = (ht * ART[name]) / 2; this.pic(name, f, c - w, h - ht / 2, c + w, h + ht / 2, d, glow, o); }
  /** Convex counter-clockwise outline in the facade plane, textured from the tile stretched over `r`. */
  cutout(f: HeroFrame, pts: P2[], d: number, [s0, h0, s1, h1]: Hole) {
    const idx: number[] = []; for (let i = 1; i + 1 < pts.length; i++) idx.push(0, i, i + 1);
    this.m.raw(pts.map((q) => this.p(f, q[0], q[1], d)), pts.map((): Vec3 => [f.n[0], 0, f.n[1]]), pts.map((q): Vec2 => [(q[0] - s0) / (s1 - s0), (q[1] - h0) / (h1 - h0)]), idx);
  }
  /** Place an instanced module authored once around the origin of LOCAL. */
  inst(key: string, f: HeroFrame, s: number, h: number, d: number, build: (q: Kit, L: HeroFrame) => void, o?: HeroPlaceOpts) {
    const mod = this.m.module(key, (m) => { const q = new Kit({ m, lod: this.lod, rng: this.rng, b: [] }); q.g = 0; build(q, LOCAL); });
    this.m.place(mod, f, s, this.g + h, d, o);
  }
  /** Raised lettering cut from traced outlines. Each glyph stands on the frame `seat` gives for its offset from the centre. */
  bent(name: string, seat: (x: number) => HeroFrame, h: number, t: number, face: HeroSurface, edge: HeroSurface) {
    for (const g of OUTLINES[name]) {
      let lo = 1e9, hi = -1e9; for (let i = 0; i < g[0].length; i += 2) { lo = Math.min(lo, g[0][i]); hi = Math.max(hi, g[0][i]); }
      const x = (lo + hi) / 2000; this.glyphs([g], seat(x), -x, h, -0.01, t, face, edge);
    }
  }
  /** Raised lettering cut from traced outlines, centred on (c, h) and standing `t` proud of the wall. */
  letters(name: string, f: HeroFrame, c: number, h: number, d: number, t: number, face: HeroSurface, edge: HeroSurface = face) { this.glyphs(OUTLINES[name], f, c, h, d, t, face, edge); }
  private glyphs(src: number[][][], f: HeroFrame, c: number, h: number, d: number, t: number, face: HeroSurface, edge: HeroSurface) {
    const ring = (r: number[]): P2[] => { const o: P2[] = []; for (let i = 0; i < r.length; i += 2) o.push([c + r[i] / 1000, h + r[i + 1] / 1000]); return o; };
    const G = src.map((g) => g.map(ring));
    this.use(face);
    for (const [o, ...hs] of G) {
      const q = triangulate(o, hs), idx: number[] = [];
      for (let i = 0; i < q.idx.length; i += 3) {
        const [a, b, e] = [q.idx[i], q.idx[i + 1], q.idx[i + 2]], A = q.pts[a], B = q.pts[b], E = q.pts[e];
        if ((B[0] - A[0]) * (E[1] - A[1]) - (B[1] - A[1]) * (E[0] - A[0]) > 0) idx.push(a, b, e); else idx.push(a, e, b);
      }
      this.m.raw(q.pts.map((p) => this.p(f, p[0], p[1], d + t)), q.pts.map((): Vec3 => [f.n[0], 0, f.n[1]]), q.pts.map((p): Vec2 => [p[0], p[1]]), idx);
    }
    if (!this.near || t < 0.02) return;
    this.use(edge);
    // Rings keep the solid on their left, so the outward side is to the right of each edge.
    for (const g of G) for (const r of g) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], ns = b[1] - a[1], nh = a[0] - b[0];
      this.quadT(this.p(f, a[0], a[1], d), this.p(f, b[0], b[1], d), this.p(f, b[0], b[1], d + t), this.p(f, a[0], a[1], d + t), [f.t[0] * ns, nh, f.t[1] * ns]);
    });
  }
  /** Smooth tube through points in frame coordinates. */
  tube(f: HeroFrame, pts: Vec3[], r: number, seg = 5) {
    const P = pts.map((q) => this.p(f, ...q)), pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    let u: Vec3 | null = null, len = 0;
    P.forEach((p, i) => {
      const t = nrm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
      const w: Vec3 = u ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]), k = w[0] * t[0] + w[1] * t[1] + w[2] * t[2];
      const U = (u = nrm([w[0] - t[0] * k, w[1] - t[1] * k, w[2] - t[2] * k])), V = crs(t, U);
      if (i) len += Math.hypot(...sub(p, P[i - 1]));
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n: Vec3 = [U[0] * c + V[0] * s, U[1] * c + V[1] * s, U[2] * c + V[2] * s];
        pos.push([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r]); nn.push(n); uv.push([a * r, len]);
        if (i && j < seg) { const q = (i - 1) * (seg + 1) + j, e = q + seg + 1; idx.push(q, q + 1, e + 1, q, e + 1, e); }
      }
    });
    this.m.raw(pos, nn, uv, idx);
  }
  /** Build with everything scaled uniformly by `z` about the ground point at the origin of `f`. */
  scaled(f: HeroFrame, z: number, build: () => void) {
    this.flush();
    const m = this.m, v0 = m.pos.length, l0 = m.lights.length, i0 = m.instances.length;
    build(); this.flush();
    const X = (x: number) => f.o[0] + (x - f.o[0]) * z, Y = (y: number) => this.g + (y - this.g) * z, Z = (q: number) => f.o[1] + (q - f.o[1]) * z;
    const T = (p: Vec3): Vec3 => [X(p[0]), Y(p[1]), Z(p[2])];
    for (let i = v0; i < m.pos.length; i += 3) { m.pos[i] = X(m.pos[i]); m.pos[i + 1] = Y(m.pos[i + 1]); m.pos[i + 2] = Z(m.pos[i + 2]); }
    for (let i = l0; i < m.lights.length; i++) m.lights[i].pos = T(m.lights[i].pos);
    for (let i = i0; i < m.instances.length; i++) { const q = m.instances[i]; q.o = T(q.o); q.scale = [q.scale[0] * z, q.scale[1] * z, q.scale[2] * z]; }
  }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) {
    const o = { ...s };
    if (o.glow && !o.indoor) o.glow = +(o.glow * NIGHT.glow).toFixed(3);
    this.cur = s; this.m.use(o); return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3) { this.m.quad(a, b, c, d); }
  /** Quad facing `toward`. */
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
    const n = crs(sub(b, a), sub(d, a));
    if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  polyT(pts: Vec3[], toward: Vec3) {
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    this.m.poly(n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? pts.slice().reverse() : pts);
  }
  /** Convex polygon in the facade plane. */
  shape(f: HeroFrame, pts: [number, number][], d: number) { this.polyT(pts.map(([s, h]) => this.p(f, s, h, d)), [f.n[0], 0, f.n[1]]); }
  /** Extruded convex facade-plane polygon. */
  slab(f: HeroFrame, pts: [number, number][], d0: number, d1: number) {
    this.shape(f, pts, d1);
    if (this.far) return;
    let cs = 0, ch = 0; for (const q of pts) { cs += q[0] / pts.length; ch += q[1] / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ms = (a[0] + b[0]) / 2 - cs, mh = (a[1] + b[1]) / 2 - ch;
      this.quadT(this.p(f, a[0], a[1], d0), this.p(f, b[0], b[1], d0), this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
    }
  }
  /** Straight bar in the facade plane. */
  bar(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, w: number, d0: number, d1: number) {
    if (Math.abs(s0 - s1) < 1e-4) { this.box(f, s0 - w / 2, Math.min(h0, h1), d0, s0 + w / 2, Math.max(h0, h1), d1, 13); return; }
    if (Math.abs(h0 - h1) < 1e-4) { this.box(f, Math.min(s0, s1), h0 - w / 2, d0, Math.max(s0, s1), h0 + w / 2, d1, 49); return; }
    const l = Math.hypot(s1 - s0, h1 - h0), ns = (-(h1 - h0) / l) * w / 2, nh = ((s1 - s0) / l) * w / 2;
    const q: [number, number][] = [[s0 - ns, h0 - nh], [s1 - ns, h1 - nh], [s1 + ns, h1 + nh], [s0 + ns, h0 + nh]];
    this.quad(this.p(f, ...q[0], d1), this.p(f, ...q[1], d1), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1));
    if (d1 - d0 > 1e-3 && this.near) {
      const t: Vec3 = [f.t[0] * ns, nh, f.t[1] * ns];
      this.quadT(this.p(f, ...q[0], d0), this.p(f, ...q[1], d0), this.p(f, ...q[1], d1), this.p(f, ...q[0], d1), [-t[0], -t[1], -t[2]]);
      this.quadT(this.p(f, ...q[3], d0), this.p(f, ...q[2], d0), this.p(f, ...q[2], d1), this.p(f, ...q[3], d1), t);
    }
  }
  /** Box with chamfered vertical front edges. */
  bevel(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.08, sides: number = OUT) {
    if (!this.near || d1 - d0 < b * 1.5) { this.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
    this.box(f, s0, h0, d0, s1, h1, d1 - b, 12);
    this.rect(f, s0 + b, h0, s1 - b, h1, d1);
    this.quad(this.p(f, s0, h0, d1 - b), this.p(f, s0 + b, h0, d1), this.p(f, s0 + b, h1, d1), this.p(f, s0, h1, d1 - b));
    this.quad(this.p(f, s1 - b, h0, d1), this.p(f, s1, h0, d1 - b), this.p(f, s1, h1, d1 - b), this.p(f, s1 - b, h1, d1));
    const r = (h: number) => [this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1 - b), this.p(f, s1 - b, h, d1), this.p(f, s0 + b, h, d1), this.p(f, s0, h, d1 - b)];
    if (sides & 16) this.polyT(r(h1), [0, 1, 0]);
    if (sides & 32) this.polyT(r(h0), [0, -1, 0]);
  }
  /** Swept moulding along a frame. Profile is [d, h] from bottom to top. Ends extend by `e`. */
  mould(f: HeroFrame, s0: number, s1: number, prof: [number, number][], e0 = 0, e1 = 0) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [da, ha] = prof[i], [db, hb] = prof[i + 1];
      if (Math.abs(da - db) + Math.abs(ha - hb) < 1e-4) continue;
      this.quad(this.p(f, s0 - e0 * da, ha, da), this.p(f, s1 + e1 * da, ha, da), this.p(f, s1 + e1 * db, hb, db), this.p(f, s0 - e0 * db, hb, db));
    }
    if (this.near) for (const [s, e, k] of [[s0, e0, -1], [s1, e1, 1]] as const) {
      if (e !== 0) continue;
      for (let i = 0; i + 1 < prof.length; i++) {
        const [da, ha] = prof[i], [db, hb] = prof[i + 1], back = Math.min(0, prof[0][0], prof[prof.length - 1][0]);
        if (Math.abs(hb - ha) < 1e-4) continue;
        this.quadT(this.p(f, s, ha, back), this.p(f, s, ha, da), this.p(f, s, hb, db), this.p(f, s, hb, back), [f.t[0] * k, 0, f.t[1] * k]);
      }
    }
  }
  /** Box whose four front edges are chamfered, with smooth normals across the chamfer. */
  soft(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.03, sides: number = 61) {
    b = Math.min(b, (s1 - s0) / 3, (h1 - h0) / 3, (d1 - d0) / 2);
    if (!this.near || b < 0.008) { this.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
    const T: Vec3 = [f.t[0], 0, f.t[1]], N: Vec3 = nrm([f.n[0], 0, f.n[1]]), U: Vec3 = [0, 1, 0];
    const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
    const mix = (a: Vec3, c: Vec3, k: number): Vec3 => nrm([a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k, a[2] + (c[2] - a[2]) * k]);
    const e = d1 - b, pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    const q = (P: Vec3[], n: Vec3[]) => {
      const i = pos.length; pos.push(...P); nn.push(...n);
      for (const p of P) uv.push([p[0] * f.t[0] + p[2] * f.t[1] + (p[0] * f.n[0] + p[2] * f.n[1]) * 0.7, p[1] + (p[0] * f.n[0] + p[2] * f.n[1]) * 0.7]);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    // Outer and inner rings, counter-clockwise from bottom-left.
    const O: [number, number][] = [[s0, h0], [s1, h0], [s1, h1], [s0, h1]], I: [number, number][] = [[s0 + b, h0 + b], [s1 - b, h0 + b], [s1 - b, h1 - b], [s0 + b, h1 - b]];
    const D = [neg(U), T, U, neg(T)], bit = [32, 8, 16, 4];
    q(I.map((p) => this.p(f, p[0], p[1], d1)), [N, N, N, N]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, a = this.p(f, ...O[i], e), c = this.p(f, ...O[j], e), n1 = mix(D[i], N, 0.25), n2 = mix(D[i], N, 0.75);
      q([a, c, this.p(f, ...I[j], d1), this.p(f, ...I[i], d1)], [n1, n1, n2, n2]);
      if (sides & bit[i]) q([this.p(f, ...O[i], d0), this.p(f, ...O[j], d0), c, a], [D[i], D[i], D[i], D[i]]);
    }
    this.m.raw(pos, nn, uv, idx);
    if (sides & 2) this.box(f, s0, h0, d0, s1, h1, d1, 2);
  }
  /** Smooth surface of revolution around a vertical axis from [r, h] pairs, bottom to top. */
  turn(x: number, z: number, prof: [number, number][], seg = 12) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    prof.forEach(([r, h], i) => {
      const a = prof[Math.max(0, i - 1)], c = prof[Math.min(prof.length - 1, i + 1)], dr = c[0] - a[0], dh = c[1] - a[1];
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2, cs = Math.cos(an), sn = -Math.sin(an);
        pos.push([x + cs * r, this.g + h, z + sn * r]); nn.push(nrm([cs * dh, -dr, sn * dh])); uv.push([an * 0.3, h]);
        if (i && k < seg) { const p = (i - 1) * (seg + 1) + k, t = p + seg + 1; idx.push(p, p + 1, t + 1, p, t + 1, t); }
      }
    });
    this.m.raw(pos, nn, uv, idx);
  }
  lathe2(f: HeroFrame, s: number, d: number, prof: [number, number][], seg = 12) { const [x, , z] = this.p(f, s, 0, d); this.turn(x, z, prof, seg); }
  /** Smooth grid surface. `at(u, v)` gives a point in frame coordinates; faces toward `toward`. */
  grid(f: HeroFrame, nu: number, nv: number, at2: (u: number, v: number) => Vec3, toward: Vec3, both = false) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(this.p(f, ...at2(i / nu, j / nv)));
    const G = (i: number, j: number) => pos[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    const n0 = crs(sub(G(nu, 0), G(0, 0)), sub(G(0, nv), G(0, 0))), flip = n0[0] * toward[0] + n0[1] * toward[1] + n0[2] * toward[2] < 0;
    const W = Math.hypot(...sub(G(nu, 0), G(0, 0))), H = Math.hypot(...sub(G(0, nv), G(0, 0)));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const n = nrm(crs(sub(G(i + 1, j), G(i - 1, j)), sub(G(i, j + 1), G(i, j - 1))));
      nn.push(flip ? [-n[0], -n[1], -n[2]] : n); uv.push([(i / nu) * W, (j / nv) * H]);
      if (i < nu && j < nv) { const a = j * (nu + 1) + i, c = a + nu + 1; if (flip) idx.push(a, c + 1, a + 1, a, c, c + 1); else idx.push(a, a + 1, c + 1, a, c + 1, c); }
    }
    this.m.raw(pos, nn, uv, idx);
    if (both) {
      const r: number[] = []; for (let i = 0; i < idx.length; i += 3) r.push(idx[i], idx[i + 2], idx[i + 1]);
      this.m.raw(pos, nn.map((n): Vec3 => [-n[0], -n[1], -n[2]]), uv, r);
    }
  }
  /** Wall held back until `flush`, so stains registered later can be cut into it. */
  face(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, holes: Hole[] = []) {
    if (this.near) { this.walls.push({ f, r: [s0, h0, s1, h1], d, holes, m: this.cur }); return; }
    this.wall(f, s0, h0, s1, h1, d, holes);
  }
  /** Soft run-off marks hanging from h over [s0, s1]. */
  stain(f: HeroFrame, s0: number, s1: number, h: number, len: number, d = 0, amt = 1, pitch = 0.2) {
    if (this.near && len > 0.2 && s1 - s0 > 0.3) this.stains.push({ f, d, r: [s0, h - len, s1, h], amt, pitch });
  }
  flush() {
    const keep = this.cur;
    for (const W of this.walls) {
      const [s0, h0, s1, h1] = W.r, taken: Hole[] = [...W.holes];
      this.use(W.m);
      const hit = (a: Hole, b: Hole) => a[0] < b[2] - 1e-3 && a[2] > b[0] + 1e-3 && a[1] < b[3] - 1e-3 && a[3] > b[1] + 1e-3;
      for (const S of this.stains) {
        if (Math.abs(S.d - W.d) > 1e-3 || !same(S.f, W.f)) continue;
        const r: Hole = [Math.max(s0, S.r[0]), Math.max(h0, S.r[1]), Math.min(s1, S.r[2]), Math.min(h1, S.r[3])];
        if (r[2] - r[0] < 0.3 || r[3] - r[1] < 0.2 || taken.some((o) => hit(o, r))) continue;
        taken.push(r); this.marks(W.f, r, W.d, S.amt, S.pitch);
      }
      this.wall(W.f, s0, h0, s1, h1, W.d, taken);
    }
    this.walls = []; this.stains = []; this.use(keep);
  }
  /**
   * In-plane patch of wall whose normals lean down along irregular drip columns. The surface table
   * holds one tint per face, so the lean is what gives each mark a soft edge.
   */
  marks(f: HeroFrame, [s0, h0, s1, h1]: Hole, d: number, amt: number, pitch: number) {
    const r = new Rng(Math.round(s0 * 97 + h1 * 613 + f.o[0] * 7 + f.o[1] * 3)), W = s1 - s0, H = h1 - h0;
    const nu = Math.max(4, Math.round(W / (pitch * 1.5))), nv = H > 1.6 ? 4 : 3;
    const raw = Array.from({ length: nu + 1 }, () => (r.chance(0.4) ? r.range(0.5, 1) : r.range(0, 0.2)));
    // Smoothed across neighbours so marks read as soft patches.
    const col = raw.map((v, i) => (i === 0 || i === nu ? [0, 0] : [(raw[i - 1] + 2 * v + raw[i + 1]) / 3.2, r.range(0.5, 1)]));
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], rows = nv === 4 ? [0, 0.45, 0.75, 0.92, 1] : [0, 0.55, 0.85, 1];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const down = 1 - rows[j], [a, l] = col[i], s = s0 + (W * i) / nu, h = h0 + H * rows[j];
      const t = j === 0 ? 0 : Math.min(0.5, 0.3 * amt * a * Math.max(0, 1 - down / (l || 1)));
      pos.push(this.p(f, s, h, d)); nn.push(nrm([f.n[0], -t, f.n[1]])); uv.push([s, this.g + h]);
      if (i < nu && j < nv) { const q = j * (nu + 1) + i, c = q + nu + 1; idx.push(q, q + 1, c + 1, q, c + 1, c); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Wall with rectangular openings left empty. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[] = []) {
    const hs = holes.filter((o) => o[2] > s0 && o[0] < s1 && o[3] > h0 && o[1] < h1);
    if (!hs.length) { this.rect(f, s0, h0, s1, h1, d); return; }
    const ys = [...new Set([h0, h1, ...hs.flatMap((o) => [o[1], o[3]])].filter((y) => y >= h0 && y <= h1).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
    const xs = [...new Set(hs.flatMap((o) => [o[0], o[2]]))].sort((a, b) => a - b);
    let open: { a: number; b: number; y: number }[] = [];
    for (let i = 0; i + 1 < ys.length; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2, cut = hs.filter((o) => o[1] < mid && o[3] > mid).sort((a, b) => a[0] - b[0]);
      const spans: [number, number][] = []; let x = s0;
      for (const o of cut) { if (o[0] > x + 1e-3) spans.push([x, o[0]]); x = Math.max(x, o[2]); }
      if (s1 > x + 1e-3) spans.push([x, s1]);
      // Split spans at every opening edge so columns run full height and no thin strip crosses the wall.
      const cols: [number, number][] = [];
      for (const [a, b] of spans) { let p = a; for (const q of xs) if (q > p + 0.05 && q < b - 0.05) { cols.push([p, q]); p = q; } cols.push([p, b]); }
      spans.splice(0, spans.length, ...cols);
      const next: typeof open = [];
      for (const [a, b] of spans) {
        const j = open.findIndex((q) => Math.abs(q.a - a) < 1e-3 && Math.abs(q.b - b) < 1e-3);
        if (j >= 0) next.push(open.splice(j, 1)[0]); else next.push({ a, b, y: ys[i] });
      }
      for (const q of open) this.rect(f, q.a, q.y, q.b, ys[i], d);
      open = next;
    }
    for (const q of open) this.rect(f, q.a, q.y, q.b, h1, d);
  }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: +(w.lit * NIGHT.lit).toFixed(3) }); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Round rod between two points. */
  rod(a: Vec3, b: Vec3, r: number, seg = 6) {
    const t = nrm(sub(b, a)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], len = Math.hypot(...sub(b, a));
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
      pos.push([a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r], [b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r]); nn.push(n, n); uv.push([an * r, 0], [an * r, len]);
      if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans', vertical = false, weight = 700) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow: +(glow * NIGHT.sign).toFixed(3), font, weight, ...(vertical ? { vertical } : {}) });
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false, spill = false) {
    // LOD1 and LOD2 reuse the LOD0 lights.
    if (!this.near) return;
    this.m.light({ pos, color: color, intensity: intensity * NIGHT.light, range, ...(live || spill ? {} : { spill: false }), ...(dir ? { dir: nrm(dir), cone } : {}), ...(live ? { live } : {}) });
  }

  /** Concave polygon in the facade plane, optionally with holes. */
  fill(f: HeroFrame, pts: [number, number][], d: number, holes: [number, number][][] = [], back = false) {
    const t = triangulate(pts, holes);
    if (!t.idx.length) return;
    // triangulate winds for (x, z) seen from +y, which is clockwise in (s, h) seen from the front.
    const idx: number[] = [];
    for (let i = 0; i < t.idx.length; i += 3) idx.push(t.idx[i], t.idx[i + (back ? 1 : 2)], t.idx[i + (back ? 2 : 1)]);
    const k = back ? -1 : 1, n: Vec3 = [f.n[0] * k, 0, f.n[1] * k];
    this.m.raw(t.pts.map((q) => this.p(f, q[0], q[1], d)), t.pts.map(() => n), t.pts.map((q) => [q[0], q[1]] as Vec2), idx);
  }
  /** Flat horizontal rectangle in a frame. */
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    const A = this.p(f, s0, h, d1), B = this.p(f, s1, h, d1), C = this.p(f, s1, h, d0), D = this.p(f, s0, h, d0);
    if (down) this.quad(D, C, B, A); else this.quad(A, B, C, D);
  }
  /** Vertical panel perpendicular to the frame at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
    this.quadT(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0), [f.t[0] * dir, 0, f.t[1] * dir]);
  }
  post(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 8, r1 = r, top = true) { const [x, , z] = this.p(f, s, 0, d); this.cyl(x, z, r, h0, h1, seg, r1, top); }
  stick(f: HeroFrame, a: [number, number, number], b: [number, number, number], r: number, seg = 5) { this.rod(this.p(f, ...a), this.p(f, ...b), r, seg); }
  /** Double-sided quad in frame coordinates. */
  sheet(f: HeroFrame, a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], toward: Vec3 = [0, 1, 0]) {
    const A = this.p(f, ...a), B = this.p(f, ...b), C = this.p(f, ...c), D = this.p(f, ...d);
    this.quadT(A, B, C, D, toward);
    if (this.far) return;
    const back: Vec3 = [-toward[0], -toward[1], -toward[2]];
    if (this.near) { this.quadT(A, B, C, D, back); return; }
    // Separate the two sides at LOD1 so the shadow proxy sinks each one inward.
    const n = nrm(back), o = (q: Vec3): Vec3 => [q[0] + n[0] * 0.04, q[1] + n[1] * 0.04, q[2] + n[2] * 0.04];
    this.quadT(o(A), o(B), o(C), o(D), back);
  }
  /** Smooth curved wall through a run of plan points ordered left to right seen from outside. */
  curve(pts: Vec2[], h0: number, h1: number, inward = false) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], k = inward ? -1 : 1; let s = 0;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], n = nrm([-(b[1] - a[1]) * k, 0, (b[0] - a[0]) * k]);
      if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1]);
      pos.push([p[0], this.g + h0, p[1]], [p[0], this.g + h1, p[1]]); nn.push(n, n); uv.push([s, this.g + h0], [s, this.g + h1]);
      if (i) { const q = i * 2 - 2; if (inward) idx.push(q, q + 3, q + 2, q, q + 1, q + 3); else idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    });
    this.m.raw(pos, nn, uv, idx);
  }
  /** Strip between two runs of plan points at heights ha and hb. */
  strip(A: Vec2[], ha: number, B: Vec2[], hb: number, toward: (i: number) => Vec3) {
    for (let i = 0; i + 1 < A.length; i++) this.quadT([A[i][0], this.g + ha, A[i][1]], [A[i + 1][0], this.g + ha, A[i + 1][1]], [B[i + 1][0], this.g + hb, B[i + 1][1]], [B[i][0], this.g + hb, B[i][1]], toward(i));
  }
}
