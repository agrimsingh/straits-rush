import { at, frameOn, SIDES, type HeroFrame, type HeroMesh, type HeroRoom, type HeroSign, type HeroSurface, type HeroWindow } from '../../api';
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

const FV = typeof process !== 'undefined' ? +(process.env.FV ?? 0) : 0;
export const pick = <T>(...o: T[]): T => o[Math.min(FV, o.length - 1)];

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

/** Site frame along Shenton Way: s runs north-east from the McCallum Street corner, d points out to the road. */
export const SITE_F = frameOn([-390.4, 499.4], [-291.9, 340.1]);
export const W = (s: number, d: number): Vec2 => [SITE_F.o[0] + SITE_F.t[0] * s + SITE_F.n[0] * d, SITE_F.o[1] + SITE_F.t[1] * s + SITE_F.n[1] * d];
/** Facade frame on a segment in site coordinates; outward is to the right of travel. */
export const lf = (s0: number, d0: number, s1: number, d1: number) => frameOn(W(s0, d0), W(s1, d1));

export const PLAZA = 0.6, SOFFIT = 8.4, PODIUM = 22.4;
export const FIN0 = 11.8, FLOOR = 4.2, MOD = FLOOR * 2, MODS = 17, FIN1 = FIN0 + MOD * MODS;

/** Smooth coated panel. */
export const coat = (tint: Hex, rough = 0.4, metal = 0): HeroSurface => ({ mat: 'paint', tint, detail: 0, rough, metal, wear: 0.05 });
export const SILVER_C: Hex = '#c0c4c6';
export const SILVER = coat(SILVER_C, 0.4, 0.2);
export const SILVER_D = coat('#b6bbc0', 0.4, 0.3);
export const APRON = coat('#cfd2d4', 0.4, 0.25);
export const BAND = coat('#d2d5d6', 0.5, 0.1);
export const STEEL = coat('#b4b8bc', 0.28, 0.8);
export const STEEL_D = coat('#7d8287', 0.35, 0.7);
export const BRONZE = coat('#6e645c', 0.32, 0.7);
export const FRAME = coat('#4a4f54', 0.4, 0.4);
export const DARK = coat('#2a2c2f', 0.5, 0.2);
export const SOFF: HeroSurface = { ...coat('#b9b8b4', 0.55), ao: 1.3 };
export const VOID: HeroSurface = { mat: 'concrete', tint: '#1c1d1f', ao: 0.4, detail: 0.3 };
export const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#55585c' };
export const STONE_C: Hex = '#c4c0b8';
export const STONE: HeroSurface = { mat: 'limestone', tint: STONE_C, detail: 0.35, rough: 0.7, wear: 0.08 };
export const STONE_L: HeroSurface = { ...STONE, tint: '#cac6be' };
export const STONE_M: HeroSurface = { ...STONE, tint: '#bebab2' };
export const STONE_D: HeroSurface = { ...STONE, tint: '#a9a59d', ao: 0.9 };
export const GROOVE: HeroSurface = { ...STONE, tint: '#8a867f', ao: 0.8 };
export const REAR: HeroSurface = { mat: 'granite', tint: '#8f8d89', detail: 0.45, rough: 0.75, wear: 0.2 };
export const REAR_D: HeroSurface = { ...REAR, tint: '#74726f' };
export const REAR_SET: HeroSurface[] = [REAR, REAR, { ...REAR, tint: '#95938f' }, { ...REAR, tint: '#898784' }];
export const GRANITE: HeroSurface = { mat: 'granite-polished', tint: '#4a4846', detail: 0.5, rough: 0.3, wear: 0.05 };
export const PAVE: HeroSurface = { mat: 'paving', tint: '#a8a49c', detail: 0.6, wear: 0.1 };
export const ROOF: HeroSurface = { mat: 'roof', tint: '#8e8c88', detail: 0.6, wear: 0.3 };
export const LEAF: HeroSurface = { mat: 'foliage', tint: '#4f7a34', ao: 1.6 };
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c8d6d6', frost: 0 };
// Measured in daylight photos: glass near #5f757c, a muted blue-green.
export const GLASS: Hex = '#46707a';
export const REFLECT = 0.7;
export const WARM: Hex = '#ffd6a6';
export const lamp = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Fitting that is on by day too. */
export const bulb = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor, indoor: 0.8 });
/** Interior finish lit by baked interior lights. */
export const inner = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint, indoor: 1, detail: 0.5 });
export const lit = (mat: HeroSurface['mat'], tint: Hex, glowColor: Hex, glow: number): HeroSurface => ({ mat, tint, glow, glowColor, indoor: 0.8, detail: 0.4 });

export const ALL = SIDES.all, OUT = SIDES.outer | SIDES.bottom, SHELL = 1 | 4 | 8, SOLID = 31;
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];
export const P2 = (f: HeroFrame, s: number, d: number): Vec2 => xz(at(f, s, 0, d));
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const rngOf = (k: number) => { const r = new Rng(Math.imul(k + 17, 0x9e3779b1) ^ 0x51ab); r.next(); return r; };

export function quadTo(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, hint: Vec3) {
  if (dot(cross(sub(b, a), sub(d, a)), hint) < 0) m.quad(b, a, d, c); else m.quad(a, b, c, d);
}

/** Square-section bar between two points. */
export function bar(m: HeroMesh, a: Vec3, b: Vec3, w: number, sides = 4, up: Vec3 = [0, 1, 0]) {
  const t = norm(sub(b, a));
  let u = cross(t, up); if (Math.hypot(...u) < 1e-3) u = cross(t, [1, 0, 0]);
  u = norm(u); const v = cross(u, t), r = w / 2;
  const ring: Vec3[] = sides === 3
    ? [0, 1, 2].map((i) => add(add([0, 0, 0], u, Math.cos(i * 2.094) * r * 1.2), v, Math.sin(i * 2.094) * r * 1.2))
    : [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(add([0, 0, 0], u, i * r), v, j * r));
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    quadTo(m, add(a, p), add(a, q), add(b, q), add(b, p), add(p, q));
  }
}

/** Box whose front arrises are chamfered. */
export function bevel(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.04, caps = 16 | 32) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d), dm = d1 - c;
  m.rect(f, s0 + c, h0, s1 - c, h1, d1);
  m.quad(P(s0, h0, dm), P(s0 + c, h0, d1), P(s0 + c, h1, d1), P(s0, h1, dm));
  m.quad(P(s1 - c, h0, d1), P(s1, h0, dm), P(s1, h1, dm), P(s1 - c, h1, d1));
  m.box(f, s0, h0, d0, s1, h1, dm, 4 | 8);
  if (caps & 16) m.poly([P(s0, h1, dm), P(s0 + c, h1, d1), P(s1 - c, h1, d1), P(s1, h1, dm), P(s1, h1, d0), P(s0, h1, d0)]);
  if (caps & 32) m.poly([P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, dm), P(s1 - c, h0, d1), P(s0 + c, h0, d1), P(s0, h0, dm)]);
}

/** Horizontal ledge with a chamfered nose. */
export function ledge(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, c = 0.03, ends = true) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d), dm = d1 - c;
  m.quad(P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, dm), P(s0, h0, dm));
  m.quad(P(s0, h0, dm), P(s1, h0, dm), P(s1, h0 + c, d1), P(s0, h0 + c, d1));
  m.rect(f, s0, h0 + c, s1, h1 - c, d1);
  m.quad(P(s0, h1 - c, d1), P(s1, h1 - c, d1), P(s1, h1, dm), P(s0, h1, dm));
  m.quad(P(s0, h1, dm), P(s1, h1, dm), P(s1, h1, d0), P(s0, h1, d0));
  if (ends) {
    m.poly([P(s0, h0, d0), P(s0, h0, dm), P(s0, h0 + c, d1), P(s0, h1 - c, d1), P(s0, h1, dm), P(s0, h1, d0)]);
    m.poly([P(s1, h1, d0), P(s1, h1, dm), P(s1, h1 - c, d1), P(s1, h0 + c, d1), P(s1, h0, dm), P(s1, h0, d0)]);
  }
}

/** Flat polygon in a facade frame, given as [s, h] points, extruded from d0 to d1. */
export function slab(m: HeroMesh, f: HeroFrame, pts: Vec2[], d0: number, d1: number) {
  let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  const r = a < 0 ? pts.slice().reverse() : pts;
  m.poly(r.map(([s, h]) => at(f, s, h, d1)));
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; m.quad(at(f, p[0], p[1], d0), at(f, q[0], q[1], d0), at(f, q[0], q[1], d1), at(f, p[0], p[1], d1)); }
}

/** Angled louvre blades filling an opening. */
export function louvres(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.22, depth = 0.16) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) {
    const h = h0 + i * p;
    m.quad(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + p * 0.9, d - depth), at(f, s0, h + p * 0.9, d - depth));
  }
}

/** Spray of small two-sided leaves around a point, flattened along `flat`. */
export function leaves(m: HeroMesh, c: Vec3, r: number, rng: Rng, n = 14, size = 0.16, flat: Vec3 = [1, 1, 1]) {
  for (let i = 0; i < n; i++) {
    const dir = norm([rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)]), k = r * Math.cbrt(rng.next());
    const p: Vec3 = [c[0] + dir[0] * k * flat[0], c[1] + dir[1] * k * flat[1], c[2] + dir[2] * k * flat[2]];
    const ax = norm(add(dir, [rng.range(-0.5, 0.5), -0.4, rng.range(-0.5, 0.5)])), L = size * rng.range(0.7, 1.3);
    const side = norm(cross(ax, [rng.range(-0.3, 0.3), 1, rng.range(-0.3, 0.3)])), mid = add(p, ax, L * 0.5);
    const q = [p, add(mid, side, L * 0.28), add(p, ax, L), add(mid, side, -L * 0.28)];
    m.quad(q[0], q[1], q[2], q[3]); m.quad(q[1], q[0], q[3], q[2]);
  }
}

/** Wall between [s0,s1]×[h0,h1] with openings [a, b, c, e] cut out. */
export function wallWith(holes: [number, number, number, number][], s0: number, h0: number, s1: number, h1: number, fill: (a: number, b: number, c: number, e: number) => void) {
  const cuts = [...new Set([s0, s1, ...holes.flatMap((o) => [o[0], o[2]])])].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1]; if (b - a < 0.01) continue;
    let y = h0;
    for (const o of holes.filter((o) => o[0] <= a + 1e-6 && o[2] >= b - 1e-6).sort((p, q) => p[1] - q[1])) { if (o[1] > y + 0.01) fill(a, y, b, o[1]); y = o[3]; }
    if (h1 > y + 0.01) fill(a, y, b, h1);
  }
}

/** Signage stretches to its quad, so size the quad to the text. (s, h) is the bottom centre. */
export function label(m: HeroMesh, f: HeroFrame, s: number, h: number, maxW: number, maxH: number, d: number, o: Omit<HeroSign, 'quad'>) {
  const per = o.font === 'serif' ? 1.0 : 0.85, n = [...o.text].reduce((t, ch) => t + (ch === ' ' ? 0.45 : /[I1.,]/.test(ch) ? 0.45 : per), 0);
  const cap = Math.min(maxH, maxW / n), w = cap * n;
  m.sign(f, s - w / 2, h, s + w / 2, h + cap, d, o);
  return cap;
}

/** Frame on segment a→b whose outward side faces away from `inside`. */
export function facing(a: Vec2, b: Vec2, inside: Vec2): HeroFrame {
  const f = frameOn(a, b);
  return (inside[0] - a[0]) * f.n[0] + (inside[1] - a[1]) * f.n[1] > 0 ? frameOn(b, a) : f;
}
export const sOf = (f: HeroFrame, p: Vec2) => (p[0] - f.o[0]) * f.t[0] + (p[1] - f.o[1]) * f.t[1];
export const dir3 = (f: HeroFrame, s: number, h: number, d: number): Vec3 => norm([f.t[0] * s + f.n[0] * d, h, f.t[1] * s + f.n[1] * d]);

/** Horizontal extrusion of a profile given as [h, d] points, ordered bottom to top across the front. */
export function rail(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h: number, prof: Vec2[]) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [a, p] = prof[i], [b, q] = prof[i + 1];
    m.quad(at(f, s0, h + a, p), at(f, s1, h + a, p), at(f, s1, h + b, q), at(f, s0, h + b, q));
  }
}

/** Coursed stone: horizontal courses separated by recessed grooves. */
export function courses(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, pitch = 2.1, S: HeroSurface = STONE, G: HeroSurface = GROOVE, groove = 0.07) {
  const { m, lod } = k;
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  m.use(S);
  if (lod > 0) { m.rect(f, s0, h0, s1, h1, d); return; }
  let y = h0;
  for (let c = Math.floor((h0 - k.g) / pitch + 1e-6) + 1; ; c++) {
    const top = k.g + c * pitch;
    if (top > h1 - groove - 0.05) break;
    if (top < h0 + 0.05) continue;
    m.use(S); m.rect(f, s0, y, s1, top, d);
    m.use(G); rail(m, f, s0, s1, top, [[0, d], [groove / 2, d - 0.05], [groove, d]]);
    y = top + groove;
  }
  m.use(S); m.rect(f, s0, y, s1, h1, d);
}

/** Downlight in a soffit. */
export function downlight(m: HeroMesh, f: HeroFrame, s: number, h: number, d: number, S: HeroSurface, r = 0.12) {
  m.use(S); m.box(f, s - r, h - 0.03, d - r, s + r, h, d + r, 32 | 1 | 4 | 8);
}

/** Low hedge filling a box, with a few loose leaves. */
export function hedge(k: K, f: HeroFrame, s0: number, s1: number, h: number, d0: number, d1: number, tall = 0.5) {
  const { m, lod } = k;
  m.use(LEAF);
  if (lod > 0) { m.box(f, s0, h, d0, s1, h + tall, d1); return; }
  const r = rngOf(Math.round(s0 * 7 + d0 * 13 + h));
  const c = Math.min(0.18, (d1 - d0) / 4), n = Math.max(1, Math.round((s1 - s0) / 0.9)), w = (s1 - s0) / n;
  const tops = Array.from({ length: n + 1 }, () => h + tall * r.range(0.85, 1.1));
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, ta = tops[i], tb = tops[i + 1], P = (s: number, y: number, d: number) => at(f, s, y, d);
    m.quad(P(a, h, d1), P(b, h, d1), P(b, tb - c, d1), P(a, ta - c, d1));
    m.quad(P(a, ta - c, d1), P(b, tb - c, d1), P(b, tb, d1 - c), P(a, ta, d1 - c));
    m.quad(P(a, ta, d1 - c), P(b, tb, d1 - c), P(b, tb, d0 + c), P(a, ta, d0 + c));
    m.quad(P(a, ta, d0 + c), P(b, tb, d0 + c), P(b, tb - c, d0), P(a, ta - c, d0));
    m.quad(P(b, h, d0), P(a, h, d0), P(a, ta - c, d0), P(b, tb - c, d0));
    leaves(m, P((a + b) / 2, (ta + tb) / 2 - 0.1, d1 - 0.1), 0.45, r, 4, 0.22, [1, 0.7, 1]);
  }
  m.box(f, s0, h, d0, s1, tops[0] - c, d1, 4); m.box(f, s0, h, d0, s1, tops[n] - c, d1, 8);
}

interface Tenant { share: number; kelvin: number; level: number; room: HeroRoom; blind: number }
const tenants = new Map<number, Tenant[]>();
function tenantsOf(seed: number) {
  let out = tenants.get(seed);
  if (out) return out;
  const r = rngOf(seed); out = [];
  // One tenant in every three or four is still working, so lit floors spread up the tower.
  for (let i = r.int(0, 2), gap = 3; out.length < 60; i++) {
    const on = i >= gap; if (on) { i = 0; gap = r.int(2, 4); }
    const t: Tenant = { share: on ? r.range(0.45, 0.7) : 0.1, kelvin: r.pick([3400, 3800, 4000, 4200, 4500, 4800, 5000]), level: r.range(0.55, 0.85), room: r.pick<HeroRoom>(['office', 'office-open', 'office-open']), blind: r.chance(0.15) ? r.range(0.3, 0.6) : 0 };
    for (let n = on ? r.int(1, 3) : r.int(1, 2); n > 0; n--) out.push(t);
  }
  tenants.set(seed, out);
  return out;
}

/** Office behind one cell; neighbours in a cluster tend to share a state. */
export function office(seed: number, floor: number, face: number, cell: number, tint: Hex = GLASS, reflect = REFLECT): HeroWindow {
  const t = tenantsOf(seed)[floor], key = seed * 100000 + floor * 1000 + face * 200;
  const r = rngOf(key + cell), cluster = rngOf(key + 150 + Math.floor(cell / 3)).next();
  const on = t.share < 0.2 ? r.next() < t.share : cluster * 0.7 + r.next() * 0.3 < t.share, meeting = r.chance(0.1);
  return {
    room: meeting ? 'meeting' : t.room, tint, reflect, depth: 6,
    lit: on ? +(t.level * r.range(0.65, 1)).toFixed(2) : 0,
    kelvin: meeting ? 3200 : t.kelvin + r.int(-2, 2) * 100,
    blind: t.blind && r.chance(0.6) ? +t.blind.toFixed(2) : 0,
    seed: (key + cell) % 9973,
  };
}

/** Ashlar wall of individually chamfered blocks in running bond. */
export function ashlar(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, ch = 0.7, cw = 1.75, every = 0, set: HeroSurface[] = [STONE, STONE, STONE_L, STONE_M], G: HeroSurface = GROOVE, c = 0.035, bond = 0.5) {
  const { m, lod } = k;
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  m.use(set[0]);
  if (lod > 0) { m.rect(f, s0, h0, s1, h1, d); return; }
  for (let r = Math.floor((h0 - k.g) / ch + 1e-6); k.g + r * ch < h1 - 0.01; r++) {
    const top = k.g + (r + 1) * ch, off = (r % 2) * cw * bond;
    const y0 = Math.max(h0, k.g + r * ch); let y1 = Math.min(h1, top);
    if (y1 - y0 < 0.01) continue;
    // Every few courses a deep shadow groove.
    if (every && r % every === every - 1 && top - 0.16 > y0 + 0.1 && top <= h1 + 0.01) {
      y1 = top - 0.16; m.use(G);
      rail(m, f, s0, s1, y1, [[0, d - c], [0.02, d - 0.14], [0.14, d - 0.14], [0.16, d - c]]);
    }
    for (let i = Math.floor((s0 - off) / cw + 1e-6); off + i * cw < s1 - 0.01; i++) {
      const x0 = Math.max(s0, off + i * cw), x1 = Math.min(s1, off + (i + 1) * cw);
      if (x1 - x0 < 0.01) continue;
      const q = rngOf(r * 977 + i * 13); m.use(q.pick(set));
      if (x1 - x0 < 0.2 || y1 - y0 < 0.2) { m.rect(f, x0, y0, x1, y1, d); continue; }
      const o = d + q.range(0, 0.015), e = d - c;
      const P = (s: number, h: number, z: number) => at(f, s, h, z);
      m.rect(f, x0 + c, y0 + c, x1 - c, y1 - c, o);
      m.quad(P(x0, y0, e), P(x1, y0, e), P(x1 - c, y0 + c, o), P(x0 + c, y0 + c, o));
      m.quad(P(x1, y0, e), P(x1, y1, e), P(x1 - c, y1 - c, o), P(x1 - c, y0 + c, o));
      m.quad(P(x1, y1, e), P(x0, y1, e), P(x0 + c, y1 - c, o), P(x1 - c, y1 - c, o));
      m.quad(P(x0, y1, e), P(x0, y0, e), P(x0 + c, y0 + c, o), P(x0 + c, y1 - c, o));
    }
  }
}
