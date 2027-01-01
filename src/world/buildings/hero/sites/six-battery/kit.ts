import { at, frameOn, SIDES, type HeroFrame, type HeroMesh, type HeroSurface } from '../../api';
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { plainStone } from './look';

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const TOWER: Vec2[] = [[-138.5, -256.6], [-129.3, -249.8], [-108.4, -259.4], [-103.9, -304.5], [-114, -311.2], [-134.4, -302]];
export const CANOPY: Vec2[] = [[-129.3, -249.8], [-125.2, -246.4], [-109.4, -253.6], [-108.4, -259.4]];
export const WEST: Vec2[] = [[-164.2, -234.4], TOWER[1], TOWER[0], TOWER[5], [-165.8, -287.5], [-169.5, -236.9]];
export const EAST: Vec2[] = [[-87.8, -268.7], [-108.3, -314.2], TOWER[4], TOWER[3], TOWER[2]];

// Heights fitted to a posed photograph of the north and west faces, scaled to the 174 m roof.
export const SHAFT0 = 17.05, FLOOR = 3.8, FLOORS = 38, SILL = 0.95, GLASS_H = 1.95;
/** The top storey sits higher and has taller glass; a 10.5 m granite crown stands above it. */
const TOP_LIFT = 0.25, TOP_GLASS = 2.6;
export const sillAt = (fl: number) => SHAFT0 + SILL + fl * FLOOR + (fl === FLOORS - 1 ? TOP_LIFT : 0);
export const headAt = (fl: number) => sillAt(fl) + (fl === FLOORS - 1 ? TOP_GLASS : GLASS_H);
export const PARAPET = 172.1, TOP = 174;
/** Base of the tower: head of the lobby openings and the ribbon window above them. */
export const LOBBY_H = 7.7, RIBBON0 = 9.9, RIBBON1 = 12.0;

/** Bays per face: SW chamfer, south, east, NE chamfer, north, west. */
export const BAYS = [1, 2, 4, 1, 2, 4];
export function bays(f: HeroFrame, i: number): Vec2[] {
  const n = BAYS[i], edge = n === 1 ? 1.15 : n === 2 ? 1.35 : 1.5, pier = n === 2 ? 1.45 : 1.55;
  const w = (f.len - 2 * edge - (n - 1) * pier) / n;
  return Array.from({ length: n }, (_, b) => { const s = edge + b * (w + pier); return [s, s + w] as Vec2; });
}

export const STONE: HeroSurface = plainStone(0);
export const STONE_D: HeroSurface = plainStone(0, 0.8, { ao: 0.85 });
export const STONE_L: HeroSurface = plainStone(0, 1.06);
export const FRAME: HeroSurface = { mat: 'steel-dark', tint: '#3a332d', rough: 0.4 };
export const DARK: HeroSurface = { mat: 'steel-dark', tint: '#2b2a29' };
export const ALU: HeroSurface = { mat: 'aluminium', tint: '#c3c8cc' };
export const GLASS_TINT: Hex = '#5c8a7e';
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c9d6d4' };
export const lamp = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Fitting that is on by day too. */
export const bulb = (glowColor: Hex, glow = 1, tint: Hex = '#e8e4dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor, indoor: 0.8 });
/** Interior finish lit by baked interior lights. */
export const inner = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint, indoor: 1 });

export const ALL = SIDES.all, OUT = SIDES.outer | SIDES.bottom, SHELL = 1 | 4 | 8, FIN = 1 | 4 | 8 | 16 | 32;

export const frames = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];
export const P2 = (f: HeroFrame, s: number, d: number): Vec2 => xz(at(f, s, 0, d));
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mix2 = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const y3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
export const rngOf = (k: number) => new Rng(Math.imul(k + 17, 0x9e3779b1) ^ 0x51ab);

/** Frame shifted along s and d. */
export const shift = (f: HeroFrame, s: number, d: number, len = f.len - s): HeroFrame => ({ o: P2(f, s, d), t: f.t, n: f.n, len });

/** Triangle facing toward `hint`. */
export function tri(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, hint: Vec3) {
  if (dot(cross(sub(b, a), sub(c, a)), hint) < 0) m.poly([a, c, b]); else m.poly([a, b, c]);
}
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
