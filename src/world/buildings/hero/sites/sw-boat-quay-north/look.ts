// Surfaces and colours for 76-85 Boat Quay, sampled from the reference photos.
import { hexToRgb, rgbToHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.65, glow: 0.55, sign: 0.55, light: 0.65 };

/** Pull a colour part of the way toward its own grey. */
export function calm(c: Hex, k = 0.15): Hex {
  const [r, g, b] = hexToRgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(r + (l - r) * k, g + (l - g) * k, b + (l - b) * k);
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const plaster = (tint: Hex, wear = 0.3): HeroSurface => ({ mat: 'plaster', tint, wear });
/** Older, mottled lime plaster for party walls, rears and the plainer houses. */
export const lime = (tint: Hex, wear = 0.45): HeroSurface => ({ mat: 'plaster-rough', tint, wear });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.18, ...o });
/** Painted joinery. Windows draw their panelled infill in boards of the same colour. */
export const joinery = (tint: Hex, wear = 0.25): HeroSurface => ({ mat: 'paint', tint, wear, rough: 0.55 });
export const boards = (m: HeroSurface): HeroSurface => ({ ...m, mat: 'timber-painted', scale: 1.3 });
export const cladding = (tint: Hex, rough = 0.35): HeroSurface => ({ mat: 'panel', tint, rough });
export const clay = (tint: Hex, wear = 0.4): HeroSurface => ({ mat: 'clay-roof', tint, wear });
export const cloth = (tint: Hex): HeroSurface => ({ mat: 'fabric', tint, scale: 2, wear: 0.35 });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.25 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e9e2d4'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Interior surface with a little fill so rooms read by day. */
export const inner = (mat: HeroMat, tint: Hex, glow = 0.06, glowColor: Hex = '#ffd2a0'): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor, wear: 0 });
/** The same wall where rain and splash have marked it. */
export const weathered = (m: HeroSurface, more = 0.4): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, 0.975), wear: Math.min(1, (m.wear ?? 0.15) + more) });

export const C = {
  white: '#e3e1db' as Hex, charcoal: '#4a4345' as Hex, charcoal2: '#575150' as Hex,
  frame: '#2c2a2b' as Hex, maroon: '#87524a' as Hex, clay: '#b0623e' as Hex, clay2: '#a35a3c' as Hex, clay3: '#b86a44' as Hex,
  wine: '#6a3c4a' as Hex, blue: '#41709c' as Hex, green: '#66875f' as Hex, jade: '#4a7564' as Hex,
};

export const M = {
  white: plaster(C.white, 0.25),
  trim: plaster('#e9e7e1', 0.2),
  rear: lime('#d4d0c8', 0.55),
  dark: S('steel-dark', C.frame, { rough: 0.45 }),
  iron: paint('#26272a', { rough: 0.45, metal: 0.4 }),
  steel: S('aluminium', '#9a9c9e', { rough: 0.35 }),
  glass: { mat: 'glass-clear', tint: '#d6e2e2', rough: 0.06 } as HeroSurface,
  deck: S('roof', '#77736e', { wear: 0.45 }),
  soffit: S('timber-painted', '#6a5040', { wear: 0.3 }),
  gutter: paint('#d2d0ca', { wear: 0.3 }),
  leaf: S('foliage', '#4e6a36'),
  leaf2: S('foliage', '#3e5830'),
  void: paint('#1c1b1b', { ao: 0.6 }),
};
