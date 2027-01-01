// Geometry helpers for the 5–29 Smith Street row. Heights passed to a `Pen` are metres above ground.
import { at, frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroMat, HeroMesh, HeroModule, HeroPlaceOpts, HeroSign, HeroSurface, HeroWindow } from '../../api';
import { mixHex, shadeHex, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export { mixHex, shadeHex };
export type { Hex, Vec2, Vec3, HeroSurface };

/** Row frame: s runs from no. 5 (SE) to no. 29 (NW), d points out into Smith Street. */
export const ROW: HeroFrame = frameOn([-923.9, 117.1], [-983.0, 83.8]);
export const DEPTH = 18.5;

export const ALL = 63, OUT = 61, FRONT = 1, BACK = 2, LEFT = 4, RIGHT = 8, TOP = 16, BOT = 32;

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
/** Pull a colour toward its own grey so painted surfaces stay believable in daylight. */
export function mute(c: Hex, k = 0.15): Hex {
  const n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, y = Math.round(0.3 * r + 0.59 * g + 0.11 * b);
  return mixHex(c, '#' + y.toString(16).padStart(2, '0').repeat(3), k);
}
/** Global gain on night emission. */
export const NIGHT = 0.8;
/** Tuning of the dusk lighting for this round. */
const BOLD = false;
export const TUNE = BOLD
  ? { room: 0.62, wall: 1.2, beam: 0.5, poster: 0.4, spill: 1.3, way: 1.2, bold: true }
  : { room: 0.5, wall: 0.9, beam: 0.45, poster: 0.35, spill: 1.0, way: 1.0, bold: false };
/** Gain on the light that falls on walls, trim and the walkway. */
export const GAIN = 0.8;
/** Slightly restrain the saturation of painted render. */
const lift = (c: Hex) => mute(c, 0.03);
export const plaster = (c: Hex, wear = 0.2): HeroSurface => S('plaster', lift(c), { wear });
/** Weathered lime plaster for the large wall fields. */
export const lime = (c: Hex, wear = 0.3, detail = 0.7): HeroSurface => S('plaster-rough', lift(c), { wear, detail });
export const paint = (c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('paint', c, { wear: 0.15, rough: 0.68, ...o });
/** Painted joinery. */
export const joinery = (c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('timber-painted', mute(c, 0.08), { wear: 0.12, rough: 0.7, detail: 0.3, ...o });
export const wood = (c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('timber', c, { wear: 0.12, ...o });
export const lamp = (c: Hex, glow = 1.6, o: Partial<HeroSurface> = {}): HeroSurface => S('emissive', c, { glow: glow * NIGHT, glowColor: c, wear: 0, ...o });
export const inside = (mat: HeroMat, c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S(mat, c, { indoor: 0.5, wear: 0, ...o });
/** Backlit sign board. */
export const board = (c: Hex, glow = 0.45): HeroSurface => S('panel', mute(c, 0.1), { glow: glow * NIGHT * 0.8, glowColor: '#ffffff', wear: 0.1, rough: 0.6 });

/** Painted tile from the site atlas (see tex.py in the data folder). */
export const art = (region: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: region, wear: 0.1, rough: 0.7, metal: 0, ...o });

/** Atlas tile lit through its own glow mask. */
export const glow = (tile: string, g = 1, c: Hex = '#ffe6c8', o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', sculpt: tile, wear: 0, weather: 0, indoor: 0.5, glow: Math.round(g * 20) / 20, glowColor: c, ...o });

/** Tintable plaster tile carrying a baked pattern of night light. */
export const washed = (tile: string, tint: Hex, g: number, c: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint: lift(tint), sculpt: tile, wear: 0.1, glow: Math.round(g * GAIN * 100) / 100, glowColor: c, ...o });
/** Night light falling on every unlit surface drawn through a pen. */
export interface Wash { g: number; c: Hex; at?: [number, number] }

export const CLAY_TILE: HeroSurface = S('clay-roof', '#86604f', { wear: 0.5 });
export const CLAY_TILE_DARK: HeroSurface = S('clay-roof', '#705247', { wear: 0.55 });
export const TERRACOTTA: HeroSurface = S('terracotta-floor', '#7a5448', { wear: 0.3 });
export const BRICK: HeroSurface = S('brick', '#86604f', { wear: 0.4 });
export const CORRUGATED: HeroSurface = S('corrugated', '#8e918e', { wear: 0.4 });

export const M = {
  iron: S('steel-dark', '#2e2c2b', { wear: 0.15, rough: 0.6 }),
  steel: S('steel-brushed', '#a8aaa8', { wear: 0.15, rough: 0.55 }),
  brass: S('bronze', '#a08450', { wear: 0.1, rough: 0.5 }),
  void: S('paint', '#1e1c1b', { ao: 0.5, wear: 0, glow: 0 }),
  glass: S('glass-clear', '#c4d2d2', { rough: 0.06 }),
  glassFrost: S('glass-clear', '#d0dcdc', { frost: 0.6 }),
  darkGlass: S('spandrel', '#2c3438', { rough: 0.18 }),
  soffitWood: wood('#5a4436', { ao: 1.3, indoor: 0.15 }),
  concrete: S('concrete', '#a29e96', { wear: 0.35 }),
  deck: S('roof', '#77736e', { wear: 0.3 }),
  ac: paint('#c8c6be', { wear: 0.3 }),
  acGrill: S('louvre', '#55585a'),
};

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((c | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function face(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, to: Vec3) {
  if (dot(cross(sub(b, a), sub(d, a)), to) >= 0) m.quad(a, b, c, d); else m.quad(b, a, d, c);
}
export function facePoly(m: HeroMesh, p: Vec3[], to: Vec3) {
  let n: Vec3 = [0, 0, 0];
  for (let i = 1; i < p.length - 1; i++) { n = cross(sub(p[i], p[0]), sub(p[i + 1], p[0])); if (Math.hypot(...n) > 1e-7) break; }
  const q = dot(n, to) >= 0 ? p : p.slice().reverse();
  // poly() takes its normal from the first three points
  let k = 0;
  while (k < q.length - 1 && Math.hypot(...cross(sub(q[(k + 1) % q.length], q[k]), sub(q[(k + 2) % q.length], q[k]))) < 1e-7) k++;
  m.poly(k ? [...q.slice(k), ...q.slice(0, k)] : q);
}

export function tube(m: HeroMesh, a: Vec3, b: Vec3, r: number, seg = 6, r1 = r) {
  const ax = sub(b, a), l = Math.hypot(...ax); if (l < 1e-4) return;
  const t = norm(ax), x = norm(cross(Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], t)), y = cross(t, x);
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let k = 0; k <= seg; k++) {
    const g = (k / seg) * Math.PI * 2, n = add([x[0] * Math.cos(g), x[1] * Math.cos(g), x[2] * Math.cos(g)], y, Math.sin(g));
    pos.push(add(a, n, r), add(b, n, r1)); nrm.push(n, n); uv.push([g * r, 0], [g * r, l]);
    if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
  }
  m.raw(pos, nrm, uv, idx);
}

/** Lathe around a vertical axis. Profile is [radius, y] from bottom to top. */
export function lathe(m: HeroMesh, x: number, y: number, z: number, prof: Vec2[], seg = 8, flatShade = false, wrap = false) {
  const pt = (k: number, i: number): Vec3 => { const g = (k / seg) * Math.PI * 2; return [x + Math.cos(g) * prof[i][0], y + prof[i][1], z - Math.sin(g) * prof[i][0]]; };
  if (flatShade) {
    for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < seg; k++) {
      const a = pt(k, i), b = pt(k + 1, i), c = pt(k + 1, i + 1), d = pt(k, i + 1);
      if (prof[i][0] < 1e-4) m.poly([a, c, d]); else if (prof[i + 1][0] < 1e-4) m.poly([a, b, c]); else m.quad(a, b, c, d);
    }
    return;
  }
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], n = prof.length;
  for (let i = 0; i < n; i++) {
    const p0 = prof[Math.max(0, i - 1)], p1 = prof[Math.min(n - 1, i + 1)], dr = p1[0] - p0[0], dy = p1[1] - p0[1];
    for (let k = 0; k <= seg; k++) {
      const g = (k / seg) * Math.PI * 2;
      pos.push(pt(k, i)); nrm.push(norm([Math.cos(g) * dy, -dr, -Math.sin(g) * dy])); uv.push(wrap ? [k / seg, (prof[i][1] - prof[0][1]) / (prof[n - 1][1] - prof[0][1])] : [g * 0.3, prof[i][1]]);
      if (i < n - 1 && k < seg) { const v = i * (seg + 1) + k; idx.push(v, v + 1, v + seg + 2, v, v + seg + 2, v + seg + 1); }
    }
  }
  m.raw(pos, nrm, uv, idx);
}

export type SignOpts = Omit<HeroSign, 'quad'>;

/** Drawing context on one facade frame with ground-relative heights. */
export class Pen {
  constructor(public m: HeroMesh, public f: HeroFrame, public g: number, public lod = 0) {}
  get w() { return this.f.len; }
  wash?: Wash;
  private lift(s: HeroSurface): HeroSurface {
    const w = this.wash;
    if (!w || s.glow !== undefined || s.indoor !== undefined || s.mat === 'emissive' || s.mat === 'glass-clear' || s.mat.startsWith('steel')) return s;
    return { ...s, glow: Math.round(w.g * GAIN * 100) / 100, glowColor: w.c, ...(w.at ? { wash: [this.g + w.at[0], w.at[1]] as [number, number] } : {}) };
  }
  use(s: HeroSurface) { this.m.use(this.lift(s)); return this; }
  p(s: number, h: number, d = 0): Vec3 { return at(this.f, s, this.g + h, d); }
  /** World direction of a frame vector. */
  dir(s: number, h: number, d: number): Vec3 { return [this.f.t[0] * s + this.f.n[0] * d, h, this.f.t[1] * s + this.f.n[1] * d]; }
  rect(s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(this.f, s0, this.g + h0, s1, this.g + h1, d); }
  back(s0: number, h0: number, s1: number, h1: number, d = 0) { this.m.quad(this.p(s1, h0, d), this.p(s0, h0, d), this.p(s0, h1, d), this.p(s1, h1, d)); }
  box(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = OUT) { this.m.box(this.f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides); }
  reveal(s0: number, h0: number, s1: number, h1: number, d0: number, d1 = 0) { this.m.reveal(this.f, s0, this.g + h0, s1, this.g + h1, d0, d1); }
  flat(s0: number, s1: number, d0: number, d1: number, h: number, down = false) {
    if (down) this.m.quad(this.p(s0, h, d0), this.p(s1, h, d0), this.p(s1, h, d1), this.p(s0, h, d1), [s0, d0]);
    else this.m.quad(this.p(s0, h, d1), this.p(s1, h, d1), this.p(s1, h, d0), this.p(s0, h, d0), [s0, -d1]);
  }
  /** Side wall at s facing +s or -s. */
  side(s: number, h0: number, h1: number, d0: number, d1: number, dir: 1 | -1) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    this.m.quad(this.p(s, h0, a), this.p(s, h0, b), this.p(s, h1, b), this.p(s, h1, a), [dir > 0 ? -d1 : d0, this.g + h0]);
  }
  /** Quad from frame points, wound toward frame direction `to`. */
  q(a: Vec3, b: Vec3, c: Vec3, d: Vec3, to: Vec3) { face(this.m, this.p(...a), this.p(...b), this.p(...c), this.p(...d), this.dir(...to)); }
  poly(pts: Vec3[], to: Vec3) { facePoly(this.m, pts.map((v) => this.p(...v)), this.dir(...to)); }
  /** Smooth vertical band through a curve of (s, d) points running left to right seen from outside. */
  band(pts: Vec2[], lo: (i: number) => number, hi: (i: number) => number) {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    let u = 0;
    pts.forEach((q, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n = this.dir(-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l);
      if (i) u += Math.hypot(q[0] - a[0], q[1] - a[1]);
      pos.push(this.p(q[0], lo(i), q[1]), this.p(q[0], hi(i), q[1])); nrm.push(n, n); uv.push([u, lo(i)], [u, hi(i)]);
      if (i) { const v = i * 2; idx.push(v - 2, v, v + 1, v - 2, v + 1, v - 1); }
    });
    this.m.raw(pos, nrm, uv, idx);
  }
  /** Flat polygon with continuous metre UVs so scans line up across triangles. */
  private sheet(pts: Vec2[], at3: (v: Vec2) => Vec3, to: Vec3) {
    const t = triangulate(pts), n = this.dir(...to), P = t.pts.map(at3), idx: number[] = [];
    for (let k = 0; k < t.idx.length; k += 3) {
      const [a, b, c] = [t.idx[k], t.idx[k + 1], t.idx[k + 2]];
      if (dot(cross(sub(P[b], P[a]), sub(P[c], P[a])), n) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
    }
    if (idx.length === 6) idx.push(idx.shift()!);
    this.m.raw(P, P.map(() => n), t.pts.map((v) => [v[0], this.g + v[1]] as Vec2), idx);
  }
  /** Polygon showing the current atlas region stretched over its bounds. */
  pic(pts: Vec2[], d = 0) {
    const xs = pts.map((v) => v[0]), ys = pts.map((v) => v[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const t = triangulate(pts), n = this.dir(0, 0, 1), P = t.pts.map((v) => this.p(v[0], v[1], d)), idx: number[] = [];
    for (let k = 0; k < t.idx.length; k += 3) {
      const [a, b, c] = [t.idx[k], t.idx[k + 1], t.idx[k + 2]];
      if (dot(cross(sub(P[b], P[a]), sub(P[c], P[a])), n) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
    }
    if (idx.length === 6) idx.push(idx.shift()!);
    this.m.raw(P, P.map(() => n), t.pts.map((v) => [(v[0] - x0) / w, (v[1] - y0) / h] as Vec2), idx);
  }
  /** Quad (bottom-left, bottom-right, top-right, top-left) showing part [u0, v0, u1, v1] of the current tile. */
  uvq(a: Vec3, b: Vec3, c: Vec3, d: Vec3, [u0, v0, u1, v1]: number[] = [0, 0, 1, 1]) {
    const P = [a, b, c, d].map((v) => this.p(...v)), n = norm(cross(sub(P[1], P[0]), sub(P[3], P[0])));
    this.m.raw(P, [n, n, n, n], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 2, 0, 0, 2, 3]);
  }
  /** Upright textured face from (s0, d0) to (s1, d1), seen from its left-to-right side. */
  wallq(s0: number, d0: number, s1: number, d1: number, h0: number, h1: number, uv?: number[]) { this.uvq([s0, h0, d0], [s1, h0, d1], [s1, h1, d1], [s0, h1, d0], uv); }
  crop(s0: number, h0: number, s1: number, h1: number, d: number, uv: number[]) { this.wallq(s0, d, s1, d, h0, h1, uv); }
  /** Repeat the current atlas region along the longer side of a rectangle. */
  tiles(s0: number, h0: number, s1: number, h1: number, d: number, aspect: number) {
    const w = s1 - s0, h = h1 - h0;
    if (h > w * aspect) { const n = Math.max(1, Math.round(h / (w * aspect))); for (let i = 0; i < n; i++) this.rect(s0, h0 + (h * i) / n, s1, h0 + (h * (i + 1)) / n, d); }
    else { const n = Math.max(1, Math.round((w * aspect) / h)); for (let i = 0; i < n; i++) this.rect(s0 + (w * i) / n, h0, s0 + (w * (i + 1)) / n, h1, d); }
  }
  /** Continuous pipe through a path of frame points, with rounded bends. */
  pipe(path: Vec3[], r: number, seg = 8, bend = 0.1) {
    const pts: Vec3[] = [path[0]];
    for (let i = 1; i < path.length - 1; i++) {
      const a = sub(path[i - 1], path[i]), b = sub(path[i + 1], path[i]), k = Math.min(bend, Math.hypot(...a) / 2, Math.hypot(...b) / 2);
      const p = add(path[i], norm(a), k), q = add(path[i], norm(b), k);
      for (let j = 0; j <= 3; j++) { const t = j / 3; pts.push(add(add(add([0, 0, 0], p, (1 - t) ** 2), path[i], 2 * t * (1 - t)), q, t * t)); }
    }
    pts.push(path[path.length - 1]);
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    let x: Vec3 = [0.31, 0.17, 0.93], v = 0;
    pts.forEach((c, i) => {
      const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      x = norm(add(x, t, -dot(x, t))); const y = cross(t, x);
      if (i) v += Math.hypot(...sub(c, pts[i - 1]));
      for (let k = 0; k <= seg; k++) {
        const g = (k / seg) * 6.2832, n = add([x[0] * Math.cos(g), x[1] * Math.cos(g), x[2] * Math.cos(g)], y, Math.sin(g));
        pos.push(this.p(...add(c, n, r))); nrm.push(this.dir(...n)); uv.push([g * r, v]);
        if (i && k < seg) { const o = (i - 1) * (seg + 1) + k, o2 = o + seg + 1; idx.push(o, o + 1, o2 + 1, o, o2 + 1, o2); }
      }
    });
    this.m.raw(pos, nrm, uv, idx);
  }
  /** Concave polygon in the (s, h) plane. */
  shape(pts: Vec2[], d = 0, back = false) { this.sheet(pts, (v) => this.p(v[0], v[1], d), [0, 0, back ? -1 : 1]); }
  /** Concave polygon in the (d, h) plane at s. */
  profile(pts: Vec2[], s: number, dir: 1 | -1) { this.sheet(pts, (v) => this.p(s, v[1], v[0]), [dir, 0, 0]); }
  /** Slab cut from an (s, h) outline, between depths d0 and d1. */
  slab(pts: Vec2[], d0: number, d1: number, back = false) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const r = area < 0 ? pts.slice().reverse() : pts;
    this.shape(r, d1); if (back) this.shape(r, d0, true);
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      this.m.quad(this.p(a[0], a[1], d0), this.p(b[0], b[1], d0), this.p(b[0], b[1], d1), this.p(a[0], a[1], d1));
    }
  }
  /** Extrude a (d, h) profile, listed bottom to top on the outside, along s. */
  mould(s0: number, s1: number, prof: Vec2[], caps = true) {
    for (let k = 0; k < prof.length - 1; k++) {
      const [d0, h0] = prof[k], [d1, h1] = prof[k + 1];
      this.m.quad(this.p(s0, h0, d0), this.p(s1, h0, d0), this.p(s1, h1, d1), this.p(s0, h1, d1), [s0, h0]);
    }
    if (caps) { this.profile(prof, s0, -1); this.profile(prof, s1, 1); }
  }
  /** Bevelled panel proud of d0. */
  panel(s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, bv = 0.02) {
    const A = (s: number, h: number) => this.p(s, h, d1), B = (s: number, h: number) => this.p(s, h, d0);
    const a0 = s0 + bv, a1 = s1 - bv, b0 = h0 + bv, b1 = h1 - bv;
    this.rect(a0, b0, a1, b1, d1);
    this.m.quad(B(s0, h0), B(s1, h0), A(a1, b0), A(a0, b0));
    this.m.quad(A(a0, b1), A(a1, b1), B(s1, h1), B(s0, h1));
    this.m.quad(B(s0, h0), A(a0, b0), A(a0, b1), B(s0, h1));
    this.m.quad(A(a1, b0), B(s1, h0), B(s1, h1), A(a1, b1));
  }
  /** Front of a column with chamfered vertical corners. */
  bevel(s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, bv = 0.03) {
    this.rect(s0 + bv, h0, s1 - bv, h1, d1);
    this.q([s0, h0, d0], [s0 + bv, h0, d1], [s0 + bv, h1, d1], [s0, h1, d0], [-1, 0, 1]);
    this.q([s1 - bv, h0, d1], [s1, h0, d0], [s1, h1, d0], [s1 - bv, h1, d1], [1, 0, 1]);
  }
  /** Rectangular border around an opening. */
  border(s0: number, h0: number, s1: number, h1: number, t: number, d0: number, d1: number, bottom = true) {
    this.box(s0 - t, h0, d0, s0, h1, d1, FRONT | LEFT | RIGHT);
    this.box(s1, h0, d0, s1 + t, h1, d1, FRONT | LEFT | RIGHT);
    this.box(s0 - t, h1, d0, s1 + t, h1 + t, d1);
    if (bottom) this.box(s0 - t, h0 - t, d0, s1 + t, h0, d1);
  }
  tube(a: Vec3, b: Vec3, r: number, seg = 6, r1 = r) { tube(this.m, this.p(...a), this.p(...b), r, seg, r1); }
  cyl(s: number, d: number, r: number, h0: number, h1: number, seg = 10, r1 = r, top = true) { const c = this.p(s, h0, d); this.m.cyl(c[0], c[2], r, c[1], this.g + h1, seg, r1, top); }
  lathe(s: number, h: number, d: number, prof: Vec2[], seg = 8, flat = false, wrap = false) { const c = this.p(s, h, d); lathe(this.m, c[0], c[1], c[2], prof, seg, flat, wrap); }
  pane(s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { this.m.pane(this.f, s0, this.g + h0, s1, this.g + h1, d, w); }
  sign(s0: number, h0: number, s1: number, h1: number, d: number, o: SignOpts) { this.m.sign(this.f, s0, this.g + h0, s1, this.g + h1, d, { ...o, glow: (o.glow ?? 1.2) * NIGHT }); }
  /** Characters stacked top to bottom. */
  vsign(s0: number, h0: number, s1: number, h1: number, d: number, o: SignOpts) { this.sign(s0, h0, s1, h1, d, { ...o, vertical: true }); }
  light(s: number, h: number, d: number, color: Hex, intensity: number, range: number, o: { dir?: Vec3; cone?: number; live?: boolean; spill?: boolean } = {}) {
    this.m.light({ pos: this.p(s, h, d), color: mute(color, 0.2), intensity, range, cone: o.cone, live: o.live, spill: o.spill ?? !!o.live, dir: o.dir && this.dir(...o.dir) });
  }
  place(mod: HeroModule, s: number, h: number, d = 0, o?: HeroPlaceOpts) {
    const f = o?.surf;
    if (this.wash && typeof f === 'function') o = { ...o, surf: (q) => { const r = f(q); return r && r.mat ? this.lift(r as HeroSurface) : r; } };
    else if (this.wash && !f) o = { ...o, surf: (q) => this.lift(q) };
    this.m.place(mod, this.f, s, this.g + h, d, o);
  }
  /** Sub-frame starting at (s, d) and running toward (s1, d1). */
  sub(s: number, d: number, s1: number, d1: number, dh = 0) {
    const a = this.p(s, 0, d), b = this.p(s1, 0, d1);
    const q = new Pen(this.m, frameOn([a[0], a[2]], [b[0], b[2]]), this.g + dh, this.lod);
    q.wash = this.wash?.at && dh ? { ...this.wash, at: [this.wash.at[0] - dh, this.wash.at[1]] } : this.wash;
    return q;
  }
  /** Frame rotated by `ang` radians (positive turns +s toward +d). */
  rot(s: number, d: number, ang: number, len = 1, dh = 0) { return this.sub(s, d, s + Math.cos(ang) * len, d + Math.sin(ang) * len, dh); }
  /** Frame of width w centred on (s, d), its face turned `ang` radians from the street toward oncoming drivers. */
  turn(s: number, d: number, ang: number, w: number, dh = 0) { return this.rot(s - (Math.cos(ang) * w) / 2, d - (Math.sin(ang) * w) / 2, ang, w, dh); }
  /** Wall rectangle with rectangular holes [s0, h0, s1, h1] cut out. */
  wall(s0: number, h0: number, s1: number, h1: number, holes: number[][], d = 0, map?: number[]) {
    const R = (a: number, b: number, c: number, e: number) => {
      if (!map) this.rect(a, b, c, e, d);
      else if (c - a > 1e-3 && e - b > 1e-3) { const [x0, y0, x1, y1] = map; this.crop(a, b, c, e, d, [(a - x0) / (x1 - x0), (b - y0) / (y1 - y0), (c - x0) / (x1 - x0), (e - y0) / (y1 - y0)]); }
    };
    const hs = [...new Set([h0, h1, ...holes.flatMap((o) => [o[1], o[3]])].filter((v) => v >= h0 && v <= h1))].sort((a, b) => a - b);
    for (let j = 0; j < hs.length - 1; j++) {
      const a = hs[j], b = hs[j + 1], mid = (a + b) / 2;
      const row = holes.filter((o) => o[1] < mid && o[3] > mid).sort((x, y) => x[0] - y[0]);
      let s = s0;
      for (const o of row) { R(s, a, o[0], b); s = o[2]; }
      R(s, a, s1, b);
    }
  }
}

export const mod = (m: HeroMesh, key: string, build: (k: Pen) => void) => m.module(key, (q) => build(new Pen(q, LOCAL, 0)));

/** Points of an arc in the (s, h) plane from angle a0 to a1. */
export function arc(cs: number, ch: number, r: number, a0: number, a1: number, n: number, ry = r): Vec2[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cs + Math.cos(a) * r, ch + Math.sin(a) * ry] as Vec2; });
}
