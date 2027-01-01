// Plan, palette, occupancy and modelling helpers for 16 Collyer Quay.
import { at, frameOn, LOCAL, SIDES } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroModule, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { LOOK, halfDrawn, litAt } from './look';

export type C = HeroCtx;

// ---------- heights above ground ----------
export let G = 4;
export const setGround = (g: number) => { G = g; };
export const y = (h: number) => G + h;

export const CANOPY = 5.4, LOW = 10, REAR = 16;
export const T0 = 23.4, PITCH = 4.4, FLOORS = 30, WING = 20;
export const TOP = T0 + FLOORS * PITCH, WTOP = T0 + WING * PITCH, MAST = 182;
export const fl = (i: number) => T0 + i * PITCH;
/** Storeys 8 and 9 of each ten-storey section carry the exposed frame. */
export const framed = (i: number) => i % 10 >= 8 || i < 2;

// ---------- plan: u runs north along the frontage, v inland ----------
const A: Vec2 = [-43.2, -96.1], B: Vec2 = [-23.8, -155.8];
export const FRONT = Math.hypot(B[0] - A[0], B[1] - A[1]);
const T: Vec2 = [(B[0] - A[0]) / FRONT, (B[1] - A[1]) / FRONT];
export const W = (u: number, v: number): Vec2 => [A[0] + T[0] * u + T[1] * v, A[1] + T[1] * u - T[0] * v];
export const W3 = (u: number, h: number, v: number): Vec3 => { const p = W(u, v); return [p[0], y(h), p[1]]; };
export const toLocal = (p: Vec2): Vec2 => { const x = p[0] - A[0], z = p[1] - A[1]; return [x * T[0] + z * T[1], x * T[1] - z * T[0]]; };
/** Frame on a local segment; outward is to the right of travel (east when travelling north). */
export const lf = (u0: number, v0: number, u1: number, v1: number) => frameOn(W(u0, v0), W(u1, v1));
export const ring = (pts: Vec2[]) => pts.map(([u, v]) => W(u, v));
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];

export const BAY = 10.1, U0 = 21.8, U1 = U0 + 2 * BAY, U2 = U0 + 3 * BAY, U3 = U0 + 4 * BAY;
export const V0 = 3.6, V1 = 26.0;
/** Drum centre and radius. */
export const CU = U0 + 0.4, CV = 13.0, CR = 9.3;
/** Point on the drum. Angle 0 faces east, 90 faces south, 180 faces west. */
export const onDrum = (deg: number, r = CR): Vec2 => { const a = (deg * Math.PI) / 180; return [CU - Math.sin(a) * r, CV - Math.cos(a) * r]; };
/** Frame on a drum chord, travelling from a1 to a0 so it faces outward. */
export const chord = (a0: number, a1: number, r = CR) => { const p = onDrum(a1, r), q = onDrum(a0, r); return lf(p[0], p[1], q[0], q[1]); };

// ---------- palette ----------
const coat = (tint: Hex, rough = 0.4, ao = 1.15, metal = 0.15): HeroSurface => ({ mat: 'aluminium', tint, rough, metal, detail: 0, wear: 0, ao });
const glaze = (tint: Hex): HeroSurface => ({ mat: 'spandrel', tint, rough: 0.1, metal: 0.5, detail: 0, wear: 0 });
const inn = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 1, wear: 0, ...o });

export const WHITE: Hex = '#eceff2';
export const GLASS: Hex = LOOK.glass;
export const REFL = LOOK.refl;
export const SPAN: Hex = LOOK.span;

export const S = {
  white: coat(WHITE, 0.4, 1.3, 0),
  drum: { ...coat(WHITE, 0.4, 1.3, 0), glow: LOOK.drum, glowColor: '#c8d4f0' },
  white2: coat('#e4e8ec', 0.42, 1.3, 0),
  soffit: coat('#cfd4d8', 0.5, 1.3),
  joint: coat('#a9b1b8', 0.6, 1),
  blue: coat('#7c94ab', 0.35),
  blueDark: coat('#5f7890', 0.4),
  span: glaze(SPAN),
  span2: glaze(LOOK.span2),
  stripe: glaze(LOOK.stripe),
  mull: coat('#566a80', 0.45, 1.0, 0.2),
  grid: coat('#c9cfd4', 0.4, 1.25),
  blade: coat('#b9bec2', 0.45, 1.2),
  louvre: { mat: 'louvre', tint: '#9aa0a5' },
  void: { mat: 'concrete', tint: '#23272b', ao: 0.5 },
  steel: { mat: 'steel-brushed', tint: '#c4c8cc', ao: 1.3 },
  dark: { mat: 'steel-dark', tint: '#34383d' },
  base: { mat: 'granite', tint: '#8d9195', wear: 0.1 },
  stone: { mat: 'granite', tint: '#b5b2ab', wear: 0.1 },
  paveA: { mat: 'granite', tint: '#c2bcae', wear: 0.1 },
  paveB: { mat: 'granite', tint: '#8b8882', wear: 0.1 },
  pave: { mat: 'paving', tint: '#a6a39c' },
  roof: { mat: 'roof', tint: '#8b8a86' },
  concrete: { mat: 'concrete', tint: '#a3a29e', wear: 0.3 },
  plant: { mat: 'paint', tint: '#a9adae', wear: 0.3 },
  shutter: coat('#6d7f8e', 0.5),
  clear: { mat: 'glass-clear', tint: '#cfdde2' },
  rail: { mat: 'glass-clear', tint: '#b9cfd6' },
  frost: { mat: 'glass-clear', tint: '#d5e2e6', frost: 0.6 },
  timber: { mat: 'timber', tint: '#7a4e30' },
  lamp: { mat: 'emissive', tint: '#f4efe6', glow: 1.8, glowColor: '#ffe2bc' },
  lampIn: { mat: 'emissive', tint: '#fff1dc', glow: 2, glowColor: '#ffd9a6', indoor: 0.7 },
  lampCool: { mat: 'emissive', tint: '#f2f5fa', glow: 1.6, glowColor: '#eef3ff', indoor: 0.7 },
  red: { mat: 'emissive', tint: '#d02020', glow: 2, glowColor: '#ff2010' },
  leaf: { mat: 'foliage', tint: '#5f8f3c', ao: 1.6, scale: 0.6 },
  leaf2: { mat: 'foliage', tint: '#7aa84a', ao: 1.6, scale: 0.6 },
  inFloor: inn('marble', '#cfc8bb'),
  inWoodFloor: inn('timber', '#8a6244'),
  inWall: inn('plaster', '#ddd6ca'),
  inCeil: inn('plaster', '#e0dcd4'),
  inWood: inn('timber', '#94663f'),
  inWoodDark: inn('timber', '#5a3c28'),
  inDark: inn('steel-dark', '#3a3c40'),
  inSteel: inn('steel-brushed', '#b8bcbf'),
  inFabric: inn('fabric', '#6b4a3a'),
  inFabric2: inn('fabric', '#4c5d66'),
  inFabric3: inn('fabric', '#b9aa90'),
  screen: { mat: 'emissive', tint: '#6f8fae', glow: 0.7, glowColor: '#9cc0ec', indoor: 0.6 },
} satisfies Record<string, HeroSurface>;
export const goods = (tint: Hex): HeroSurface => inn('paint', tint);

// ---------- primitives in heights above ground ----------
export const FIN = 13, LEDGE = 49, ALL = 61;
export const P = (f: HeroFrame, s: number, h: number, d = 0): Vec3 => at(f, s, y(h), d);
export const bx = (m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides: number = SIDES.outer) => m.box(f, s0, y(h0), d0, s1, y(h1), d1, sides);
export const rc = (m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) => m.rect(f, s0, y(h0), s1, y(h1), d);
export const pn = (m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) => m.pane(f, s0, y(h0), s1, y(h1), d, w);
export const rv = (m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number) => m.reveal(f, s0, y(h0), s1, y(h1), d0, d1);
export const place = (m: HeroMesh, mod: HeroModule, f: HeroFrame, s: number, h: number, d = 0, o?: Parameters<HeroMesh['place']>[5]) => m.place(mod, f, s, y(h), d, o);
export const cap = (m: HeroMesh, pts: Vec2[], h: number, down = false) => m.cap(ring(pts), y(h), down);
export const light = (m: HeroMesh, pos: Vec3, color: Hex, intensity: number, range: number, live = false) => m.light({ pos, color, intensity, range, ...(live ? { live } : {}) });

/** Horizontal member with chamfered front edges. Works in the frame's own heights. */
export function beam(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, c = 0.06, ends = false) {
  const q = (s: number, h: number, d: number) => at(f, s, h, d);
  m.rect(f, s0, h0 + c, s1, h1 - c, d1);
  m.quad(q(s0, h1 - c, d1), q(s1, h1 - c, d1), q(s1, h1, d1 - c), q(s0, h1, d1 - c));
  m.quad(q(s0, h0, d1 - c), q(s1, h0, d1 - c), q(s1, h0 + c, d1), q(s0, h0 + c, d1));
  m.box(f, s0, h0, d0, s1, h1, d1 - c, ends ? 60 : 48);
}
/** Box with all four front edges chamfered, in heights above ground. */
export function bevel(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.04, back = false) {
  const dm = d1 - c;
  rc(m, f, s0 + c, h0 + c, s1 - c, h1 - c, d1);
  bx(m, f, s0, h0, d0, s1, h1, dm, back ? 62 : 60);
  const o = [P(f, s0, h0, dm), P(f, s1, h0, dm), P(f, s1, h1, dm), P(f, s0, h1, dm)];
  const i = [P(f, s0 + c, h0 + c, d1), P(f, s1 - c, h0 + c, d1), P(f, s1 - c, h1 - c, d1), P(f, s0 + c, h1 - c, d1)];
  for (let k = 0; k < 4; k++) m.quad(o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k]);
}

/** Smooth arc of a vertical cylinder, one face per facet so baked light stays outside. World heights. */
export function arc(m: HeroMesh, x: number, z: number, r: number, y0: number, y1: number, seg: number, a0 = 0, a1 = Math.PI * 2, r1 = r) {
  for (let k = 0; k < seg; k++) {
    const a = a0 + ((a1 - a0) * k) / seg, b = a0 + ((a1 - a0) * (k + 1)) / seg;
    const A: Vec3 = [Math.cos(a), 0, -Math.sin(a)], B: Vec3 = [Math.cos(b), 0, -Math.sin(b)];
    const q = (n: Vec3, rr: number, h: number): Vec3 => [x + n[0] * rr, h, z + n[2] * rr];
    m.raw([q(A, r, y0), q(B, r, y0), q(B, r1, y1), q(A, r1, y1)], [A, B, B, A], [[a * r, y0], [b * r, y0], [b * r, y1], [a * r, y1]], [0, 1, 2, 0, 2, 3]);
  }
}
export const disc = (x: number, z: number, r: number, seg: number): Vec2[] => Array.from({ length: seg }, (_, k) => [x + Math.cos((k / seg) * 2 * Math.PI) * r, z - Math.sin((k / seg) * 2 * Math.PI) * r]);
export function post(m: HeroMesh, p: Vec2, r: number, h0: number, h1: number, seg = 10, top = false, r1 = r) {
  arc(m, p[0], p[1], r, y(h0), y(h1), seg, 0, Math.PI * 2, r1);
  if (top) m.cap(disc(p[0], p[1], r1, seg), y(h1));
}
/** Angle in `arc` space for a drum angle. Drum angle grows clockwise on the map; arc angle grows anticlockwise. */
export function drumArc(m: HeroMesh, r: number, h0: number, h1: number, d0: number, d1: number, seg: number, r1 = r) {
  const c = W(CU, CV), e = W(...onDrum(0, 1)), a = Math.atan2(-(e[1] - c[1]), e[0] - c[0]);
  const rad = Math.PI / 180;
  arc(m, c[0], c[1], r, y(h0), y(h1), seg, a - d1 * rad, a - d0 * rad, r1);
}
/** Annular ledge around the drum. */
export function drumRing(m: HeroMesh, r0: number, r1: number, h0: number, h1: number, d0: number, d1: number, seg: number, inner = false) {
  drumArc(m, r1, h0, h1, d0, d1, seg);
  for (let k = 0; k < seg; k++) {
    const a = d0 + ((d1 - d0) * k) / seg, b = d0 + ((d1 - d0) * (k + 1)) / seg;
    const i0 = onDrum(a, r0), i1 = onDrum(b, r0), o0 = onDrum(a, r1), o1 = onDrum(b, r1);
    const w = (p: Vec2, h: number) => W3(p[0], h, p[1]);
    face(m, [w(i0, h1), w(i1, h1), w(o1, h1), w(o0, h1)], [0, 1, 0]);
    face(m, [w(i0, h0), w(i1, h0), w(o1, h0), w(o0, h0)], [0, -1, 0]);
    if (inner) { const c = W(CU, CV), mid = w(i0, h0); face(m, [w(i0, h0), w(i1, h0), w(i1, h1), w(i0, h1)], [c[0] - mid[0], 0, c[1] - mid[2]]); }
  }
}

/** Quad wound to face along `n`. */
export function face(m: HeroMesh, q: Vec3[], n: Vec3) {
  const [a, b, , d] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) m.quad(q[0], q[3], q[2], q[1]); else m.quad(q[0], q[1], q[2], q[3]);
}

/** Rectangular strut between two world points. `side` hints the width axis. */
export function strut(m: HeroMesh, a: Vec3, b: Vec3, w: number, t: number, side: Vec3 = [0, 1, 0], caps = false) {
  const sub = (p: Vec3, q: Vec3): Vec3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const nz = (p: Vec3): Vec3 => { const l = Math.hypot(...p) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
  const cr = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const ax = nz(sub(b, a)), s1 = nz(cr(ax, side)), s2 = cr(s1, ax);
  const o = (p: Vec3, i: number, j: number): Vec3 => [0, 1, 2].map((k) => p[k] + s1[k] * i * w / 2 + s2[k] * j * t / 2) as Vec3;
  const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let k = 0; k < 4; k++) {
    const [i, j] = cs[k], [i2, j2] = cs[(k + 1) % 4];
    const n = [0, 1, 2].map((e) => s1[e] * (i + i2) + s2[e] * (j + j2)) as Vec3;
    face(m, [o(a, i, j), o(b, i, j), o(b, i2, j2), o(a, i2, j2)], n);
  }
  if (caps) { face(m, cs.map(([i, j]) => o(b, i, j)), ax); face(m, cs.map(([i, j]) => o(a, i, j)), [-ax[0], -ax[1], -ax[2]]); }
}
/** Louvre blades in an opening, in the frame's own heights. */
export function louvre(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, fine: boolean, pitch = 0.22) {
  if (!fine) { m.use(S.louvre).rect(f, s0, h0, s1, h1, d); return; }
  m.use(S.void).rect(f, s0, h0, s1, h1, d - 0.15);
  m.use(S.blade);
  const n = Math.max(2, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) {
    const h = h0 + i * p;
    m.quad(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + p * 0.85, d - 0.13), at(f, s0, h + p * 0.85, d - 0.13));
    m.quad(at(f, s0, h + p * 0.85, d - 0.13), at(f, s1, h + p * 0.85, d - 0.13), at(f, s1, h, d), at(f, s0, h, d));
  }
}
export const louvreAt = (c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.22) => louvre(c.m, f, s0, y(h0), s1, y(h1), d, c.lod === 0, pitch);

/** White grid screen in front of glazing. */
export function grid(c: C, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, cell = 0.75, t = 0.07, depth = 0.18, surf: HeroSurface = S.grid) {
  if (c.lod) return;
  const m = c.m.use(surf), nx = Math.max(1, Math.round((s1 - s0) / cell)), ny = Math.max(1, Math.round((h1 - h0) / cell));
  for (let i = 0; i <= nx; i++) { const s = s0 + ((s1 - s0) * i) / nx; bx(m, f, s - t / 2, h0, d, s + t / 2, h1, d + depth, FIN); }
  for (let j = 0; j <= ny; j++) { const h = h0 + ((h1 - h0) * j) / ny; bx(m, f, s0, h - t / 2, d, s1, h + t / 2, d + depth * 0.92, LEDGE); }
}

// ---------- occupancy, the same at every LOD ----------
export interface Tenant { on: number; k: number; level: number; room: HeroRoom; blind: number }
const tenants = new Map<number, Tenant>();
export function tenant(i: number): Tenant {
  let t = tenants.get(i);
  if (t) return t;
  const r = new Rng(hashStr('cq16-t' + i)), roll = r.next();
  // A few whole-floor tenants stay late; most floors keep one or two rooms on.
  const on = roll < 0.16 ? r.range(0.45, 0.7) : roll < 0.5 ? r.range(0.1, 0.22) : r.range(0, 0.05);
  t = { on, k: r.pick([2900, 3300, 3700, 4100, 4600, 5200]), level: r.range(0.45, 0.9), room: r.pick<HeroRoom>(['office', 'office-open', 'office-open', 'office', 'meeting']), blind: r.range(0.05, 0.45) };
  tenants.set(i, t);
  return t;
}
const r2 = (v: number) => Math.round(v * 100) / 100;
const kel = (k: number) => Math.round(Math.min(5500, Math.max(2700, k)));
export function room(i: number, key: number): HeroWindow {
  const t = tenant(i), cl = new Rng(hashStr(`cq16-c${i}-${Math.floor((key + i * 3) / 3)}`)), r = new Rng(hashStr(`cq16-r${i}-${key}`));
  const on = litAt(i, key);
  const drawn = r.chance(cl.next() < t.blind ? 0.7 : 0.07);
  const blind = drawn ? r.range(0.3, 1) : 0;
  return { room: r.chance(0.15) ? 'meeting' : t.room, tint: GLASS, lit: on ? on.lit : 0, kelvin: on ? on.k : kel(t.k), blind: r2(halfDrawn(i, key) ? blind * 0.5 : blind), seed: r.int(1, 99999), reflect: r2(REFL + r.range(-0.04, 0.04)), depth: 6 };
}
/** One pane of a shared room. */
export function paneOf(w: HeroWindow, j: number, n: number): HeroWindow {
  const r = new Rng((w.seed ?? 1) * 31 + j), b = w.blind ?? 0, odd = r.chance(0.2);
  return { ...w, blind: r2(odd ? (b > 0 ? b * r.range(0.3, 1) : r.range(0, 0.5)) : b), lit: w.lit ? r2(Math.min(1, w.lit * r.range(0.65, 1.15))) : 0, crop: [j / n, 0, (j + 1) / n, 1] };
}
export const BLANK: HeroWindow = { room: 'office', tint: GLASS, lit: 0, reflect: REFL };
export { LOCAL };
