import { at, frameOn, SIDES, type HeroFrame, type HeroMesh, type HeroRoom, type HeroSurface, type HeroWindow } from '../../api';
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const DARK: HeroSurface = { mat: 'steel-dark', tint: '#2b2a29' };
export const ALU: HeroSurface = { mat: 'aluminium', tint: '#c3c8cc' };
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c9d6d4' };
export const lamp = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Fitting that is on by day too. */
export const bulb = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor, indoor: 0.8 });
/** Interior finish lit by baked interior lights. */
export const inner = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint, indoor: 1 });

export const ALL = SIDES.all, SHELL = 1 | 4 | 8;

export const frames = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];
export const P2 = (f: HeroFrame, s: number, d: number): Vec2 => xz(at(f, s, 0, d));
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const y3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
export const rngOf = (k: number) => new Rng(Math.imul(k + 17, 0x9e3779b1) ^ 0x51ab);

function quadTo(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, hint: Vec3) {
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

export interface Unit { room: HeroRoom; kelvin: number; glow: Hex; wall: Hex; floor: Hex; depth: number; name?: string }

/** Shell of a room behind the opening [s0,s1] at depth d. */
export function shell({ m }: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface) {
  const e = d - depth, P = (s: number, h: number, q: number) => at(f, s, h, q);
  m.use(wall); m.rect(f, s0, h0, s1, h1, e);
  m.quad(P(s0, h0, d), P(s0, h0, e), P(s0, h1, e), P(s0, h1, d));
  m.quad(P(s1, h0, e), P(s1, h0, d), P(s1, h1, d), P(s1, h1, e));
  m.use(floor); m.quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, e), P(s0, h0, e));
  m.use(ceil); m.quad(P(s0, h1, e), P(s1, h1, e), P(s1, h1, d), P(s0, h1, d));
}

/** Mullioned glazing with an optional pair of doors. */
export function glazing({ m }: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, door = -1, pitch = 1.6, frame: HeroSurface = DARK) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n, tr = h0 + 2.9;
  m.use(CLEAR); m.rect(f, s0, h0, s1, h1, d);
  m.use(frame);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; m.box(f, s - 0.04, h0, d - 0.1, s + 0.04, h1, d + 0.06, SHELL); }
  m.box(f, s0, h0, d - 0.08, s1, h0 + 0.12, d + 0.05, 1 | 16);
  m.box(f, s0, h1 - 0.1, d - 0.08, s1, h1, d + 0.05, 1 | 32);
  if (h1 - tr > 0.6) m.box(f, s0, tr, d - 0.08, s1, tr + 0.08, d + 0.05, 1 | 16 | 32);
  if (door >= 0) doors(m, f, door, h0, d, frame);
}

export function doors(m: K['m'], f: HeroFrame, c: number, h0: number, d: number, frame: HeroSurface = DARK) {
  m.use(frame);
  for (const o of [-1.1, 0, 1.1]) m.box(f, c + o - 0.05, h0, d - 0.06, c + o + 0.05, h0 + 2.6, d + 0.08, SHELL);
  m.box(f, c - 1.15, h0 + 2.6, d - 0.06, c + 1.15, h0 + 2.72, d + 0.08, 1 | 16 | 32);
  m.box(f, c - 1.1, h0, d - 0.05, c + 1.1, h0 + 0.18, d + 0.07, 1 | 16);
  m.use({ mat: 'steel-brushed' });
  for (const o of [-0.16, 0.16]) {
    m.box(f, c + o - 0.02, h0 + 0.7, d + 0.14, c + o + 0.02, h0 + 1.9, d + 0.18, ALL);
    for (const h of [0.85, 1.7]) m.box(f, c + o - 0.015, h0 + h, d, c + o + 0.015, h0 + h + 0.03, d + 0.14, 4 | 8 | 16 | 32);
  }
}

function table({ m }: K, f: HeroFrame, s: number, h: number, d: number, r: Rng, top: HeroSurface, seat: HeroSurface) {
  const [x, z] = P2(f, s, d), round = r.chance(0.5);
  m.use(top);
  if (round) m.cyl(x, z, 0.5, h + 0.72, h + 0.76, 10); else m.box(f, s - 0.6, h + 0.72, d - 0.4, s + 0.6, h + 0.76, d + 0.4, ALL);
  m.use(inner('paint', '#2b2a29')); m.cyl(x, z, 0.04, h, h + 0.72, 5, 0.04, false); m.cyl(x, z, 0.25, h, h + 0.03, 6);
  m.use(seat);
  for (const o of [-1, 1]) {
    const c = s + o * 0.85;
    m.box(f, c - 0.22, h + 0.42, d - 0.22, c + 0.22, h + 0.48, d + 0.22, 31);
    m.box(f, c + o * 0.2 - 0.03, h + 0.48, d - 0.22, c + o * 0.2 + 0.03, h + 0.9, d + 0.22, 31);
    m.box(f, c - 0.03, h, d - 0.03, c + 0.03, h + 0.42, d + 0.03, 15);
  }
}

export function planter({ m }: K, f: HeroFrame, s: number, h: number, d: number, r: Rng, size = 1, inside = false) {
  const [x, z] = P2(f, s, d), S = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => (inside ? inner(mat, tint) : { mat, tint });
  m.use(S('concrete', '#4a4744')); m.cyl(x, z, 0.35 * size, h, h + 0.6 * size, 12, 0.45 * size, false);
  m.use(S('soil', '#4a3a2c')); m.cyl(x, z, 0.43 * size, h + 0.5 * size, h + 0.55 * size, 12);
  m.use(S('timber', '#5a4634')); m.cyl(x, z, 0.04, h + 0.5 * size, h + 1.6 * size, 5, 0.03, false);
  for (let i = 0; i < 5; i++) {
    m.use(S('foliage', r.pick(['#3f6a2a', '#4d7a30', '#355c26'])));
    leaves(m, [x + r.range(-0.25, 0.25) * size, h + (1.2 + r.range(0, 0.7)) * size, z + r.range(-0.25, 0.25) * size], 0.4 * size, r, 16, 0.22 * size);
  }
}

/** One ground-floor tenancy: modelled at LOD0, an interior-mapped pane beyond. */
export function unit(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, u: Unit, seed: number) {
  const { m, lod } = k;
  if (lod > 0) { m.pane(f, s0, h0, s1, h1, d, { room: u.room, lit: 0.9, kelvin: u.kelvin, depth: u.depth, seed, tint: '#9aa8a6', reflect: 0.2 }); return; }
  const r = rngOf(seed), e = d - u.depth, W = s1 - s0, c = (s0 + s1) / 2;
  const I = inner;
  shell(k, f, s0, s1, h0, h1, d, u.depth, I('plaster', u.wall), I('limestone', u.floor), I('plaster', '#a89884'));
  glazing(k, f, s0, s1, h0, h1, d, c);
  // Ceiling slats and light lines.
  m.use(I('timber', '#8a6444'));
  for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.6) m.box(f, s, h1 - 0.25, e + 0.3, s + 0.08, h1, d - 0.4, 4 | 8 | 32);
  m.use(bulb(u.glow, 1.1));
  for (let q = d - 1.2; q > e + 0.5; q -= 2.4) m.box(f, s0 + 0.6, h1 - 0.3, q - 0.05, s1 - 0.6, h1 - 0.26, q + 0.05, 32 | 1);
  // Back bar with lit shelving.
  const bw = Math.min(W - 2, 6);
  if (u.room === 'restaurant') {
    // Lit arch over the bar.
    m.use(bulb(u.glow, 1.2));
    const R = bw / 2, base = h0 + 3.1, rise = Math.min(1.4, h1 - base - 0.5);
    for (let i = 0; i < 14; i++) {
      const A = (j: number, o: number) => at(f, c - Math.cos((j / 14) * Math.PI) * (R + o), base + Math.sin((j / 14) * Math.PI) * (rise + o), e + 0.08);
      m.quad(A(0 + i, -0.08), A(i + 1, -0.08), A(i + 1, 0.08), A(i, 0.08));
    }
  }
  m.use(I('timber', '#6e4c34')); m.box(f, c - bw / 2, h0, e + 1.2, c + bw / 2, h0 + 1.05, e + 1.9, 1 | 4 | 8);
  m.use(I('marble', '#d8d0c4')); m.box(f, c - bw / 2 - 0.05, h0 + 1.05, e + 1.15, c + bw / 2 + 0.05, h0 + 1.12, e + 2, 31);
  m.use(I('plaster', '#d8c8b0')); m.rect(f, c - bw / 2, h0 + 1.3, c + bw / 2, h0 + 3.1, e + 0.03);
  for (let row = 0; row < 3; row++) {
    const h = h0 + 1.4 + row * 0.55;
    m.use(I('timber', '#5a3e2a')); m.box(f, c - bw / 2, h, e, c + bw / 2, h + 0.05, e + 0.35, 1 | 16 | 32);
    for (let s = c - bw / 2 + 0.2; s < c + bw / 2 - 0.2; s += r.range(0.18, 0.4)) {
      m.use(I('paint', r.pick(['#7a2e22', '#2f5a3a', '#c9a060', '#e0d8c8', '#3a4a6a'])));
      m.box(f, s, h + 0.05, e + 0.1, s + 0.1, h + 0.05 + r.range(0.2, 0.38), e + 0.22, SHELL | 16);
    }
  }
  const food = u.room === 'restaurant' || u.room === 'cafe';
  const top = I('timber', r.pick(['#9a7048', '#5c4030', '#b89a78'])), seat = I('fabric', r.pick(['#7a3b2e', '#3d5a55', '#8a7a60', '#4a4a50']));
  if (food) {
    for (let q = d - 1.6; q > e + 3; q -= 2.3) for (let s = s0 + 1.6; s < s1 - 1.4; s += 2.8) {
      if (Math.abs(s - c) < 1.3 && q > d - 2) continue;
      table(k, f, s, h0, q, r, top, seat);
      const [x, z] = P2(f, s, q);
      m.use(DARK); m.cyl(x, z, 0.01, h0 + 2.5, h1 - 0.2, 3, 0.01, false);
      m.use(bulb(u.glow, 1.4)); m.cyl(x, z, 0.22, h0 + 2.3, h0 + 2.55, 8, 0.08);
    }
    m.use(seat); m.box(f, s0, h0, e + 2.5, s0 + 0.6, h0 + 0.45, d - 1, 31); m.box(f, s0, h0 + 0.45, e + 2.5, s0 + 0.15, h0 + 1.1, d - 1, 31);
  } else {
    for (let s = s0 + 1.5; s < s1 - 1.2; s += 2.6) {
      if (Math.abs(s - c) < 1.2) continue;
      m.use(I('marble', '#cfc8bc')); m.box(f, s - 0.7, h0, d - 3.4, s + 0.7, h0 + 0.9, d - 2.6, 31);
      m.use(seat); m.box(f, s - 0.3, h0 + 0.9, d - 3.2, s + 0.3, h0 + 1.3, d - 2.8, 31);
    }
    for (const side of [0, 1]) for (let row = 0; row < 4; row++) {
      const a = side ? s1 - 0.4 : s0, h = h0 + 0.5 + row * 0.5;
      m.use(I('paint', '#d8d4cc')); m.box(f, a, h, e + 2.5, a + 0.4, h + 0.04, d - 1, 31);
      for (let q = e + 2.7; q < d - 1.4; q += 0.7) { m.use(I('paint', r.pick(['#a33a30', '#d0a040', '#3a6a8a', '#e8e4dc']))); m.box(f, a + 0.05, h + 0.04, q, a + 0.35, h + 0.34, q + 0.45, 1 | 4 | 8 | 16); }
    }
  }
  if (u.name) {
    m.use(DARK); m.box(f, c - 2.6, h1 - 0.95, d, c + 2.6, h1 - 0.2, d + 0.15, 61);
    m.sign(f, c - 2.4, h1 - 0.85, c + 2.4, h1 - 0.3, d + 0.17, { text: u.name, color: '#f3e6cc', glow: 1, font: 'sans', weight: 600 });
  }
  for (const t of [0.3, 0.7]) m.light({ pos: at(f, s0 + W * t, h0 + 3.6, d - u.depth * (t < 0.5 ? 0.35 : 0.65)), color: u.glow, intensity: 0.9, range: 13 });
  m.light({ pos: at(f, c, h0 + 3.2, d + 1.0), color: u.glow, intensity: 0.8, range: 9 });
}

/** Smooth round strut between two points. */
export function tube(m: HeroMesh, a: Vec3, b: Vec3, r0: number, r1 = r0, seg = 12) {
  const t = norm(sub(b, a)), L = Math.hypot(...sub(b, a));
  let u = cross(t, [0, 1, 0]); if (Math.hypot(...u) < 1e-3) u = [1, 0, 0];
  u = norm(u); const v = cross(t, u);
  // One face per facet so baked light samples stay outside the shell.
  const N = (i: number) => { const q = (i / seg) * Math.PI * 2; return add(add([0, 0, 0], u, Math.cos(q)), v, Math.sin(q)); };
  const w = (Math.PI * 2 * r0) / seg;
  for (let i = 0; i < seg; i++) {
    const n0 = N(i), n1 = N(i + 1);
    m.raw([add(a, n0, r0), add(b, n0, r1), add(a, n1, r0), add(b, n1, r1)], [n0, n0, n1, n1], [[i * w, 0], [i * w, L], [(i + 1) * w, 0], [(i + 1) * w, L]], [0, 2, 3, 0, 3, 1]);
  }
}

/** Glass balustrade with a handrail. */
export function rail({ m, lod }: K, f: HeroFrame, s0: number, s1: number, h: number, d: number, frame: HeroSurface = ALU) {
  if (lod === 2) return;
  m.use(frame); m.box(f, s0, h + 1.05, d - 0.04, s1, h + 1.12, d + 0.04, lod ? 1 : 1 | 2 | 16 | 32);
  if (lod) return;
  for (let s = s0; s <= s1 + 0.01; s += (s1 - s0) / Math.max(1, Math.round((s1 - s0) / 2))) m.box(f, s - 0.03, h, d - 0.03, s + 0.03, h + 1.05, d + 0.03, 15);
  m.use(CLEAR); m.rect(f, s0, h + 0.1, s1, h + 1.05, d);
}

/** Rooftop chiller with fans. */
export function chiller({ m, lod }: K, f: HeroFrame, s: number, h: number, d: number, w = 5, dep = 2.6) {
  const body: HeroSurface = { mat: 'aluminium', tint: '#9a9d9e' };
  if (lod === 2) { m.use(body); m.box(f, s - w / 2, h, d - dep / 2, s + w / 2, h + 2.2, d + dep / 2); return; }
  m.use({ mat: 'louvre', tint: '#6f7273' }); m.box(f, s - w / 2, h, d - dep / 2, s + w / 2, h + 2.2, d + dep / 2, 15);
  m.use(body); m.box(f, s - w / 2 - 0.05, h + 2.0, d - dep / 2 - 0.05, s + w / 2 + 0.05, h + 2.25, d + dep / 2 + 0.05, 31);
  const n = Math.max(1, Math.round(w / 2.4));
  for (let i = 0; i < n; i++) {
    const [x, z] = P2(f, s - w / 2 + (w * (i + 0.5)) / n, d);
    m.use(DARK); m.cyl(x, z, Math.min(1, dep / 2 - 0.2), h + 2.25, h + 2.6, lod ? 6 : 14);
  }
}

/** Split one room into panes with their own blind heights. */
export function panes(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, n: number, w: HeroWindow) {
  const r = rngOf((w.seed ?? 1) + 99), pw = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const b = w.blind ? Math.min(0.95, Math.max(0, w.blind + r.range(-0.15, 0.15))) : r.chance(0.1) ? r.range(0.2, 0.6) : 0;
    m.pane(f, s0 + i * pw, h0, s0 + (i + 1) * pw, h1, d, { ...w, blind: +b.toFixed(2), crop: [i / n, 0, (i + 1) / n, 1] });
  }
}

export interface Lobby { wall: Hex; floor: Hex; accent: Hex; glow?: Hex; desk?: Hex }
/** Furnished lobby behind clear glass. */
export function lobby(k: K, f: HeroFrame, s0: number, s1: number, fl: number, head: number, d: number, depth: number, o: Lobby, seed = 1) {
  const { m, lod } = k, glow = o.glow ?? '#ffd9ad';
  if (lod > 0) { m.pane(f, s0, fl, s1, head, d, { room: 'lobby', lit: 1, kelvin: 3200, depth, seed, tint: '#a8b0a8', reflect: 0.2, cell: [6, head - fl], litShare: 1 }); return; }
  const r = rngOf(seed), e = d - depth, c = (s0 + s1) / 2, W = s1 - s0, I = inner;
  shell(k, f, s0, s1, fl, head, d, depth, I('limestone', o.wall), { ...I('marble', o.floor), rough: 0.5 }, I('plaster', '#8f877c'));
  glazing(k, f, s0, s1, fl, head, d, c, 2);
  const bw = Math.min(W * 0.4, 8);
  m.use({ mat: 'limestone', tint: o.accent, glow: 0.05, glowColor: glow, indoor: 0.9, rough: 0.7 }); m.rect(f, c - bw / 2, fl, c + bw / 2, head - 0.3, e + 0.05);
  // Panel joints and a pair of lift doors in the feature wall.
  m.use(I('paint', '#2e2c2a'));
  for (let h = fl + 1.5; h < head - 0.5; h += 1.5) m.rect(f, c - bw / 2, h, c + bw / 2, h + 0.05, e + 0.07);
  for (let s = c - bw / 2 + bw / 4; s < c + bw / 2 - 0.1; s += bw / 4) m.rect(f, s, fl, s + 0.05, head - 0.3, e + 0.07);
  m.use(bulb(glow, 0.8)); for (const s of [c - bw / 2, c + bw / 2 - 0.08]) m.rect(f, s, fl, s + 0.08, head - 0.3, e + 0.09);
  if (W > 12) for (const s of [c - bw / 2 - 2.5, c + bw / 2 + 2.5]) { const [x, z] = P2(f, s, d - depth * 0.5); m.use(I('limestone', '#8a847c')); tube(m, [x, fl, z], [x, head, z], 0.45, 0.45, 14); }
  m.use(I('timber', o.desk ?? '#6a4a32'));
  for (let s = s0 + 0.4; s < s1 - 0.3; s += 0.35) if (Math.abs(s - c) > bw / 2 + 0.3) m.box(f, s, fl, e, s + 0.12, head, e + 0.12, SHELL);
  m.use(I('marble', '#ddd6ca')); bevel(m, f, c - bw / 2 + 0.8, fl, e + 2, c + bw / 2 - 0.8, fl + 1.1, e + 2.8, 0.15, 16);
  m.use(bulb(glow, 1)); m.rect(f, c - bw / 2 + 1, fl + 0.05, c + bw / 2 - 1, fl + 0.12, e + 2.81);
  m.use(bulb(glow, 1.1));
  for (let q = d - 1.5; q > e + 0.8; q -= 2.8) m.box(f, s0 + 0.8, head - 0.06, q - 0.08, s1 - 0.8, head, q + 0.08, 1 | 2 | 32);
  if (W > 12) for (const s of [s0 + 3.2, s1 - 3.2]) {
    const q = d - depth * 0.45;
    m.use(I('fabric', '#7d7468')); m.box(f, s - 1.8, fl, q - 1.4, s + 1.8, fl + 0.02, q + 1.4, 16);
    m.use(I('fabric', '#bdb09c'));
    m.box(f, s - 1.2, fl, q - 1.2, s + 1.2, fl + 0.42, q - 0.4, 31); m.box(f, s - 1.2, fl + 0.42, q - 1.2, s + 1.2, fl + 0.85, q - 1.0, 31);
    m.use(I('timber', '#5a3e2a')); m.box(f, s - 0.6, fl, q + 0.1, s + 0.6, fl + 0.4, q + 0.8, 31);
  }
  planter(k, f, s0 + 1, fl, d - 1.2, r, 1.2, true); planter(k, f, s1 - 1, fl, d - 1.2, r, 1.2, true);
  const n = Math.max(1, Math.round(W / 9));
  for (let i = 0; i < n; i++) m.light({ pos: at(f, s0 + (W * (i + 0.5)) / n, Math.min(head - 1, fl + 4.5), d - depth / 2), color: glow, intensity: 0.7, range: 14 });
  m.light({ pos: at(f, c, fl + 3.5, d + 2), color: glow, intensity: 0.7, range: 12, live: true });
}
