// Modelling helpers for Clarke Quay Central. Heights passed here are metres above ground.
import { Rng, mixHex, orient, simplify } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, LOCAL, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroModule, HeroPlaceOpts, HeroMesh, HeroSurface, HeroWindow } from '../../api';

const O: Vec2 = [-797.6, -670.4];
const L0 = Math.hypot(103.6, 48.3);
const U: Vec2 = [103.6 / L0, -48.3 / L0];
const V: Vec2 = [-U[1], U[0]];
/** Site plan to world: u runs from the west corner along the river front, v runs inland. */
export const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const ring = (pts: Vec2[]): Vec2[] => orient(pts.map(([u, v]) => W(u, v)));
/** Facade frame between two plan points, left to right seen from outside. */
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(W(a[0], a[1]), W(b[0], b[1]));
/** A second plan frame inside the site plan: a along o->p, b to its right (clockwise seen from above). */
export function axes(o: Vec2, p: Vec2) {
  const l = Math.hypot(p[0] - o[0], p[1] - o[1]), t: Vec2 = [(p[0] - o[0]) / l, (p[1] - o[1]) / l];
  return (a: number, b: number): Vec2 => [o[0] + t[0] * a - t[1] * b, o[1] + t[1] * a + t[0] * b];
}
/** Eu Tong Sen Street frame: a runs north-east from the south corner, b toward the road. */
export const E = axes([47.1, 103.4], [157.3, 52.3]);
/** Office 1 frame: a runs north along its long east face, b east. */
export const T1 = axes([44.3, 82.2], [82.2, 42.8]);
export const arc = (c: Vec2, r: number, a0: number, a1: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r] as Vec2; });
/** Smooth curve through control points (Catmull-Rom), `n` steps per span. */
export function curve(c: Vec2[], n: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i + 1 < c.length; i++) {
    const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: number) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(c[c.length - 1]);
  return out;
}
export const P2 = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: f.t, n: f.n, len });
/** Frame turned by `a` radians about a point on f. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const c = Math.cos(a), q = Math.sin(a), t: Vec2 = [f.t[0] * c + f.n[0] * q, f.t[1] * c + f.n[1] * q];
  return { o: P2(f, s, d), t, n: [-t[1], t[0]], len: 1 };
}
/** Every other point of a curved run, keeping both ends. */
export const coarse = (p: Vec2[]): Vec2[] => (p.length < 5 ? p : p.filter((_, i) => i % 2 === 0 && i < p.length - 2 || i === p.length - 1));

// Mean colours of the atlas tiles, which stand in for them on the distant LOD.
const FLAT: Record<string, Hex> = { frit: '#dee2dc', tall: '#e1e4dc', dark: '#64686b', darkT: '#63676b', clad: '#c0c4c6', box: '#bfc9c8', endf: '#aebab8', lane: '#94a3a3', crownS: '#a9b4b6', plinth: '#868885', white: '#eef2f4' };
export const flatTint = (region: string): Hex => FLAT[region] ?? '#a8b0b0';

export const edges = (r: Vec2[]): HeroFrame[] => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));

const OUT = SIDES.outer;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng;
  constructor(c: HeroCtx | HeroMesh) {
    if ('lod' in c) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; } else { this.m = c; this.lod = 0; this.g = 0; }
    this.rng = new Rng(2007);
  }
  mod(key: string, build: (k: Kit, f: HeroFrame) => void): HeroModule { return this.m.module(key, (m) => build(new Kit(m), LOCAL)); }
  place(mod: HeroModule, f: HeroFrame, s: number, h: number, d = 0, o?: HeroPlaceOpts) { this.m.place(mod, f, s, this.g + h, d, o); }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }

  use(s: HeroSurface) {
    if (this.far && s.atlas) {
      const { atlas, ...o } = s, region = typeof atlas === 'string' ? atlas : typeof atlas === 'object' && !Array.isArray(atlas) ? atlas.region : undefined;
      const base = flatTint(typeof region === 'string' ? region : '');
      s = { ...o, mat: 'panel', rough: 0.5, tint: o.tint ? mixHex(base, o.tint, 0.7) : base };
      if ((s.glow ?? 0) < 0.01) { delete s.glow; delete s.glowColor; }
    }
    this.m.use(s); return this;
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
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  cap(r: Vec2[], h: number, down = false, holes: Vec2[][] = []) { this.m.cap(this.far && r.length > 12 ? orient(simplify(r, 1.5)) : r, this.g + h, down, holes); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  /** Vertical wall along a world polyline. */
  strip(r: Vec2[], h0: number, h1: number, closed = true) {
    const n = closed ? r.length : r.length - 1;
    for (let i = 0; i < n; i++) { const f = frameOn(r[i], r[(i + 1) % r.length]); this.rect(f, 0, h0, f.len, h1); }
  }
  cyl(x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = true) { this.m.cyl(x, z, r, this.g + h0, this.g + h1, seg, r1, top); }
  /** Turned profile of [radius, height] pairs. */
  lathe(x: number, z: number, prof: [number, number][], seg = 12) {
    const disc = (r: number) => Array.from({ length: seg }, (_, i) => [x + Math.cos((i / seg) * 6.2832) * r, z + Math.sin((i / seg) * 6.2832) * r] as Vec2);
    for (let i = 0; i + 1 < prof.length; i++) {
      const [ra, ha] = prof[i], [rb, hb] = prof[i + 1];
      if (hb - ha > 1e-4) this.cyl(x, z, Math.max(ra, 0.002), ha, hb, seg, Math.max(rb, 0.002), i + 2 === prof.length && rb > 0.01);
      else if (rb > ra) this.cap(disc(rb), ha, true);
      else if (ra > rb) this.cap(disc(ra), ha);
    }
  }
  turn(f: HeroFrame, s: number, d: number, prof: [number, number][], seg = 8) { const q = P2(f, s, d); this.lathe(q[0], q[1], prof, seg); }
  post(f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, seg = 8, r1 = r, top = false) { const q = P2(f, s, d); this.cyl(q[0], q[1], r, h0, h1, seg, r1, top); }
  /** Frame on a side wall at s, facing +s (dir 1) or -s. */
  side(f: HeroFrame, s: number, d0: number, d1: number, dir: 1 | -1): HeroFrame { return frameOn(P2(f, s, dir > 0 ? d1 : d0), P2(f, s, dir > 0 ? d0 : d1)); }
  flat(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    if (down) this.quad(this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1));
    else this.quad(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0));
  }
  disc(f: HeroFrame, s: number, h: number, r: number, d: number, n = 12) {
    this.m.poly(Array.from({ length: n }, (_, i) => this.p(f, s + Math.cos((i / n) * 6.2832) * r, h + Math.sin((i / n) * 6.2832) * r, d)));
  }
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
  /** Baked fixture. Only `spill` fixtures join the shared bake's street spill. */
  light(pos: Vec3, color: Hex, intensity: number, range: number, dir?: Vec3, cone?: number, live = false) {
    if (!this.near) return;
    this.m.light({ pos, color, intensity, range, ...(dir ? { dir: nrm(dir), cone } : {}), ...(live ? { live } : { spill: false }) });
  }
  spill(pos: Vec3, color: Hex, intensity: number, range: number) { if (this.near) this.m.light({ pos, color, intensity, range }); }
}
