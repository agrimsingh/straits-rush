// Shared plan, palette and small modelling helpers for 20 Collyer Quay.
import { at, frameOn, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSign, HeroSurface, HeroWindow, HeroRoom } from '../../api';
import { Rng, hashStr } from '../../../core/geom';
import { estimateAspect } from '../../../text/measure';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export const G = 4; // ground
/** Heights above ground. */
export const SOFFIT = 4.8, FASCIA = 5.6, PROW = 1.75, PTOP = FASCIA + 9 * PROW, PDECK = PTOP - 0.9;
export const T0 = 20.9, PITCH = 3.7, FLOORS = 19, CROWN0 = T0 + FLOORS * PITCH, TOP = CROWN0 + 6.0, DECK = TOP - 1.6;
export const BAY = 1.08;
export const y = (h: number) => G + h;

// Street frame: u runs north along the frontage from the CIMB Plaza corner, w runs inland.
const A: Vec2 = [-23.8, -155.8], B: Vec2 = [-2.2, -208.3];
export const FRONT = Math.hypot(B[0] - A[0], B[1] - A[1]);
const T: Vec2 = [(B[0] - A[0]) / FRONT, (B[1] - A[1]) / FRONT];
export const W = (u: number, w: number): Vec2 => [A[0] + T[0] * u + T[1] * w, A[1] + T[1] * u - T[0] * w];
/** Frame facing the street with s = u and d = -w. */
export const STREET: HeroFrame = frameOn(A, B);
/** Frame on a local segment, outward on the right of travel. */
export const lf = (u0: number, w0: number, u1: number, w1: number) => frameOn(W(u0, w0), W(u1, w1));
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];

export const TUNE = { glass: '#2a5c6c', spandrel: '#245264', reflect: 0.28, sreflect: 0.22, night: 3.4, contrast: 0.3, see: 0.6, vary: 0.1, side: 0.12, drum: 0.7, cap: '#3a3c40', capw: 1.5, blind: 0.8, gain: 0.9 };
if (process.env.CQT2) Object.assign(TUNE, JSON.parse(process.env.CQT2));
export const GLASS: Hex = TUNE.glass;
export const REFLECT = TUNE.reflect;
/** Back-painted spandrel glass, a shade deeper than the vision panes. */
export const SPANDREL_GLASS: Hex = TUNE.spandrel;
export const SPANDREL_REFLECT = TUNE.sreflect;
/** Share of each storey below the vision pane. */
export const SPLIT = 0.46;
/** Brightness of a lit office seen through the coated glass. */
export const NIGHT = TUNE.night;
export const S = {
  frame: { mat: 'steel-dark', tint: '#3a3738', rough: 0.5, metal: 0.3, weather: 0.5 },
  capping: { mat: 'steel-dark', tint: TUNE.cap, rough: 0.5, metal: 0.3, weather: 0.5 },
  slot: { mat: 'spandrel', tint: '#141c20', ao: 0.5 },
  frameSide: { mat: 'steel-dark', tint: '#3a3637', rough: 0.4 },
  granite: { mat: 'granite-polished', tint: '#1a1a20', rough: 0.3, mirror: 0.5, detail: 0.35, wear: 0, weather: 0.25 },
  post: { mat: 'steel-dark', tint: '#363234', rough: 0.55, metal: 0.2, weather: 0.4 },
  joint: { mat: 'concrete', tint: '#1c1b1d', ao: 0.6 },
  chrome: { mat: 'steel-brushed', tint: '#dcd6cc', rough: 0.03, metal: 1, detail: 0, wear: 0, ao: 1.2, mirror: 1, weather: 0.2 },
  steel: { mat: 'steel-brushed', tint: '#d0d3d6', ao: 1.5 },
  soffit: { mat: 'paint', tint: '#d2ccc2', rough: 0.6, detail: 0.4, weather: 0.3, ao: 1.3, bounce: 0.12 },
  paving: { mat: 'paving', tint: '#a9a69f' },
  stone: { mat: 'granite', tint: '#b3ada6' },
  wall: { mat: 'granite', tint: '#9c968f', detail: 0.5, weather: 0.3, ao: 1.1, bounce: 0.04 },
  white: { mat: 'plaster', tint: '#e2e0da', wear: 0.3 },
  roof: { mat: 'concrete', tint: '#9a9892', wear: 0.6 },
  plant: { mat: 'paint', tint: '#86a39a', wear: 0.4 },
  plantGrey: { mat: 'paint', tint: '#a7a8a4', wear: 0.5 },
  duct: { mat: 'aluminium', tint: '#b9bcbc', wear: 0.4 },
  louvre: { mat: 'louvre', tint: '#5d6264' },
  dark: { mat: 'concrete', tint: '#1e2022', ao: 0.5 },
  glass: { mat: 'glass-clear' },
  frost: { mat: 'glass-clear', tint: '#a9c2bb', frost: 0.75 },
  green: { mat: 'paint', tint: '#0f8a5a', glow: 0.5, glowColor: '#19b57a' },
  timber: { mat: 'timber', tint: '#8a6446' },
  leaf: { mat: 'foliage', tint: '#6f9a44', ao: 2.5 },
  red: { mat: 'paint', tint: '#b3202c' },
  lamp: { mat: 'emissive', tint: '#fff1dc', glow: 2.2, glowColor: '#ffdcae' },
  lampCool: { mat: 'emissive', tint: '#f4f7ff', glow: 1.6, glowColor: '#e8f0ff' },
} satisfies Record<string, HeroSurface>;

export type C = HeroCtx;

/** Box with heights above ground. */
export function bx(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) {
  m.box(f, s0, y(h0), d0, s1, y(h1), d1, sides);
}
export function rc(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) { m.rect(f, s0, y(h0), s1, y(h1), d); }
export function pn(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) { m.pane(f, s0, y(h0), s1, y(h1), d, w); }
export function rv(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) { m.reveal(f, s0, y(h0), s1, y(h1), d0, d1); }
export const P = (f: HeroFrame, s: number, h: number, d = 0): Vec3 => at(f, s, y(h), d);

/** Box whose front edges are chamfered. */
export function bevelBox(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.03) {
  const dm = d1 - c;
  rc(m, f, s0 + c, h0 + c, s1 - c, h1 - c, d1);
  m.box(f, s0, y(h0), d0, s1, y(h1), dm, 60);
  const o = [P(f, s0, h0, dm), P(f, s1, h0, dm), P(f, s1, h1, dm), P(f, s0, h1, dm)];
  const i = [P(f, s0 + c, h0 + c, d1), P(f, s1 - c, h0 + c, d1), P(f, s1 - c, h1 - c, d1), P(f, s0 + c, h1 - c, d1)];
  for (let k = 0; k < 4; k++) m.quad(o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k]);
}

/** Upright lettering `cap` metres tall from `h`, centred on `s` and widened by `k`. Returns its width. */
export function lettering(m: HeroMesh, f: HeroFrame, s: number, h: number, cap: number, d: number, k: number, o: Omit<HeroSign, 'quad'>, max = 99) {
  const w = Math.min(max, cap * 1.06 * estimateAspect(o.text, undefined, 'bold') * k), H = cap * 1.08;
  // A second, slightly offset copy thickens the strokes of the largest signs.
  for (const e of cap > 1 ? [0, cap * 0.025] : [0]) m.sign(f, s - w / 2 + e, y(h), s + w / 2 + e, y(h + H), d + e * 0.2, { font: 'sans', weight: 800, ...o, stretch: k });
  return w;
}

/** Tube between two points. */
export function tube(m: HeroMesh, a: Vec3, b: Vec3, r: number, seg = 6, r1 = r) {
  const ax: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...ax) || 1;
  const n: Vec3 = [ax[0] / L, ax[1] / L, ax[2] / L];
  const ref: Vec3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u: Vec3 = [n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]];
  const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: Vec3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let k = 0; k <= seg; k++) {
    const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    const q: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
    pos.push([a[0] + q[0] * r, a[1] + q[1] * r, a[2] + q[2] * r], [b[0] + q[0] * r1, b[1] + q[1] * r1, b[2] + q[2] * r1]);
    nrm.push(q, q); uv.push([t * r, 0], [t * r, L]);
    if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
  }
  m.raw(pos, nrm, uv, idx);
}

/** Smooth open cylinder emitted facet by facet, so baked light samples stay outside it. */
export function drum(m: HeroMesh, x: number, z: number, r: number, h0: number, h1: number, seg: number, r1 = r) {
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
    const A: Vec3 = [Math.cos(a), 0, -Math.sin(a)], B: Vec3 = [Math.cos(b), 0, -Math.sin(b)];
    const q = (n: Vec3, rr: number, h: number): Vec3 => [x + n[0] * rr, y(h), z + n[2] * rr];
    m.raw([q(A, r, h0), q(B, r, h0), q(B, r1, h1), q(A, r1, h1)], [A, B, B, A], [[a * r, h0], [b * r, h0], [b * r, h1], [a * r, h1]], [0, 1, 2, 0, 2, 3]);
  }
}

/** A folded leaf blade from base to tip, visible from both sides. */
export function leaf(m: HeroMesh, a: Vec3, b: Vec3, w: number) {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[2]) || 1, sx = (-d[2] / l) * w, sz = (d[0] / l) * w;
  const c: Vec3 = [a[0] + d[0] * 0.5, a[1] + d[1] * 0.5 + w * 0.6, a[2] + d[2] * 0.5];
  const L: Vec3 = [c[0] + sx, c[1] - w * 0.3, c[2] + sz], R: Vec3 = [c[0] - sx, c[1] - w * 0.3, c[2] - sz];
  for (const t of [[a, L, c], [c, L, b], [a, c, R], [c, b, R]]) { m.poly(t); m.poly([t[0], t[2], t[1]]); }
}

/** Horizontal louvre blades in an opening. */
export function louvres(c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface = S.louvre, pitch = 0.16) {
  const m = c.m;
  if (c.lod > 0) { m.use(surf); rc(m, f, s0, h0, s1, h1, d); return; }
  m.use(S.dark); rc(m, f, s0, h0, s1, h1, d - 0.12);
  m.use(surf); rv(m, f, s0, h0, s1, h1, d - 0.12, d);
  const n = Math.max(2, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) {
    const h = h0 + i * p;
    m.quad(P(f, s0, h, d), P(f, s1, h, d), P(f, s1, h + p * 0.9, d - 0.1), P(f, s0, h + p * 0.9, d - 0.1));
    m.quad(P(f, s0, h + p * 0.9, d - 0.1), P(f, s1, h + p * 0.9, d - 0.1), P(f, s1, h, d), P(f, s0, h, d));
  }
}

// ---------- occupancy, identical at every LOD ----------
export interface Tenant { on: number; kelvin: number; level: number; room: HeroRoom; blind: number; /** share of each run that is lit */ span?: [number, number] }
type Lit = [floor: number, a: number, b: number, kelvin: number, level: number];
/** Stretches whose blinds were laid out as lit, per facade run: 1 slab, 2 and 3 drum, 20 and 23 podium fronts. Night light itself comes from `night.ts`. */
const RUNS: Record<number, Lit[]> = {
  1: [[11, 0, 1, 5600, 0.8], [10, 0.1, 0.75, 5400, 0.55], [20, 0.15, 0.3, 4200, 0.7], [19, 0.5, 0.65, 6000, 0.5], [5, 0.2, 0.5, 4000, 0.6]],
  2: [[15, 0.3, 0.7, 3400, 0.7], [14, 0.35, 0.65, 3400, 0.6], [13, 0.3, 0.7, 3600, 0.7], [12, 0.4, 0.7, 3600, 0.55], [10, 0.2, 0.6, 5400, 0.6], [5, 0.1, 0.6, 4200, 0.5]],
  3: [[17, 0.2, 0.5, 5000, 0.6], [9, 0.4, 0.8, 3600, 0.6]],
  10: [[12, 0.2, 0.6, 4000, 0.6]],
  20: [[2, 0, 1, 5600, 0.6], [4, 0.3, 0.45, 3800, 0.5]],
  23: [[2, 0, 0.8, 5600, 0.6], [4, 0.6, 0.9, 5000, 0.6]],
};
export function tenant(floor: number, run = 0): Tenant {
  const r = new Rng(hashStr('cq20-floor-' + floor));
  const roll = r.next();
  const t: Tenant = { on: roll < 0.12 ? 0.1 : 0, kelvin: r.pick([3400, 4200, 5200]), level: r.range(0.4, 0.7), room: r.pick<HeroRoom>(['office', 'office-open', 'office-open', 'office', 'meeting']), blind: r.range(0.3, 0.8) * TUNE.blind };
  const l = RUNS[run]?.find((q) => q[0] === floor);
  return l ? { ...t, on: 0.9, span: [l[1], l[2]], kelvin: l[3], level: l[4] } : t;
}
/** `along` is the room's place 0..1 on its facade run. */
export function roomWin(floor: number, key: number, t = tenant(floor), along = 0.5): HeroWindow {
  // Neighbouring rooms tend to draw their blinds together.
  const cl = new Rng(hashStr(`cq20-c-${floor}-${Math.floor((key + floor) / 2)}`)), r = new Rng(hashStr(`cq20-r-${floor}-${key}`));
  const roll = r.next();
  const on = t.span ? along >= t.span[0] && along <= t.span[1] && roll < t.on : roll < t.on;
  const drawn = r.chance(cl.next() < t.blind ? 0.85 : 0.08);
  const blind = drawn ? r.pick([0.33, 0.33, 0.66, 0.66, 1]) : 0;
  return {
    room: r.chance(0.15) ? 'meeting' : t.room, tint: GLASS, lit: on ? +(t.level * NIGHT * r.range(0.7, 1.15)).toFixed(2) : 0,
    kelvin: Math.round(t.kelvin + r.range(-250, 250)), blind: on ? (blind ? 0.33 : 0) : blind,
    seed: r.int(1, 99999), reflect: REFLECT, depth: 6,
  };
}
/** One pane of a room: blinds and brightness vary from bay to bay. */
export function paneWin(w: HeroWindow, r: Rng): HeroWindow {
  const odd = r.chance(0.1), k = r.range(0.65, 1.2), alt = r.pick([0.33, 0.66, 1]), gap = r.chance(0.07), half = r.chance(0.2);
  const b = w.blind ?? 0;
  if (w.lit) return { ...w, blind: half ? 0.33 : b, lit: gap ? 0 : +(w.lit * k).toFixed(2) };
  return { ...w, blind: odd ? (b ? 0 : alt) : b };
}
