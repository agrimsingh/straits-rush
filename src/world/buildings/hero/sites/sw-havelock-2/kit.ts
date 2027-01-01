// Lean modelling kit shared by the new heroes on the Merchant Road stretch. Heights are metres above ground.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroRoom, HeroSign, HeroSurface, HeroWindow } from '../../api';

export const ROUND = 'st-gmerchant-a-r2';
export const OUT = 13, BOX = 61, ALL = 63, LEDGE = 49;
export type Hole = [number, number, number, number];

export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, wear: 0.1, ...o });
export const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('panel', tint, { rough: 0.5, metal: 0.05, detail: 0.25, ...o });

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(Math.round(a * 8) | 0, 0x27d4eb2d) ^ Math.imul((Math.round(b * 8) | 0) + 0x165667b1, 0x85ebca6b) ^ Math.imul((Math.round(c * 8) | 0) + 0x9e3779b9, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
export const P2 = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const shift = (f: HeroFrame, s: number, d = 0, len = f.len - s): HeroFrame => ({ o: P2(f, s, d), t: f.t, n: f.n, len });
/** Outward frames around a closed ring. */
export const edges = (r: Vec2[]): HeroFrame[] => { const o = orient(r); return o.map((a, i) => frameOn(a, o[(i + 1) % o.length])); };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Kit {
  m: HeroMesh; lod: 0 | 1 | 2; g: number;
  /** While set, opaque faces stay out of the shadow proxy. */
  ghost = false;
  constructor(c: { m: HeroMesh; lod: 0 | 1 | 2; b?: { groundY: number }[]; g?: number }) { this.m = c.m; this.lod = c.lod; this.g = c.g ?? c.b?.[0]?.groundY ?? 4; }
  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  use(s: HeroSurface) {
    // LOD2 carries no atlas.
    if (this.far && s.sculpt) { const { sculpt: _t, ...o } = s; this.m.use(o); } else this.m.use(this.ghost ? { ...s, traced: { ghost: true } } : s);
    return this;
  }
  p(f: HeroFrame, s: number, h: number, d = 0): Vec3 { return at(f, s, this.g + h, d); }
  rect(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.rect(f, s0, this.g + h0, s1, this.g + h1, d); }
  /** Rectangle with its UVs starting at `u`, so repeated tiles run on across facets. */
  run(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, u: number) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.quad(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), [u + s0, h0]);
  }
  box(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = BOX) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3 && d1 - d0 > 1e-3) this.m.box(f, s0, this.g + h0, d0, s1, this.g + h1, d1, sides);
  }
  reveal(f: HeroFrame, q: Hole, d0: number, d1: number) { this.m.reveal(f, q[0], this.g + q[1], q[2], this.g + q[3], d0, d1); }
  pane(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.pane(f, s0, this.g + h0, s1, this.g + h1, d, w); }
  sign(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, o: Omit<HeroSign, 'quad'>) { this.m.sign(f, s0, this.g + h0, s1, this.g + h1, d, o); }
  cap(r: Vec2[], h: number, down = false) { this.m.cap(r, this.g + h, down); }
  prism(r: Vec2[], h0: number, h1: number, top = true, bottom = false) { this.m.prism(r, this.g + h0, this.g + h1, top, bottom); }
  cyl(p: Vec2, r: number, h0: number, h1: number, seg = 10) { this.m.cyl(p[0], p[1], r, this.g + h0, this.g + h1, this.near ? seg : Math.max(4, seg >> 1), r, false); }
  floor(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) { this.m.box(f, s0, this.g + h, d0, s1, this.g + h, d1, down ? 32 : 16); }
  /** Quad wound to face `to`. */
  quadT(a: Vec3, b: Vec3, c: Vec3, d: Vec3, to: Vec3) {
    const n = crs(sub(b, a), sub(d, a));
    if (n[0] * to[0] + n[1] * to[1] + n[2] * to[2] < 0) this.m.quad(b, a, d, c); else this.m.quad(a, b, c, d);
  }
  light(f: HeroFrame, s: number, h: number, d: number, intensity = 0.6, range = 10, color: Hex = '#ffdcb4') {
    if (this.near) this.m.light({ pos: this.p(f, s, h, d), color, intensity, range });
  }
  /** Rectangle whose UVs start at (u, 0), so courses of a repeated tile line up with its lower edge. */
  course(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, u: number) {
    if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) this.m.quad(this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d), [u + s0, 0]);
  }
  /** Polygon in frame coordinates [s, h, d], facing the frame direction `dir`. */
  poly(f: HeroFrame, pts: Vec3[], dir: Vec3) {
    const P = pts.map(([s, h, d]) => this.p(f, s, h, d)), t: Vec3 = [f.t[0] * dir[0] + f.n[0] * dir[2], dir[1], f.t[1] * dir[0] + f.n[1] * dir[2]];
    const n = crs(sub(P[1], P[0]), sub(P[2], P[0]));
    if (n[0] * t[0] + n[1] * t[1] + n[2] * t[2] < 0) P.reverse();
    if (P.length === 4) this.m.quad(P[0], P[1], P[2], P[3]); else this.m.poly(P);
  }
  /** Box up close, its front alone at mid range. */
  trim(f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 29) {
    if (this.near) this.box(f, s0, h0, d0, s1, h1, d1, sides); else if (!this.far) this.rect(f, s0, h0, s1, h1, d1);
  }
  /** Quad with explicit UVs, facing `t`. */
  uvq(P: Vec3[], uv: Vec2[], t: Vec3) {
    let n = nrm(crs(sub(P[1], P[0]), sub(P[3], P[0])));
    const flip = n[0] * t[0] + n[1] * t[1] + n[2] * t[2] < 0;
    if (flip) n = [-n[0], -n[1], -n[2]];
    this.m.raw(P, [n, n, n, n], uv, flip ? [0, 2, 1, 0, 3, 2] : [1, 2, 3, 1, 3, 0]);
  }
  /** Part `r` of a tile stretched over a rectangle. */
  pic(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, r: Hole = [0, 0, 1, 1]) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.uvq([this.p(f, s0, h0, d), this.p(f, s1, h0, d), this.p(f, s1, h1, d), this.p(f, s0, h1, d)], [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], [f.n[0], 0, f.n[1]]);
  }
  /** Level rectangle with metre UVs along the frame. */
  pave(f: HeroFrame, s0: number, d0: number, s1: number, d1: number, h: number, down = false) {
    if (down) this.m.quad(this.p(f, s0, h, d0), this.p(f, s1, h, d0), this.p(f, s1, h, d1), this.p(f, s0, h, d1), [s0, d0]);
    else this.m.quad(this.p(f, s0, h, d1), this.p(f, s1, h, d1), this.p(f, s1, h, d0), this.p(f, s0, h, d0), [s0, -d1]);
  }
  /** Square bar between two points in frame coordinates. */
  bar(f: HeroFrame, a: Vec3, b: Vec3, r: number) {
    const A = this.p(f, ...a), B = this.p(f, ...b), t = nrm(sub(B, A));
    const u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
    const o = (P: Vec3, i: number): Vec3 => { const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i % 4]; return [0, 1, 2].map((j) => P[j] + (u[j] * c[0] + v[j] * c[1]) * r) as Vec3; };
    for (let i = 0; i < 4; i++) this.quadT(o(A, i), o(A, i + 1), o(B, i + 1), o(B, i), sub(o(A, i), A));
  }
  /** Lumpy mound of foliage. */
  blob(c: Vec3, rx: number, ry: number, rz: number, seed: number, seg = 8) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], rows = 4;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= seg; j++) {
      const e = -0.45 + (i / rows) * (Math.PI / 2 + 0.45), a = (j / seg) * Math.PI * 2, q = i === rows ? 1 : 0.8 + hash(seed, i, j % seg) * 0.4;
      const x = Math.cos(e) * Math.cos(a), y = Math.sin(e), z = -Math.cos(e) * Math.sin(a);
      pos.push([c[0] + x * rx * q, c[1] + y * ry * q, c[2] + z * rz * q]); nn.push(nrm([x, y + 0.35, z])); uv.push([a * rx + seed, e * ry]);
      if (i < rows && j < seg) { const b = i * (seg + 1) + j; idx.push(b, b + 1, b + seg + 2, b, b + seg + 2, b + seg + 1); }
    }
    this.m.raw(pos, nn, uv, idx);
  }
  /** Wall with rectangular openings. */
  wall(f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: Hole[], d = 0) {
    const hs = [...new Set([h0, h1, ...holes.flatMap((q) => [q[1], q[3]])])].filter((v) => v >= h0 && v <= h1).sort((a, b) => a - b);
    for (let j = 0; j + 1 < hs.length; j++) {
      const a = hs[j], b = hs[j + 1]; let x = s0;
      for (const q of holes.filter((q) => q[1] < b - 1e-3 && q[3] > a + 1e-3).sort((p, r) => p[0] - r[0])) { this.rect(f, x, a, q[0], b, d); x = Math.max(x, q[2]); }
      this.rect(f, x, a, s1, b, d);
    }
  }
}

/** Materials shared along the stretch. */
export const MAT = {
  white: coat('#dcdee0', { bounce: 0.4 }),
  soffit: S('paint', '#cfd1d0', { rough: 0.7, detail: 0.2, bounce: 0.6 }),
  trim: coat('#8e969a', { rough: 0.4, metal: 0.3 }),
  dark: coat('#2e3436', { rough: 0.4, metal: 0.2 }),
  stone: S('granite', '#80807e', { wear: 0.3, bounce: 0.3 }),
  pave: S('paving', '#94928e', { wear: 0.3, bounce: 0.3 }),
  steel: S('steel-brushed', '#b4b8ba', { rough: 0.35 }),
  roof: S('roof', '#88867f', { wear: 0.4 }),
  plant: S('louvre', '#8c8e8e', { wear: 0.3 }),
  leaf: S('foliage', '#46622f', { scale: 0.5, bounce: 0.35 }),
  lamp: S('emissive', '#e8e2d6', { glow: 1, glowColor: '#ffdcb4' }),
};

export interface Glazing { tint: Hex; reflect: number; grade?: HeroWindow['grade']; room?: HeroRoom; share?: number; kelvin?: number; bar: Hex; barW?: number; see?: number; blind?: number; depth?: number }

/** Coated curtain-wall glass. */
export const curtainGlass = (tint: Hex, bar: Hex, gain = 1, o: Partial<Glazing> & { chroma?: number; steady?: number } = {}): Glazing => {
  const { chroma = 0.15, steady = 0.8, ...rest } = o;
  return { tint, reflect: 0.7, bar, barW: 0.05, share: 0.3, blind: 0, see: 0.25, grade: { gain, chroma, steady }, ...rest };
};
/** Clear ground-floor glazing. */
export const shopGlass = (room: HeroRoom = 'shop', o: Partial<Glazing> = {}): Glazing =>
  ({ tint: '#56605f', reflect: 0.3, bar: '#2c3032', barW: 0.07, share: 0.8, kelvin: 3300, room, blind: 0, see: 0.9, grade: { gain: 1.0, chroma: 0.05, steady: 0.5 }, ...o });

/** One lit or dark room. Values come from small sets so the baker shares slots. */
export function room(G: Glazing, a: number, b: number, c = 0, o: Partial<HeroWindow> = {}): HeroWindow {
  const r = hash(a, b, c), q = hash(a, b, c + 7), on = r < (G.share ?? 0.3);
  return {
    room: G.room ?? 'office-open', tint: G.tint, reflect: G.reflect, lit: on ? [0.25, 0.35, 0.45][Math.floor(q * 3)] : 0, kelvin: G.kelvin ?? 4000,
    blind: q > 0.8 ? G.blind ?? 0.4 : 0, depth: G.depth ?? 6, seed: Math.floor(hash(b, a, c + 3) * 48), ...(G.see !== undefined ? { see: G.see } : {}),
    ...(G.grade ? { grade: G.grade } : {}), ...o,
  };
}

/** Run of glazing `n` rooms across, with shader mullions `per` to a room. */
export function glazing(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, G: Glazing, seed: number, pitch = 4.5, per = 3, rows = 1, up = 1) {
  const L = s1 - s0, H = h1 - h0, n = Math.max(1, Math.round(L / pitch)), w = L / n, fh = H / rows;
  const grade = { ...G.grade, bar: G.barW ?? 0.06 };
  if (!k.near) {
    k.pane(f, s0, h0, s1, h1, d, { room: G.room ?? 'office-open', tint: G.tint, reflect: G.reflect, lit: 0.35, kelvin: G.kelvin ?? 4000, cell: [w, fh], litShare: G.share ?? 0.3, bars: [per, up], frameColor: G.bar, seed, grade, ...(G.see !== undefined ? { see: G.see } : {}) });
    return;
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) k.pane(f, s0 + i * w, h0 + j * fh, s0 + (i + 1) * w, h0 + (j + 1) * fh, d, room(G, seed, i, j, { bars: [per, up], frameColor: G.bar, grade }));
}

/** Slim geometric mullions over a run of glazing, for grids that must read at a distance. */
export function mullions(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, cols: number, rows: number, surf: HeroSurface = MAT.dark, w = 0.08) {
  if (!k.near) return;
  k.use(surf);
  for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; k.box(f, s - w / 2, h0, 0, s + w / 2, h1, 0.06, OUT); }
  for (let j = 0; j < rows; j++) { const h = h0 + ((h1 - h0) * j) / rows; k.box(f, s0, h - w / 2, 0, s1, h + w / 2, 0.05, LEDGE); }
}

/** Glazed ground floor set back `rec` behind the wall face, with a plinth, a head and a transom. */
export function shopfront(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, G: Glazing, seed: number, o: { d?: number; rec?: number; jamb?: HeroSurface; pitch?: number; rooms?: HeroRoom[]; transom?: number } = {}) {
  const d = o.d ?? 0, rec = k.near ? o.rec ?? 0.4 : 0, e = d - rec, L = s1 - s0, pitch = o.pitch ?? 4.5;
  if (!k.near) { glazing(k, f, s0, h0, s1, h1, d, G, seed, pitch, 3); return; }
  if (rec > 0) k.use(o.jamb ?? MAT.soffit).reveal(f, [s0, h0, s1, h1], e, d);
  const n = Math.max(1, Math.round(L / pitch)), w = L / n, per = Math.max(1, Math.round(w / 1.5));
  for (let i = 0; i < n; i++) {
    const r = o.rooms ? o.rooms[Math.floor(hash(seed, i, 5) * o.rooms.length)] : G.room;
    k.pane(f, s0 + i * w, h0, s0 + (i + 1) * w, h1, e, room({ ...G, room: r }, seed, i, 0, { bars: [per, 1], frameColor: G.bar, grade: { ...G.grade, bar: G.barW ?? 0.07 } }));
  }
  const tr = o.transom ?? 2.7;
  k.use(MAT.dark);
  if (tr && h0 + tr < h1 - 0.3) k.box(f, s0, h0 + tr, e, s1, h0 + tr + 0.08, e + 0.06, LEDGE);
  k.box(f, s0, h0, e, s1, h0 + 0.12, e + 0.06, 17);
}

/** Frames along a polyline, left to right seen from outside. */
export const chain = (pts: Vec2[]): HeroFrame[] => pts.slice(1).map((b, i) => frameOn(pts[i], b));

/** Points on an arc in plan, angles in degrees. */
export const arc = (c: Vec2, r: number, a0: number, a1: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i): Vec2 => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; });

// ---------------- ground floor ----------------

/** Daylight strength of the interiors behind shop glass. */
export const INSIDE = 0.35;
export const G = {
  frame: coat('#2e3436', { rough: 0.4, metal: 0.25, detail: 0, bounce: 0.3 }),
  frameLight: coat('#a4aaac', { rough: 0.4, metal: 0.3, detail: 0, bounce: 0.4 }),
  steel: S('steel-brushed', '#b4b8ba', { rough: 0.35, metal: 0.5, bounce: 0.4 }),
  glass: { mat: 'glass-clear', tint: '#b4c4c4', rough: 0.06, transmit: '#a8b8b8' } as HeroSurface,
  rail: { mat: 'glass-clear', tint: '#b8cccc', rough: 0.06, frost: 0.2 } as HeroSurface,
  wall: S('paint', '#d6d6d2', { rough: 0.7, detail: 0.25, wear: 0.15, bounce: 0.6 }),
  post: S('paint', '#d4d6d4', { rough: 0.45, detail: 0.2, bounce: 0.5 }),
  stone: S('granite', '#74746f', { rough: 0.6, wear: 0.3, bounce: 0.45 }),
  stoneDark: S('granite', '#4a4b4c', { rough: 0.5, wear: 0.25, bounce: 0.4 }),
  kerb: S('concrete', '#9a9892', { wear: 0.4, bounce: 0.3 }),
  pave: { mat: 'paving', tint: '#7c7c7c', sculpt: 'pave', bounce: 0.45, age: 0.3 } as HeroSurface,
  soffit: { mat: 'paint', tint: '#bcbcb8', sculpt: 'soff', bounce: 0.7 } as HeroSurface,
  leaf: { mat: 'foliage', tint: '#46662e', sculpt: 'leaf', bounce: 0.35 } as HeroSurface,
  leafDark: S('foliage', '#34482a', { scale: 0.5, bounce: 0.3 }),
  lamp: { mat: 'emissive', tint: '#e8e2d6', glow: 0.8, glowColor: '#ffe2bc', indoor: 0.5 } as HeroSurface,
  red: S('paint', '#9a3028', { rough: 0.5, bounce: 0.5 }),
};
/** Printed tile on a shaded wall. */
export const art = (tile: string, tint: Hex = '#8a8680', o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, sculpt: tile, bounce: 0.6, ...o });
/** Generated interior, lit by day. */
export const inside = (tile: string, k = 1): HeroSurface => ({ mat: 'paint', tint: '#5a5650', sculpt: 'i_' + tile, wear: 0, weather: 0, indoor: 0.6, glow: +(INSIDE * k).toFixed(3), glowColor: '#fff6ec' });
export const inner = (mat: HeroSurface['mat'], tint: Hex, k = 1): HeroSurface => ({ mat, tint, indoor: 0.6, rough: 0.6, wear: 0, detail: 0.3, glow: +(INSIDE * 0.8 * k).toFixed(3), glowColor: '#fff0e0' });

export type Tenancy = 'thai' | 'cafe' | 'mart' | 'bar' | 'mrt' | 'mall' | 'lobby' | 'office';
const ROOM: Record<Tenancy, HeroRoom> = { thai: 'restaurant', cafe: 'cafe', mart: 'shop', bar: 'restaurant', mrt: 'lobby', mall: 'lobby', lobby: 'lobby', office: 'shop' };

export interface Shop {
  kind: Tenancy;
  gain?: number;
  flip?: boolean;
  /** Depth of the lined room behind the glass. */
  depth?: number;
  /** How far the glass sits behind the wall face. */
  recess?: number;
  bay?: number;
  transom?: number;
  frame?: HeroSurface;
  jamb?: HeroSurface;
  /** false leaves the opening without a glass sheet. */
  glass?: HeroSurface | false;
  /** Height of the fascia over the opening, its colour and the printed tile on it. */
  fascia?: number;
  board?: Hex;
  sign?: string;
  /** Door position as a share of the width. */
  door?: number;
  open?: boolean;
  /** Which return faces arriving traffic. */
  approach?: -1 | 1;
  poster?: string;
  seed?: number;
}

/** Mullions, sill, head and transom over an opening. */
export function shopBars(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, bay = 1.6, tr = 2.5, m: HeroSurface = G.frame) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / bay));
  k.use(m);
  for (let i = 0; i <= n; i++) { const c = s0 + ((s1 - s0) * i) / n; k.box(f, c - 0.04, h0, d - 0.08, c + 0.04, h1, d + 0.06, OUT); }
  k.box(f, s0, h0, d - 0.08, s1, h0 + 0.12, d + 0.07, 17);
  k.box(f, s0, h1 - 0.1, d - 0.08, s1, h1, d + 0.06, 33);
  if (tr && h0 + tr < h1 - 0.3) k.box(f, s0, h0 + tr, d - 0.08, s1, h0 + tr + 0.07, d + 0.05, LEDGE);
}

/** Room behind an opening, lined with one interior folded round its returns. */
export function lined(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, dep: number, o: Shop) {
  const g = o.gain ?? 1, w = s1 - s0, H = h1 - h0, asp = 1.78, b = d - dep;
  const n = Math.max(1, Math.round(w / (H * asp))), cw = w / n;
  const fa = Math.min(0.4, (dep / (H * asp)) * 1.1), fb = Math.min(0.25, fa * 0.6);
  const [fl, frr] = (o.approach ?? -1) < 0 ? [fa, fb] : [fb, fa];
  const P = (s: number, h: number, q: number) => k.p(f, s, h, q);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * cw, e = a + cw, flip = (i % 2 === 1) !== !!o.flip, U = (u: number) => (flip ? 1 - u : u);
    const u0 = i === 0 ? fl : 0.08, u1 = i === n - 1 ? 1 - frr : 0.92;
    k.use(inside(o.kind, g)).pic(f, a, h0, e, h1, b, [U(u0), 0.06, U(u1), 0.94]);
    k.use(inside(o.kind, g * 0.85));
    if (i === 0) k.uvq([P(a, h0, d), P(a, h0, b), P(a, h1, b), P(a, h1, d)], [[U(0), 0], [U(u0), 0.06], [U(u0), 0.94], [U(0), 1]], [f.t[0], 0, f.t[1]]);
    if (i === n - 1) k.uvq([P(e, h0, b), P(e, h0, d), P(e, h1, d), P(e, h1, b)], [[U(u1), 0.06], [U(1), 0], [U(1), 1], [U(u1), 0.94]], [-f.t[0], 0, -f.t[1]]);
    k.use(inside(o.kind, g * 0.75));
    k.uvq([P(a, h0, d), P(e, h0, d), P(e, h0, b), P(a, h0, b)], [[U(0), 0], [U(1), 0], [U(u1), 0.14], [U(u0), 0.14]], [0, 1, 0]);
    k.uvq([P(a, h1, b), P(e, h1, b), P(e, h1, d), P(a, h1, d)], [[U(u0), 0.86], [U(u1), 0.86], [U(1), 1], [U(0), 1]], [0, -1, 0]);
    if (i > 0) k.use(inner('paint', '#6a665e', g)).box(f, a - 0.2, h0, b, a + 0.2, h1, b + Math.min(0.6, dep * 0.5), OUT);
  }
}

/** A few modelled pieces between the glass and the backdrop, for parallax. */
function furnish(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, dep: number, o: Shop) {
  const g = o.gain ?? 1, w = s1 - s0, q = d - dep * 0.45, seed = o.seed ?? 1, n = Math.max(1, Math.floor(w / 2.8));
  const at_ = (i: number) => s0 + ((i + 0.5) * w) / n + (hash(seed, i) - 0.5) * 0.6;
  switch (o.kind) {
    case 'thai': case 'cafe': case 'bar':
      for (let i = 0; i < n; i++) {
        const x = at_(i);
        k.use(inner('timber', '#8a6a4c', g)).box(f, x - 0.4, h0 + 0.72, q - 0.35, x + 0.4, h0 + 0.77, q + 0.35, ALL);
        k.use(inner('paint', '#24221f', g)).box(f, x - 0.04, h0, q - 0.04, x + 0.04, h0 + 0.72, q + 0.04, OUT);
        for (const e of [-0.7, 0.7]) { k.box(f, x + e - 0.2, h0 + 0.4, q - 0.2, x + e + 0.2, h0 + 0.46, q + 0.2, 29); k.box(f, x + e * 1.27 - 0.03, h0, q - 0.2, x + e * 1.27 + 0.03, h0 + 0.9, q + 0.2, OUT); }
        if (h1 - h0 > 2.6) k.use({ ...G.lamp, glow: 0.6, glowColor: '#ffc890' }).cyl(P2(f, x, q), 0.14, h0 + 2.2, h0 + 2.45, 8);
      }
      return;
    case 'mart': case 'office':
      for (let i = 0; i < n; i++) {
        const x = at_(i);
        k.use(inner('paint', o.kind === 'mart' ? '#8a8c8c' : '#a8a8a4', g)).box(f, x - 0.6, h0, q - 0.3, x + 0.6, h0 + 0.9, q + 0.3, 29);
        k.use(inner('paint', (['#8a4a3c', '#4a6a7a', '#a08a50'] as Hex[])[(i + seed) % 3], g)).box(f, x - 0.45, h0 + 0.9, q - 0.2, x + 0.45, h0 + 1.25, q + 0.2, 29);
      }
      return;
    case 'mrt': case 'mall': case 'lobby':
      if (w > 7) for (const t of [0.22, 0.78]) k.use(inner('paint', '#b4b4b0', g)).box(f, s0 + w * t - 0.3, h0, q - 0.3, s0 + w * t + 0.3, h1, q + 0.3, OUT);
      k.use({ ...G.lamp, glow: 0.7, glowColor: '#fff0dc' });
      for (let i = 0; i < n; i++) k.floor(f, at_(i) - 0.6, q - 0.08, at_(i) + 0.6, q + 0.08, h1 - 0.03, true);
      return;
    default: { const never: never = o.kind; throw new Error(never); }
  }
}

/** Shopfront or entrance in the opening [s0, s1] of the wall at depth d. */
export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, o: Shop) {
  const g = o.gain ?? 1, rec = o.recess ?? 0.35, dep = o.depth ?? 1.8, fa = o.fascia ?? (o.sign ? 0.6 : 0), top = h1 - fa, gd = d - rec, w = s1 - s0, c = (s0 + s1) / 2;
  if (k.far) { k.pane(f, s0, h0, s1, h1, d, { room: ROOM[o.kind], tint: '#4a5254', lit: 0.4, kelvin: 3400, seed: o.seed ?? 3, reflect: 0.35, bars: [Math.max(1, Math.round(w / 1.8)), 1], frameColor: '#2e3436' }); return; }
  if (fa > 0) {
    k.use(S('paint', o.board ?? '#d8d8d4', { rough: 0.5, detail: 0.15, bounce: 0.6 })).trim(f, s0, top, gd - 0.05, s1, h1, d + 0.06, 45);
    if (o.sign) { const sw = Math.min(w - 0.3, (fa - 0.08) * 6.67); k.use(art(o.sign, o.board ?? '#c8c8c4', { glow: 0.3 })).rect(f, c - sw / 2, top + 0.04, c + sw / 2, h1 - 0.04, d + 0.08); }
  }
  if (!k.near) {
    const n = Math.max(1, Math.round(w / ((top - h0) * 1.78)));
    k.use(inside(o.kind, g * 0.7));
    for (let i = 0; i < n; i++) k.pic(f, s0 + (i * w) / n, h0, s0 + ((i + 1) * w) / n, top, gd, (i % 2 === 1) !== !!o.flip ? [1, 0, 0, 1] : [0, 0, 1, 1]);
    if (rec > 0.05) k.use(o.jamb ?? G.wall).reveal(f, [s0, h0, s1, top], gd, d);
    return;
  }
  if (rec > 0.02) k.use(o.jamb ?? G.wall).reveal(f, [s0, h0, s1, top], gd, d);
  lined(k, f, s0, h0, s1, top, gd, dep, o);
  if (dep >= 1.4) furnish(k, f, s0, h0, s1, top, gd, dep, o);
  if (!o.open) {
    if (o.glass !== false) k.use(o.glass ?? G.glass).rect(f, s0, h0, s1, top, gd);
    shopBars(k, f, s0, h0, s1, top, gd, o.bay ?? 1.6, o.transom ?? 2.5, o.frame ?? G.frame);
    if (o.door !== undefined) {
      const x = s0 + w * o.door, dh = Math.min(2.5, top - h0 - 0.1);
      k.use(o.frame ?? G.frame);
      for (const e of [-0.95, 0, 0.95]) k.box(f, x + e - 0.05, h0, gd, x + e + 0.05, h0 + dh, gd + 0.09, OUT);
      k.box(f, x - 1, h0, gd, x + 1, h0 + 0.2, gd + 0.09, 17);
      k.use(G.steel); for (const e of [-0.14, 0.14]) k.box(f, x + e - 0.02, h0 + 0.8, gd + 0.09, x + e + 0.02, h0 + 1.8, gd + 0.15, OUT);
    }
    if (o.poster) { const x = (o.door ?? 0.5) > 0.5 ? s0 + 0.9 : s1 - 0.9; k.use(art(o.poster, '#a09a90', { indoor: 0.5, glow: 0.12, glowColor: '#ffffff' })).rect(f, x - 0.45, h0 + 0.7, x + 0.45, h0 + 2.05, gd + 0.02); }
  }
}

export function downlights(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, pitch = 2.6) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  k.use(G.lamp);
  for (let i = 0; i < n; i++) { const x = s0 + ((i + 0.5) * (s1 - s0)) / n; k.floor(f, x - 0.12, d - 0.12, x + 0.12, d + 0.12, h - 0.02, true); }
}

/** Steps rising inward to a landing at depth d. */
export function steps(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, m: HeroSurface = G.stone, rails: number[] = []) {
  const n = Math.max(1, Math.round((h1 - h0) / 0.16)), tr = 0.32;
  k.use(m);
  if (!k.near) { if (!k.far) k.box(f, s0, h0 - 0.4, d, s1, (h0 + h1) / 2, d + n * tr * 0.6, 29); return; }
  for (let i = 1; i < n; i++) k.box(f, s0, h0 - 0.4, d, s1, h1 - (i * (h1 - h0)) / n, d + i * tr, 29);
  k.use(G.steel);
  for (const x of rails) {
    const e = d + n * tr;
    k.bar(f, [x, h1 + 0.95, d], [x, h0 + 0.95, e], 0.025);
    k.box(f, x - 0.02, h1, d, x + 0.02, h1 + 0.95, d + 0.04, 15);
    k.box(f, x - 0.02, h0, e - 0.04, x + 0.02, h0 + 0.95, e, 15);
  }
}

/** Steel handrail. */
export function handrail(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  if (!k.near) return;
  k.use(G.steel);
  for (const y of [0.55, 1.0]) k.box(f, s0, h + y, d - 0.025, s1, h + y + 0.05, d + 0.025, 51);
  const n = Math.max(1, Math.round((s1 - s0) / 1.8));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.box(f, s - 0.025, h, d - 0.025, s + 0.025, h + 1.0, d + 0.025, 15); }
}

/** Clump of shrubs. */
export function shrub(k: Kit, f: HeroFrame, s: number, h: number, d: number, r: number, ht: number, seed: number, m: HeroSurface = G.leaf) {
  if (k.far) return;
  k.use(m).blob(k.p(f, s, h + ht * 0.4, d), r, ht * 0.62, r, seed, k.near ? 8 : 5);
  if (!k.near) return;
  for (let i = 0; i < 2; i++) {
    const a = hash(seed, i) * 6.28;
    k.blob(k.p(f, s + Math.cos(a) * r * 0.55, h + ht * 0.55, d + Math.sin(a) * r * 0.4), r * 0.6, ht * 0.4, r * 0.6, seed + i * 7 + 1, 6);
  }
}

/** Planting bed along a frontage. */
export function bed(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number, kerb = 0.3, ht = 0.8, seed = 1, wall: HeroSurface = G.kerb, m: HeroSurface = G.leaf) {
  if (k.far) return;
  k.use(wall).box(f, s0, h - 0.4, d0, s1, h + kerb, d1, 15);
  k.use(G.leafDark).floor(f, s0, d0, s1, d1, h + kerb - 0.05);
  const r = Math.min(0.75, (d1 - d0) * 0.55), n = Math.max(1, Math.round((s1 - s0) / (r * 1.5)));
  for (let i = 0; i < n; i++) shrub(k, f, s0 + ((i + 0.5) * (s1 - s0)) / n, h + kerb - 0.1, (d0 + d1) / 2, r, ht * (0.8 + 0.4 * hash(i, seed)), seed * 50 + i, m);
}

/** Stone bollards. */
export function bollards(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, h = 0, gap = 2) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / gap));
  for (let i = 0; i <= n; i++) {
    const [x, z] = P2(f, s0 + ((s1 - s0) * i) / n, d);
    k.use(G.stone).m.cyl(x, z, 0.15, k.g + h - 0.2, k.g + h + 0.8, 10, 0.14, true);
    k.use(G.steel).m.cyl(x, z, 0.15, k.g + h + 0.62, k.g + h + 0.68, 10, 0.15, false);
  }
}

/** Square pier with a darker foot. */
export function pier(k: Kit, f: HeroFrame, s: number, d: number, w: number, h0: number, h1: number, m: HeroSurface = G.wall, foot: HeroSurface = G.stoneDark) {
  const r = w / 2;
  k.use(m).box(f, s - r, h0, d - r, s + r, h1, d + r, k.far ? OUT : 15);
  if (k.near) k.use(foot).box(f, s - r - 0.03, h0, d - r - 0.03, s + r + 0.03, h0 + 0.6, d + r + 0.03, 31);
}

/** Folded cladding modelled panel by panel around openings. `mats` are the top, right, bottom and left faces of each panel. */
export function folded(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, mats: HeroSurface[], holes: Hole[] = [], cell = 0.6, rise = 0.1) {
  const B = mats.map(() => ({ pos: [] as Vec3[], nrm: [] as Vec3[], uv: [] as Vec2[], idx: [] as number[] }));
  const face = (i: number, P: Vec3[]) => {
    const b = B[i], W = P.map((q) => k.p(f, q[0], q[1], q[2])), n = nrm(crs(sub(W[1], W[0]), sub(W[2], W[0]))), o = b.pos.length;
    W.forEach((w, j) => { b.pos.push(w); b.nrm.push(n); b.uv.push([P[j][0], P[j][1]]); });
    b.idx.push(o, o + 1, o + 2);
  };
  const field = (x0: number, y0: number, x1: number, y1: number) => {
    if (x1 - x0 < 0.05 || y1 - y0 < 0.05) return;
    const nx = Math.max(1, Math.round((x1 - x0) / cell)), ny = Math.max(1, Math.round((y1 - y0) / cell)), cw = (x1 - x0) / nx, ch = (y1 - y0) / ny;
    const r = Math.min(rise, Math.min(cw, ch) * 0.2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = x0 + i * cw, c = a + cw, y = y0 + j * ch, t = y + ch, A: Vec3 = [a + cw / 2, y + ch / 2, r];
      face(0, [[c, t, 0], [a, t, 0], A]); face(1, [[c, y, 0], [c, t, 0], A]); face(2, [[a, y, 0], [c, y, 0], A]); face(3, [[a, t, 0], [a, y, 0], A]);
    }
  };
  // Split into whole fields beside, above and below each opening.
  let x = s0;
  for (const q of [...holes].sort((p, r) => p[0] - r[0])) {
    field(x, h0, q[0], h1); field(q[0], h0, q[2], q[1]); field(q[0], q[3], q[2], h1); x = q[2];
  }
  field(x, h0, s1, h1);
  B.forEach((b, i) => { if (b.idx.length) k.use(mats[i]).m.raw(b.pos, b.nrm, b.uv, b.idx); });
}
