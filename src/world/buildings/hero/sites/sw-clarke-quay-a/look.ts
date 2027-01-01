// Surfaces and colours of Clarke Quay Block A, read from the daylight reference photos.
import { hexToRgb, mixHex, rgbToHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 1.0, glow: 0.8, sign: 0.6, light: 1.0 };

/** Pull a colour part of the way toward its own grey. */
export function calm(c: Hex, k = 0.12): Hex {
  const [r, g, b] = hexToRgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(r + (l - r) * k, g + (l - g) * k, b + (l - b) * k);
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
/** Painted lime render carrying the baked plaster tile. */
export const wall = (tint: Hex, age = 0.45): HeroSurface => ({ mat: 'plaster-rough', tint: calm(tint), wear: 0.35, detail: 0.6, rough: 0.88, sculpt: 'plaster', age, bounce: 0.8 });
/** Smoother mouldings. */
export const trim = (tint: Hex, age = 0.4): HeroSurface => ({ mat: 'plaster', tint: calm(tint), wear: 0.3, rough: 0.85, age, bounce: 0.8 });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.25, rough: 0.68, ...o });
export const joinery = (tint: Hex, wear = 0.3): HeroSurface => ({ mat: 'paint', tint: calm(tint), wear, rough: 0.66, bounce: 0.7 });
/** Joinery or plaster face carrying a baked relief tile. */
export const relief = (m: HeroSurface, tile: string, o: { recess?: [number, number]; normal?: number } = {}): HeroSurface => ({ ...m, sculpt: { tile, ...o } });
export const clay = (tint: Hex): HeroSurface => ({ mat: 'clay-roof', tint, wear: 0.5, rough: 0.85, sculpt: 'roof', age: 0.8 });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.35, rough: 0.7 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6dfd2'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const inner = (mat: HeroMat, tint: Hex, glow = 0.08, glowColor: Hex = '#ffcf98'): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor, wear: 0, rough: 0.7 });
export const weathered = (m: HeroSurface, more = 0.3): HeroSurface => ({ ...m, tint: m.tint && mixHex(m.tint, '#8a8070', 0.08), wear: Math.min(1.2, (m.wear ?? 0.15) + more), age: Math.min(1, (m.age ?? 0.3) + more) });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });
export const dusty = (m: HeroSurface): HeroSurface => ({ ...m, tint: m.tint && mixHex(m.tint, '#8c857a', 0.2), wear: 0.8 });
/** The same surface under cover, lifted by bounced daylight. */
export const under = (m: HeroSurface, fill = 0.18): HeroSurface => ({ ...m, fill });

export const C = {
  pink: '#dc9e9c' as Hex, mint: '#9cc4b0' as Hex, aqua: '#6cc4c0' as Hex, grey: '#a2a6ac' as Hex, band: '#8e8c90' as Hex,
  yellow: '#e2cc80' as Hex, sky: '#7f9ccc' as Hex, green: '#bcd0a4' as Hex, ochre: '#b07a48' as Hex,
  teal: '#7cc4b6' as Hex, gold: '#d8b860' as Hex, blue: '#6a94cc' as Hex, orange: '#d08a68' as Hex,
  purple: '#9a90b4' as Hex, white: '#e2e0da' as Hex, cream: '#e0d8c2' as Hex, creamTrim: '#d4c8aa' as Hex,
};

export const M = {
  dark: paint('#34322f', { rough: 0.6, metal: 0.2 }),
  iron: paint('#33322f', { rough: 0.62, metal: 0.3 }),
  steel: S('aluminium', '#a3a4a2', { rough: 0.5, wear: 0.4 }),
  glass: { mat: 'glass-clear', tint: '#ccd6d8', rough: 0.08 } as HeroSurface,
  deck: S('roof', '#7d7973', { wear: 0.6 }),
  gutter: paint('#a09a94', { wear: 0.6 }),
  void: paint('#2a2a2c', { ao: 0.6 }),
  floor: { mat: 'granite', tint: '#6e6c6a', wear: 0.4, sculpt: 'pave', age: 0.4, fill: 0.1 } as HeroSurface,
  ceil: { mat: 'plaster', tint: '#d6d0c6', wear: 0.4, fill: 0.2 } as HeroSurface,
  ridge: { mat: 'plaster-rough', tint: '#7a5446', wear: 0.5 } as HeroSurface,
};
