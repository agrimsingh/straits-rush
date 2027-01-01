// Surfaces and colours for 68-75 Boat Quay, sampled from the reference photos.
import { hexToRgb, rgbToHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.6, glow: 0.6, sign: 0.6, light: 0.65 };

/** Pull a colour part of the way toward its own grey. */
export function calm(c: Hex, k = 0.04): Hex {
  const [r, g, b] = hexToRgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(r + (l - r) * k, g + (l - g) * k, b + (l - b) * k);
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const plaster = (tint: Hex, wear = 0.3): HeroSurface => ({ mat: 'plaster', tint, wear, rough: 0.86 });
/** Older, mottled lime plaster for party walls, rears and the plainer houses. */
export const lime = (tint: Hex, wear = 0.45): HeroSurface => ({ mat: 'plaster-rough', tint, wear, rough: 0.9 });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.22, rough: 0.62, ...o });
/** Painted joinery. Windows draw their panelled infill in boards of the same colour. */
export const joinery = (tint: Hex, wear = 0.25): HeroSurface => ({ mat: 'paint', tint, wear, rough: 0.66 });
export const boards = (m: HeroSurface): HeroSurface => ({ ...m, mat: 'timber-painted', scale: 1.3 });
export const cladding = (tint: Hex, rough = 0.55): HeroSurface => ({ mat: 'panel', tint, rough });
export const clay = (tint: Hex, wear = 0.4): HeroSurface => ({ mat: 'clay-roof', tint, wear, scale: 0.85, rough: 0.82 });
export const cloth = (tint: Hex, wear = 0.4): HeroSurface => ({ mat: 'fabric', tint, scale: 2, wear, rough: 0.92 });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.3, rough: 0.7 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e9e2d4'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Interior surface with a little fill so rooms read by day. */
export const inner = (mat: HeroMat, tint: Hex, glow = 0.06, glowColor: Hex = '#ffd2a0'): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor, wear: 0 });
/** Artwork from the site atlas. `glow` backlights it. */
export const art = (atlas: string, glow = 0, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', atlas, glow, glowColor: '#fff6ea', rough: 0.55, wear: 0, weather: 0, ...o });
/** The same wall where rain and splash have marked it. */
export const weathered = (m: HeroSurface, more = 0.4): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, 0.975), wear: Math.min(1, (m.wear ?? 0.15) + more) });

export const C = {
  white: '#e6e5e0' as Hex, grey: '#80848a' as Hex, grey2: '#9a9da2' as Hex,
  frame: '#34322f' as Hex, clay: '#a8603e' as Hex, clay2: '#8c5440' as Hex, clay3: '#b8683e' as Hex, clay4: '#7e5646' as Hex, clay5: '#9a6a52' as Hex,
  ochre: '#a4844e' as Hex,
};

export const M = {
  white: plaster(C.white, 0.3),
  trim: plaster('#ebeae5', 0.26),
  rear: lime('#d2cfc8', 0.6),
  dark: S('steel-dark', C.frame, { rough: 0.55 }),
  iron: paint('#2e2d2c', { rough: 0.58, metal: 0.3 }),
  steel: S('aluminium', '#a09e98', { rough: 0.5, metal: 0.5, wear: 0.3 }),
  galv: paint('#55565a', { rough: 0.62, metal: 0.3, wear: 0.4 }),
  glass: { mat: 'glass-clear', tint: '#d8e0de', rough: 0.08 } as HeroSurface,
  deck: S('roof', '#7a766f', { wear: 0.5 }),
  soffit: S('timber-painted', '#6e5a4a', { wear: 0.35 }),
  gutter: paint('#c8c6c0', { wear: 0.4 }),
  void: paint('#262524', { ao: 0.6 }),
};
