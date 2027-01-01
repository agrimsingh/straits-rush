// Modelling helpers for Clarke Quay Block E. Heights passed here are metres above ground.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, LOCAL, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroModule, HeroSurface, HeroWindow } from '../../api';

const O: Vec2 = [-755, -794.2];
const L = Math.hypot(48.1, 9.1);
const U: Vec2 = [48.1 / L, -9.1 / L];
const V: Vec2 = [-U[1], U[0]];

/** Site plan to world: u runs east along North Boat Quay, v points out to the river. */
export const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
/** Facade frame between two plan points, left to right seen from outside. */
export const F = (u0: number, v0: number, u1: number, v1: number): HeroFrame => frameOn(W(u0, v0), W(u1, v1));

export type P2 = [number, number];
export type Hole = [number, number, number, number]; // s0 h0 s1 h1
export const OUT = SIDES.outer;
/** Global restraint on night emission. */
const SIGN_K = 0.7, LIGHT_K = 0.8, GLOW_K = 0.8, LIT_K = 0.8;
/** The mapped ground (5.65) comes from the rise at the north-east tip; the quay in front is level at 4 m. */
export const GROUND = 4;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: Pick<HeroCtx, 'm' | 'lod'>, g = GROUND) { this.m = c.m; this.lod = c.lod; this.g = g; this.rng = new Rng(1890); }
  /** Reusable piece authored in LOCAL space with h = 0 at its base. */
  mod(key: string, build: (k: Kit, f: HeroFrame) => void): HeroModule { return this.m.module(key, (m) => build(new Kit({ m, lod: this.lod }, 0), LOCAL)); }
  put(mod: HeroModule, f: HeroFrame, s: number, h: number, d = 0, ang = 0) { this.m.place(mod, ang ? hinge(f, s, d, ang) : f, ang ? 0 : s, this.g + h, ang ? 0 : d); }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) { this.m.use(s.glow && !s.indoor ? { ...s, glow: +(s.glow * GLOW_K).toFixed(3) } : s); return this; }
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
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, { ...w, lit: +(w.lit * LIT_K).toFixed(3) }); }
  /** Upward roof polygon whose first edge runs along the eave, so tile courses follow it. */
  roof(pts: Vec3[]) {
    if (pts.length < 3) return;
    let ny = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; ny += (a[2] - b[2]) * (a[0] + b[0]); }
    const p = ny < 0 ? pts.slice().reverse() : pts.slice();
    const lo = Math.min(...p.map((q) => q[1]));
    let best = 0, score = -Infinity;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (l < 0.05) continue;
      const sc = l - 100 * Math.abs(a[1] - b[1]) - 100 * (a[1] - lo);
      if (sc > score) { score = sc; best = i; }
    }
    this.m.poly([...p.slice(best), ...p.slice(0, best)]);
  }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Lathe from [r, h] pairs. */
  lathe(x: number, z: number, prof: [number, number][], seg = 12) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [ra, ha] = prof[i], [rb, hb] = prof[i + 1];
      if (hb - ha > 1e-4) this.cyl(x, z, Math.max(ra, 0.002), ha, hb, seg, rb, i + 2 === prof.length);
      else if (rb > ra) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * rb, z + Math.sin((k / seg) * 6.2832) * rb] as Vec2), this.g + ha, true);
      else if (ra > rb) this.m.cap(Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 6.2832) * ra, z + Math.sin((k / seg) * 6.2832) * ra] as Vec2), this.g + ha);
    }
  }
  /** Smooth tube swept through points. */
  tube(pts: Vec3[], r: number, seg = 6) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    let u: Vec3 | null = null, len = 0;
    pts.forEach((p, i) => {
      const t = nrm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      const ref: Vec3 = u ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]), dp = ref[0] * t[0] + ref[1] * t[1] + ref[2] * t[2];
      const w = nrm([ref[0] - t[0] * dp, ref[1] - t[1] * dp, ref[2] - t[2] * dp]), v = crs(t, w); u = w;
      if (i) len += Math.hypot(...sub(p, pts[i - 1]));
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [w[0] * c + v[0] * s, w[1] * c + v[1] * s, w[2] * c + v[2] * s];
        pos.push([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r]); nn.push(n); uv.push([an * r, len]);
        if (i && k < seg) { const a = (i - 1) * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
      }
    });
    this.m.raw(pos, nn, uv, idx);
  }
  /** Smooth grid surface; fn(i, j) gives the point. Faces along d(i) x d(j). */
  grid(ni: number, nj: number, fn: (i: number, j: number) => Vec3, su = 1, sv = 1, flip = false) {
    const P: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) P.push(fn(i / ni, j / nj));
    const at2 = (i: number, j: number) => P[Math.max(0, Math.min(nj, j)) * (ni + 1) + Math.max(0, Math.min(ni, i))];
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
      const n = nrm(crs(sub(at2(i + 1, j), at2(i - 1, j)), sub(at2(i, j + 1), at2(i, j - 1))));
      nn.push(flip ? [-n[0], -n[1], -n[2]] : n); uv.push([(i / ni) * su, (j / nj) * sv]);
      if (i < ni && j < nj) { const a = j * (ni + 1) + i, b = a + ni + 1; if (flip) idx.push(a, b + 1, a + 1, a, b, b + 1); else idx.push(a, a + 1, b + 1, a, b + 1, b); }
    }
    this.m.raw(P, nn, uv, idx);
  }
  /** Flat panel split finely enough to hold pools of baked light. */
  panel(a: Vec3, b: Vec3, c: Vec3, d: Vec3, step = 1.1) {
    const w = Math.hypot(...sub(b, a)), h = Math.hypot(...sub(d, a));
    if (!this.near) { this.quad(a, b, c, d); return; }
    const L = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    this.grid(Math.max(1, Math.round(w / step)), Math.max(1, Math.round(h / step)), (i, j) => L(L(a, b, i), L(d, c, i), j), w, h);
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
  /** World point from plan coordinates. */
  w(q: P2, h: number): Vec3 { const [x, z] = W(q[0], q[1]); return [x, this.g + h, z]; }
  /** Horizontal quad in a frame. */
  flat(f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    if (down) this.quad(this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1));
    else this.quad(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0));
  }
  /** Side face at s, facing +s (dir 1) or -s (dir -1). */
  side(f: HeroFrame, s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
    if (dir > 0) this.quad(this.p(f, s, h0, d1), this.p(f, s, h0, d0), this.p(f, s, h1, d0), this.p(f, s, h1, d1));
    else this.quad(this.p(f, s, h0, d0), this.p(f, s, h0, d1), this.p(f, s, h1, d1), this.p(f, s, h1, d0));
  }
  /** Spandrel filling the rectangle above an elliptical arch, plus the arch soffit. */
  arch(f: HeroFrame, s0: number, s1: number, spring: number, rise: number, top: number, d0: number, d1: number, seg = 8, soffit = true) {
    const c = (s0 + s1) / 2, r = (s1 - s0) / 2;
    const pt = (i: number): P2 => { const a = Math.PI * (1 - i / seg); return [c + Math.cos(a) * r, spring + Math.sin(a) * rise]; };
    for (let i = 0; i < seg; i++) {
      const a = pt(i), b = pt(i + 1);
      this.quad(this.p(f, a[0], a[1], d1), this.p(f, b[0], b[1], d1), this.p(f, b[0], top, d1), this.p(f, a[0], top, d1));
      if (soffit) this.quad(this.p(f, a[0], a[1], d0), this.p(f, b[0], b[1], d0), this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1));
    }
  }
  /** Raised band around an arch. */
  archivolt(f: HeroFrame, s0: number, s1: number, spring: number, rise: number, w: number, d0: number, d1: number, seg = 8) {
    const c = (s0 + s1) / 2, r = (s1 - s0) / 2;
    const pt = (i: number, e: number, d: number) => { const a = Math.PI * (1 - i / seg); return this.p(f, c + Math.cos(a) * (r + e), spring + Math.sin(a) * (rise + e), d); };
    for (let i = 0; i < seg; i++) {
      this.quad(pt(i, 0, d1), pt(i + 1, 0, d1), pt(i + 1, w, d1), pt(i, w, d1));
      this.quad(pt(i, w, d1), pt(i + 1, w, d1), pt(i + 1, w, d0), pt(i, w, d0));
      this.quad(pt(i, 0, d0), pt(i + 1, 0, d0), pt(i + 1, 0, d1), pt(i, 0, d1));
    }
  }
  /** Disc facing outward. */
  disc(f: HeroFrame, s: number, h: number, r: number, d0: number, d1: number, seg = 12) {
    const pts: P2[] = [];
    for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pts.push([s + Math.cos(a) * r, h + Math.sin(a) * r]); }
    this.slab(f, pts, d0, d1);
  }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, text: string, color: Hex, glow = 0.15, font: 'sans' | 'serif' | 'condensed' = 'sans', weight = 700, vertical = false) {
    this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, { text, color, glow: +(glow * SIGN_K).toFixed(3), font, weight, ...(vertical ? { vertical } : {}) });
  }
  /** Indoor fixture, kept at full strength. */
  lamp(pos: Vec3, color: Hex, intensity: number, range: number) { if (this.near) this.m.light({ pos, color, intensity, range, spill: false }); }
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    if (this.far) return;
    this.m.light({ pos, color, intensity: intensity * LIGHT_K, range, ...(dir ? { dir: nrm(dir), cone } : {}), ...(live && this.near ? { live } : { spill: false }) });
  }
  /** Fixture just outside an opening that also spills onto the street. */
  spill(pos: Vec3, color: Hex, intensity: number, range: number) {
    if (this.near) this.m.light({ pos, color, intensity, range });
  }
}


export const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist2 = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** Frame in plan space with its own (s, d) -> (u, v) mapping. */
export interface Run { f: HeroFrame; a: P2; t: P2; n: P2; len: number }
export function run(a: P2, b: P2): Run {
  const len = dist2(a, b), t: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { f: F(a[0], a[1], b[0], b[1]), a, t, n: [-t[1], t[0]], len };
}
export const on = (r: Run, s: number, d = 0): P2 => [r.a[0] + r.t[0] * s + r.n[0] * d, r.a[1] + r.t[1] * s + r.n[1] * d];
export const sOf = (r: Run, p: P2) => (p[0] - r.a[0]) * r.t[0] + (p[1] - r.a[1]) * r.t[1];
export const dOf = (r: Run, p: P2) => (p[0] - r.a[0]) * r.n[0] + (p[1] - r.a[1]) * r.n[1];

/** Keep the part of a convex polygon on the inner side (d <= off) of the line a->b. */
export function clip(poly: P2[], a: P2, b: P2, off = 0): P2[] {
  const r = run(a, b), out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], dp = dOf(r, p) - off, dq = dOf(r, q) - off;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) out.push(lerp2(p, q, dp / (dp - dq)));
  }
  return out;
}

/** Frame rotated about the vertical through (s, d): its +s axis turns `ang` radians from f's +s toward f's +d. */
export function hinge(f: HeroFrame, s: number, d: number, ang: number): HeroFrame {
  const c = Math.cos(ang), n = Math.sin(ang), t: Vec2 = [f.t[0] * c + f.n[0] * n, f.t[1] * c + f.n[1] * n];
  return { o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t, n: [-t[1], t[0]], len: 1 };
}
