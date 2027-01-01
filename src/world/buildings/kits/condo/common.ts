import { wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { mixHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Hex, Material, Params, Part, Vec2 } from '../../core/types';
import type { Style } from './styles';

export const FOLIAGE: Hex[] = ['#4a5e36', '#566a3c', '#3f5230', '#61733f'];
export const WARM: Hex = '#ffc98c';

/** Resolved look of one part. */
export interface Look {
  ctx: BuildCtx; part: Part; p: Params; st: Style; lod: number;
  wallM: Material; trimM: Material; railC: Hex;
  balc: number; share: number; rail: string; ac: number; green: number; sky: number;
  fh: number; bay: number; skin: string;
  seed: number;
  S: Slots;
  /** triangles this part may still spend on optional relief */
  left: () => number;
  /** model deep relief on this part */
  rich: boolean;
}
export interface Slots { win: number; acc: number; balc: number; door: number; core: number; ac: number; bay: number }

export const num = (p: Params, k: string, d: number) => (typeof p.x[k] === 'number' ? (p.x[k] as number) : d);
export const str = (p: Params, k: string, d: string) => (typeof p.x[k] === 'string' ? (p.x[k] as string) : d);

/** Fast deterministic hash in [0,1). */
export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 17, 0x165667b1) ^ Math.imul((c | 0) + 91, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const tint0 = (st: Style) => st === 'luxury' || st === 'modern';

export function makeSlots(ctx: BuildCtx, p: Params, st: Style, fh: number, bay: number, rail: string, deep = false): Slots {
  const lux = st === 'luxury', glow = p.glowMode === 'edges' || p.glowMode === 'bands' ? p.glowMode : 'none';
  const glaze: Partial<FacadeSpec> = p.mat === 'glass' ? { panelVar: 0.35, reflect: 1.5, wobble: 0.4, blinds: 0.4, zone: 2, emit: 0.85, frameW: 1.8 } : tint0(st) ? { panelVar: 0.25 } : {};
  const f = (o: Partial<FacadeSpec>) => ctx.spec(p, { floor: fh, bay, glowMode: glow, ...glaze, ...o });
  const glassRail = rail === 'glass', wall = p.wall, tint = lux || st === 'modern', wm = p.mat === 'glass' ? 'concrete' : wallMaterial(p.mat);
  // Slots are registered on first use so unused variants cost nothing.
  const defs: Record<keyof Slots, () => number> = {
    win: () => (p.pattern === 'blank' ? f({ pattern: 'punched', win: [0.4, 0.5] }) : !tint && p.glowMode === glow && p.floor === fh && p.bay === bay ? ctx.spec(p) : f({})),
    acc: () => f({ ...(lux && p.fins[1] > 0 && { pattern: 'fins' as const, frame: p.accent }), wall: p.accent, trim: mixHex(p.accent, p.trim, 0.25), mat: tint ? 'metal' : wallMaterial(p.mat) }),
    balc: () => f({ pattern: 'balcony', win: [0.92, 0.8], sill: 0.16, group: 1, split: [3, 1], recess: 1.6, blinds: lux ? 0.2 : 0.5,
      mat: glassRail && lux ? 'metal' : wm, balustrade: glassRail ? 'glass' : 'solid', trim: lux ? mixHex(p.trim, p.glass, 0.2) : p.trim }),
    door: () => f({ ...(deep && { autoRelief: false, rooms: p.interior === 'hotel' ? 'hotel' as const : 'home' as const }), pattern: lux && !deep ? 'mullion' : 'grid', win: [0.92, 0.86], sill: 0.08, group: 1, split: [3, 1], recess: 0.05, blinds: lux ? 0.2 : 0.5, wall: st === 'classic' ? wall : mixHex(wall, '#55585a', 0.3), glowMode: 'none' }),
    core: () => f({ pattern: 'punched', wall: tint ? p.accent : wall, trim: tint ? mixHex(p.accent, p.trim, 0.2) : wall, win: [0.22, 0.42], sill: 0.35, group: 1, split: [1, 1], lit: 0.06, blinds: 0, glowMode: 'none' }),
    ac: () => f({ pattern: 'louvre', frame: mixHex(st === 'classic' ? p.trim : p.frame, '#9a9c9c', 0.45), glowMode: 'none' }),
    bay: () => f({ pattern: 'grid', win: [0.96, 0.66], sill: 0.16, group: 1, split: [3, 1], recess: 0.08, wall: st === 'classic' ? p.trim : p.accent }),
  };
  const out = {} as Slots;
  for (const k of Object.keys(defs) as (keyof Slots)[]) {
    let v = -1;
    Object.defineProperty(out, k, { get: () => (v < 0 ? (v = defs[k]()) : v) });
  }
  return out;
}

/** Facade strip fitted to whole bays, with per-strip offset so lighting differs. */
export function strip(L: Look, f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d = 0, off = 0, aoLo = 1, aoHi = 1, n = 0) {
  const w = s1 - s0; if (w < 0.05 || h1 - h0 < 0.05) return;
  const k = ((n || Math.max(1, Math.round(w / bay))) * bay) / w;
  L.ctx.g.facade(slot); L.ctx.g.rect(f, s0, h0, s1, h1, d, [off * bay - s0 * k, 0, k], aoLo, aoHi);
}

/** Quad in frame space from (s,h,d) corners. */
export function q(L: Look, f: Frame, a: number[], b: number[], c: number[], d: number[], ao?: [number, number, number, number]) {
  L.ctx.g.quad(at(f, a[0], a[1], a[2]), at(f, b[0], b[1], b[2]), at(f, c[0], c[1], c[2]), at(f, d[0], d[1], d[2]), ao);
}
/** Vertical side faces. dir -1 faces left, +1 faces right. */
export function side(L: Look, f: Frame, s: number, h0: number, h1: number, d0: number, d1: number, dir: number, ao = 0.75) {
  if (dir < 0) q(L, f, [s, h0, d0], [s, h0, d1], [s, h1, d1], [s, h1, d0], [ao, 1, 1, ao]);
  else q(L, f, [s, h0, d1], [s, h0, d0], [s, h1, d0], [s, h1, d1], [1, ao, ao, 1]);
}
export function flat(L: Look, f: Frame, s0: number, s1: number, h: number, d0: number, d1: number, up: boolean, ao = 0.7) {
  if (up) q(L, f, [s0, h, d1], [s1, h, d1], [s1, h, d0], [s0, h, d0], [1, 1, ao, ao]);
  else q(L, f, [s0, h, d0], [s1, h, d0], [s1, h, d1], [s0, h, d1], [ao * 0.75, ao * 0.75, 0.85, 0.85]);
}


export const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
/** Signed turn from edge a to b: >0 concave. */
export const turn = (a: Edge, b: Edge) => a.t[0] * b.t[1] - a.t[1] * b.t[0];
