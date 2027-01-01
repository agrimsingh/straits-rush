// Modelling helpers for the Airview Building. Heights passed here are metres above ground.
import { Rng, inset } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import '../../sculpt/api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroPlaceOpts, HeroSurface, HeroWindow } from '../../api';

/** Facade frame between two world points, left to right seen from outside. */
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(a, b);
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];
/** World plan point at (s, d) of a frame. */
export const Q = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const N3 = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const T3 = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });
export const edges = (r: Vec2[]): HeroFrame[] => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));

export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom, ALL = SIDES.all;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: Pick<HeroCtx, 'm' | 'lod'> & { b?: HeroCtx['b'] }, g?: number) { this.m = c.m; this.lod = c.lod; this.g = g ?? c.b?.[0]?.groundY ?? 5; this.rng = new Rng(1924); }
  /** Place a reusable piece authored around the origin of LOCAL. */
  inst(key: string, f: HeroFrame, s: number, h: number, d: number, build: (k: Kit) => void, o?: HeroPlaceOpts) {
    const mod = this.m.module(key, (m) => build(new Kit({ m, lod: this.lod }, 0)));
    this.m.place(mod, f, s, this.g + h, d, o);
  }
  /** Segmental arch: points from the right springing to the left. */
  segPts(c: number, spring: number, hw: number, rise: number, seg: number, grow = 0): [number, number][] {
    const r = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - r, a0 = Math.atan2(spring - cy, hw);
    return Array.from({ length: seg + 1 }, (_, i) => { const a = a0 + ((Math.PI - 2 * a0) * i) / seg; return [c + Math.cos(a) * (r + grow), cy + Math.sin(a) * (r + grow)] as [number, number]; });
  }
  /** Height of a segmental arch at offset x from its centre. */
  segH(spring: number, hw: number, rise: number, x: number) { const r = (hw * hw + rise * rise) / (2 * rise); return spring + rise - r + Math.sqrt(Math.max(0, r * r - x * x)); }
  /** Wall between a segmental arch and `top`. */
  segWall(f: HeroFrame, pts: [number, number][], top: number, d: number, map?: Hole) {
    if (!map && pts.length > 2) {
      // one shared strip, so baked light runs smoothly across the spandrel
      const pos: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
      pts.forEach(([s, h], i) => {
        pos.push(this.p(f, s, h, d), this.p(f, s, top, d)); uv.push([s, h], [s, top]);
        if (i < pts.length - 1) { const j = i * 2; idx.push(j + 2, j, j + 1, j + 2, j + 1, j + 3); }
      });
      this.m.raw(pos, pos.map(() => N3(f)), uv, idx);
      return;
    }
    for (let i = 0; i + 1 < pts.length; i++) {
      const A = pts[i], B = pts[i + 1], q: [number, number][] = [B, A, [A[0], top], [B[0], top]];
      if (map) this.mapped(f, q, d, map); else this.shape(f, q, d);
    }
  }
  /** Smoothly shaded underside along a curve of arch points. */
  segSoffit(f: HeroFrame, pts: [number, number][], d0: number, d1: number, out = 1) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    let u = 0;
    pts.forEach((q, i) => {
      const A = pts[Math.max(0, i - 1)], B = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const ns = (-(B[1] - A[1]) / l) * out, nh = ((B[0] - A[0]) / l) * out, n: Vec3 = [f.t[0] * ns, nh, f.t[1] * ns];
      if (i) u += Math.hypot(q[0] - A[0], q[1] - A[1]);
      pos.push(this.p(f, q[0], q[1], d0), this.p(f, q[0], q[1], d1)); nn.push(n, n); uv.push([u, d0], [u, d1]);
      if (i < pts.length - 1) { const j = i * 2; idx.push(j, j + 1, j + 3, j, j + 3, j + 2); }
    });
    const j = ((pts.length - 1) >> 1) * 2, g = crs(sub(pos[j + 1], pos[j]), sub(pos[j + 3], pos[j])), n = nn[j];
    if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) idx.reverse();
    this.m.raw(pos, nn, uv, idx);
  }
  /** Quad in the facade plane cut from a 'uv' tile. */
  mrect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, map: Hole) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.mapped(f, [[s0, h0], [s1, h0], [s1, h1], [s0, h1]], d, map);
  }
  /** Soft contact shadow on a floor. */
  contact(f: HeroFrame, s: number, d: number, h: number, rs: number, rd: number, k = 0.6) {
    if (!this.near) return;
    this.use({ mat: 'glass-clear', contact: [k, 0.4] });
    this.quad(this.p(f, s - rs, h + 0.012, d + rd), this.p(f, s + rs, h + 0.012, d + rd), this.p(f, s + rs, h + 0.012, d - rd), this.p(f, s - rs, h + 0.012, d - rd));
  }
  /** Vertical side face of an opening at s, facing +t (dir 1) or -t. */
  jamb(f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
    this.quadT(this.p(f, s, h0, d1), this.p(f, s, h0, d0), this.p(f, s, h1, d0), this.p(f, s, h1, d1), T3(f, dir));
  }
  /** Horizontal face in a frame. */
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    this.quadT(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [0, down ? -1 : 1, 0]);
  }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) { this.m.use(s); return this; }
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
  /** Convex facade-plane polygon cut from a 'uv' tile stretched over [s0, h0, s1, h1]. */
  mapped(f: HeroFrame, pts: [number, number][], d: number, [s0, h0, s1, h1]: Hole) {
    const q = pts.slice(); let a = 0;
    for (let i = 0; i < q.length; i++) { const A = q[i], B = q[(i + 1) % q.length]; a += A[0] * B[1] - B[0] * A[1]; }
    if (Math.abs(a) < 1e-5) return;
    if (a < 0) q.reverse();
    const idx: number[] = []; for (let i = 1; i + 1 < q.length; i++) idx.push(0, i, i + 1);
    // a lone quad would be stretched over the whole tile
    if (idx.length === 6) idx.push(idx.shift()!);
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    this.m.raw(q.map(([s, h]) => this.p(f, s, h, d)), q.map(() => n), q.map(([s, h]) => [(s - s0) / (s1 - s0), (h - h0) / (h1 - h0)] as Vec2), idx);
  }
  /** Flat strip between two concentric arcs in the facade plane. */
  arc(f: HeroFrame, cs: number, ch: number, r0: number, r1: number, a0: number, a1: number, d0: number, d1: number, seg: number, ry = 1, inner = false) {
    const P = (r: number, a: number, d: number) => this.p(f, cs + Math.cos(a) * r, ch + Math.sin(a) * r * ry, d);
    for (let i = 0; i < seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, b = a0 + ((a1 - a0) * (i + 1)) / seg, m = (a + b) / 2, o: Vec3 = [f.t[0] * Math.cos(m), Math.sin(m), f.t[1] * Math.cos(m)];
      this.quad(P(r1, a, d1), P(r1, b, d1), P(r0, b, d1), P(r0, a, d1));
      if (d1 - d0 > 1e-3) {
        this.quadT(P(r1, a, d0), P(r1, b, d0), P(r1, b, d1), P(r1, a, d1), o);
        if (inner) this.quadT(P(r0, a, d0), P(r0, b, d0), P(r0, b, d1), P(r0, a, d1), [-o[0], -o[1], -o[2]]);
      }
    }
  }
  /** Smoothly shaded moulding swept round an arch. Profile is [radius, d] from the inner edge outward. */
  sweep(f: HeroFrame, cs: number, ch: number, a0: number, a1: number, prof: [number, number][], seg: number, ry = 1) {
    for (let j = 0; j + 1 < prof.length; j++) {
      const [ra, da] = prof[j], [rb, db] = prof[j + 1], l = Math.hypot(rb - ra, db - da) || 1, nr = -(db - da) / l, nd = (rb - ra) / l;
      const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a), n = nrm([f.t[0] * c * nr + f.n[0] * nd, s * nr, f.t[1] * c * nr + f.n[1] * nd]);
        for (const [r, d] of [prof[j], prof[j + 1]]) { pos.push(this.p(f, cs + c * r, ch + s * r * ry, d)); nn.push(n); uv.push([a * r, r + d]); }
        if (i < seg) { const q = i * 2; idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
      }
      this.m.raw(pos, nn, uv, idx);
    }
  }
  /** Soffit of an arched opening. */
  soffit(f: HeroFrame, cs: number, ch: number, r: number, d0: number, d1: number, seg: number, ry = 1) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (Math.PI * i) / seg, c = Math.cos(a), s = Math.sin(a), n = nrm([-f.t[0] * c * ry, -s, -f.t[1] * c * ry]);
      for (const d of [d0, d1]) { pos.push(this.p(f, cs + c * r, ch + s * r * ry, d)); nn.push(n); uv.push([a * r, d]); }
      if (i < seg) { const q = i * 2; idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
    }
    const g = crs(sub(pos[1], pos[0]), sub(pos[3], pos[0])), n = nn[2];
    if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) idx.reverse();
    this.m.raw(pos, nn, uv, idx);
  }
  /** Spandrels between an arch and the rectangle above it. */
  spandrel(f: HeroFrame, cs: number, ch: number, r: number, top: number, d: number, seg: number, map?: Hole, ry = 1) {
    for (let i = 0; i < seg; i++) {
      const a = (Math.PI * i) / seg, b = (Math.PI * (i + 1)) / seg;
      const A: [number, number] = [cs + Math.cos(a) * r, ch + Math.sin(a) * r * ry], B: [number, number] = [cs + Math.cos(b) * r, ch + Math.sin(b) * r * ry];
      const q: [number, number][] = [B, A, [A[0], top], [B[0], top]];
      if (map) this.mapped(f, q, d, map); else this.shape(f, q, d);
    }
  }
  /** Box with a chamfered top and bottom front edge. */
  ledge(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, b = 0.03) {
    if (!this.near) { this.box(f, s0, h0, d0, s1, h1, d1, OUTB); return; }
    const P = (s: number, h: number, d: number) => this.p(f, s, h, d), q: [number, number][] = [[d0, h0], [d1 - b, h0], [d1, h0 + b], [d1, h1 - b], [d1 - b, h1], [d0, h1]];
    for (let i = 0; i + 1 < q.length; i++) this.quad(P(s0, q[i][1], q[i][0]), P(s1, q[i][1], q[i][0]), P(s1, q[i + 1][1], q[i + 1][0]), P(s0, q[i + 1][1], q[i + 1][0]));
    this.polyT(q.map(([d, h]) => P(s0, h, d)), [-f.t[0], 0, -f.t[1]]); this.polyT(q.map(([d, h]) => P(s1, h, d)), [f.t[0], 0, f.t[1]]);
  }
  /** Row of dentils under a cornice. */
  dentils(f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, pitch = 0.24) {
    if (!this.near) return;
    const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) this.box(f, s0 + (i + 0.22) * w, h0, d0, s0 + (i + 0.78) * w, h1, d1, 45);
  }
  /** Courses of banded rustication over a rectangle. */
  courses(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, course = 0.38) {
    const n = Math.max(1, Math.round((h1 - h0) / course)), c = (h1 - h0) / n;
    for (let i = 0; i < n; i++) this.ledge(f, s0, h0 + i * c, d - 0.06, s1, h0 + (i + 1) * c, d, 0.035);
  }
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
      const i0 = this.m.nrm.length;
      this.quad(this.p(f, s0 - e0 * da, ha, da), this.p(f, s1 + e1 * da, ha, da), this.p(f, s1 + e1 * db, hb, db), this.p(f, s0 - e0 * db, hb, db));
      // thin chamfers shade closer to the wall so they don't break into dashes at a distance
      if (Math.hypot(db - da, hb - ha) < 0.2 && da + db > 0.001) for (let k = i0; k < this.m.nrm.length; k += 3) {
        const N = this.m.nrm, q = nrm([N[k] * 0.4 + f.n[0], N[k + 1] * 0.4, N[k + 2] * 0.4 + f.n[1]]);
        N[k] = q[0]; N[k + 1] = q[1]; N[k + 2] = q[2];
      }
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
  /** Moulding around a whole ring with mitred corners. */
  mouldRing(r: Vec2[], prof: [number, number][]) {
    const rings = prof.map(([d]) => (d === 0 ? r : inset(r, -d)));
    for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < r.length; k++) {
      const j = (k + 1) % r.length, A = rings[i], B = rings[i + 1], ya = this.g + prof[i][1], yb = this.g + prof[i + 1][1];
      this.quad([A[k][0], ya, A[k][1]], [A[j][0], ya, A[j][1]], [B[j][0], yb, B[j][1]], [B[k][0], yb, B[k][1]]);
    }
  }
  /** Wall with rectangular openings left empty. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Hole[] = []) {
    const hs = holes.filter((o) => o[2] > s0 && o[0] < s1 && o[3] > h0 && o[1] < h1);
    if (!hs.length) { this.rect(f, s0, h0, s1, h1, d); return; }
    const ys = [...new Set([h0, h1, ...hs.flatMap((o) => [o[1], o[3]])].filter((y) => y >= h0 && y <= h1).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
    let open: { a: number; b: number; y: number }[] = [];
    for (let i = 0; i + 1 < ys.length; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2, cut = hs.filter((o) => o[1] < mid && o[3] > mid).sort((a, b) => a[0] - b[0]);
      const spans: [number, number][] = []; let x = s0;
      for (const o of cut) { if (o[0] > x + 1e-3) spans.push([x, o[0]]); x = Math.max(x, o[2]); }
      if (s1 > x + 1e-3) spans.push([x, s1]);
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
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  wp(q: Vec2, h: number): Vec3 { return [q[0], this.g + h, q[1]]; }
  /** Lathe from [r, h] pairs. */
  lathe(x: number, z: number, prof: [number, number][], seg = 12) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [ra, ha] = prof[i], [rb, hb] = prof[i + 1];
      if (hb - ha > 1e-4) this.cyl(x, z, Math.max(ra, 0.002), ha, hb, seg, rb, i + 2 === prof.length);
      else if (rb > ra) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * rb, z + Math.sin((k / seg) * 6.2832) * rb] as Vec2), this.g + ha, true);
      else if (ra > rb) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * ra, z + Math.sin((k / seg) * 6.2832) * ra] as Vec2), this.g + ha);
    }
  }
  /** Smooth ellipsoid, optionally lumpy. */
  blob(c: Vec3, rx: number, ry: number, rz: number, seg = 8, lump = 0, rot = 0) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], rows = Math.max(3, seg >> 1), cs = Math.cos(rot), sn = Math.sin(rot);
    const jit = Array.from({ length: (rows + 1) * seg }, () => 1 + (this.rng.next() - 0.5) * lump);
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
      const th = (i / rows) * Math.PI, ph = (k / seg) * Math.PI * 2, j = i === 0 || i === rows ? 1 : jit[i * seg + (k % seg)];
      const x = Math.sin(th) * Math.cos(ph), y = -Math.cos(th), z = -Math.sin(th) * Math.sin(ph);
      const ex = x * rx * j, ez = z * rz * j, n = nrm([x / rx, y / ry, z / rz]);
      pos.push([c[0] + ex * cs - ez * sn, c[1] + y * ry * j, c[2] + ex * sn + ez * cs]); nn.push([n[0] * cs - n[2] * sn, n[1], n[0] * sn + n[2] * cs]); uv.push([(k / seg) * 6.28 * rx, (i / rows) * 3.14 * ry]);
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Grid surface over a quad (a b along the bottom, d c along the top), with explicit UVs in metres. */
  grid(a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3, nu: number, nv: number, uv: (s: number, t: number) => Vec2, nOver?: Vec3) {
    let n = nrm(crs(sub(b, a), sub(d, a)));
    const flip = n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    if (nOver) n = nrm(nOver);
    const pos: Vec3[] = [], nn: Vec3[] = [], uvs: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv;
      pos.push([0, 1, 2].map((k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (d[k] * (1 - s) + c[k] * s) * t) as Vec3);
      nn.push(n); uvs.push(uv(s, t));
      if (i < nu && j < nv) { const q = j * (nu + 1) + i, r = q + nu + 1; idx.push(...(flip ? [q, r + 1, q + 1, q, r, r + 1] : [q, q + 1, r + 1, q, r + 1, r])); }
    }
    this.m.raw(pos, nn, uvs, idx);
  }
  /** Smooth vertical shaft with several rings so baked light varies along it. */
  shaft(x: number, z: number, prof: [number, number][], seg = 16) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    prof.forEach(([r, h], j) => {
      const A = prof[Math.max(0, j - 1)], B = prof[Math.min(prof.length - 1, j + 1)], sl = (A[0] - B[0]) / Math.max(1e-3, B[1] - A[1]);
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = -Math.sin(an);
        pos.push([x + c * r, this.g + h, z + s * r]); nn.push(nrm([c, sl, s])); uv.push([an * r, h]);
        if (k < seg && j < prof.length - 1) { const i = j * (seg + 1) + k, q = i + seg + 1; idx.push(i, i + 1, q + 1, i, q + 1, q); }
      }
    });
    this.m.raw(pos, nn, uv, idx);
  }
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
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans', weight = 700) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow, font, weight });
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    if (this.far) return;
    this.m.light({ pos, color, intensity, range, ...(dir ? { dir: nrm(dir), cone } : {}), ...(live && this.near ? { live } : { spill: false }) });
  }
  /** Fixture outside an entrance whose light spills onto the street. */
  spill(pos: Vec3, color: Hex, intensity = 1.4, range = 12) {
    if (this.near) this.m.light({ pos, color, intensity, range });
  }
}


