// Plan, palette and modelling helpers for V on Shenton. Heights are metres above ground.
import { at, frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroLight, HeroMat, HeroMesh, HeroModule, HeroPlaceOpts, HeroSign, HeroSurface, HeroWindow } from '../../api';
import { clipRing, hashStr, Rng, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

// Site axes: u runs north-east along Shenton Way, v runs south-east toward Shenton Lane.
const C: Vec2 = [-403.9357, 617.3775], AU: Vec2 = [0.530268, -0.84783], AV: Vec2 = [0.84783, 0.530268];
export const W = (u: number, v: number): Vec2 => [C[0] + u * AU[0] + v * AV[0], C[1] + u * AU[1] + v * AV[1]];
export const ring = (p: Vec2[]): Vec2[] => p.map(([u, v]) => W(u, v));
export const rectRing = (u0: number, v0: number, u1: number, v1: number): Vec2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
/** Facade frame on a site segment; outward is to the right of travel in (u, v). */
export const F = (u0: number, v0: number, u1: number, v1: number) => frameOn(W(u0, v0), W(u1, v1));
export const SE = (u0: number, u1: number, v: number) => F(u0, v, u1, v);
export const NW = (u0: number, u1: number, v: number) => F(u1, v, u0, v);
export const NE = (u: number, v0: number, v1: number) => F(u, v1, u, v0);
export const SW = (u: number, v0: number, v1: number) => F(u, v0, u, v1);
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: xz(f, s, d), t: f.t, n: f.n, len });

export const DECK = 24, PLINTH = 1.2, SOFFIT = 9.4;
/** Grading of the podium and towers seen from the Shenton Way chase camera. */
const V = typeof process !== 'undefined' ? +(process.env.FV ?? 0) : 0;
export const pick = <T>(...o: T[]): T => o[Math.min(V, o.length - 1)];
export const LOOK = {
  frame: '#626160' as Hex, lift: 0.9, clad: '#7c7976' as Hex, bounce: 0.6,
  bay: '#666564' as Hex, deep: 0.7, slim: 0.72, glass: 0.5, rib: '#9c9a97' as Hex,
  blue: '#24467a' as Hex, blueLift: 0.5, cell: 0.08, pleat: pick(0.12, 0.15),
  home: 0.75, office: 0.4, officeEnd: 0.24, tower: 0.64, towerLift: 0.5, ribW: 0.36,
  calm: 0.82, facet: 0.4 };

// ---------- palette ----------
// Coated aluminium cladding. The 'paint' scan carries the faint grime and roughness breakup that 'panel' lacks.
export const coat = (tint: Hex, rough = 0.55, metal = 0.05, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough, metal, detail: 0.7, wear: 0.18, scale: 1.5, ...o });
/** Scale a colour's brightness, with an optional warm (+) or cool (-) shift. */
export function tone(c: Hex, k: number, warm = 0): Hex {
  const n = parseInt(c.slice(1), 16), ch = [n >> 16, (n >> 8) & 255, n & 255].map((v, i) => Math.max(0, Math.min(255, Math.round(v * k + (1 - i) * warm))));
  return ('#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('')) as Hex;
}
/** A small family of one finish: panel-to-panel differences in tone, roughness and weathering. */
export function family(base: HeroSurface, spread = 0.05, n = 6): HeroSurface[] {
  const K_ = [0, -0.6, 0.5, -1, 1, 0.2, -0.3, 0.8], R_ = [0, 0.07, -0.05, 0.1, -0.07, 0.04, -0.02, 0.08], W_ = [0, 1.5, -1, 0.5, 2, -1.5, 1, 0];
  return Array.from({ length: n }, (_, i) => ({ ...base, tint: tone(base.tint!, 1 + K_[i] * spread, W_[i]), rough: +((base.rough ?? 0.55) + R_[i]).toFixed(2), wear: +((base.wear ?? 0.15) * (1 + K_[(i + 3) % 8] * 0.5)).toFixed(2) }));
}
/** Warm white of the lit chamfer lines. */
export const WARM: Hex = '#ffdcbc', AMBER: Hex = '#ffc48a';
export const HOME_GLASS: Hex = '#38434f', OFFICE_GLASS: Hex = '#30445e';
const tw = (c: Hex) => tone(c, LOOK.tower);
export const M = {
  white: coat(tw('#dfe1e4'), 0.55, 0.03, { detail: 0.4, wear: 0.1, bounce: LOOK.towerLift, glow: 0.03, glowColor: '#e8e2da' }),
  whiteLit: coat(tw('#dfe1e4'), 0.55, 0.03, { detail: 0.4, wear: 0.1, bounce: LOOK.towerLift, glow: 0.05, glowColor: '#f4e2cc' }),
  rib: coat('#b4b8bd', 0.55, 0.02, { wear: 0.06, detail: 0.3, bounce: 0.5, glow: 0.02, glowColor: '#e8e2da' }),
  slab: coat(tw('#ccced1'), 0.6, 0.02, { wear: 0.15, detail: 0.4, bounce: LOOK.towerLift, glow: 0.03, glowColor: '#e8e2da' }),
  under: coat('#8a8c8e', 0.7, 0, { wear: 0.2, detail: 0.3, bounce: LOOK.towerLift * 1.5 }),
  grey: coat('#9c9c9e', 0.55, 0.08, { wear: 0.15, detail: 0.35 }),
  greyDark: coat('#6c6a67', 0.58, 0.1),
  band: coat(tw('#b0b0ae'), 0.6, 0.05, { wear: 0.2, detail: 0.4, bounce: LOOK.towerLift }),
  // Blue-grey louvred chamfers. Glow on opaque finishes is scaled by albedo, so lit ones take a high value.
  chamfer: { mat: 'louvre', tint: '#4a5c78', scale: 2.5, wear: 0.2 } as HeroSurface,
  chamferFar: coat('#46546a', 0.55, 0.1),
  chamferLit: { mat: 'louvre', tint: '#4a5670', scale: 2.5, glow: 0.9, glowColor: WARM, wear: 0.2 } as HeroSurface,
  chamferLitFar: coat('#4e5a6c', 0.55, 0.1, { glow: 0.85, glowColor: WARM }),
  edgeLight: { mat: 'emissive', tint: '#d4d2cc', glow: 0.9, glowColor: WARM } as HeroSurface,
  blueFin: coat(LOOK.blue, 0.6, 0, { glow: 0.5, glowColor: WARM, wear: 0.08, detail: 0.2, bounce: LOOK.blueLift }),
  blueBack: coat('#1e3a66', 0.65, 0, { glow: 3.2, glowColor: WARM, detail: 0.2, bounce: LOOK.blueLift * 0.8 }),
  dark: coat('#2a2c2f', 0.7, 0, { ao: 0.75 }),
  wedge: coat('#262a30', 0.6, 0.05, { ao: 0.7 }),
  frame: coat('#43464a', 0.5, 0.25, { wear: 0.15 }),
  alu: { mat: 'aluminium', tint: '#b4b5b4', rough: 0.45, metal: 0.5, wear: 0.2 } as HeroSurface,
  steel: { mat: 'steel-brushed', tint: '#b8bab9', rough: 0.4, metal: 0.8, wear: 0.2 } as HeroSurface,
  soffit: coat('#96938f', 0.68, 0, { ao: 1.0, wear: 0.1, detail: 0.3, weather: 0.3, bounce: LOOK.bounce * 1.5 }),
  soffitJoint: coat('#7e7c79', 0.7, 0, { bounce: LOOK.bounce * 1.5 }),
  stone: { mat: 'granite', tint: '#b0aca3', scale: 1.5, wear: 0.3, rough: 0.7 } as HeroSurface,
  stoneDark: { mat: 'granite-polished', tint: '#3a3b3d', rough: 0.42, wear: 0.3 } as HeroSurface,
  paving: { mat: 'paving', tint: '#aaa69e', wear: 0.35 } as HeroSurface,
  asphalt: { mat: 'concrete', tint: '#55565a', wear: 0.45 } as HeroSurface,
  concrete: { mat: 'concrete', tint: '#a09d96', wear: 0.35 } as HeroSurface,
  roof: { mat: 'roof', tint: '#807e7a', wear: 0.45 } as HeroSurface,
  deckWood: { mat: 'timber', tint: '#8a7a68', wear: 0.35, rough: 0.7 } as HeroSurface,
  plant: coat('#a6a7a4', 0.6, 0.15, { wear: 0.45, detail: 1 }),
  louvre: { mat: 'louvre', tint: '#74746f', scale: 2, wear: 0.3 } as HeroSurface,
  louvreDark: { mat: 'louvre', tint: '#42454a', scale: 2, wear: 0.25 } as HeroSurface,
  mesh: { mat: 'perforated', tint: '#55575a', scale: 4 } as HeroSurface,
  clear: { mat: 'glass-clear', tint: '#4f7476', rough: 0.08 } as HeroSurface,
  rail: { mat: 'glass-clear', tint: '#a3adb0', frost: 0.14, rough: 0.12 } as HeroSurface,
  frost: { mat: 'glass-clear', tint: '#a0a6a4', frost: 0.3 } as HeroSurface,
  water: { mat: 'panel', tint: '#3f6f8c', rough: 0.12, metal: 0.1, glow: 0.3, glowColor: '#8cc4cc' } as HeroSurface,
  lawn: { mat: 'foliage', tint: '#5a6a40', rough: 0.85 } as HeroSurface,
  soil: { mat: 'soil', tint: '#4a4036' } as HeroSurface,
  bark: { mat: 'timber', tint: '#5e544a', rough: 0.9 } as HeroSurface,
  lamp: { mat: 'emissive', tint: '#eeebe5', glow: 1.3, glowColor: '#ffe6cc' } as HeroSurface,
  lampCool: { mat: 'emissive', tint: '#eceeef', glow: 1.1, glowColor: '#e6ecf4' } as HeroSurface,
  red: { mat: 'emissive', tint: '#8a2a26', glow: 1.2, glowColor: '#ff3020' } as HeroSurface,
};
export const GREYS = family(M.grey, 0.07, 8);
/** Darkens pale coated finishes by `k`, for faces the afternoon sun strikes. */
export function dim(k: number) {
  const memo = new Map<HeroSurface, HeroSurface>();
  return (s: HeroSurface): HeroSurface => {
    let o = memo.get(s);
    if (!o) { o = s.mat === 'paint' && s.tint && parseInt(s.tint.slice(1, 3), 16) > 90 ? { ...s, tint: tone(s.tint, k) } : s; memo.set(s, o); }
    return o;
  };
}
/** A procedural cladding tile from the site's sculpt atlas. */
export const tiled = (tile: string, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.55, metal: 0.05, sculpt: tile, bounce: LOOK.bounce, age: 0.25, ...o });
/** A tile from the sculpt atlas that keeps its own colours. `tint` stands in at LOD2. */
export const painted = (tile: string, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, metal: 0, sculpt: tile, ...o });
/** Louvred chamfer strips. */
export const CHAMFER = tiled('chamfer', '#4e5c72', { bounce: 0.3, age: 0, metal: 0 });
export const CHAMFER_LIT = tiled('chamfer', '#4e5c72', { bounce: 0.3, age: 0, metal: 0, glow: 0.75, glowColor: WARM });
export const SLAB_TONES = family(M.slab, 0.04, 5);
export const RIBS = family(M.rib, 0.025, 4);
export const LAMPS: HeroSurface[] = [M.lamp, { ...M.lamp, glow: 1.1, glowColor: '#ffe0c0' }, { ...M.lamp, glow: 1.4, glowColor: '#ffeedd' }];
/** Per-pane variation of one glazing specification. */
export const glint = (c: Hex, refl: number, r: Rng): Pick<HeroWindow, 'tint' | 'reflect'> => {
  const i = r.int(0, 4);
  return { tint: tone(c, [1, 0.97, 1.03, 0.99, 1.01][i], [0, 1, -1, -1, 1][i]), reflect: +(refl + [0, -0.03, 0.03, 0.01, -0.02][i]).toFixed(2) };
};
export const inner = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.4, ...o });
export const bulb = (glowColor: Hex = '#ffe2c4', glow = 0.9): HeroSurface => ({ mat: 'emissive', tint: '#ece8e1', glow, glowColor, indoor: 0.35 });
export const coated = (tint: Hex, reflect = 0.6, seed = 3): HeroWindow => ({ room: 'dark', tint, lit: 0, reflect, seed, depth: 0.4 });

export const rng = (k: string | number) => new Rng(hashStr('vos-' + k));

// ---------- vectors ----------
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const out = (f: HeroFrame): Vec3 => [f.n[0], 0, f.n[1]];
export const along = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];

export const FRONT = 1, BACK = 2, LEFT = 4, RIGHT = 8, TOP = 16, BOT = 32;
export const FIN = FRONT | LEFT | RIGHT, LEDGE = FRONT | TOP | BOT, OUTER = FIN | TOP, ALL = 63;

/** Builder over a mesh. `g` is the world height of ground level (0 inside modules). */
export class K {
  constructor(readonly m: HeroMesh, readonly lod: 0 | 1 | 2, readonly g: number) {}
  /** Regrades every surface chosen while set. */
  grade?: (s: HeroSurface) => HeroSurface;
  use(s: HeroSurface) { this.m.use(this.grade ? this.grade(s) : s); return this; }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  w(u: number, h: number, v: number): Vec3 { const [x, z] = W(u, v); return [x, this.g + h, z]; }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); return this; }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUTER) { this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides); return this; }
  /** Box whose exposed front edges are chamfered by `b`. Falls back to a plain box at distance. */
  bev(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = OUTER, b = 0.05) {
    b = Math.min(b, (s1 - s0) / 4, (h1 - h0) / 4, (d1 - d0) / 3);
    if (this.lod || b < 0.01) return this.box(f, s0, h0, d0, s1, h1, d1, sides);
    const l = sides & LEFT ? b : 0, r = sides & RIGHT ? b : 0, t = sides & TOP ? b : 0, u = sides & BOT ? b : 0, dm = d1 - b;
    this.box(f, s0, h0, d0, s1, h1, dm, sides & ~FRONT);
    this.rect(f, s0 + l, h0 + u, s1 - r, h1 - t, d1);
    const P = (s: number, h: number, d: number) => this.p(f, s, h, d), n = out(f);
    if (t) this.face([P(s0 + l, h1 - t, d1), P(s1 - r, h1 - t, d1), P(s1, h1, dm), P(s0, h1, dm)], add(n, [0, 1, 0]));
    if (u) this.face([P(s0, h0, dm), P(s1, h0, dm), P(s1 - r, h0 + u, d1), P(s0 + l, h0 + u, d1)], add(n, [0, -1, 0]));
    if (l) this.face([P(s0, h0, dm), P(s0 + l, h0 + u, d1), P(s0 + l, h1 - t, d1), P(s0, h1, dm)], add(n, along(f, -1)));
    if (r) this.face([P(s1 - r, h0 + u, d1), P(s1, h0, dm), P(s1, h1, dm), P(s1 - r, h1 - t, d1)], add(n, along(f, 1)));
    return this;
  }
  /** Quad with its own normal per corner, for softened edges and slightly tilted panels. */
  soft(q: Vec3[], n: Vec3[], uv0: Vec2 = [0, 0]) {
    const w = Math.hypot(...sub(q[1], q[0])), h = Math.hypot(...sub(q[3], q[0]));
    const uv: Vec2[] = [uv0, [uv0[0] + w, uv0[1]], [uv0[0] + w, uv0[1] + h], [uv0[0], uv0[1] + h]];
    const flip = dot(cross(sub(q[1], q[0]), sub(q[3], q[0])), n[0]) < 0;
    this.m.raw(q, n, uv, flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]); return this;
  }
  /** Cladding panel set a hair off true, so neighbouring panels catch the light differently. */
  panel(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, r: Rng, tilt = 0.025) {
    const n = norm(add(add(out(f), along(f), r.range(-tilt, tilt)), [0, r.range(-tilt, tilt), 0]));
    return this.soft([this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], [n, n, n, n], [s0, h0]);
  }
  reveal(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { this.m.reveal(f, s0, this.g + h0, s1, this.g + h1, d0, d1); return this; }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { if (s1 - s0 > 0.02 && h1 - h0 > 0.02) this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); return this; }
  win(f: HeroFrame, q: Vec2[], d: number, w: HeroWindow) { const [a, b, c, e] = q.map(([s, h]) => this.p(f, s, h, d)); this.m.window(a, b, c, e, w); return this; }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: Omit<HeroSign, 'quad'>) { this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, o); return this; }
  light(pos: Vec3, color: Hex, intensity: number, range: number, o: Partial<HeroLight> = {}) { if (!this.lod) this.m.light({ pos, color, intensity, range, ...o }); return this; }
  mod(key: string, build: (q: K) => void): HeroModule { return this.m.module(key, (q) => build(new K(q, this.lod, 0))); }
  place(mod: HeroModule, f: HeroFrame, s: number, h: number, d = 0, o?: HeroPlaceOpts) {
    const g = this.grade;
    if (g) {
      const sf = o?.surf;
      o = { ...o, surf: (s) => { const v = (typeof sf === 'function' ? sf(s) : sf) || undefined, b = v ? { ...s, ...v } : s, t = g(b); return t === b ? v : { ...v, tint: t.tint }; } };
    }
    this.m.place(mod, f, s, this.g + h, d, o); return this;
  }
  /** Horizontal face over a site polygon. */
  cap(poly: Vec2[], h: number, down = false) { this.m.cap(ring(poly), this.g + h, down); return this; }
  /** Horizontal rectangle in site axes, kept as a quad so the baker subdivides it evenly. */
  flat(u0: number, v0: number, u1: number, v1: number, h: number, down = false) {
    const a = this.w(u0, h, v1), b = this.w(u1, h, v1), c = this.w(u1, h, v0), d = this.w(u0, h, v0);
    if (down) this.m.quad(d, c, b, a); else this.m.quad(a, b, c, d); return this;
  }
  /** Axis-aligned block in site axes. */
  block(u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, sides: number = ALL & ~BOT) { return this.box(SE(u0, u1, v1), 0, h0, v0 - v1, u1 - u0, h1, 0, sides); }
  prism(poly: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(ring(poly), this.g + h0, this.g + h1, top, bottom); return this; }
  cyl(p: Vec2, r: number, h0: number, h1: number, seg = 10, r1 = r, top = true) { this.m.cyl(p[0], p[1], r, this.g + h0, this.g + h1, seg, r1, top); return this; }

  /** Convex polygon facing `hint`. */
  face(pts: Vec3[], hint: Vec3) {
    if (pts.length < 3) return this;
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) n = add(n, cross(sub(pts[i], pts[0]), sub(pts[(i + 1) % pts.length], pts[0])));
    if (Math.hypot(...n) < 1e-7) return this;
    let q = dot(n, hint) < 0 ? pts.slice().reverse() : pts;
    // start on a corner with a usable normal
    for (let i = 0; i < q.length; i++) {
      const c = cross(sub(q[1], q[0]), sub(q[q.length === 4 ? 3 : 2], q[0]));
      if (Math.hypot(...c) > 1e-5 && dot(c, hint) > 0) break;
      q = [...q.slice(1), q[0]];
    }
    if (q.length === 4) this.m.quad(q[0], q[1], q[2], q[3]); else this.m.poly(q);
    return this;
  }
  /** Convex polygon in a facade plane. */
  poly(f: HeroFrame, pts: Vec2[], d = 0, back = false) { const n = out(f); return this.face(pts.map(([s, h]) => this.p(f, s, h, d)), back ? [-n[0], 0, -n[2]] : n); }
  /** Any simple polygon in a facade plane. */
  shape(f: HeroFrame, pts: Vec2[], d = 0) {
    const t = triangulate(pts), idx: number[] = [];
    for (let i = 0; i < t.idx.length; i += 3) {
      const [a, b, c] = [t.pts[t.idx[i]], t.pts[t.idx[i + 1]], t.pts[t.idx[i + 2]]];
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) idx.push(t.idx[i], t.idx[i + 1], t.idx[i + 2]); else idx.push(t.idx[i], t.idx[i + 2], t.idx[i + 1]);
    }
    const n = out(f);
    this.m.raw(t.pts.map(([s, h]) => this.p(f, s, h, d)), t.pts.map(() => n), t.pts, idx);
    return this;
  }
  /** Extrude a convex facade polygon from d0 to d1. */
  ext(f: HeroFrame, pts: Vec2[], d0: number, d1: number, sides = true, back = false) {
    this.poly(f, pts, d1); if (back) this.poly(f, pts, d0, true);
    if (sides) this.rim(f, pts, d0, d1);
    return this;
  }
  rim(f: HeroFrame, pts: Vec2[], d0: number, d1: number, inward = false) {
    let cx = 0, cy = 0; for (const [s, h] of pts) { cx += s / pts.length; cy += h / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], k = inward ? -1 : 1;
      const ms = ((a[0] + b[0]) / 2 - cx) * k, mh = ((a[1] + b[1]) / 2 - cy) * k;
      this.face([this.p(f, a[0], a[1], d0), this.p(f, b[0], b[1], d0), this.p(f, b[0], b[1], d1), this.p(f, a[0], a[1], d1)], [f.t[0] * ms, mh, f.t[1] * ms]);
    }
    return this;
  }
  /** Slim member with eased edges: a flat front and two soft-shaded flanks. */
  round(f: HeroFrame, a: Vec2, b: Vec2, w: number, d0: number, d1: number, ext = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-3) return this;
    const ux = dx / l, uy = dy / l, nx = -uy * w / 2, ny = ux * w / 2, n = out(f);
    const A: Vec2 = [a[0] - ux * ext, a[1] - uy * ext], B: Vec2 = [b[0] + ux * ext, b[1] + uy * ext];
    const side: Vec3 = [-f.t[0] * uy, ux, -f.t[1] * uy];
    const q = 0.7;
    this.poly(f, [[A[0] - nx * q, A[1] - ny * q], [B[0] - nx * q, B[1] - ny * q], [B[0] + nx * q, B[1] + ny * q], [A[0] + nx * q, A[1] + ny * q]], d1);
    for (const k of [-1, 1]) {
      const e = norm(add(add([0, 0, 0], n, 0.3), side, k)), c = norm(add(n, side, k * 0.5));
      this.soft([this.p(f, A[0] + nx * k, A[1] + ny * k, d0), this.p(f, B[0] + nx * k, B[1] + ny * k, d0), this.p(f, B[0] + nx * k * q, B[1] + ny * k * q, d1), this.p(f, A[0] + nx * k * q, A[1] + ny * k * q, d1)], [e, e, c, c]);
    }
    return this;
  }
  /** Straight member of width w in the facade plane, from depth d0 to d1. */
  strut(f: HeroFrame, a: Vec2, b: Vec2, w: number, d0: number, d1: number, sides = true, back = false, ext = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-3) return this;
    const ux = dx / l, uy = dy / l, nx = -uy * w / 2, ny = ux * w / 2;
    const A: Vec2 = [a[0] - ux * ext, a[1] - uy * ext], B: Vec2 = [b[0] + ux * ext, b[1] + uy * ext];
    const q: Vec2[] = [[A[0] - nx, A[1] - ny], [B[0] - nx, B[1] - ny], [B[0] + nx, B[1] + ny], [A[0] + nx, A[1] + ny]];
    this.poly(f, q, d1); if (back) this.poly(f, q, d0, true);
    if (sides && d1 - d0 > 1e-3) for (const [i, k] of [[0, -1], [2, 1]]) {
      const c = q[i], e = q[(i + 1) % 4];
      this.face([this.p(f, c[0], c[1], d0), this.p(f, e[0], e[1], d0), this.p(f, e[0], e[1], d1), this.p(f, c[0], c[1], d1)], [f.t[0] * nx * k, ny * k, f.t[1] * nx * k]);
    }
    return this;
  }
  /** Mitred ribbon along a polyline in the facade plane. `w` may vary per point. */
  ribbon(f: HeroFrame, pts: Vec2[], w: number | number[], d0: number, d1: number, sides = true, back = false, bevel = 0) {
    const n = pts.length; if (n < 2) return this;
    const L: Vec2[] = [], R: Vec2[] = [], Li: Vec2[] = [], Ri: Vec2[] = [], bv = this.lod ? 0 : bevel, dm = d1 - bv, N = out(f);
    const dir = (i: number): Vec2 => { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    for (let i = 0; i < n; i++) {
      const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i));
      let mx = -(a[1] + b[1]), my = a[0] + b[0]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
      const k = ((typeof w === 'number' ? w : w[i]) / 2) / Math.max(0.5, mx * -a[1] + my * a[0]);
      L.push([pts[i][0] + mx * k, pts[i][1] + my * k]); R.push([pts[i][0] - mx * k, pts[i][1] - my * k]);
      const ki = k - Math.min(bv, k * 0.5);
      Li.push([pts[i][0] + mx * ki, pts[i][1] + my * ki]); Ri.push([pts[i][0] - mx * ki, pts[i][1] - my * ki]);
    }
    for (let i = 0; i < n - 1; i++) {
      const q = [R[i], R[i + 1], L[i + 1], L[i]];
      this.poly(f, [Ri[i], Ri[i + 1], Li[i + 1], Li[i]], d1); if (back) this.poly(f, q, d0, true);
      if (sides && d1 - d0 > 1e-3) {
        const [dx, dy] = dir(i);
        for (const [E, I, k] of [[L, Li, 1], [R, Ri, -1]] as [Vec2[], Vec2[], number][]) {
          const sd: Vec3 = [f.t[0] * -dy * k, dx * k, f.t[1] * -dy * k];
          this.face([this.p(f, E[i][0], E[i][1], d0), this.p(f, E[i + 1][0], E[i + 1][1], d0), this.p(f, E[i + 1][0], E[i + 1][1], dm), this.p(f, E[i][0], E[i][1], dm)], sd);
          if (bv) {
            const a = norm(add(sd, N, 0.4)), c = norm(add(N, sd, 0.4));
            this.soft([this.p(f, E[i][0], E[i][1], dm), this.p(f, E[i + 1][0], E[i + 1][1], dm), this.p(f, I[i + 1][0], I[i + 1][1], d1), this.p(f, I[i][0], I[i][1], d1)], [a, a, c, c]);
          }
        }
      }
    }
    return this;
  }
  /** Flat band along a polyline whose UVs run along it in metres and across it from 0 to 1. `flip` swaps the sides. */
  sweep(f: HeroFrame, pts: Vec2[], w: number, d: number, flip = false) {
    const n = pts.length, N = out(f), pos: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    const dir = (i: number): Vec2 => { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i));
      let mx = -(a[1] + b[1]), my = a[0] + b[0]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
      const k = w / 2 / Math.max(0.5, mx * -a[1] + my * a[0]);
      if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      pos.push(this.p(f, pts[i][0] - mx * k, pts[i][1] - my * k, d), this.p(f, pts[i][0] + mx * k, pts[i][1] + my * k, d));
      uv.push([run, flip ? 1 : 0], [run, flip ? 0 : 1]);
      if (i) { const j = i * 2; idx.push(j - 2, j, j + 1, j - 2, j + 1, j - 1); }
    }
    // keep the raw UVs: the baker remaps a lone quad
    if (idx.length === 6) idx.push(idx.shift()!);
    this.m.raw(pos, pos.map(() => N), uv, idx); return this;
  }
  /** Quad with explicit UVs, counter-clockwise from the front. */
  uvq(q: Vec3[], uv: Vec2[]) {
    const n = norm(cross(sub(q[1], q[0]), sub(q[3], q[0])));
    this.m.raw(q, [n, n, n, n], uv, [1, 2, 0, 2, 3, 0]); return this;
  }
  /** Convex polygon whose points are (s, h, d) in a frame, with UVs in facade metres. */
  skin(f: HeroFrame, pts: Vec3[]) {
    const P = pts.map(([s, h, d]) => this.p(f, s, h, d));
    let n: Vec3 = [0, 0, 0];
    for (let i = 0; i < P.length; i++) n = add(n, cross(sub(P[i], P[0]), sub(P[(i + 1) % P.length], P[0])));
    if (Math.hypot(...n) < 1e-7) return this;
    const flip = dot(n, out(f)) < 0, idx: number[] = [];
    if (flip) n = [-n[0], -n[1], -n[2]];
    n = norm(n);
    for (let i = 1; i < P.length - 1; i++) if (flip) idx.push(i + 1, i, 0); else idx.push(i, i + 1, 0);
    this.m.raw(P, P.map(() => n), pts.map(([s, h]) => [s, h] as Vec2), idx); return this;
  }
  /** Vertical strip in plan between two (s, d) points, UVs running along it in metres. */
  strip(f: HeroFrame, a: Vec2, b: Vec2, h0: number, h1: number, u0 = 0) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return this.uvq([this.p(f, a[0], h0, a[1]), this.p(f, b[0], h0, b[1]), this.p(f, b[0], h1, b[1]), this.p(f, a[0], h1, a[1])], [[u0, 0], [u0 + l, 0], [u0 + l, 1], [u0, 1]]);
  }
  /** Square bar between two world points. */
  bar(a: Vec3, b: Vec3, w: number, sides = 4) {
    const t = norm(sub(b, a)); let u = cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]); u = norm(u); const v = cross(u, t), r = w / 2;
    const o: Vec3[] = Array.from({ length: sides }, (_, i) => { const an = ((i + 0.5) / sides) * Math.PI * 2, k = sides === 4 ? r * 1.41 : r * 1.2; return add(add([0, 0, 0], u, Math.cos(an) * k), v, Math.sin(an) * k); });
    for (let i = 0; i < sides; i++) { const p = o[i], q = o[(i + 1) % sides]; this.face([add(a, p), add(a, q), add(b, q), add(b, p)], add(p, q)); }
    return this;
  }
  /** Vertical prism over a plan given in (s, d) of a frame. */
  plan(f: HeroFrame, pts: Vec2[], h0: number, h1: number, o: { top?: boolean; bottom?: boolean; skip?: number } = {}) {
    let cx = 0, cd = 0; for (const [s, d] of pts) { cx += s / pts.length; cd += d / pts.length; }
    pts.forEach((a, i) => {
      if (i === o.skip) return;
      const b = pts[(i + 1) % pts.length], ms = (a[0] + b[0]) / 2 - cx, md = (a[1] + b[1]) / 2 - cd;
      this.face([this.p(f, a[0], h0, a[1]), this.p(f, b[0], h0, b[1]), this.p(f, b[0], h1, b[1]), this.p(f, a[0], h1, a[1])], [f.t[0] * ms + f.n[0] * md, 0, f.t[1] * ms + f.n[1] * md]);
    });
    if (o.top) this.face(pts.map(([s, d]) => this.p(f, s, h1, d)), [0, 1, 0]);
    if (o.bottom) this.face(pts.map(([s, d]) => this.p(f, s, h0, d)), [0, -1, 0]);
    return this;
  }
  /** Skin between two rings of equal length, facing away from each ring's centre. */
  loft(a: Vec3[], b: Vec3[]) {
    const c = (r: Vec3[]) => r.reduce<Vec3>((s, p) => add(s, p, 1 / r.length), [0, 0, 0]);
    const mid = add(add([0, 0, 0], c(a), 0.5), c(b), 0.5);
    for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; this.face([a[i], a[j], b[j], b[i]], sub(add(add([0, 0, 0], a[i], 0.5), b[j], 0.5), mid)); }
    return this;
  }
}

export const L0 = LOCAL;

// ---------- hexagons ----------
/** One cell of an interlocking honeycomb. `T` runs as `hex` does; `par` is the parity of its stack. */
export interface Comb { i: number; row: number; par: number; s: number; h: number; T: Vec2[] }
export interface CombGrid { cells: (h0: number, h1: number) => Comb[]; b: number }
/**
 * Interlocking honeycomb from `s0` to `s1` whose cells stretch along the face. `flat` is the length of a cell's flat
 * edge at `s`; `c` is the run of each diagonal and `b` half a cell's height. Stack `phase` is centred at `base`.
 */
export function comb(s0: number, s1: number, base: number, b: number, c: number, flat: (s: number) => number, phase = 0): CombGrid {
  // X[j] is the left end of the flat edge of stack j
  const X: number[] = [s0];
  while (X[X.length - 1] < s1) { const x = X[X.length - 1]; X.push(x + flat(x) + c); }
  return {
    b,
    cells(h0, h1) {
      const out: Comb[] = [];
      for (let i = 0; i < X.length - 2; i++) {
        const par = (i + phase) & 1, l = X[i], r = X[i + 1] - c;
        for (let row = Math.floor((h0 - base) / b) - 1; base + row * b - b < h1; row++) {
          const h = base + row * b;
          if ((row & 1) !== par || h + b <= h0) continue;
          out.push({ i, row, par, s: (l + r) / 2, h, T: [[l, h - b], [r, h - b], [r + c, h], [r, h + b], [l, h + b], [l - c, h]] });
        }
      }
      return out;
    },
  };
}
/** Elongated hexagon centred at (s, h): half width a, half height b, point depth c. */
export const hex = (s: number, h: number, a: number, b: number, c: number): Vec2[] => [[s - a + c, h - b], [s + a - c, h - b], [s + a, h], [s + a - c, h + b], [s - a + c, h + b], [s - a, h]];
export function clipRect(p: Vec2[], s0: number, h0: number, s1: number, h1: number): Vec2[] {
  let q = clipRing(p, s0, 0, 1, 0); if (q.length) q = clipRing(q, s1, 0, -1, 0); if (q.length) q = clipRing(q, 0, h0, 0, 1); if (q.length) q = clipRing(q, 0, h1, 0, -1);
  return q.length >= 3 ? q : [];
}
export function clipSeg(a: Vec2, b: Vec2, s0: number, h0: number, s1: number, h1: number): [Vec2, Vec2] | null {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - s0], [dx, s1 - a[0]], [-dy, a[1] - h0], [dy, h1 - a[1]]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return null; continue; }
    const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
  }
  return t1 - t0 < 0.02 ? null : [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}
export const area2 = (p: Vec2[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

/** Outline of a facade top with rounded corners, from bottom-left over to bottom-right. */
export function arch(s0: number, s1: number, h0: number, top: number, r0: number, r1: number, seg = 6): Vec2[] {
  const p: Vec2[] = [[s0, h0]];
  if (r0 > 0) for (let i = 0; i <= seg; i++) { const a = Math.PI - (i / seg) * Math.PI / 2; p.push([s0 + r0 + Math.cos(a) * r0, top - r0 + Math.sin(a) * r0]); } else p.push([s0, top]);
  if (r1 > 0) for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 - (i / seg) * Math.PI / 2; p.push([s1 - r1 + Math.cos(a) * r1, top - r1 + Math.sin(a) * r1]); } else p.push([s1, top]);
  p.push([s1, h0]); return p;
}

/** Outline of a facade top sloping from `t0` on the left to `t1` on the right, with rounded corners. */
export function slope(s0: number, s1: number, h0: number, t0: number, t1: number, r0: number, r1: number, seg = 6): Vec2[] {
  const T = (s: number) => lerp(t0, t1, (s - s0) / (s1 - s0)), p: Vec2[] = [[s0, h0]];
  if (r0 > 0) for (let i = 0; i <= seg; i++) { const a = Math.PI - (i / seg) * Math.PI / 2, s = s0 + r0 + Math.cos(a) * r0; p.push([s, T(s) - r0 + Math.sin(a) * r0]); } else p.push([s0, t0]);
  if (r1 > 0) for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 - (i / seg) * Math.PI / 2, s = s1 - r1 + Math.cos(a) * r1; p.push([s, T(s) - r1 + Math.sin(a) * r1]); } else p.push([s1, t1]);
  p.push([s1, h0]); return p;
}
/** Rounded rectangle in plan. */
export function pill(x0: number, y0: number, x1: number, y1: number, r: number, seg = 4): Vec2[] {
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2); const p: Vec2[] = [];
  [[x1 - r, y1 - r], [x0 + r, y1 - r], [x0 + r, y0 + r], [x1 - r, y0 + r]].forEach(([cx, cy], c) => { for (let i = 0; i <= seg; i++) { const a = ((c + i / seg) * Math.PI) / 2; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } });
  return p;
}

// ---------- planting ----------
const LEAF: HeroSurface[] = ['#4f6440', '#5a6e46', '#43573a'].map((tint) => ({ mat: 'foliage', tint: tint as Hex, ao: 2.0, scale: 0.5, rough: 0.7 }));
function clump(q: K, c: Vec3, r: number, n: number, size: number, g: Rng, flat = 0.8) {
  for (let k = 0; k < 3; k++) {
    const pos: Vec3[] = [], nr: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i < n / 3; i++) {
      const d = norm([g.range(-1, 1), g.range(-0.6, 1), g.range(-1, 1)]), e = r * (0.5 + 0.5 * g.next());
      const p: Vec3 = [c[0] + d[0] * e, c[1] + d[1] * e * flat, c[2] + d[2] * e];
      const ax = norm(add(d, [g.range(-0.7, 0.7), g.range(-0.6, 0.3), g.range(-0.7, 0.7)])), sd = norm(cross(ax, [g.range(-0.4, 0.4), 1, g.range(-0.4, 0.4)]));
      const L = size * g.range(0.7, 1.3), mid = add(p, ax, L * 0.45), nn = norm(add(d, [0, 0.6, 0]));
      const i0 = pos.length; pos.push(p, add(mid, sd, L * 0.28), add(p, ax, L), add(mid, sd, -L * 0.28));
      for (let j = 0; j < 4; j++) { nr.push(nn); uv.push([p[0] + j * 0.1, p[1] + (j % 2) * 0.1]); }
      idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3, i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
    }
    q.use(LEAF[k]).m.raw(pos, nr, uv, idx);
  }
}
function blob(q: K, c: Vec3, r: number, ry: number, g: Rng, seg = 6) {
  const pos: Vec3[] = [[c[0], c[1] + ry, c[2]]], nr: Vec3[] = [[0, 1, 0]], uv: Vec2[] = [[0, 0]], idx: number[] = [];
  for (const [j, el] of [[0, 0.5], [1, -0.35]]) for (let i = 0; i < seg; i++) {
    const a = ((i + j * 0.5) / seg) * Math.PI * 2, k = g.range(0.75, 1.15), d: Vec3 = [Math.cos(a) * Math.cos(el), Math.sin(el), -Math.sin(a) * Math.cos(el)];
    pos.push([c[0] + d[0] * r * k, c[1] + d[1] * ry * k, c[2] + d[2] * r * k]); nr.push(d); uv.push([i * r, j * r]);
  }
  pos.push([c[0], c[1] - ry * 0.8, c[2]]); nr.push([0, -1, 0]); uv.push([0, r * 2]);
  for (let i = 0; i < seg; i++) { const a = 1 + i, b = 1 + (i + 1) % seg; idx.push(0, a, b, a, a + seg, b, b, a + seg, b + seg, a + seg, pos.length - 1, b + seg); }
  q.m.raw(pos, nr, uv, idx);
}
export const turned = (p: Vec2, a: number): HeroFrame => ({ o: p, t: [Math.cos(a), Math.sin(a)], n: [-Math.sin(a), Math.cos(a)], len: 1 });

export function shrub(k: K, p: Vec2, h: number, r: number, indoor = false) {
  const g = rng(Math.round(p[0] * 7 + p[1] * 13 + h));
  if (k.lod === 2) return;
  if (k.lod === 1) { blob(k.use(LEAF[0]), [p[0], k.g + h + r * 0.4, p[1]], r, r * 0.7, g, 5); return; }
  const v = g.int(0, 2);
  const mod = k.mod('shrub' + v, (q) => { const s = rng('shrub' + v); blob(q.use(LEAF[2]), [0, 0.4, 0], 0.6, 0.42, s, 5); clump(q, [0, 0.45, 0], 0.9, 18, 0.52, s, 0.7); });
  k.place(mod, turned(p, g.range(0, 6.28)), 0, h, 0, { scale: [r, r * g.range(0.8, 1.15), r], surf: indoor ? { indoor: 1 } : undefined });
}
/** `fine` gives the open, finely leaved crown used at street level. */
export function tree(k: K, p: Vec2, h: number, H: number, fine = false) {
  const g = rng(Math.round(p[0] * 11 - p[1] * 5 + h));
  if (k.lod === 2) return;
  if (k.lod === 1) { k.use(M.bark).cyl(p, 0.03 * H, h, h + H * 0.6, 4, 0.02 * H, false); blob(k.use(LEAF[1]), [p[0], k.g + h + H * 0.7, p[1]], H * 0.27, H * 0.27, g, 6); return; }
  const v = g.int(0, 2), key = (fine ? 'ftree' : 'tree') + v;
  const mod = k.mod(key, (q) => {
    const s = rng(key), nb = fine ? 10 : 6;
    q.use(M.bark).cyl([0, 0], 0.11, 0, 2.8, 7, 0.06, false);
    for (let i = 0; i < nb; i++) {
      const top = i === nb - 1, t = i / nb, a = i * 2.4 + s.range(0, 0.5), r = top ? 0 : s.range(0.7, 1.1) * (1 - t * 0.4);
      const e: Vec3 = [Math.cos(a) * r, top ? 4.3 : 2.7 + t * 1.5 + s.range(-0.2, 0.2), Math.sin(a) * r];
      if (!top) q.use(M.bark).bar([0, 1.9 + t * 0.8, 0], e, 0.05, 3);
      if (fine) { blob(q.use(LEAF[2]), e, 0.36, 0.3, s, 5); clump(q, e, 0.75, 90, 0.24, s, 0.8); }
      else { blob(q.use(LEAF[2]), e, 0.55, 0.48, s, 5); clump(q, e, 0.9, 15, 0.6, s, 0.9); }
    }
  });
  const sc = H / 5; k.place(mod, turned(p, g.range(0, 6.28)), 0, h, 0, { scale: [sc, sc, sc] });
}
