// Local modelling helpers for Maybank Tower.
// Local plan: u runs south along the back wall, v runs out toward the bay, y is height above ground.
import { Rng } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { lay, region, skin } from './photo';
import type { Layout, Skin } from './photo';

export const O: Vec2 = [-71.7, -335.2];
const L = Math.hypot(16.3, 33.6);
export const U: Vec2 = [16.3 / L, 33.6 / L];
export const V: Vec2 = [U[1], -U[0]];

export const S = {
  slot: { mat: 'steel-dark', tint: '#3a3d42', ao: 0.6 },
  steel: { mat: 'steel-brushed', tint: '#b4b8bb' },
  plinth: { mat: 'granite', tint: '#8d8b86', rough: 0.5 },
  lampDim: { mat: 'emissive', tint: '#e6e2da', glow: 1.0, glowColor: '#fff0dc' },
  lampCool: { mat: 'emissive', tint: '#f2f2f0', glow: 1.3, glowColor: '#f4f6ff' },
  marble: { mat: 'marble', tint: '#d4d0c8', rough: 0.4 },
  wallIn: { mat: 'plaster', tint: '#bdbcb8' },
  ceil: { mat: 'plaster', tint: '#a9a9a6' },
  wood: { mat: 'timber', tint: '#b39676', detail: 0.5 },
  dark: { mat: 'paint', tint: '#34363a', rough: 0.6, detail: 0.2 },
  fabric: { mat: 'fabric', tint: '#a8643a' },
  roof: { mat: 'roof', tint: '#8a8a86' },
  pave: { mat: 'granite', tint: '#9a9892', rough: 0.6 },
  plant: { mat: 'paint', tint: '#9a9ea0', wear: 0.4 },
} satisfies Record<string, HeroSurface>;

export const PH = {
  spandrel: skin('spandrel', 'alu'),
  crown: skin('crown', 'alu', { tint: '#dcdcd9' }),
  core: skin('crown', 'alu', { tint: '#f0f0f0' }, 0.5),
  podium: skin('podium', 'infill', { ao: 1.15 }),
  rear: skin('rear', 'infill', { ao: 1.2 }),
  stone: skin('stone', 'stonep', { mat: 'granite' }),
  parquet: skin('parquet', 'parquet', { mat: 'timber', indoor: 0.8 }),
  moss: skin('moss', 'moss', { mat: 'foliage', indoor: 0.8 }),
};
export const T = {
  alu: PH.spandrel.plain,
  infill: PH.podium.plain,
  rear: region('infill', { tint: '#808288' }),
  crownPlain: region('alu', { tint: '#dcdcd9' }),
  grid: { mat: 'paint', tint: '#8e959c', rough: 0.5, metal: 0.25, detail: 0, wear: 0 } as HeroSurface,
  rail: { mat: 'paint', tint: '#9a9ea3', rough: 0.4, metal: 0.5, detail: 0, wear: 0 } as HeroSurface,
  bright: { mat: 'paint', tint: '#e6e6e2', rough: 0.45, metal: 0.1, detail: 0, ao: 1.25, wear: 0 } as HeroSurface,
  mull: { mat: 'paint', tint: '#46505c', rough: 0.5, detail: 0, ao: 1.2, wear: 0, photo: 'fine' } as HeroSurface,
  transom: { mat: 'paint', tint: '#66707c', rough: 0.5, detail: 0, ao: 1.2, wear: 0 } as HeroSurface,
  slotMull: { mat: 'paint', tint: '#a9abad', rough: 0.5, detail: 0, wear: 0 } as HeroSurface,
  column: { mat: 'steel-brushed', tint: '#a9a8ae', rough: 0.45, metal: 0.5, detail: 0.2, wear: 0.1, ao: 1.15 } as HeroSurface,
  arm: { mat: 'steel-brushed', tint: '#8c9092', rough: 0.5, metal: 0.6, detail: 0, wear: 0 } as HeroSurface,
  fix: { mat: 'steel-brushed', tint: '#b8babb', rough: 0.42, metal: 0.8, detail: 0, wear: 0 } as HeroSurface,
  fin: { mat: 'paint', tint: '#3c4a4c', rough: 0.5, detail: 0, wear: 0 } as HeroSurface,
  seam: { mat: 'paint', tint: '#3a3e3f', rough: 0.7, detail: 0, wear: 0 } as HeroSurface,
  soffit: { mat: 'paint', tint: '#6a6c6e', rough: 0.6, detail: 0, wear: 0 } as HeroSurface,
  louvre: region('louvre'),
  span: region('glass', { tint: '#5c7882' }),
  spanBlue: region('glass', { tint: '#2f80c4', ao: 1.15 }),
  logo: region('logo', { glow: 0.7, glowColor: '#fff6b0' }),
  clear: { mat: 'glass-clear', tint: '#c8d8dc', photo: 'clear' } as HeroSurface,
  film: { mat: 'glass-clear', tint: '#6fa898', photo: 'film' } as HeroSurface,
  frost: { mat: 'glass-clear', tint: '#c8d8dc', frost: 0.6, photo: 'frost' } as HeroSurface,
  canopy: { mat: 'glass-clear', tint: '#c8d8dc', photo: 'canopy' } as HeroSurface,
};

export type P2 = [number, number];

/** A wall patch: maps (s, y, d) to local (u, y, v). s runs left to right seen from outside. */
export interface Patch {
  P(s: number, y: number, d: number): Vec3;
  /** s range at height y */
  r(y: number): [number, number];
  /** fixed extent of a facet inside a curved run */
  ext?: [number, number];
  /** Face and position across it at height y, for the measured night light. */
  face?: (s: number, y: number) => [string, number];
}

export class K {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(m: HeroMesh, lod: 0 | 1 | 2, g: number) { this.m = m; this.lod = lod; this.g = g; }
  w(u: number, v: number): Vec2 { return [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v]; }
  p(u: number, y: number, v: number): Vec3 { return [O[0] + U[0] * u + V[0] * v, this.g + y, O[1] + U[1] * u + V[1] * v]; }
  indoor = false;
  use(s: HeroSurface) { this.m.use(this.indoor && s.mat !== 'glass-clear' ? { ...s, indoor: 0.8 } : s); return this; }
  rng(k: number) { return new Rng(Math.imul(k + 17, 2654435761) >>> 0); }

  /** World frame along a local edge, left to right from outside. */
  f(a: P2, b: P2): HeroFrame { return frameOn(this.w(a[0], a[1]), this.w(b[0], b[1])); }
  /** Box in a frame with local heights. */
  box(f: HeroFrame, s0: number, y0: number, d0: number, s1: number, y1: number, d1: number, sides: number = SIDES.outer) { this.m.box(f, s0, this.g + y0, d0, s1, this.g + y1, d1, sides); }
  rect(f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d = 0) { this.m.rect(f, s0, this.g + y0, s1, this.g + y1, d); }
  reveal(f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + y0, s1, this.g + y1, d0, d1); }
  pane(f: HeroFrame, s0: number, y0: number, s1: number, y1: number, d: number, w: HeroWindow) { this.m.pane(f, s0, this.g + y0, s1, this.g + y1, d, w); }
  /** Axis-aligned local box. */
  lbox(u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, sides: number = 31) {
    // frame on the +v side, running toward -u
    this.box(this.f([u1, v1], [u0, v1]), 0, y0, v0 - v1, u1 - u0, y1, 0, sides);
  }
  ring(r: P2[]): Vec2[] { return r.map((q) => this.w(q[0], q[1])); }
  cap(r: P2[], y: number, down = false) { this.m.cap(this.ring(r), this.g + y, down); }
  cyl(u: number, v: number, r: number, y0: number, y1: number, seg = 12, r1 = r, top = true) { const q = this.w(u, v); this.m.cyl(q[0], q[1], r, this.g + y0, this.g + y1, seg, r1, top); }
  fcyl(f: HeroFrame, s: number, d: number, r: number, y0: number, y1: number, seg = 12) { const q = at(f, s, 0, d); this.m.cyl(q[0], q[2], r, this.g + y0, this.g + y1, seg, r, false); }
  light(pos: Vec3, color: string, intensity: number, range: number, dir?: Vec3, cone?: number) { this.m.light({ pos, color, intensity, range, ...(dir ? { dir, cone } : {}) }); }
  flight(f: HeroFrame, s: number, y: number, d: number, color: string, intensity: number, range: number) { this.light(at(f, s, this.g + y, d), color, intensity, range); }

  // ---- patch primitives ----
  /** Quad that tolerates a collapsed edge. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv0: Vec2 = [0, 0]) {
    const far = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-3;
    if (!far(a, b)) { if (far(c, d)) this.m.poly([c, d, a]); return; }
    if (!far(a, d)) { if (far(b, c)) this.m.poly([b, c, a]); return; }
    this.m.quad(a, b, c, d, uv0);
  }
  q(t: Patch, s0: number, s1: number, y0: number, y1: number, d = 0) {
    const a = t.r(y0), b = t.r(y1);
    let a0 = Math.max(s0, a[0]), a1 = Math.min(s1, a[1]), b0 = Math.max(s0, b[0]), b1 = Math.min(s1, b[1]);
    if (a1 - a0 < 0.01 && b1 - b0 < 0.01) return;
    if (a1 < a0) a0 = a1 = Math.min(Math.max(a0, b0), b1);
    if (b1 < b0) b0 = b1 = Math.min(Math.max(b0, a0), a1);
    this.quad(t.P(a0, y0, d), t.P(a1, y0, d), t.P(b1, y1, d), t.P(b0, y1, d), [a0, y0]);
  }
  full(t: Patch, y0: number, y1: number, d = 0) { this.q(t, -1e3, 1e3, y0, y1, d); }
  /** Photo cladding over a patch. */
  lay(t: Patch, k: Skin, L: Layout, y0: number, y1: number, d = 0) { lay(this.m, k, L, (s, y) => t.P(s, y, d), t.r, y0, y1); }
  /** Photo cladding fitted to a rectangle of a frame. */
  flay(f: HeroFrame, k: Skin, s0: number, y0: number, s1: number, y1: number, mod: number, rowH: number, d = 0, seed = 0) {
    if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
    const n = Math.max(1, Math.round((s1 - s0) / mod)), r = Math.max(1, Math.round((y1 - y0) / rowH));
    this.lay(this.flat(f, s0, s1), k, { o: s0, m: (s1 - s0) / n, y: y0, h: (y1 - y0) / r, shift: seed * 3, shiftY: seed }, y0, y1, d);
  }
  /** Tiled atlas surface over a horizontal local rectangle. */
  hlay(k: Skin, u0: number, v0: number, u1: number, v1: number, y: number, size: number) {
    lay(this.m, k, { o: u0, m: size, y: v0, h: size }, (s, t) => this.p(s, y, t), () => [u0, u1], v0, v1);
  }
  /** Horizontal ledge across the patch. */
  ledge(t: Patch, y: number, d0: number, d1: number, up = true, s0 = -1e3, s1 = 1e3) {
    const r = t.r(y), a = Math.max(s0, r[0]), b = Math.min(s1, r[1]);
    if (b - a < 0.01) return;
    if (up) this.quad(t.P(a, y, d1), t.P(b, y, d1), t.P(b, y, d0), t.P(a, y, d0));
    else this.quad(t.P(a, y, d0), t.P(b, y, d0), t.P(b, y, d1), t.P(a, y, d1));
  }
  /** Horizontal bar across the patch. */
  bar(t: Patch, y0: number, y1: number, d0: number, d1: number, s0 = -1e3, s1 = 1e3) {
    this.q(t, s0, s1, y0, y1, d1); this.ledge(t, y1, d0, d1, true, s0, s1); this.ledge(t, y0, d0, d1, false, s0, s1);
  }
  /** Vertical fin on the patch, skipped where it leaves the range. */
  fin(t: Patch, s: number, w: number, y0: number, y1: number, d0: number, d1: number, front = true) {
    const a = t.r(y0), b = t.r(y1);
    const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
    if (t.ext) {
      // facets own the fin on their left joint
      if (s < t.ext[0] - 1e-3 || s >= t.ext[1] - 1e-3 || s < lo - 1e-3 || s > hi + 1e-3) return;
      if ((s < lo + 0.1 && lo > t.ext[0] + 1e-3) || (s > hi - 0.1 && hi < t.ext[1] - 1e-3)) return;
    } else if (s - w < lo + 0.05 || s + w > hi - 0.05) return;
    const l = s - w / 2, r = s + w / 2, m = this.m;
    if (front) m.quad(t.P(l, y0, d1), t.P(r, y0, d1), t.P(r, y1, d1), t.P(l, y1, d1));
    m.quad(t.P(l, y0, d0), t.P(l, y0, d1), t.P(l, y1, d1), t.P(l, y1, d0));
    m.quad(t.P(r, y0, d1), t.P(r, y0, d0), t.P(r, y1, d0), t.P(r, y1, d1));
  }
  win(t: Patch, s0: number, s1: number, y0: number, y1: number, d: number, w: HeroWindow) {
    const a = t.r(y0), b = t.r(y1);
    let a0 = Math.max(s0, a[0]), a1 = Math.min(s1, a[1]), b0 = Math.max(s0, b[0]), b1 = Math.min(s1, b[1]);
    if (Math.max(a1 - a0, b1 - b0) < 0.05) return;
    if (a1 - a0 < 0.02) { const c = Math.min(Math.max(a0, b0 + 0.01), b1 - 0.01); a0 = c - 0.01; a1 = c + 0.01; }
    if (b1 - b0 < 0.02) { const c = Math.min(Math.max(b0, a0 + 0.01), a1 - 0.01); b0 = c - 0.01; b1 = c + 0.01; }
    const n = this.m.pos.length;
    this.m.window(t.P(a0, y0, d), t.P(a1, y0, d), t.P(b1, y1, d), t.P(b0, y1, d), w);
    const clipped = Math.abs(a0 - b0) + Math.abs(a1 - b1) > 0.01 || (w.crop && (a0 > s0 + 0.01 || a1 < s1 - 0.01));
    if (clipped) {
      // keep the interior undistorted on trapezoids; cropped panes keep their full extent
      const lo = w.crop ? s0 : Math.min(a0, b0), hi = w.crop ? s1 : Math.max(a1, b1), W = hi - lo, i = (n / 3) * 2, m = this.m;
      [a0, a1, b1, b0].forEach((s, k) => { m.uv[i + k * 2] = (s - lo) / W; });
      m.faces[m.faces.length - 1].size = [W, y1 - y0];
      const A = t.P(lo, y0, d), B = t.P(hi, y0, d), D = t.P(lo, y1, d);
      const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
      const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(c[0], c[1], c[2]) || 1;
      for (let k = 0; k < 4; k++) for (let j = 0; j < 3; j++) m.nrm[n + k * 3 + j] = c[j] / l;
    }
  }
  /** Straight vertical patch on a frame. */
  flat(f: HeroFrame, s0 = 0, s1 = f.len): Patch { return { P: (s, y, d) => at(f, s, this.g + y, d), r: () => [s0, s1] }; }

  /** Bevelled box: front face inset by c with chamfered top and side edges. */
  bev(f: HeroFrame, s0: number, y0: number, d0: number, s1: number, y1: number, d1: number, c = 0.06, bottom = false) {
    if (this.lod > 0) { this.box(f, s0, y0, d0, s1, y1, d1, bottom ? 61 : 29); return; }
    const P = (s: number, y: number, d: number) => at(f, s, this.g + y, d), m = this.m, e = d1 - c, yb = bottom ? y0 + c : y0;
    this.box(f, s0, y0, d0, s1, y1, e, 28 | (bottom ? 32 : 0));
    this.rect(f, s0 + c, yb, s1 - c, y1 - c, d1);
    m.quad(P(s0, y0, e), P(s0 + c, yb, d1), P(s0 + c, y1 - c, d1), P(s0, y1, e));
    m.quad(P(s1 - c, yb, d1), P(s1, y0, e), P(s1, y1, e), P(s1 - c, y1 - c, d1));
    m.quad(P(s0 + c, y1 - c, d1), P(s1 - c, y1 - c, d1), P(s1, y1, e), P(s0, y1, e));
    if (bottom) m.quad(P(s0, y0, e), P(s1, y0, e), P(s1 - c, yb, d1), P(s0 + c, yb, d1));
  }

  /** Disc in a frame plane. */
  disc(f: HeroFrame, s: number, y: number, r: number, d: number, n = 16, r0 = 0) {
    const P = (a: number, rr: number) => at(f, s + Math.cos(a) * rr, this.g + y + Math.sin(a) * rr, d);
    if (r0 <= 0) { const pts: Vec3[] = []; for (let i = 0; i < n; i++) pts.push(P((i / n) * Math.PI * 2, r)); this.m.poly(pts); return; }
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; this.m.quad(P(a, r0), P(a, r), P(b, r), P(b, r0)); }
  }

  /** Light box carrying the sign from the atlas. */
  sign(f: HeroFrame, s: number, y0: number, w: number, h: number, d = 0, off = 0.5) {
    const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, D = d + off, e = Math.min(0.06, h * 0.02);
    this.use(S.dark).box(f, s0 - e, y0 - e, d - 0.3, s1 + e, y1 + e, D - 0.02, this.lod ? 60 : 63);
    this.use(h > 1.6 ? { ...T.logo, glow: 1.2, glowColor: '#ffe060' } : T.logo).rect(f, s0, y0, s1, y1, D);
  }
}

/** Straight patch between two local points. */
export function seg(k: K, a: P2, b: P2, s0 = 0): Patch {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), tu = (b[0] - a[0]) / len, tv = (b[1] - a[1]) / len;
  // outward normal in local coords: (u,v) is mirrored relative to (x,z)
  const nu = tv, nv = -tu;
  return { P: (s, y, d) => k.p(a[0] + tu * (s - s0) + nu * d, y, a[1] + tv * (s - s0) + nv * d), r: () => [s0, s0 + len] };
}

/** A vertical wall swept along a polyline, addressed by arc length. */
export class Run {
  pts: P2[]; arc: number[] = [0]; nor: P2[] = []; len: number; k: K;
  constructor(k: K, pts: P2[]) {
    this.k = k; this.pts = pts;
    const d: P2[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const du = pts[i + 1][0] - pts[i][0], dv = pts[i + 1][1] - pts[i][1], l = Math.hypot(du, dv);
      this.arc.push(this.arc[i] + l); d.push([dv / l, -du / l]);
    }
    this.len = this.arc[this.arc.length - 1];
    this.nor = pts.map((_, i): P2 => {
      const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i)];
      let x = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(x, y); x /= l; y /= l;
      const m = 1 / (x * a[0] + y * a[1]); return [x * m, y * m];
    });
  }
  at(i: number) { let j = 0; while (j < this.pts.length - 2 && this.arc[j + 1] < i) j++; return j; }
  /** Local plan point. */
  L(s: number, d = 0): P2 {
    const i = this.at(s), t = (s - this.arc[i]) / (this.arc[i + 1] - this.arc[i]), a = this.pts[i], b = this.pts[i + 1], m = this.nor[i], n = this.nor[i + 1];
    return [a[0] + (b[0] - a[0]) * t + (m[0] + (n[0] - m[0]) * t) * d, a[1] + (b[1] - a[1]) * t + (m[1] + (n[1] - m[1]) * t) * d];
  }
  P(s: number, y: number, d = 0): Vec3 { const q = this.L(s, d); return this.k.p(q[0], y, q[1]); }
  /** Pieces of [s0, s1] split at the polyline joints. */
  cuts(s0: number, s1: number): [number, number][] {
    const o: [number, number][] = [];
    for (let i = 0; i < this.pts.length - 1; i++) { const a = Math.max(s0, this.arc[i]), b = Math.min(s1, this.arc[i + 1]); if (b - a > 0.005) o.push([a, b]); }
    return o;
  }
  /** Polyline offset by d between s0 and s1. */
  line(s0: number, s1: number, d: number): P2[] { const c = this.cuts(s0, s1); return [...c.map((q) => this.L(q[0], d)), this.L(s1, d)]; }
  lay(k: Skin, s0: number, s1: number, y0: number, y1: number, mod: number, rowH: number, d = 0, seed = 0) {
    if (y1 - y0 < 0.02) return;
    const n = Math.max(1, Math.round((s1 - s0) / mod)), r = Math.max(1, Math.round((y1 - y0) / rowH));
    lay(this.k.m, k, { o: s0, m: (s1 - s0) / n, y: y0, h: (y1 - y0) / r, shift: seed * 3, shiftY: seed }, (s, y) => this.P(s, y, d), () => [s0, s1], y0, y1, this.arc);
  }
  wall(s0: number, s1: number, y0: number, y1: number, d = 0) { for (const [a, b] of this.cuts(s0, s1)) this.k.quad(this.P(a, y0, d), this.P(b, y0, d), this.P(b, y1, d), this.P(a, y1, d), [a, y0]); }
  /** Strip between two (y, d) profile points; order them bottom to top going outward-up. */
  sweep(s0: number, s1: number, y0: number, d0: number, y1: number, d1: number) { for (const [a, b] of this.cuts(s0, s1)) this.k.quad(this.P(a, y0, d0), this.P(b, y0, d0), this.P(b, y1, d1), this.P(a, y1, d1), [a, y0]); }
  /** Moulding from a profile of [y, d] listed from the lower inside edge around to the upper inside edge. */
  mould(s0: number, s1: number, pr: [number, number][]) { for (let i = 0; i < pr.length - 1; i++) this.sweep(s0, s1, pr[i][0], pr[i][1], pr[i + 1][0], pr[i + 1][1]); }
  bar(s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) { this.mould(s0, s1, [[y0, d0], [y0, d1], [y1, d1], [y1, d0]]); }
  /** End cap facing left (dir -1) or right (dir 1). */
  end(s: number, y0: number, y1: number, d0: number, d1: number, dir: number) {
    const [a, b] = dir < 0 ? [d0, d1] : [d1, d0];
    this.k.quad(this.P(s, y0, a), this.P(s, y0, b), this.P(s, y1, b), this.P(s, y1, a));
  }
  fin(s: number, w: number, y0: number, y1: number, d0: number, d1: number) {
    const f = this.frame(s); this.k.box(f, -w / 2, y0, d0, w / 2, y1, d1, 13);
  }
  /** Tangent frame with s=0 at arc position s. */
  frame(s: number, d = 0): HeroFrame {
    const a = this.L(Math.max(0, s - 0.3), d), b = this.L(Math.min(this.len, s + 0.3), d), c = this.L(s, d), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return this.k.f(c, [c[0] + (b[0] - a[0]) / l, c[1] + (b[1] - a[1]) / l]);
  }
  win(s0: number, s1: number, y0: number, y1: number, d: number, w: (i: number) => HeroWindow) {
    this.cuts(s0, s1).forEach(([a, b], i) => this.k.m.window(this.P(a, y0, d), this.P(b, y0, d), this.P(b, y1, d), this.P(a, y1, d), w(i)));
  }
}
