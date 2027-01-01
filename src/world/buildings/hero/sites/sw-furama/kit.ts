// Plan, palette and modelling helpers for Furama City Centre.
import { Rng, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

// ---------- plan: u runs east along the bays, v runs south ----------
const O: Vec2 = [-934.204, -386.593];
const OU: Vec2 = [0.9970759, -0.0764182], OV: Vec2 = [0.0764182, 0.9970759];
export const W = (u: number, v: number): Vec2 => [O[0] + OU[0] * u + OV[0] * v, O[1] + OU[1] * u + OV[1] * v];
export const loc = (p: Vec2): Vec2 => { const x = p[0] - O[0], z = p[1] - O[1]; return [x * OU[0] + z * OU[1], x * OV[0] + z * OV[1]]; };
export const lf = (u0: number, v0: number, u1: number, v1: number) => frameOn(W(u0, v0), W(u1, v1));

/** Podium outline, counter-clockwise seen from above. The corner under the screen is a little wider than the source chamfer. */
export const RING: Vec2[] = [[-963.3, -406.7], [-959.9, -375.7], [-929.8, -351.9], [-919.6, -353], [-894.3, -380.2], [-895.2, -386.9], [-940.2, -422.7], [-951.5, -421.1]];
export const LOCAL_RING = RING.map(loc);
/** Extent of the podium along u at v. */
export function span(v: number): [number, number] {
  let lo = 1e9, hi = -1e9;
  LOCAL_RING.forEach((a, i) => {
    const c = LOCAL_RING[(i + 1) % 8];
    if ((a[1] > v) !== (c[1] > v)) { const u = a[0] + ((c[0] - a[0]) * (v - a[1])) / (c[1] - a[1]); lo = Math.min(lo, u); hi = Math.max(hi, u); }
  });
  return [lo, hi];
}

// ---------- heights above ground ----------
export const FH = 2.8, G0 = 10.2, ARC = 8, COURSE = 3.5, POD = ARC + 2 * COURSE, DECK = 14.2, WALK = 0.6;
export const fl = (i: number) => G0 + i * FH;
export const PIER = 0.25, GLASS = -0.5, FLARE = 1.9;

export interface Bay { i: number; k: number; v0: number; v1: number; u0: number; u1: number; w: number; wide: boolean; floors: number; glassTop: number; spring: number; top: number; skirt: number }
// [west end, east end] of each bay from north to south, regularised from the source parts.
const ENDS: [number, number][] = [[-11.6, 3.6], [-13.2, 7.6], [-9.2, 11.6], [-5.1, 15.7], [-1, 19.8], [3.2, 24], [7.3, 28.1], [11.4, 32.2],
  [7.6, 36.4], [8, 32.4], [7.6, 28.2], [3.6, 24.1], [-0.5, 20], [1.2, 16.2]];
const FLOORS = [20, 20, 20, 21, 22, 23, 24, 25, 26, 25, 24, 23, 22, 21];
export const BAYS: Bay[] = (() => {
  const out: Bay[] = []; let v = 2.05 - 8 * 3.93;
  ENDS.forEach(([a, b], i) => {
    const wide = i === 8, w = wide ? 6 : i < 8 ? 3.93 : 4.28, k = Math.abs(i - 8), v0 = v, v1 = v + w; v = v1;
    let u0 = a, u1 = b;
    for (const q of [v0, v1]) { const [lo, hi] = span(q); u1 = Math.min(u1, hi - FLARE - 0.6); u0 = Math.max(u0, lo + 1.8); }
    const floors = FLOORS[i], glassTop = fl(Math.floor(floors)), spring = fl(floors) + 0.5;
    out.push({ i, k, v0, v1, u0, u1, w, wide, floors: Math.floor(floors), glassTop, spring, top: spring + w / 2, skirt: fl(6 - Math.min(k, 5) * 0.5) });
  });
  return out;
})();

// ---------- palette ----------
export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const C = {
  clad: '#585d64' as Hex, flank: '#535860' as Hex, light: '#80858c' as Hex, dark: '#3d4249' as Hex, skirt: '#62666c' as Hex,
  pier: '#b0b1af' as Hex, pierLow: '#7c8187' as Hex, white: '#dcdcd6' as Hex, span: '#6e605a' as Hex, glass: '#66564b' as Hex, frame: '#4a3f3a' as Hex,
};
const metal = (tint: Hex, tile: string, o: Partial<HeroSurface> = {}) => S('panel', tint, { sculpt: tile, rough: 0.45, metal: 0.25, wear: 0.2, age: 0.25, bounce: 0.35, ...o });
const coat = (tint: Hex, o: Partial<HeroSurface> = {}) => S('panel', tint, { rough: 0.45, metal: 0.2, wear: 0.2, detail: 0.2, bounce: 0.35, ...o });
export const M = {
  clad: metal(C.clad, 'clad'),
  clad2: metal('#5c6168', 'clad'),
  cladPlain: metal('#5f6368', 'block', { metal: 0.2 }),
  flank: metal(C.flank, 'flank'),
  flankLight: coat(C.light, { rough: 0.42 }),
  flankDark: coat(C.dark, { rough: 0.5 }),
  skirt: metal(C.skirt, 'skirt'),
  pier: coat(C.pier, { rough: 0.4, metal: 0.15 }),
  pierLow: coat(C.pierLow, { rough: 0.42 }),
  vault: metal('#a7aaac', 'seam', { metal: 0.3, rough: 0.5, age: 0.4 }),
  vaultIn: coat('#74777a', { rough: 0.6, metal: 0.05, bounce: 0.4 }),
  coping: coat('#737980', { rough: 0.4, metal: 0.35 }),
  back: coat('#6c7177', { rough: 0.6, metal: 0.1, wear: 0.4 }),
  arch: metal('#585e66', 'block', { bounce: 0.45 }),
  facet: [coat('#585e66', { bounce: 0.45 }), coat('#5c626a', { bounce: 0.45 }), coat('#555b63', { bounce: 0.45 })],
  span3: S('spandrel', C.span, { sculpt: 'span3', rough: 0.35, metal: 0.1, bounce: 0.7 }),
  span4: S('spandrel', C.span, { sculpt: 'span4', rough: 0.35, metal: 0.1, bounce: 0.7 }),
  span: S('spandrel', C.span, { rough: 0.35, metal: 0.1, detail: 0.2, bounce: 0.7 }),
  spanLow: S('louvre', '#3a3431', { rough: 0.6, metal: 0.1, bounce: 0.3, scale: 0.5 }),
  frame: S('bronze', C.frame, { rough: 0.5, metal: 0.2, detail: 0.2, bounce: 0.5 }),
  hole: S('paint', '#1b1918', { rough: 0.9, detail: 0, ao: 0.6 }),
  slot: S('paint', '#2a2522', { rough: 0.8, detail: 0.2, glow: 0.5, glowColor: '#ffb070' }),
  soffit: S('plaster', '#a39c93', { sculpt: 'soffit', rough: 0.8, bounce: 0.8, fill: 0.15 }),
  floor: S('terracotta-floor', '#8a5a48', { rough: 0.6, wear: 0.4, bounce: 0.5 }),
  plinth: S('granite', '#8f8a84', { rough: 0.7, wear: 0.6, age: 0.5, bounce: 0.3 }),
  stone: S('granite', '#96796a', { rough: 0.55, wear: 0.3, bounce: 0.6, fill: 0.1 }),
  wallIn: S('plaster', '#9c8f82', { rough: 0.8, wear: 0.3, bounce: 0.7, fill: 0.12 }),
  steel: S('steel-brushed', '#b8babb', { rough: 0.35, bounce: 0.3 }),
  iron: S('steel-dark', '#34363a', { rough: 0.5, bounce: 0.3 }),
  gold: S('bronze', '#d4a04a', { rough: 0.35, metal: 0.7, detail: 0, bounce: 0.7, fill: 0.15, glow: 0.6, glowColor: '#ffc860' }),
  roof: S('roof', '#7d7d7a', { wear: 0.6 }),
  louvre: S('louvre', '#55585c', { wear: 0.4, bounce: 0.3 }),
  lamp: S('emissive', '#e8e2d6', { glow: 1.2, glowColor: '#ffdcae' }),
  stripW: S('panel', C.white, { sculpt: 'strip', rough: 0.45, bounce: 0.35, glow: 0.4, glowColor: '#f4f0ff' }),
  stripR: S('panel', C.white, { sculpt: 'strip', rough: 0.45, bounce: 0.35, glow: 0.9, glowColor: '#ff3a18' }),
  // LOD2 drops sculpt grading and bounce, so these stand in for the graded tones
  vaultFar: coat('#5c5e62', { rough: 0.7, metal: 0 }),
  cladFar: coat('#7a8088', { rough: 0.6, metal: 0 }),
  stripFar: S('panel', C.white, { glow: 0.5, glowColor: '#f4f0ff' }),
};
export const art = (tile: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt: tile, bounce: 0.5, ...o });
export const coatS = coat;

// ---------- helpers ----------
export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }
export const kit = (c: HeroCtx): K => ({ m: c.m, lod: c.lod, g: c.b[0].groundY });
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const dir3 = (f: HeroFrame, s: number, h: number, d: number): Vec3 => [f.t[0] * s + f.n[0] * d, h, f.t[1] * s + f.n[1] * d];
export const FIN = 13, LEDGE = 49;

/** Convex polygon wound to face along `dir`. */
export function face(m: HeroMesh, p: Vec3[], dir: Vec3) {
  let n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  if (Math.hypot(...n) < 1e-7 && p.length > 3) n = cross(sub(p[2], p[0]), sub(p[3], p[0]));
  if (Math.hypot(...n) < 1e-7) return;
  const q = dot(n, dir) < 0 ? p.slice().reverse() : p;
  if (q.length === 4) {
    // `quad` takes its normal from the first and last edges
    if (Math.hypot(...cross(sub(q[1], q[0]), sub(q[3], q[0]))) < 1e-6) m.quad(q[1], q[2], q[3], q[0]); else m.quad(q[0], q[1], q[2], q[3]);
  } else m.poly(q);
}
/** Any simple outline in a facade plane. */
export function shape(m: HeroMesh, f: HeroFrame, pts: Vec2[], d: number, back = false) {
  const t = triangulate(pts), n = out(f, back ? -1 : 1), pos = t.pts.map((q) => at(f, q[0], q[1], d)), idx: number[] = [];
  for (let i = 0; i < t.idx.length; i += 3) {
    const [a, b, c] = [t.idx[i], t.idx[i + 1], t.idx[i + 2]];
    if (dot(cross(sub(pos[b], pos[a]), sub(pos[c], pos[a])), n) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  }
  m.raw(pos, pos.map(() => n), t.pts.map((q): Vec2 => [q[0], q[1]]), idx);
}
/** Smoothly shaded strip through rows of [s, h] points, extruded from d0 to d1. `flip` turns it inward. */
export function sweep(m: HeroMesh, f: HeroFrame, pts: Vec2[], d0: number, d1: number, flip = false) {
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = []; let run = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k = flip ? -1 : 1, n = dir3(f, (-(b[1] - a[1]) / l) * k, ((b[0] - a[0]) / l) * k, 0);
    if (i) run += Math.hypot(p[0] - a[0], p[1] - a[1]);
    pos.push(at(f, p[0], p[1], d0), at(f, p[0], p[1], d1)); nrm.push(n, n); uv.push([d0, run], [d1, run]);
    if (i) {
      const j = i * 2, g = cross(sub(pos[j - 1], pos[j - 2]), sub(pos[j + 1], pos[j - 2]));
      if (dot(g, n) > 0) idx.push(j - 2, j - 1, j + 1, j - 2, j + 1, j); else idx.push(j - 2, j + 1, j - 1, j - 2, j, j + 1);
    }
  });
  m.raw(pos, nrm, uv, idx);
}
/** Elliptical arch from s0 to s1 springing at h. */
export const arch = (s0: number, s1: number, h: number, rise: number, seg: number): Vec2[] =>
  Array.from({ length: seg + 1 }, (_, i): Vec2 => { const a = Math.PI * (1 - i / seg); return [(s0 + s1) / 2 + (Math.cos(a) * (s1 - s0)) / 2, h + Math.sin(a) * rise]; });

export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number, sides = 4) {
  const t = norm(sub(b, a)), u = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), v = cross(t, u), r: Vec3[] = [];
  for (let i = 0; i < sides; i++) { const q = ((i + 0.5) / sides) * Math.PI * 2; r.push(add(add([0, 0, 0], u, Math.cos(q) * w * 0.7), v, Math.sin(q) * w * 0.7)); }
  for (let i = 0; i < sides; i++) { const p = r[i], q = r[(i + 1) % sides]; face(m, [add(a, p), add(a, q), add(b, q), add(b, p)], add(p, q)); }
}
/** Pier with chamfered front arrises. */
export function pier(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.05, sides = 12) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d);
  m.rect(f, s0 + c, h0, s1 - c, h1, d1);
  face(m, [P(s0, h0, d1 - c), P(s0 + c, h0, d1), P(s0 + c, h1, d1), P(s0, h1, d1 - c)], dir3(f, -1, 0, 1));
  face(m, [P(s1 - c, h0, d1), P(s1, h0, d1 - c), P(s1, h1, d1 - c), P(s1 - c, h1, d1)], dir3(f, 1, 0, 1));
  m.box(f, s0, h0, d0, s1, h1, d1 - c, sides);
}

// ---------- glazing ----------
export const GRADE = { gain: 0.42, chroma: 0.3, steady: 0.35 };
export const REFL = 0.8;
/** One hotel room. Values come from small sets so the baker shares slots. */
export function room(key: number, recess = 0.5): HeroWindow {
  const r = new Rng(key * 2654435 + 17), on = r.chance(0.3), gain = r.pick([0.34, 0.38, 0.42, 0.42, 0.47, 0.53]);
  return { room: 'hotel', tint: C.glass, lit: on ? r.pick([0.12, 0.18, 0.25, 0.34]) : 0, kelvin: r.pick([2600, 2800, 3000, 3400]), blind: r.pick([0.2, 0.35, 0.5, 0.6, 0.8, 1]),
    depth: 4.5, seed: 1 + (key % 997) * 3 + r.int(0, 2), reflect: REFL, grade: { ...GRADE, gain, recess: [recess, 0.05] } };
}
export const cells = (w: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'hotel', tint: C.glass, lit: 0.24, kelvin: 2900, blind: 0.5, reflect: REFL, cell: [w, FH], litShare: 0.28, seed, frame: [0.02, 0.47], frameColor: C.span, bars: [3, 1], grade: { ...GRADE, bar: 0.08 }, ...o,
});
/** LOD2 drops `grade`, so darker glass and a lighter frame hold the same tones. */
export const FAR: Partial<HeroWindow> = { tint: '#3e342e', reflect: 0.65, frameColor: '#c6aea2' };
