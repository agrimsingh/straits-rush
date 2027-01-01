import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { coat, xz } from './kit';

// Local plan axes: s runs SW along Shenton Way from the north corner of the podium, d points out toward Shenton Way.
export const G = frameOn([-259.6, 360.3], [-311, 444]);
export const P = (s: number, d: number): Vec2 => xz(G, s, d);
export const W = (s: number, d: number, y: number): Vec3 => at(G, s, y, d);
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(P(...a), P(...b));
export const ring = (pts: Vec2[]): Vec2[] => orient(pts.map(([s, d]) => P(s, d)));
export const box = (s0: number, d0: number, s1: number, d1: number): Vec2[] => ring([[s0, d0], [s1, d0], [s1, d1], [s0, d1]]);

// Heights above ground.
export const FLOOR = 0.15, SOFFIT = 6.2, FASCIA = 8.6, DECK = 29, CP = (DECK - FASCIA) / 6;
export const L9 = 35, FL = 3.4, WELL = 4;
/** Apex heights of the two crowns. */
export const TOP1 = 214, TOP2 = 172;
/** Floor height of level l (9 and up). */
export const Y = (l: number) => (l <= 24 ? L9 + (l - 9) * FL : l <= 26 ? L9 + 15 * FL + (l - 24) * WELL : L9 + 15 * FL + 2 * WELL + (l - 26) * FL);
export const BRIDGES = [16, 24, 33];

export const LEN = 98, DEP = 30.3;
/** Podium outline, left to right seen from outside, starting on Shenton Way. The Boon Tat end bows outward. */
function podium(): Vec2[] {
  const pts: Vec2[] = [[5, 0], [LEN, 0], [LEN, -DEP], [6.5, -DEP], [6.5, -26.5]];
  // Bowed end: from (6.5,-26.5) round to (5,0).
  const n = 12;
  for (let i = 0; i < n; i++) {
    const t = i / n, a = Math.PI * (0.5 - t);
    const c = Math.cos(a), sn = Math.sin(a);
    const s = 5.2 - 5.2 * Math.pow(c, 0.55), d = -13.25 - 13.25 * Math.sign(sn) * Math.pow(Math.abs(sn), 0.8);
    pts.push([s, d]);
  }
  return pts;
}
export const PODIUM = podium();

export interface Skin { tints: Hex[]; bar: Hex; refl: number }
// The glass shader mutes tints, so these are stronger than the champagne and blue-grey measured in photos.
export const GOLD: Skin = { tints: ['#b88c48', '#b88c48', '#b48844', '#bc904e', '#b68a46'], bar: '#6e5a3a', refl: 0.7 };
export const SILVER: Skin = { tints: ['#4e6c84', '#4e6c84', '#4c6a80', '#527088', '#506e86'], bar: '#46505a', refl: 0.34 };
export const SMOKE: Skin = { tints: ['#1e242c'], bar: '#262a2e', refl: 0.35 };
export const WARM: Hex = '#ffd2a0';

export const M = {
  slab: { ...coat('#d4cec2', 0.75), wear: 0.2 },
  under: coat('#c2bcae', 0.85),
  white: coat('#d0d0ca', 0.7),
  whiteIn: coat('#b8b8b2', 0.7),
  fin: coat('#c8c8c2', 0.5),
  rail: { ...coat('#6e7274', 0.55), metal: 0.3 },
  void: coat('#22252a', 0.9),
  lattice: { ...coat('#c4b498', 0.6), metal: 0.15, ao: 1.3 },
  roof: { mat: 'roof', tint: '#7a7a78' },
  terrace: { mat: 'timber', tint: '#8a6a50', detail: 0.6 },
  paving: { mat: 'granite', tint: '#a09c94', detail: 0.6, wear: 0.15 },
  hedge: { mat: 'foliage', tint: '#3a4c28', ao: 1.3, rough: 0.85 },
  water: { mat: 'spandrel', tint: '#2c9cc8', rough: 0.14, glow: 0.3, glowColor: '#60c0e8' },
  mesh: { mat: 'perforated', tint: '#8a8070', scale: 1.5, rough: 0.6, metal: 0.3 },
  mesh2: { mat: 'perforated', tint: '#6e685e', scale: 1.5, rough: 0.6, metal: 0.3 },
  frame: { ...coat('#7a7266', 0.6), metal: 0.3 },
  marble: { mat: 'granite-polished', tint: '#2a2c30', detail: 0.7, rough: 0.22 },
  steel: { mat: 'steel-brushed', tint: '#b4b4b2', rough: 0.42 },
} satisfies Record<string, HeroSurface>;

/** One straight piece of a bowed face. */
export interface Seg { f: HeroFrame; a: Vec2; b: Vec2; u0: number; u1: number; i: number }
export interface Side { segs: Seg[]; len: number; skin: Skin; base: HeroFrame }

/** A face from a to b whose middle bows outward by `bow` between the first and last cut; the end pieces stay straight. */
export function side(a: Vec2, b: Vec2, bow: number, skin: Skin, cuts: number[]): Side {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), t: Vec2 = [dx / len, dy / len], n: Vec2 = [-t[1], t[0]];
  const c0 = cuts[0], c1 = cuts[cuts.length - 1];
  const pt = (u: number): Vec2 => {
    const q = Math.min(1, Math.max(0, (u - c0) / (c1 - c0))), o = bow * Math.sin(Math.PI * q);
    return [a[0] + t[0] * u + n[0] * o, a[1] + t[1] * u + n[1] * o];
  };
  const us = [0, ...cuts, len];
  const segs = us.slice(0, -1).map((u, i) => ({ f: F(pt(u), pt(us[i + 1])), a: pt(u), b: pt(us[i + 1]), u0: u, u1: us[i + 1], i }));
  return { segs, len, skin, base: F(a, b) };
}
