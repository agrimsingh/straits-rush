import { at, frameOn, SIDES, type HeroFrame, type HeroMesh, type HeroRoom, type HeroSign, type HeroSurface, type HeroWindow } from '../../api';
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const SW: Vec2 = [-350.1, -173.6], SE: Vec2 = [-327.1, -168.1], NE: Vec2 = [-319, -205.2], NW: Vec2 = [-339.5, -210.2];
export const PLAN: Vec2[] = [SW, SE, NE, NW];
/** Facade frames, s running left to right seen from outside. */
export const SOUTH = frameOn(SW, SE), EAST = frameOn(SE, NE), NORTH = frameOn(NE, NW), WEST = frameOn(NW, SW);

export const SHAFT0 = 10.8, FLOOR = 3.85, FLOORS = 17, SHAFT1 = SHAFT0 + FLOOR * FLOORS, TOP = 83, DECK = 81.6;

/** Smooth coated aluminium panel. Unlit 'emissive' avoids the scratched interim paint scan. */
const coat = (tint: Hex, rough: number): HeroSurface => ({ mat: 'emissive', tint, glow: 0, rough, wear: 0.06 });
export const CLAD: HeroSurface = coat('#a9acb2', 0.45);
export const CLAD_L: HeroSurface = { ...CLAD, tint: '#aeb1b7' };
export const CLAD_M: HeroSurface = { ...CLAD, tint: '#a4a7ad' };
export const CLAD_D: HeroSurface = { ...CLAD, tint: '#92959b', ao: 0.9 };
export const JOINT: HeroSurface = coat('#74777d', 0.6);
export const SILVER: HeroSurface = coat('#b0b5bd', 0.3);
export const SILVER_D: HeroSurface = coat('#a2a7af', 0.35);
export const FASCIA: HeroSurface = coat('#6f7277', 0.5);
export const GRANITE: HeroSurface = { mat: 'granite-polished', tint: '#3e3e42', rough: 0.25, wear: 0.05 };
export const GRANITE_D: HeroSurface = { mat: 'granite-polished', tint: '#2c2c2f', rough: 0.25, wear: 0.05 };
export const FRAME: HeroSurface = { mat: 'steel-dark', tint: '#3b4046', rough: 0.4 };
export const DARK: HeroSurface = { mat: 'steel-dark', tint: '#26272a' };
export const VOID: HeroSurface = { mat: 'concrete', tint: '#1d1e20', ao: 0.4 };
export const SPANDREL: HeroSurface = { mat: 'spandrel', tint: '#3a3f46' };
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c4d4d6' };
export const WARM: Hex = '#ffd6a6';
export const lamp = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Fitting that is on by day too. */
export const bulb = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor, indoor: 0.8 });
/** Interior finish lit by baked interior lights. */
export const inner = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint, indoor: 1 });

export const ALL = SIDES.all, OUT = SIDES.outer | SIDES.bottom, SHELL = 1 | 4 | 8, SOLID = 31;
export const frames = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];
export const P2 = (f: HeroFrame, s: number, d: number): Vec2 => xz(at(f, s, 0, d));
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const rngOf = (k: number) => new Rng(Math.imul(k + 17, 0x9e3779b1) ^ 0x51ab);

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

/** Smooth curved shell in a facade frame, from angle a0 to a1 (0 faces outward, positive toward +s).
 *  Emitted one strip per segment so baked light samples stay outside the curve. */
export function arc(m: HeroMesh, f: HeroFrame, s: number, d: number, r: number, h0: number, h1: number, a0: number, a1: number, seg: number, rows = 1) {
  const N = (a: number): Vec3 => [f.t[0] * Math.sin(a) + f.n[0] * Math.cos(a), 0, f.t[1] * Math.sin(a) + f.n[1] * Math.cos(a)];
  const P = (a: number, h: number) => at(f, s + Math.sin(a) * r, h, d + Math.cos(a) * r);
  for (let i = 0; i < seg; i++) {
    const p = a0 + ((a1 - a0) * i) / seg, q = a0 + ((a1 - a0) * (i + 1)) / seg, np = N(p), nq = N(q);
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const h = h0 + ((h1 - h0) * j) / rows;
      pos.push(P(p, h), P(q, h)); nrm.push(np, nq); uv.push([p * r, h], [q * r, h]);
      if (j < rows) { const k = j * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
    }
    m.raw(pos, nrm, uv, idx);
  }
}

/** Wall of cladding panels with slight tonal shifts. Gaps are left out because they alias at distance. */
export function panels(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, cw = 1.4, ch = 1.9, set: HeroSurface[] = [CLAD, CLAD, CLAD_L, CLAD_M], seed = 0) {
  const { m, lod } = k;
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  if (lod > 0) { m.use(set[0]); m.rect(f, s0, h0, s1, h1, d); return; }
  const nc = Math.max(1, Math.round((s1 - s0) / cw)), nr = Math.max(1, Math.round((h1 - h0) / ch)), w = (s1 - s0) / nc, h = (h1 - h0) / nr;
  const r = rngOf(seed + Math.round(s0 * 10) * 31 + Math.round(h0 * 10));
  for (let c = 0; c < nc; c++) for (let i = 0; i < nr; i++) {
    m.use(r.pick(set));
    m.rect(f, s0 + c * w, h0 + i * h, s0 + (c + 1) * w, h0 + (i + 1) * h, d);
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

/** Gold crown emblem of the Royal Group. (s, h) is the bottom centre. */
export function crownMark({ m, lod }: K, f: HeroFrame, s: number, h: number, size: number, d: number) {
  const gold: HeroSurface = { mat: 'paint', tint: '#e2a52a', rough: 0.35, glow: 0.9, glowColor: '#ffc04a' };
  const amber: HeroSurface = { ...gold, tint: '#c9841c', glow: 0.7 };
  const pale: HeroSurface = { ...gold, tint: '#f2cf78', glow: 1.1, glowColor: '#ffe0a0' };
  const shape = (pts: Vec2[], S: HeroSurface, o: number) => {
    const q = pts.map(([x, y]) => [s + x * size, h + y * size] as Vec2);
    m.use(S);
    if (lod === 0) slab(m, f, q, d + o * 0.5, d + 0.06 * size + o); else m.poly(q.map(([a, b]) => at(f, a, b, d + 0.1 + o)));
  };
  shape([[-0.22, 0.08], [-0.05, 0.3], [-0.3, 1.0], [-0.33, 0.4]], amber, 0);
  shape([[0.22, 0.08], [0.33, 0.4], [0.3, 1.0], [0.05, 0.3]], amber, 0);
  shape([[-0.22, 0.08], [-0.3, 0.3], [-0.52, 0.52], [-0.34, 0.2]], gold, 0.01);
  shape([[0.22, 0.08], [0.34, 0.2], [0.52, 0.52], [0.3, 0.3]], gold, 0.01);
  shape([[-0.2, 0.1], [0.2, 0.1], [0.16, 0.45], [0, 0.82], [-0.16, 0.45]], gold, 0.02);
  shape([[-0.2, 0.06], [0, 0], [0.2, 0.06], [0.14, 0.32], [0, 0.5], [-0.14, 0.32]], pale, 0.04);
}

/** Signage stretches to its quad, so size the quad to the text. (s, h) is the bottom centre. */
export function label(m: HeroMesh, f: HeroFrame, s: number, h: number, maxW: number, maxH: number, d: number, o: Omit<HeroSign, 'quad'>) {
  const per = o.font === 'serif' ? 1.0 : 0.85, n = [...o.text].reduce((t, ch) => t + (ch === ' ' ? 0.45 : /[I1.,]/.test(ch) ? 0.45 : per), 0);
  const cap = Math.min(maxH, maxW / n), w = cap * n;
  m.sign(f, s - w / 2, h, s + w / 2, h + cap, d, o);
  return cap;
}

/** "ROYAL GROUP / BUILDING" lock-up with the emblem on its left. (s, h) is the left end and baseline of the main line. */
export function lockup(k: K, f: HeroFrame, s: number, h: number, w: number, d: number, color: Hex = '#555963') {
  const { m } = k, cap = w / 10.45;
  crownMark(k, f, s - cap * 1.5, h - cap * 1.6, cap * 2.8, d);
  const o = d + 0.12 + cap * 0.06;
  label(m, f, s + w / 2, h, w, cap, o, { text: 'ROYAL GROUP', color, glow: 2.6, font: 'serif', weight: 700 });
  label(m, f, s + w / 2, h - cap * 1.05, w, cap * 0.75, o, { text: 'BUILDING', color, glow: 2.6, font: 'serif', weight: 700 });
}

interface Tenant { share: number; kelvin: number; level: number; room: HeroRoom }
const TENANTS: Tenant[] = (() => {
  const r = rngOf(1997), out: Tenant[] = [];
  const lit = [0.5, 0.05, 0.7, 0.08, 0.45, 0.05, 0.6, 0.1, 0.4, 0.05, 0.65, 0.05];
  for (let i = 0; out.length < FLOORS; i++) {
    const t: Tenant = { share: lit[i % lit.length], kelvin: r.pick([3000, 3500, 4000, 4200, 4600, 5000, 5500]), level: r.range(0.7, 1), room: r.pick<HeroRoom>(['office', 'office-open', 'office-open']) };
    for (let n = r.int(1, 2); n > 0; n--) out.push(t);
  }
  return out;
})();

/** Office behind one window; neighbours in a cluster tend to share a state. */
export function office(floor: number, face: number, cell: number, tint: Hex, reflect = 0.5): HeroWindow {
  const t = TENANTS[floor], r = rngOf(floor * 1000 + face * 200 + cell);
  const cluster = rngOf(floor * 1000 + face * 200 + 150 + Math.floor(cell / 3)).next();
  const on = cluster * 0.65 + r.next() * 0.35 < t.share, meeting = r.chance(0.12);
  return {
    room: meeting ? 'meeting' : t.room, tint, reflect, depth: 5,
    lit: on ? +(t.level * r.range(0.6, 1)).toFixed(2) : 0,
    kelvin: meeting ? 2900 : Math.min(5500, t.kelvin + r.int(-2, 2) * 100),
    blind: r.chance(0.6) ? 0 : +r.range(0.15, 0.85).toFixed(2),
    seed: floor * 131 + face * 37 + cell,
  };
}
