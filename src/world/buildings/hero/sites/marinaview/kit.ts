// Plan frame, palette and small modelling helpers for the Marina View tower.
import { Rng, orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { SIDES, at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

/** Plan origin at the tower's west corner. `u` runs south-east along Union Street, `v` north-east toward Asia Square. */
const O: Vec2 = [-391.4, 720.5];
const A = Math.atan2(757.8 - 720.5, -332.6 + 391.4);
const U: Vec2 = [Math.cos(A), Math.sin(A)], V: Vec2 = [U[1], -U[0]];
export const plan = (u: number, v: number): Vec2 => [O[0] + U[0] * u + V[0] * v, O[1] + U[1] * u + V[1] * v];
export const ring = (pts: Vec2[]): Vec2[] => orient(pts.map(([u, v]) => plan(u, v)));
export const rectRing = (u0: number, v0: number, u1: number, v1: number) => ring([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);

// Heights above ground, measured against the 237 m crown of V on Shenton in October 2026 photographs.
export const PODIUM = 25;
export const HOTEL_F = 4.0, HOTEL_N = 9;
export const L15 = PODIUM + HOTEL_F * HOTEL_N; // 61
export const L16 = L15 + 8.5;
export const F = 3.6;
export const L34 = L16 + 18 * F; // 134.3
export const L35 = L34 + 7.5;
export const lvl = (n: number) => (n <= 34 ? L16 + (n - 16) * F : L35 + (n - 35) * F);

export const C = {
  conc: '#cfc8b6', slab: '#d2cdc0', raw: '#b4b0a6', rawDark: '#8a8882', void: '#77756f',
  glass: '#9aa3a0', hotel: '#7c8486', rail: '#b9b8a8', net: '#6f9678', net2: '#7aa080', net3: '#648c72',
  screen: '#d2c8a8', screen2: '#c4ba9c', red: '#a8564a', jib: '#e0e2e0', orange: '#d09a4a', rust: '#a06048',
} as Record<string, Hex>;

/** Night light on the site: a faint spill from the surrounding city, and floodlights on the working floors. */
const AMB = 0.04, AMBC: Hex = '#e8e2d8', WORKC: Hex = '#ffead2';
const amb = (k = 1): Partial<HeroSurface> => ({ glow: AMB * k, glowColor: AMBC });
export const flood = (s: HeroSurface, glow: number, glowColor: Hex = WORKC): HeroSurface => ({ ...s, glow, glowColor });

const conc = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'concrete', tint, wear: 0.2, detail: 0.5, scale: 1.5, ao: 1.25, ...amb(), ...o });
const net = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'fabric', tint, wear: 0.2, scale: 3, rough: 0.9, ao: 1.25, ...amb(1.6), ...o });
const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, detail: 0.3, wear: 0.15, ao: 1.25, ...amb(), ...o });
const panel = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => paint(tint, { mat: 'panel', metal: 0.05, ...o });

export const M = {
  pier: conc(C.conc),
  pier2: conc('#c2bbaa', { wear: 0.25 }),
  slab: conc(C.slab, { wear: 0.15, ...amb(1.3) }),
  raw: conc(C.raw, { wear: 0.3, detail: 0.7 }),
  rawDark: conc(C.rawDark, { wear: 0.3 }),
  core: conc('#b8b4aa', { wear: 0.3, detail: 0.7 }),
  soffit: conc('#b8b4aa', { ao: 1.5, ...amb(2) }),
  void: conc(C.void, { ao: 1.3, detail: 0.3, ...amb(0.8) }),
  void2: conc('#8c8a83', { ao: 1.3, detail: 0.4 }),
  deck: conc('#9c998f', { wear: 0.4 }),
  form: { mat: 'timber', tint: '#9a7a58', wear: 0.4, ...amb() } as HeroSurface,
  rail: panel(C.rail, { rough: 0.5, metal: 0.1 }),
  railDark: panel('#a3a698', { rough: 0.5, metal: 0.1 }),
  railWarm: panel('#b8a898', { rough: 0.5, metal: 0.1 }),
  louvre: { mat: 'louvre', tint: '#a4a6a2', metal: 0.1, ...amb() } as HeroSurface,
  slot: panel('#d8d8d2', { detail: 0.2 }),
  nets: [net(C.net), net(C.net2), net(C.net3), net('#84a68a')],
  netDark: net('#5c8268'),
  netPale: net('#a4b09a'),
  screens: [panel(C.screen), panel(C.screen2), panel('#dad1b4')],
  screenIn: paint('#a39c88'),
  formBox: paint('#d4d5d2', { mat: 'corrugated', metal: 0.1 }),
  formBlue: panel('#6d8194'),
  red: paint(C.red, amb(1.6)),
  redDark: paint('#8e443a', amb(2.5)),
  jib: paint(C.jib, amb(0.7)),
  jibDark: paint('#a0a4a4', amb(1)),
  green: paint('#6f9a80', amb(1)),
  orange: paint(C.orange, amb(1.5)),
  rust: paint(C.rust, { rough: 0.8 }),
  steel: { mat: 'steel-dark', tint: '#5a5c5e', metal: 0.3 } as HeroSurface,
  hoard: panel('#262c3c', { wear: 0.2 }),
  hoard2: paint('#b4b4aa', { mat: 'corrugated', metal: 0.1, wear: 0.3 }),
  cabin: paint('#dcdad2'),
  blue: paint('#4a78a4'),
  beacon: { mat: 'emissive', tint: '#a83a2a', glow: 1.3, glowColor: '#ff3020' } as HeroSurface,
  lamp: { mat: 'emissive', tint: '#e8e6dc', glow: 1.3, glowColor: '#fff0d8' } as HeroSurface,
  band: panel('#a8a8a2'),
  fin: panel('#d8d6ce', amb(1.3)),
  work: { mat: 'concrete', tint: '#8a877f', glow: 0.7, glowColor: WORKC, ao: 1.2 } as HeroSurface,
  work2: { mat: 'concrete', tint: '#807e78', glow: 0.35, glowColor: '#f4f0e8', ao: 1.2 } as HeroSurface,
};

export interface Kit { m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng }
export const kit = (c: HeroCtx): Kit => ({ m: c.m, lod: c.lod, g: c.b[0]?.groundY ?? 4, rng: new Rng(1431) });

export const frames = (r: Vec2[]): HeroFrame[] => r.map((p, i) => frameOn(p, r[(i + 1) % r.length]));
/** Facade frame from plan point a to b; the outside lies to the right of travel in plan (u, v) when travelling counter-clockwise. */
export const face = (a: Vec2, b: Vec2): HeroFrame => frameOn(plan(...a), plan(...b));

/** Axis-aligned block in plan coordinates. */
export function block(k: Kit, u0: number, v0: number, u1: number, v1: number, h0: number, h1: number, top = true, bottom = false) {
  k.m.prism(rectRing(u0, v0, u1, v1), k.g + h0, k.g + h1, top, bottom);
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Square-section beam between two world points, tapering from w0 to w1. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w0: number, w1 = w0, sides = 4) {
  const d = unit(sub(b, a));
  const s = unit(cross(d, Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), t = cross(s, d);
  const P = (p: Vec3, w: number, i: number): Vec3 => {
    const ang = ((i + 0.5) / sides) * Math.PI * 2, c = Math.cos(ang) * w * 0.7, e = Math.sin(ang) * w * 0.7;
    return [p[0] + s[0] * c + t[0] * e, p[1] + s[1] * c + t[1] * e, p[2] + s[2] * c + t[2] * e];
  };
  for (let i = 0; i < sides; i++) m.quad(P(a, w0, i + 1), P(a, w0, i), P(b, w1, i), P(b, w1, i + 1));
}

/** Box in a facade frame with heights above ground. */
export function bx(k: Kit, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
  k.m.box(f, s0, k.g + h0, d0, s1, k.g + h1, d1, sides);
}
export const rc = (k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) => k.m.rect(f, s0, k.g + h0, s1, k.g + h1, d);
export const pn = (k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) => k.m.pane(f, s0, k.g + h0, s1, k.g + h1, d, w);
export const pt = (k: Kit, f: HeroFrame, s: number, h: number, d = 0) => at(f, s, k.g + h, d);
export const w3 = (k: Kit, u: number, h: number, v: number): Vec3 => { const p = plan(u, v); return [p[0], k.g + h, p[1]]; };

export const hash = (a: number, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

/** A strip of a facade frame that leans out by `lean` metres at its top, for catch fans. */
export function fan(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, rise: number, lean: number, d = 0) {
  const a = pt(k, f, s0, h, d), b = pt(k, f, s1, h, d), c = pt(k, f, s1, h + rise, d + lean), e = pt(k, f, s0, h + rise, d + lean);
  k.m.quad(a, b, c, e); k.m.quad(b, a, e, c);
}

export const F3 = SIDES.front | SIDES.left | SIDES.right;
export const FB = SIDES.front | SIDES.bottom;
export const FBT = SIDES.front | SIDES.bottom | SIDES.top;
export const FALL = SIDES.outer | SIDES.bottom;
