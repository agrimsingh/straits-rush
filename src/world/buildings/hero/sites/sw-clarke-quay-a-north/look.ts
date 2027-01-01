// Surfaces and colours of Clarke Quay Block A north, read from the daylight reference photos.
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
  white: '#e0ded8' as Hex, white2: '#dcdad4' as Hex, trim: '#e6e4de' as Hex, green: '#3c6458' as Hex, cream: '#e0d8c2' as Hex,
  lime: '#dcdad4' as Hex, stone: '#8c8882' as Hex, teak: '#6e4630' as Hex, slate: '#4a4c52' as Hex,
};
/** Dressed grey granite. */
export const stone = (tint: Hex = C.stone): HeroSurface => ({ mat: 'granite', tint, wear: 0.4, rough: 0.78, age: 0.5, bounce: 0.6 });
/** Grey fired tiles of the Teochew roofs. */
export const tiles = (tint: Hex = C.slate): HeroSurface => ({ mat: 'clay-roof', tint, wear: 0.5, rough: 0.82, sculpt: 'tile', age: 0.7, bounce: 0.4 });
/** The same surface in a reveal or under a ledge, with contact shading. */
export const sunk = (m: HeroSurface, ao = 0.75): HeroSurface => ({ ...m, ao });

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
  ridge: { mat: 'plaster-rough', tint: '#7c5848', wear: 0.5 } as HeroSurface,
};
