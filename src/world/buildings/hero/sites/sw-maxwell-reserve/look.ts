// Surfaces and colours of Murray Terrace, sampled from the reference photos.
import { hexToRgb, rgbToHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.65, glow: 0.65, sign: 0.7, light: 0.75 };

/** Pull a colour part of the way toward its own grey. */
export function calm(c: Hex, k = 0.04): Hex {
  const [r, g, b] = hexToRgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(r + (l - r) * k, g + (l - g) * k, b + (l - b) * k);
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const plaster = (tint: Hex, wear = 0.25): HeroSurface => ({ mat: 'plaster', tint, wear, rough: 0.92 });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.2, rough: 0.62, ...o });
export const clay = (tint: Hex, wear = 0.5): HeroSurface => ({ mat: 'clay-roof', tint, wear, scale: 0.9, rough: 0.84, weather: 1.2 });
export const cloth = (tint: Hex, wear = 0.25): HeroSurface => ({ mat: 'fabric', tint, scale: 2, wear, rough: 0.92 });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.25, rough: 0.65 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e2d8c6'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Interior surface with a little fill so rooms read by day. */
export const inner = (mat: HeroMat, tint: Hex, glow = 0.06, glowColor: Hex = '#ffc890'): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor, wear: 0, rough: 0.7 });
/** Artwork from the site atlas. `glow` backlights it. */
export const art = (atlas: string, glow = 0, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', atlas, glow, glowColor: '#fff0dc', rough: 0.6, wear: 0, weather: 0, ...o });
/** Carved plaster ornament drawn in the atlas, tinted to match the trim around it. */
export const carved = (atlas: string): HeroSurface => ({ mat: 'plaster', atlas: { region: atlas, scan: 0.25 }, rough: 0.86, wear: 0.2, weather: 0.5 });
/** Surface inside a recess, darkened so the form reads in shade. */
export const sunk = (m: HeroSurface, k = 0.7): HeroSurface => ({ ...m, ao: k, tint: m.tint && shadeHex(m.tint, 0.8 + k * 0.2) });
export const weathered = (m: HeroSurface, more = 0.4): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, 0.975), wear: Math.min(1, (m.wear ?? 0.15) + more) });

export const C = {
  white: '#dcd8cf' as Hex, trim: '#ece9e2' as Hex, brick: '#8a6056' as Hex, clay: '#86584f' as Hex, clay2: '#905a4c' as Hex,
  frame: '#e6e0d2' as Hex, dark: '#2e2a27' as Hex, warm: '#ffc48a' as Hex,
};

export const M = {
  white: plaster(C.white, 0.4),
  trim: S('plaster', C.trim, { wear: 0.16, rough: 0.72, detail: 0.6 }),
  rear: { mat: 'plaster-rough', tint: '#d6d3cc', wear: 0.5, rough: 0.9 } as HeroSurface,
  brick: S('brick', C.brick, { wear: 0.4, rough: 0.95 }),
  frame: paint(C.frame, { rough: 0.45, wear: 0.12 }),
  dark: paint(C.dark, { rough: 0.42, metal: 0.25 }),
  iron: paint('#2c2a28', { rough: 0.55, metal: 0.3 }),
  brass: S('bronze', '#b08e52', { rough: 0.38, metal: 0.8 }),
  mahogany: S('timber', '#4a2a20', { rough: 0.5, wear: 0.15 }),
  glass: { mat: 'glass-clear', tint: '#c8ceca', rough: 0.14 } as HeroSurface,
  deck: S('roof', '#8a867e', { wear: 0.5 }),
  soffit: paint('#dcd8d0', { wear: 0.25, rough: 0.85, bounce: 0.4 }),
  gutter: paint('#d2cfc8', { wear: 0.35 }),
  void: paint('#2a2826', { ao: 0.6, rough: 0.95 }),
};
