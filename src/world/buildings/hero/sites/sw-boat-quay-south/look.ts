// Surfaces and colours for 60-67 Boat Quay, measured from the daylight reference photos.
import { hexToRgb, mixHex, rgbToHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.7, glow: 0.6, sign: 0.65, light: 0.85 };

/** Pull a colour part of the way toward its own grey. */
export function calm(c: Hex, k = 0.05): Hex {
  const [r, g, b] = hexToRgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(r + (l - r) * k, g + (l - g) * k, b + (l - b) * k);
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const plaster = (tint: Hex, wear = 0.7): HeroSurface => ({ mat: 'plaster', tint, wear, rough: 0.9 });
/** Older, mottled lime plaster for party walls, rears and the plainer houses. */
export const lime = (tint: Hex, wear = 0.85): HeroSurface => ({ mat: 'plaster-rough', tint, wear, rough: 0.92 });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.3, rough: 0.68, ...o });
/** Painted joinery. */
export const joinery = (tint: Hex, wear = 0.35): HeroSurface => ({ mat: 'paint', tint, wear, rough: 0.7 });
export const boards = (m: HeroSurface): HeroSurface => ({ ...m, mat: 'timber-painted', scale: 1.2, rough: 0.72 });
/** Painted sign board. */
export const cladding = (tint: Hex, rough = 0.62): HeroSurface => ({ mat: 'paint', tint, rough, wear: 0.35, detail: 0.6 });
export const clay = (tint: Hex, wear = 0.8): HeroSurface => ({ mat: 'clay-roof', tint, wear, rough: 0.88 });
export const cloth = (tint: Hex, wear = 0.6): HeroSurface => ({ mat: 'fabric', tint, scale: 2.5, wear });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.4, rough: 0.7 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6dfd2'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Interior surface with a little warm fill so rooms read by day. */
export const inner = (mat: HeroMat, tint: Hex, glow = 0.1, glowColor: Hex = '#ffcf98'): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor, wear: 0, rough: 0.7 });
/** The same wall where rain and splash have marked it. */
export const weathered = (m: HeroSurface, more = 0.4): HeroSurface => ({ ...m, tint: m.tint && mixHex(m.tint, '#8a8070', 0.06), wear: Math.min(1.3, (m.wear ?? 0.15) + more) });
/** A slightly different batch of the same finish. */
export const vary = (m: HeroSurface, k: number, wear = 0): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k), wear: +Math.max(0, Math.min(1.6, (m.wear ?? 0.15) + wear)).toFixed(2) });
/** Dust settled on the top of a ledge. */
export const dusty = (m: HeroSurface): HeroSurface => ({ ...m, tint: m.tint && mixHex(m.tint, '#8c857a', 0.22), wear: 0.9 });

export const C = {
  white: '#e4e1d9' as Hex, frame: '#34322f' as Hex,
  clay: '#84503f' as Hex, clay2: '#6e463e' as Hex, clay3: '#94614f' as Hex, clay4: '#5e4640' as Hex,
};

export const M = {
  white: plaster(C.white),
  trim: plaster('#e6e3dc', 0.6),
  dark: paint(C.frame, { rough: 0.6, metal: 0.2 }),
  iron: paint('#33322f', { rough: 0.62, metal: 0.3 }),
  steel: S('aluminium', '#a3a4a2', { rough: 0.55, wear: 0.4 }),
  galv: S('steel-brushed', '#8e9498', { rough: 0.45, metal: 0.7, wear: 0.5 }),
  glass: { mat: 'glass-clear', tint: '#d2dcdc', rough: 0.08 } as HeroSurface,
  deck: S('roof', '#7d7973', { wear: 0.6 }),
  soffit: S('timber-painted', '#6b5a4c', { wear: 0.4, rough: 0.8 }),
  gutter: paint('#c6c3bb', { wear: 0.7 }),
  pvc: paint('#b9b7b0', { wear: 0.5 }),
  gas: paint('#c49a2e', { wear: 0.5 }),
  void: paint('#262422', { ao: 0.6 }),
};
