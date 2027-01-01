// Plan, palette and modelling helpers for Capital Tower.
// Local frame: +x toward Robinson Road (SE), -x toward Cecil Street (NW), +z toward the plaza (SW). Heights are above ground.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { MOD, NIGHT, floorAt, kelvinAt, moduleAt, sideOf, spanAt } from './lights';
import { GAIN, REGIONS, SIZES } from './regions';

const O: Vec2 = [-600.3, 596.7], R = -0.555, C = Math.cos(R), S = Math.sin(R);
export const W = (x: number, z: number): Vec2 => [O[0] + x * C + z * S, O[1] - x * S + z * C];
export const dirW = (x: number, y: number, z: number): Vec3 => [x * C + z * S, y, -x * S + z * C];
export const ringOf = (p: Vec2[]): Vec2[] => orient(p.map(([x, z]) => W(x, z)));
export const rectRing = (x0: number, z0: number, x1: number, z1: number) => ringOf([[x0, z0], [x0, z1], [x1, z1], [x1, z0]]);

// ---------- plan ----------
export const F = 4.25, TOP = 255.4;
export const NLOW = 12, NMID = 14, NHIGH = 13;
const low0 = 9 * F, low1 = low0 + NLOW * F, mid0 = low1 + 2 * F, mid1 = mid0 + NMID * F, high0 = mid1 + 2 * F;
export const Y = { low0, box0: low0 + 9 * F, low1, mid0, mid1, high0, hbox1: high0 + 5 * F, high1: high0 + NHIGH * F, sign0: 222.2, sign1: 227.5, pent1: 232.5, roof: 243 };
export const P = { hx: 29.6, hz: 19.5, bx: 23.6, bz: 24.5, inner: 11.2, edge: 18.0, back: 1.3, slot: 2.8, slotD: 2, notch: 3, notchD: 2.6 };
export const POD = { x: 30, cx: 31.0, z0: -36, z1: 23.6, zu: 21.6, ux: 29.3, n: 9, bay: 59.6 / 9, walk: 4.3, g0: 6.2, g1: 10.8, r0: 12.6, rh: 2.9, rows: 4, c0: 28.7, top: 30.6, set: 2.0, low: 17, lx: 24.4 };
export function taper(y: number) {
  const t = Math.min(1, Math.max(0, (y - Y.high0) / (Y.high1 - Y.high0))), k = 0.25 * t + 0.75 * t * t;
  return { x: 29.6 - 6.4 * k, z: 22.6 - 7.4 * k };
}

/** Look settings that variants tune. */
export const LOOK = {
  /** share of office runs lit and their level */
  lit: 0.3, level: 0.6,
  shop: 2.0, lobby: 2.0, gym: 0.5, drum: 0.6, base: 0.5,
  /** soft fill that keeps the podium cladding readable */
  fill: 1.5,
  /** decks of the car park drum; fewer than four leaves inset rows above it */
  decks: 3,
  /** baked accent light on the cladding */
  wash: 1.5,
  /** show shops as shader rooms instead of recessed backdrops */
  mapped: false,
};

// ---------- surfaces ----------
export type Mat = HeroSurface | string;
export const S_ = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
const cache = new Map<string, HeroSurface>();
const memo = (k: string, f: () => HeroSurface) => { let s = cache.get(k); if (!s) cache.set(k, (s = f())); return s; };
/** Repeating tile with raw atlas UVs. */
export const tiled = (tint?: Hex, ao = 1): HeroSurface => memo(`t${tint}${ao}`, () => ({ mat: 'paint', atlas: true, wear: 0, ...(tint ? { tint } : {}), ...(ao !== 1 ? { ao } : {}) }));
/** One tile stretched over a quad. */
export const art = (tile: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: tile, wear: 0, ...o });
/** Light tile glowing in its own colours. */
export const lit = (tile: string, g: number, c: Hex = '#fff0dc', o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: tile, wear: 0, glow: +(g * GAIN).toFixed(2), glowColor: c, ...o });
export const glow = (tint: Hex, g: number, c: Hex = tint): HeroSurface => ({ mat: 'emissive', tint, glow: g, glowColor: c });

export const M = {
  roof: S_('roof', '#6e6f70'),
  white: S_('granite', '#c4c1bb', { rough: 0.5, detail: 0.5 }),
  pink: S_('granite', '#c0998d', { rough: 0.45, detail: 0.5 }),
  grey: S_('granite', '#b2aea8', { rough: 0.55, detail: 0.6 }),
  greyD: S_('granite', '#88857f', { rough: 0.6, detail: 0.6 }),
  dark: S_('granite', '#686b71', { rough: 0.4, detail: 0.5 }),
  gap: S_('granite', '#66686d', { rough: 0.5, detail: 0.4 }),
  sill: S_('granite-polished', '#44484e', { rough: 0.35 }),
  red: S_('granite', '#94625a', { rough: 0.5 }),
  mull: S_('aluminium', '#6f7880', { rough: 0.45, metal: 0.4 }),
  mullD: S_('steel-dark', '#2e3236', { rough: 0.45, metal: 0.4 }),
  fin: S_('aluminium', '#b4b8bc', { rough: 0.42, metal: 0.35 }),
  ledge: S_('aluminium', '#b0b1ae', { rough: 0.5, metal: 0.2 }),
  dome: S_('steel-brushed', '#c4c7ca', { rough: 0.35, metal: 0.7 }),
  steel: S_('steel-brushed', '#a8acb0', { rough: 0.35, metal: 0.7 }),
  canopy: S_('paint', '#c0c4c4', { rough: 0.45, metal: 0.3 }),
  stay: S_('paint', '#d0d2d2', { rough: 0.4, metal: 0.2, glow: 0.1, glowColor: '#fff0e0' }),
  slat: S_('aluminium', '#8a8c90', { rough: 0.55, metal: 0.25 }),
  slatD: S_('aluminium', '#6a6c70', { rough: 0.5, metal: 0.3 }),
  spandrel: S_('spandrel', '#2a3c52', { rough: 0.25 }),
  soffit: S_('plaster', '#8a8886', { rough: 0.8 }),
  fascia: S_('paint', '#2a2c30', { rough: 0.5 }),
  void: S_('concrete', '#26272a', { rough: 0.9 }),
  concrete: S_('concrete', '#8a8884', { wear: 0.4 }),
  asphalt: S_('concrete', '#4a4a4c', { rough: 0.9 }),
  lamp: glow('#d8d2c8', 0.8, '#ffe2c0'),
  tube: glow('#d8dcdc', 0.7, '#eef2f4'),
  clear: S_('glass-clear', '#c8d4d8', { rough: 0.06, photo: 'clear' }),
  canopyG: S_('glass-clear', '#c4d4d0', { rough: 0.1, photo: 'canopy' }),
  fine: S_('aluminium', '#7c848c', { rough: 0.45, metal: 0.4, photo: 'fine' }),
  paint: S_('paint', '#c8c8c4', { rough: 0.7 }),
  orange: S_('paint', '#c8702c', { rough: 0.5 }),
  barrier: S_('paint', '#b04038', { rough: 0.5 }),
  timber: S_('timber', '#6a5040', { rough: 0.6 }),
  beacon: glow('#c85040', 1.0, '#ff4030'),
  crown: S_('aluminium', '#9a9ea4', { rough: 0.5, metal: 0.3 }),
  reveal: S_('granite', '#8c8c8c', { rough: 0.6, detail: 0.3, ao: 0.5 }),
};

export const hash = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
export const mir = (s: number, a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
/** Seeds that pick the two open-plan interiors without red service pipes, mirroring the baker's hash. */
const SEEDS: number[] = [];
for (let s = 1; SEEDS.length < 64; s++) {
  const sd = Math.abs(Math.floor(s * 7919) % 9973) + 1, v = Math.sin(sd * 127.1 + 311.7) * 43758.5453, r = (v - Math.floor(v)) * 4;
  if ((r < 0.9 || r > 3.1)) SEEDS.push(s);
}
export const seedOf = (i: number) => SEEDS[Math.abs(Math.floor(i)) % SEEDS.length];
const q2 = (v: number) => Math.round(v * 20) / 20;

/** Night level of one run of offices on a floor: tenants take whole floors, with gaps. */
export function officeLit(floor: number, run: number, side = 0) {
  const fl = Math.floor(floor / F + 0.01), t = hash(Math.floor(fl / 2), 7), f = hash(fl, side, 3);
  // runs of neighbouring rooms share a tenant
  const grp = Math.floor((run + Math.floor(hash(fl, 11) * 4)) / 3), r = hash(fl, grp, side + 1) * 0.8 + hash(fl, run, side + 5) * 0.2;
  const p = LOOK.lit * (0.35 + 1.3 * (t * 0.4 + f * 0.6));
  if (r > p) return hash(fl, run, side + 31) < 0.3 ? 0.1 : 0;
  return q2(LOOK.level * (0.55 + 0.6 * hash(fl, grp, side + 9)) * (0.85 + 0.3 * hash(fl, run, 13)));
}
export const kelvinOf = (floor: number) => [4000, 4500, 5000, 4500, 5600][Math.floor(hash(Math.floor(floor / F / 2 + 0.01), 5) * 5)];

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }
export const kit = (c: HeroCtx): K => ({ m: c.m, lod: c.lod, g: c.b[0].groundY });
export const P3 = (k: K, x: number, y: number, z: number): Vec3 => { const w = W(x, z); return [w[0], k.g + y, w[1]]; };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, s = 1): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Quad with explicit UVs that keeps tessellation. */
export function uvq(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, u0: number, v0: number, u1: number, v1: number) {
  const i = m.uv.length; m.quad(a, b, c, d);
  if (m.uv.length === i) return;
  m.uv.splice(i, 8, u0, v0, u1, v0, u1, v1, u0, v1);
}

/** Metres covered by the distant tiles. */
const FAR: Record<string, [number, number]> = { farCourse: [7, 8.5] };

/**
 * Tiles a parallelogram: point(u, v) in metres over [u0,u1]x[v0,v1].
 * `fit` stretches whole tiles to the span instead of cutting them.
 */
function tileOver(m: HeroMesh, tile: string, u0: number, v0: number, u1: number, v1: number, pt: (u: number, v: number) => Vec3, lod: number, fit = 0) {
  const r = REGIONS[tile]; let [tw, th] = SIZES[tile] ?? FAR[tile];
  if (lod === 2) { if (!(tile in FAR)) { tw *= 6; th *= 6; } } else if (lod === 1 && !(tile in FAR)) { tw *= 3; th *= 3; }
  let ou = 0, ov = 0;
  if (fit & 1) { tw = (u1 - u0) / Math.max(1, Math.round((u1 - u0) / tw)); ou = u0; }
  if (fit & 2) { th = (v1 - v0) / Math.max(1, Math.round((v1 - v0) / th)); ov = v0; }
  const U = (t: number) => r[0] + (r[2] - r[0]) * t, V = (t: number) => r[1] + (r[3] - r[1]) * t;
  for (let j = Math.floor((v0 - ov) / th + 1e-4); ov + j * th < v1 - 1e-3; j++) {
    const b0 = ov + j * th, y0 = Math.max(v0, b0), y1 = Math.min(v1, b0 + th);
    for (let i = Math.floor((u0 - ou) / tw + 1e-4); ou + i * tw < u1 - 1e-3; i++) {
      const a0 = ou + i * tw, x0 = Math.max(u0, a0), x1 = Math.min(u1, a0 + tw);
      uvq(m, pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1), U((x0 - a0) / tw), V((y0 - b0) / th), U((x1 - a0) / tw), V((y1 - b0) / th));
    }
  }
}

export const FR = 1, BK = 2, LT = 4, RT = 8, UP = 16, DN = 32, OUT = 29, ALL = 63;
export type Dir = 's' | 'n' | 'e' | 'w';

/** A facade in the local frame. u runs left to right seen from outside, y is above ground, d points outward. */
export class Wall {
  constructor(public k: K, public f: HeroFrame, public id = 0) {}
  p(u: number, y: number, d = 0): Vec3 { return at(this.f, u, this.k.g + y, d); }
  private use(s: Mat, tone?: Hex, ao = 1) { this.k.m.use(typeof s === 'string' ? tiled(tone, ao) : s); }
  private face(s: Mat, u0: number, v0: number, u1: number, v1: number, pt: (u: number, v: number) => Vec3, fit = 0, tone?: Hex, ao = 1) {
    if (u1 - u0 < 1e-3 || v1 - v0 < 1e-3) return;
    this.use(s, tone, ao);
    if (typeof s === 'string') tileOver(this.k.m, s, u0, v0, u1, v1, pt, this.k.lod, fit);
    else this.k.m.quad(pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1), [u0, v0]);
  }
  q(s: Mat, u0: number, u1: number, y0: number, y1: number, d = 0, fit = 0, tone?: Hex, ao = 1) { this.face(s, u0, y0, u1, y1, (u, v) => this.p(u, v, d), fit, tone, ao); }
  /** Side face at u, facing +u (dir 1) or -u. */
  e(s: Mat, u: number, y0: number, y1: number, d0: number, d1: number, dir: number, fit = 0, tone?: Hex) {
    if (dir > 0) this.face(s, -d1, y0, -d0, y1, (a, v) => this.p(u, v, -a), fit, tone);
    else this.face(s, d0, y0, d1, y1, (a, v) => this.p(u, v, a), fit, tone);
  }
  h(s: Mat, u0: number, u1: number, y: number, d0: number, d1: number, down = false, fit = 0, tone?: Hex) {
    if (down) this.face(s, u0, d0, u1, d1, (u, v) => this.p(u, y, v), fit, tone);
    else this.face(s, u0, -d1, u1, -d0, (u, v) => this.p(u, y, -v), fit, tone);
  }
  box(s: Mat, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, sides = OUT, fit = 0, tone?: Hex) {
    if (typeof s !== 'string') { this.k.m.use(s).box(this.f, u0, this.k.g + y0, d0, u1, this.k.g + y1, d1, sides); return; }
    if (sides & FR) this.q(s, u0, u1, y0, y1, d1, fit, tone);
    if (sides & BK) this.face(s, -u1, y0, -u0, y1, (u, v) => this.p(-u, v, d0), fit, tone);
    if (sides & LT) this.e(s, u0, y0, y1, d0, d1, -1, fit, tone);
    if (sides & RT) this.e(s, u1, y0, y1, d0, d1, 1, fit, tone);
    if (sides & UP) this.h(s, u0, u1, y1, d0, d1, false, fit, tone);
    if (sides & DN) this.h(s, u0, u1, y0, d0, d1, true, fit, tone);
  }
  /** Reveals of an opening. */
  rev(s: Mat, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, sides = LT | RT | UP | DN) {
    if (sides & LT) this.e(s, u0, y0, y1, d0, d1, 1);
    if (sides & RT) this.e(s, u1, y0, y1, d0, d1, -1);
    if (sides & DN) this.h(s, u0, u1, y0, d0, d1);
    if (sides & UP) this.h(s, u0, u1, y1, d0, d1, true);
  }
  /** Wall with rectangular holes [u0, u1, y0, y1]. */
  cut(s: Mat, u0: number, u1: number, y0: number, y1: number, holes: number[][], d = 0) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]]).filter((y) => y > y0 && y < y1)])].sort((a, b) => a - b);
    for (let j = 0; j + 1 < ys.length; j++) {
      const a = ys[j], b = ys[j + 1], row = holes.filter((h) => h[2] <= a + 1e-6 && h[3] >= b - 1e-6).sort((p, q) => p[0] - q[0]);
      let u = u0;
      for (const h of row) { this.q(s, u, h[0], a, b, d); u = h[1]; }
      this.q(s, u, u1, a, b, d);
    }
  }
  pane(u0: number, u1: number, y0: number, y1: number, d: number, w: HeroWindow) {
    if (u1 - u0 < 0.05 || y1 - y0 < 0.05) return;
    this.k.m.pane(this.f, u0, this.k.g + y0, u1, this.k.g + y1, d, w);
  }
  sidePane(u: number, y0: number, y1: number, d0: number, d1: number, dir: number, w: HeroWindow) {
    const a = dir > 0 ? d1 : d0, b = dir > 0 ? d0 : d1;
    this.k.m.window(this.p(u, y0, a), this.p(u, y0, b), this.p(u, y1, b), this.p(u, y1, a), w);
  }
  /** One office room. */
  room(u: number, floor: number, photo: string, o: Partial<HeroWindow> = {}): HeroWindow {
    const key = Math.round(u / 3), bl = hash(Math.floor(floor), key, this.id + 20);
    return { room: 'office-open', tint: '#4a6076', lit: officeLit(floor, key, this.id), kelvin: kelvinOf(floor), blind: bl < 0.16 ? q2(0.25 + bl * 2) : 0, depth: 6, reflect: 0.7, photo, seed: seedOf(hash(floor, key, this.id) * 64), ...o };
  }
  get side() { return sideOf(this.f.n[0], this.f.n[1]); }
  /** One run of tower glazing at relative level `v`. */
  desk(v: number, fl: number, photo: string, o: Partial<HeroWindow> = {}): HeroWindow {
    return { room: 'office-open', tint: '#4a6076', lit: v > 0 ? q2(NIGHT.level * v) : NIGHT.rest, kelvin: v > 0 ? kelvinAt(this.side, fl) : 8000, depth: 6, reflect: 0.7, photo, ...o };
  }
  /** A floor of tower glazing in runs of modules that light together. */
  desks(u0: number, u1: number, y0: number, y1: number, d: number, photo: string, fl: number, o: Partial<HeroWindow> = {}) {
    for (const [a, b, v] of runs(this.side, fl, u0, u1)) this.pane(a, b, y0, y1, d, this.desk(v, fl, photo, o));
  }
  /**
   * Distant tower glazing over `n` floors, following the same occupancy: run by run on every floor at LOD1,
   * and as shader cells over groups of floors at LOD2.
   */
  farDesks(u0: number, u1: number, y0: number, n: number, d: number, photo: string, o: FarOpts = {}) {
    const fh = o.fh ?? F, cw = o.cw ?? MOD, side = this.side, len = u1 - u0;
    const fl0 = floorAt(y0);
    const win = (a: number, b: number, i: number, j: number, share: number, v: number) => {
      const fl = fl0 + i, base: Partial<HeroWindow> = o.frame ? { frame: o.frame, frameColor: o.frameColor ?? '#6f7880' } : {};
      const ya = y0 + i * fh, yb = y0 + j * fh;
      if (share <= 0.02) { this.pane(a, b, ya, yb, d, this.desk(0, fl, photo, { ...base, cell: [cw, fh], litShare: 1, lit: NIGHT.rest * 1.15 })); return; }
      this.pane(a, b, ya, yb, d, this.far(share, v, fl, photo, cw, fh, base));
    };
    if (this.k.lod < 2) {
      for (let i = 0; i < n; i++) {
        if (o.frame && o.frame[0] > 0) {
          // punched windows: each keeps its own frame
          const k = Math.max(1, Math.round(len / cw)), w = len / k;
          for (let c = 0; c < k;) {
            const v0 = moduleAt(side, fl0 + i, u0 + (c + 0.5) * w); let e = c + 1;
            if (v0 <= 0) while (e < k && moduleAt(side, fl0 + i, u0 + (e + 0.5) * w) <= 0) e++;
            if (v0 > 0) this.pane(u0 + c * w, u0 + e * w, y0 + i * fh, y0 + (i + 1) * fh, d, this.desk(v0, fl0 + i, photo, { frame: o.frame, frameColor: o.frameColor }));
            else win(u0 + c * w, u0 + e * w, i, i + 1, 0, 0);
            c = e;
          }
        } else this.desks(u0, u1, y0 + i * fh, y0 + (i + 1) * fh, d, photo, fl0 + i, o.frame ? { frame: o.frame, frameColor: o.frameColor ?? '#6f7880' } : {});
      }
      return;
    }
    const g = len > 12 ? 3 : len > 7 ? 5 : n;
    for (let i = 0; i < n; i += g) {
      const j = n - i - g < g / 2 ? n : Math.min(n, i + g);
      let sh = 0, sum = 0;
      for (let f = i; f < j; f++) { const [p, v] = spanAt(side, fl0 + f, u0, u1); sh += p; sum += p * v; }
      win(u0, u1, i, j, sh / (j - i), sh > 0 ? sum / sh : 0);
      if (j === n) break;
    }
  }
  /** Furthest glazing: strips with the rows drawn in, thinned by wide cells; punched windows keep one cell each. */
  far(share: number, v: number, fl: number, photo: string, cw: number, fh: number, o: Partial<HeroWindow> = {}): HeroWindow {
    const lit = q2((NIGHT.level * v) / 0.85);
    if (photo === 'punch') return this.desk(v, fl, photo, { ...o, room: 'plant', cell: [cw, fh], litShare: +Math.min(1, share).toFixed(2), lit });
    const glass = photo === 'high' || photo === 'curtain', fill = glass ? 0.55 : 0.5, k = share / fill;
    return this.desk(v, fl, glass ? 'rowsB' : 'rows', { ...o, room: 'plant', cell: [9, fh], litShare: +Math.min(1, Math.max(0.1, k)).toFixed(2), lit: q2(lit * Math.min(1.25, Math.max(1, k))) });
  }
  /** Distant glazing with shader cells. */
  cells(u0: number, u1: number, y0: number, y1: number, d: number, photo: string, cell: [number, number] = [6, F], o: Partial<HeroWindow> = {}) {
    this.pane(u0, u1, y0, y1, d, { room: 'office', tint: '#4a6076', lit: LOOK.level * 0.8, kelvin: 3800, cell, litShare: LOOK.lit * 0.9, reflect: 0.7, photo, frameColor: '#6f7880', ...o });
  }
  light(u: number, y: number, d: number, intensity: number, range: number, color: Hex = '#ffdcb0', spill = false) {
    if (this.k.lod || intensity <= 0) return;
    const n = this.f.n;
    this.k.m.light({ pos: this.p(u, y, d), color, intensity, range, ...(spill ? { dir: [n[0], -0.8, n[1]] as Vec3, cone: 1.1 } : { spill: false }) });
  }
  /** Uplight grazing the wall. */
  graze(u: number, y: number, d: number, intensity: number, range: number, color: Hex = '#ffd8b0', up = 1) {
    if (this.k.lod || intensity * LOOK.wash <= 0) return;
    const n = this.f.n;
    this.k.m.light({ pos: this.p(u, y, d), color, intensity: intensity * LOOK.wash, range, dir: [-n[0] * 0.35, up, -n[1] * 0.35], cone: 0.9, spill: false });
  }
  /** Broad soft fill from well in front of the wall. */
  fill(u: number, y: number, d: number, k: number, range: number, color: Hex = '#fff0e2') {
    if (this.k.lod || LOOK.fill * k <= 0) return;
    this.k.m.light({ pos: this.p(u, y, d), color, intensity: LOOK.fill * k, range, spill: false });
  }
  sign(u0: number, u1: number, y0: number, y1: number, d: number, text: string, color: Hex, g = 0.5) {
    this.k.m.sign(this.f, u0, this.k.g + y0, u1, this.k.g + y1, d, { text, color, glow: g, weight: 700 });
  }
  out(s = 1): Vec3 { return [this.f.n[0] * s, 0, this.f.n[1] * s]; }
}

export interface FarOpts { fh?: number; cw?: number; frame?: [number, number]; frameColor?: Hex }

/** Splits a span of one floor into runs [u0, u1, level] of like light. */
export function runs(side: number, fl: number, u0: number, u1: number): [number, number, number][] {
  const n = Math.max(1, Math.round((u1 - u0) / MOD)), w = (u1 - u0) / n, out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const v = moduleAt(side, fl, u0 + (i + 0.5) * w), last = out[out.length - 1];
    if (last && (last[2] > 0) === (v > 0) && Math.abs(last[2] - v) < 0.25) last[1] = u0 + (i + 1) * w;
    else out.push([u0 + i * w, u0 + (i + 1) * w, v]);
  }
  return out;
}

let wid = 0;
/** Wall on the plane `off` from the origin in direction `dir`, with u = 0 on the axis. */
export function wall(k: K, dir: Dir, off: number): Wall {
  const t: Vec2 = dir === 's' ? [1, 0] : dir === 'n' ? [-1, 0] : dir === 'e' ? [0, -1] : [0, 1];
  const n: Vec2 = [-t[1], t[0]], o: Vec2 = [n[0] * off, n[1] * off];
  return new Wall(k, frameOn(W(o[0], o[1]), W(o[0] + t[0], o[1] + t[1])), ++wid);
}
export const wallOn = (k: K, a: Vec2, b: Vec2) => new Wall(k, frameOn(W(a[0], a[1]), W(b[0], b[1])), ++wid);
export const resetIds = () => { wid = 0; };
/** u range of a z span on an east or west wall. */
export const span = (dir: 'e' | 'w', z0: number, z1: number): [number, number] => (dir === 'w' ? [z0, z1] : [-z1, -z0]);

/** Axis-aligned local box. */
export function cub(k: K, s: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sides = OUT, fit = 0) {
  new Wall(k, frameOn(W(0, 0), W(1, 0))).box(s, x0, x1, y0, y1, z0, z1, sides, fit);
}
export function face(k: K, s: HeroSurface, p: Vec3[], dir?: Vec3) {
  let n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  if (Math.hypot(...n) < 1e-8 && p.length > 3) n = cross(sub(p[2], p[0]), sub(p[3], p[0]));
  const q = dir && dot(n, dir) < 0 ? p.slice().reverse() : p;
  k.m.use(s);
  if (q.length === 4) k.m.quad(q[0], q[1], q[2], q[3]); else k.m.poly(q);
}
/** Rectangular member between two world points. */
export function beam(k: K, s: HeroSurface, a: Vec3, b: Vec3, w: number, t = w) {
  const ax = norm(sub(b, a)), u = norm(cross(ax, Math.abs(ax[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), v = cross(ax, u);
  const c = (p: Vec3, i: number, j: number) => add(add(p, u, (i * w) / 2), v, (j * t) / 2);
  const R4 = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < 4; i++) {
    const [p, q] = R4[i], [r, z] = R4[(i + 1) % 4];
    face(k, s, [c(a, p, q), c(a, r, z), c(b, r, z), c(b, p, q)], add(add([0, 0, 0], u, p + r), v, q + z));
  }
}
export function cyl(k: K, s: HeroSurface, x: number, z: number, r: number, y0: number, y1: number, seg = 10, r1 = r, top = true) {
  const w = W(x, z); k.m.use(s).cyl(w[0], w[1], r, k.g + y0, k.g + y1, seg, r1, top);
}
/** Smooth grid surface from local points. */
export function grid(k: K, s: HeroSurface, nu: number, nv: number, f: (u: number, v: number) => Vec3, flip = false) {
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  const G = (u: number, v: number) => P3(k, ...f(u, v));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, e = 0.01;
    const du = sub(G(Math.min(1, u + e), v), G(Math.max(0, u - e), v)), dv = sub(G(u, Math.min(1, v + e)), G(u, Math.max(0, v - e)));
    let n = norm(cross(du, dv)); if (flip) n = [-n[0], -n[1], -n[2]];
    pos.push(G(u, v)); nrm.push(n); uv.push([u * 10, v * 5]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  }
  k.m.use(s).raw(pos, nrm, uv, idx);
}
