// Frame, surfaces and modelling helpers for 112 Robinson Road.
// s runs north-east along Robinson Road from the south corner, d points out to the street, heights are above ground.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMat, HeroMesh, HeroSurface, HeroWindow } from '../../api';

const A: Vec2 = [-465.5, 425], B: Vec2 = [-450.2, 400.5];
/** The mapped street edge. */
export const EDGE = frameOn(A, B);
export const LEN = EDGE.len;
/** The face of the podium stands a little proud of the mapped edge. */
export const PROUD = 0.45;
export const F: HeroFrame = { ...EDGE, o: [A[0] + EDGE.n[0] * PROUD, A[1] + EDGE.n[1] * PROUD] };

export const plan = (s: number, d: number): Vec2 => [F.o[0] + F.t[0] * s + F.n[0] * d, F.o[1] + F.t[1] * s + F.n[1] * d];
export const frame = (s0: number, d0: number, s1: number, d1: number) => frameOn(plan(s0, d0), plan(s1, d1));

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const STONE: Hex = '#d4d3cf', LED: Hex = '#8cbcff', WARM: Hex = '#ffcf9c';
/** Overall night levels. */
export const N = { led: 1.3, wash: 0.45, sign: 1.2, light: 1, lit: 1 };

const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.12, rough: 0.6, detail: 0.2, bounce: 0.35, ...o });
export const lamp = (glowColor: Hex, glow = 1.4, tint: Hex = '#dfe2e6'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
const stone = (sculpt: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'marble', tint: STONE, sculpt, rough: 0.45, wear: 0.08, weather: 0.2, age: 0.05, bounce: 0.4, ...o });
export const inner = (mat: HeroMat, tint: Hex, glow = 0.12, glowColor: Hex = WARM): HeroSurface => ({ mat, tint, indoor: 0.3, glow, glowColor, wear: 0, rough: 0.6 });

export const M = {
  stone: stone('stone'),
  band: stone('band'),
  pier: stone('pier', { glow: N.wash, glowColor: LED }),
  wall: stone('wall', { glow: 0.25, glowColor: WARM }),  cheek: stone('cheek', { tint: '#b4b4b2', glow: N.wash, glowColor: LED }),
  fin: stone('fin', { glow: N.wash * 0.6, glowColor: LED }),
  trim: paint(STONE, { rough: 0.5 }),
  led: lamp(LED, N.led, '#c9ccd0'),
  warmLed: lamp(WARM, 1.3),
  soffit: S('panel', '#5a5856', { sculpt: 'soff', rough: 0.3, bounce: 0.4 }),
  pave: S('granite', '#8a8884', { sculpt: 'pave', rough: 0.5, bounce: 0.4, wear: 0.25 }),
  tread: S('granite', '#b9b6b0', { rough: 0.6, bounce: 0.4, wear: 0.2 }),
  riser: S('granite', '#6e6e70', { rough: 0.6, bounce: 0.35, wear: 0.2 }),
  water: paint('#10161a', { detail: 0, rough: 0.08, metal: 0.3, bounce: 0.2 }),
  flute: S('marble', '#d0ccc8', { sculpt: 'flute', glow: 0.75, glowColor: '#ffdcb4', bounce: 0.4, wear: 0 }),
  moss: S('foliage', '#4a5a2a', { sculpt: 'moss', glow: 0.4, glowColor: '#ffe8c0', indoor: 0.3, wear: 0 }),
  glass: { mat: 'glass-clear', tint: '#a8b0b2', rough: 0.06 } as HeroSurface,
  mull: paint('#2c3036', { rough: 0.45, metal: 0.3, detail: 0, bounce: 0.2 }),
  cap: S('aluminium', '#b4bac0', { rough: 0.4, metal: 0.5, bounce: 0.4 }),
  edge: S('panel', '#a9adb0', { rough: 0.45, bounce: 0.35, wear: 0.25 }),
  spandrel: paint('#2a3544', { detail: 0, rough: 0.25, metal: 0.2, bounce: 0.25 }),
  facet: paint('#6a7c92', { detail: 0, rough: 0.22, metal: 0.5, bounce: 0.4, wear: 0.05, glow: 0.05, glowColor: '#c8d8ff' }),
  facet2: paint('#4a5a70', { detail: 0, rough: 0.22, metal: 0.5, bounce: 0.35, wear: 0.05, glow: 0.035, glowColor: '#c8d8ff' }),
  side: S('concrete', '#8a8a88', { wear: 0.4, age: 0.4, bounce: 0.3 }),
  roof: S('roof', '#85837e', { wear: 0.5, age: 0.5 }),
  plant: S('louvre', '#8c8e90', { bounce: 0.3 }),
};

/** Dark glazing behind the podium fins. */
export const slot = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office', tint: '#2a3038', lit: lit * N.lit, kelvin: 4800, depth: 8, seed, reflect: 0.6, grade: { gain: 0.7, chroma: 0.15, steady: 0.8, bar: 0.06 }, ...o });
/** Blue-grey coated curtain wall of the tower. */
export const curtain = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint: '#4a6280', lit: lit * N.lit, kelvin: 5200, depth: 8, seed, reflect: 0.9, grade: { gain: 1.05, chroma: 0.3, steady: 0.9, bar: 0.07 }, ...o });

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  constructor(c: HeroCtx) { this.m = c.m; this.lod = c.lod; this.g = c.b[0]?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) { this.m.use(s); return this; }
  p(s: number, h: number, d = 0, f = F): Vec3 { return at(f, s, this.g + h, d); }
  rect(s0: number, h0: number, s1: number, h1: number, d = 0, f = F) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  /** Rect whose texture starts at height `base`. */
  rectB(s0: number, h0: number, s1: number, h1: number, base: number, d = 0) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.quad(this.p(s0, h0, d), this.p(s1, h0, d), this.p(s1, h1, d), this.p(s0, h1, d), [s0, h0 - base]);
  }
  box(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29, f = F) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  pane(s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow, f = F) { this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  floor(s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    if (down) this.m.quad(this.p(s0, h, d0), this.p(s1, h, d0), this.p(s1, h, d1), this.p(s0, h, d1));
    else this.m.quad(this.p(s0, h, d1), this.p(s1, h, d1), this.p(s1, h, d0), this.p(s0, h, d0));
  }
  /** Upright panel across the front at s, facing along the street (sg 1) or back toward the approach (sg -1). */
  side(s: number, d0: number, d1: number, h0: number, h1: number, sg: number) {
    const [a, b] = sg < 0 ? [d0, d1] : [d1, d0];
    this.m.quad(this.p(s, h0, a), this.p(s, h0, b), this.p(s, h1, b), this.p(s, h1, a), [0, h0]);
  }
  back(s0: number, h0: number, s1: number, h1: number, d: number) { this.m.quad(this.p(s1, h0, d), this.p(s0, h0, d), this.p(s0, h1, d), this.p(s1, h1, d)); }
  light(s: number, h: number, d: number, color: Hex, intensity: number, range: number, o: { dir?: Vec3; cone?: number; live?: boolean } = {}) {
    if (!this.near) return;
    this.m.light({ pos: this.p(s, h, d), color, intensity: intensity * N.light, range, ...(o.live ? {} : { spill: false }), ...o });
  }
}
