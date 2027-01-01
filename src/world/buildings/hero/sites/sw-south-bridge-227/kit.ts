// Modelling helpers for 227-245 South Bridge Road. Heights are metres above ground.
import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES, LOCAL } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroModule, HeroPlaceOpts, HeroSurface, HeroWindow } from '../../api';

export { LOCAL };
const O: Vec2 = [-810.9, 19.2];
const L = Math.hypot(-24.5, 42.6);
const U: Vec2 = [-24.5 / L, 42.6 / L];
const V: Vec2 = [-U[1], U[0]];

/** Row plan to world: u runs south-west along South Bridge Road from the corner of 227 at Mohamed Ali Lane, v points out to the road. */
export const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
/** Facade frame between two plan points, left to right seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(W(u0, v0), W(u1, v1));
/** Frame whose s equals plan u. */
export const ROW: HeroFrame = { o: O, t: U, n: V, len: 50 };
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });

export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer, OUTB = SIDES.outer | SIDES.bottom, ALL = SIDES.all;

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Site-wide scale on night emission. */
const EMIT = 0.55;

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  indoor = 0;
  /** Light falling on indoor surfaces. */
  amb = 0; ambCol: Hex = '#ffd8b0';
  /** While set, rects carry their share of one atlas tile stretched over this box. */
  map: Hole | null = null;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; this.rng = new Rng(227); }
  /** Kit for authoring a module in LOCAL space. */
  mod(key: string, fn: (k: Kit) => void): HeroModule {
    return this.m.module(key, (q) => { const k = Object.create(Kit.prototype) as Kit; k.m = q; k.lod = this.lod; k.g = 0; k.rng = new Rng(hashStr(key)); k.indoor = this.indoor; k.amb = this.amb; k.ambCol = this.ambCol; k.map = null; fn(k); });
  }
  place(mod: HeroModule, f: HeroFrame, s: number, h: number, d = 0, o?: HeroPlaceOpts) { this.m.place(mod, f, s, this.g + h, d, o); }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) {
    this.map = null;
    if (s.glow) s = { ...s, glow: +(s.glow * EMIT).toFixed(3) };
    if (this.indoor && s.indoor === undefined) {
      s = { ...s, wear: 0, indoor: this.indoor };
      if (this.amb && s.glow === undefined && s.mat !== 'glass-clear' && s.mat !== 'emissive') s = { ...s, glow: this.amb, glowColor: this.ambCol };
    }
    this.m.use(s); return this;
  }
  /** Atlas surface; its glow is not scaled. */
  tex(s: HeroSurface, map: Hole | null = null) { this.m.use(s); this.map = map; return this; }
  /** Quad with explicit tile UVs, wound to face `to`. */
  uvq(p: Vec3[], uv: Vec2[], to?: Vec3) {
    let n = nrm(crs(sub(p[1], p[0]), sub(p[3], p[0])));
    if (Math.hypot(...crs(sub(p[1], p[0]), sub(p[3], p[0]))) < 1e-8) n = nrm(crs(sub(p[2], p[1]), sub(p[3], p[1])));
    const flip = !!to && n[0] * to[0] + n[1] * to[1] + n[2] * to[2] < 0;
    const nn: Vec3 = flip ? [-n[0], -n[1], -n[2]] : n;
    // the rotated index order keeps these UVs instead of stretching the tile over the quad
    this.m.raw(p, [nn, nn, nn, nn], uv, flip ? [2, 1, 0, 3, 2, 0] : [1, 2, 0, 2, 3, 0]);
  }
  /** Upright textured face from (s0, d0) to (s1, d1), read left to right. */
  wq(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h0: number, h1: number, [u0, v0, u1, v1]: number[] = [0, 0, 1, 1]) {
    this.uvq([this.p(f, s0, h0, d0), this.p(f, s1, h0, d1), this.p(f, s1, h1, d1), this.p(f, s0, h1, d0)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  crop(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, uv?: number[]) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.wq(f, s0, d, s1, d, h0, h1, uv); }
  /** Horizontal textured quad; v runs from d0 to d1. */
  hq(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false, [u0, v0, u1, v1]: number[] = [0, 0, 1, 1]) {
    this.uvq([this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [0, down ? -1 : 1, 0]);
  }
  /** Convex polygon carrying its share of the tile stretched over `box`. */
  mapped(f: HeroFrame, pts: [number, number][], d: number, box: Hole) {
    let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const q = area < 0 ? pts.slice().reverse() : pts, idx: number[] = [];
    for (let i = 1; i + 1 < q.length; i++) idx.push(0, i, i + 1);
    if (idx.length === 6) idx.push(idx.shift()!);
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    this.m.raw(q.map(([s, h]) => this.p(f, s, h, d)), q.map(() => n), q.map(([s, h]): Vec2 => [(s - box[0]) / (box[2] - box[0]), (h - box[1]) / (box[3] - box[1])]), idx);
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
    const b = this.map;
    if (b) { this.crop(f, s0, h0, s1, h1, d, [(s0 - b[0]) / (b[2] - b[0]), (h0 - b[1]) / (b[3] - b[1]), (s1 - b[0]) / (b[2] - b[0]), (h1 - b[1]) / (b[3] - b[1])]); return; }
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUT) {
    if (!(s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3)) return;
    const m = Math.min(s1 - s0, h1 - h0);
    if (!this.near || !(sides & 1) || m < 0.12 || d1 - d0 < 0.06 || Math.max(s1 - s0, h1 - h0) < 0.3) { this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides); return; }
    // chamfer the front edges of sizeable boxes
    const c = Math.min(0.025, m * 0.15), e = d1 - c, P = (s: number, h: number, d: number) => this.p(f, s, h, d);
    const l = sides & 4 ? c : 0, r = sides & 8 ? c : 0, t = sides & 16 ? c : 0, b = sides & 32 ? c : 0;
    this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, e, sides & ~1);
    this.rect(f, s0 + l, h0 + b, s1 - r, h1 - t, d1);
    if (l) this.quad(P(s0, h0, e), P(s0 + l, h0 + b, d1), P(s0 + l, h1 - t, d1), P(s0, h1, e));
    if (r) this.quad(P(s1 - r, h0 + b, d1), P(s1, h0, e), P(s1, h1, e), P(s1 - r, h1 - t, d1));
    if (t) this.quad(P(s0 + l, h1 - t, d1), P(s1 - r, h1 - t, d1), P(s1, h1, e), P(s0, h1, e));
    if (b) this.quad(P(s0, h0, e), P(s1, h0, e), P(s1 - r, h0 + b, d1), P(s0 + l, h0 + b, d1));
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
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: +(w.lit * 0.7).toFixed(2) }); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Lathe from [r, h] pairs. */
  lathe(x: number, z: number, prof: [number, number][], seg = 12) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [ra, ha] = prof[i], [rb, hb] = prof[i + 1];
      if (hb - ha > 1e-4) this.cyl(x, z, Math.max(ra, 0.002), ha, hb, seg, Math.max(rb, 0.002), i + 2 === prof.length && rb > 0.01);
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
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow: glow * EMIT, font, weight });
  }
  light(pos: Vec3, color: Hex, intensity: number, range: number, live = false, spill = false) {
    if (this.far) return;
    this.m.light({ pos, color, intensity, range, ...(live ? { live } : spill ? {} : { spill: false }) });
  }
  /** Fixture just outside an arcade that spills onto the street. */
  spill(f: HeroFrame, s: number, h: number, color: Hex, intensity = 1.1, live = false) {
    if (this.far) return;
    // aimed down and outward so it pools on the pavement and leaves the upper facade dark
    this.m.light({ pos: this.p(f, s, h, 0.4), color, intensity: intensity * 1.3, range: 9, dir: nrm([f.n[0] * 0.45, -1, f.n[1] * 0.45]), cone: 1.25, ...(live ? { live } : {}) });
  }
  /** Lettering turned to read top to bottom. */
  signDown(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans') {
    this.m.signs.push({ text, color, glow: glow * EMIT, font, weight: 700, quad: [this.p(f, s0, h1, d), this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d)] });
  }
  /** Characters stacked in a column. */
  stack(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'serif') {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow: glow * EMIT, font, weight: 700, vertical: true });
  }
  /** Frame at right angles to f through s, facing toward -s (dir -1) or +s (dir 1); its s runs from d0 to d1. */
  side(f: HeroFrame, s: number, d0: number, d1: number, dir: 1 | -1): HeroFrame {
    const a = at(f, s, 0, dir > 0 ? d1 : d0), b = at(f, s, 0, dir > 0 ? d0 : d1);
    return frameOn([a[0], a[2]], [b[0], b[2]]);
  }
  /** Horizontal quad in a frame. */
  flat(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    if (down) this.quad(this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1));
    else this.quad(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0));
  }
  /** Parapet wall whose top follows a polyline of [s, h] points, with a coping strip. */
  skyline(f: HeroFrame, pts: [number, number][], base: number, th = 0.28, d = 0) {
    const N: Vec3 = [f.n[0], 0, f.n[1]], B: Vec3 = [-f.n[0], 0, -f.n[1]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, ha] = pts[i], [b, hb] = pts[i + 1];
      if (b - a > 1e-3) {
        if (this.map) { if (Math.max(ha, hb) > base + 1e-3) this.mapped(f, [[a, base], [b, base], [b, Math.max(hb, base + 0.01)], [a, Math.max(ha, base + 0.01)]], d, this.map); }
        else this.quadT(this.p(f, a, base, d), this.p(f, b, base, d), this.p(f, b, hb, d), this.p(f, a, ha, d), N);
        if (!this.far) this.quadT(this.p(f, a, base, d - th), this.p(f, b, base, d - th), this.p(f, b, hb, d - th), this.p(f, a, ha, d - th), B);
      }
      if (this.far) continue;
      const ns = -(hb - ha), nh = b - a;
      this.quadT(this.p(f, a, ha, d), this.p(f, b, hb, d), this.p(f, b, hb, d - th), this.p(f, a, ha, d - th), [f.t[0] * ns, nh, f.t[1] * ns]);
    }
    if (!this.far) for (const [[s, h], g] of [[pts[0], -1], [pts[pts.length - 1], 1]] as const)
      this.quadT(this.p(f, s, base, d), this.p(f, s, base, d - th), this.p(f, s, h, d - th), this.p(f, s, h, d), [f.t[0] * g, 0, f.t[1] * g]);
  }
  /** Raised line following a polyline in the facade plane. */
  trace(f: HeroFrame, pts: [number, number][], w: number, d0: number, d1: number, closed = false) {
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [a, ha] = pts[i], [b, hb] = pts[(i + 1) % pts.length], l = Math.hypot(b - a, hb - ha) || 1, es = ((b - a) / l) * w / 2, eh = ((hb - ha) / l) * w / 2;
      if (this.near) this.bar(f, a - es, ha - eh, b + es, hb + eh, w, d0, d1);
      else { const ns = -eh, nh = es; this.shape(f, [[a - es - ns, ha - eh - nh], [b + es - ns, hb + eh - nh], [b + es + ns, hb + eh + nh], [a - es + ns, ha - eh + nh]], d1); }
    }
  }
  /** Elliptical outline. */
  oval(cs: number, ch: number, rx: number, ry: number, n = 14, a0 = 0, a1 = Math.PI * 2): [number, number][] {
    const full = a0 === 0 && a1 === Math.PI * 2, o: [number, number][] = [];
    for (let i = 0; i < (full ? n : n + 1); i++) { const a = a0 + ((a1 - a0) * i) / n; o.push([cs + Math.cos(a) * rx, ch + Math.sin(a) * ry]); }
    return o;
  }
  /** Arched band of width w outside an elliptical arc from a0 to a1. */
  arch(f: HeroFrame, cs: number, ch: number, rx: number, ry: number, w: number, d0: number, d1: number, n = 10, a0 = 0, a1 = Math.PI) {
    const I = this.oval(cs, ch, rx, ry, n, a0, a1), Q = this.oval(cs, ch, rx + w, ry + w, n, a0, a1), N: Vec3 = [f.n[0], 0, f.n[1]];
    for (let i = 0; i < n; i++) {
      this.quadT(this.p(f, ...I[i], d1), this.p(f, ...Q[i], d1), this.p(f, ...Q[i + 1], d1), this.p(f, ...I[i + 1], d1), N);
      if (d1 - d0 < 1e-3) continue;
      const a = a0 + ((a1 - a0) * (i + 0.5)) / n, r: Vec3 = [f.t[0] * Math.cos(a), Math.sin(a), f.t[1] * Math.cos(a)];
      this.quadT(this.p(f, ...Q[i], d0), this.p(f, ...Q[i + 1], d0), this.p(f, ...Q[i + 1], d1), this.p(f, ...Q[i], d1), r);
      this.quadT(this.p(f, ...I[i], d0), this.p(f, ...I[i + 1], d0), this.p(f, ...I[i + 1], d1), this.p(f, ...I[i], d1), [-r[0], -r[1], -r[2]]);
    }
  }
  /** Fills the corners of a rectangular hole above an arch springing at ch, with the arched reveal. */
  spandrel(f: HeroFrame, cs: number, ch: number, rx: number, ry: number, top: number, d0: number, d1: number, n = 10) {
    const I = this.oval(cs, ch, rx, ry, n, 0, Math.PI), N: Vec3 = [f.n[0], 0, f.n[1]];
    for (let i = 0; i < n; i++) {
      const a = I[i], b = I[i + 1];
      this.quadT(this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1), this.p(f, a[0], top, d1), this.p(f, b[0], top, d1), N);
      const t = ((i + 0.5) / n) * Math.PI;
      this.quadT(this.p(f, a[0], a[1], d0), this.p(f, b[0], b[1], d0), this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1), [-f.t[0] * Math.cos(t), -Math.sin(t), -f.t[1] * Math.cos(t)]);
    }
  }
  /** Reveals without the head. */
  jambs(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, sill = true) {
    this.quad(this.p(f, s0, h0, d1), this.p(f, s0, h0, d0), this.p(f, s0, h1, d0), this.p(f, s0, h1, d1));
    this.quad(this.p(f, s1, h0, d0), this.p(f, s1, h0, d1), this.p(f, s1, h1, d1), this.p(f, s1, h1, d0));
    if (sill) this.flat(f, s0, d0, s1, d1, h0);
  }
  /** Vertical cylinder at a frame point. */
  post(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 8, r1 = r, top = false) { const q = this.p(f, s, 0, d); this.cyl(q[0], q[2], r, h0, h1, seg, r1, top); }
  turn(f: HeroFrame, s: number, d: number, prof: [number, number][], seg = 8) { const q = this.p(f, s, 0, d); this.lathe(q[0], q[2], prof, seg); }
  /** Double-sided leaf strip along a drooping arc. */
  frond(o: Vec3, ang: number, len: number, wid: number, rise: number, droop: number, seg = 3) {
    const cx = Math.cos(ang), cz = Math.sin(ang), pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, r = len * t, y = rise * t - droop * t * t, w = wid * Math.sin(Math.PI * Math.min(0.97, 0.08 + t * 0.92));
      const c: Vec3 = [o[0] + cx * r, o[1] + y, o[2] + cz * r];
      pos.push([c[0] - cz * w, c[1] - w * 0.3, c[2] + cx * w], [c[0] + cz * w, c[1] - w * 0.3, c[2] - cx * w]);
      const n = nrm([cx * 0.5, 1, cz * 0.5]); nn.push(n, n); uv.push([t * len, 0], [t * len, w * 2]);
      if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2, a, a + 3, a + 1, a, a + 2, a + 3); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
}
