// Surfaces and colours of GB Building, read from the daylight reference photos.
import { shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.7, glow: 0.7, sign: 0.6, light: 0.6 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.2, rough: 0.6, ...o });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.3, rough: 0.7 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6dfd2'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });

/** Pale grey coated aluminium cladding. */
export const CLAD: Hex = '#cfd2d6';
export const GLASS: Hex = '#2c3644';
export const PGLASS: Hex = '#262c36';

const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, wear: 0.15, rough: 0.45, metal: 0.1, age: 0.25, bounce: 0.4, ...o });

export const M = {
  clad: coat(CLAD, { sculpt: 'grid', wear: 0.08, weather: 0.5 }),
  /** Modelled panels, each showing one cell of the sampled sheet. */
  sheet: ['#cfd2d6', '#cbced3', '#d2d3d4', '#c9ccd0'].map((c) => coat(c, { sculpt: 'sheet', wear: 0.06, weather: 0.35, age: 0.15 })),
  /** The same cladding inside the covered passage. */
  sheetD: ['#aeb0b3', '#a9acb0'].map((c) => coat(c, { sculpt: 'sheet', bounce: 0.15 })),
  cladD: coat('#acafb2', { sculpt: 'grid', bounce: 0.15 }),
  sheetW: coat(shadeHex(CLAD, 0.98), { sculpt: 'sheetw', wear: 0.1, weather: 0.5 }),
  /** Unique weathered face of the lower core. */
  core: coat(CLAD, { sculpt: 'core', age: 0.1, wear: 0.04, weather: 0.2 }),
  /** Coating batches of the core cassettes: small shifts of hue and sheen. */
  cores: ([['#cfd2d6', 0.1], ['#ccd0d6', 0.18], ['#d2d3d3', 0.06], ['#cbced1', 0.14]] as [Hex, number][]).map(([c, metal]) => coat(c, { sculpt: 'core', age: 0.1, wear: 0.04, weather: 0.2, metal })),
  edge: coat(shadeHex(CLAD, 0.9), { detail: 0 }),
  joint: paint('#6a6d72', { rough: 0.9, ao: 0.8 }),
  sill: coat('#b4b6b8', { detail: 0, wear: 0.5 }),
  soffit: coat('#a6a8aa', { sculpt: 'soffit', fill: 0.04, bounce: 0.3, metal: 0.05 }),
  soffitF: coat('#9a9c9e', { detail: 0, bounce: 0.3 }),
  coping: S('aluminium', '#a8acb0', { rough: 0.5, metal: 0.4, wear: 0.4 }),
  mull: paint('#343840', { rough: 0.5, metal: 0.3, detail: 0 }),
  mullL: paint('#6c7278', { rough: 0.5, metal: 0.3, detail: 0 }),
  /** Blue-grey transfer blocks under the cantilever. */
  blue: coat('#6e8092', { detail: 0.3, rough: 0.6, metal: 0, fill: 0.1, bounce: 0.5, age: 0.4 }),
  slat: coat('#b0b2b4', { detail: 0, rough: 0.55 }),
  slatD: paint('#3c4046', { rough: 0.6, metal: 0.2 }),
  louvre: coat('#a8aaac', { sculpt: 'louvre' }),
  void: paint('#1e2024', { ao: 0.6 }),
  iron: paint('#33322f', { rough: 0.62, metal: 0.3 }),
  steel: S('steel-brushed', '#a3a6a8', { rough: 0.45, wear: 0.3 }),
  letters: S('steel-brushed', '#8a8c8e', { rough: 0.4, metal: 0.6, wear: 0.1, glow: 0.25, glowColor: '#ffe8c8' }),
  pave: S('granite', '#8e8c88', { wear: 0.35, sculpt: 'pave', age: 0.35 }),
  paveF: S('granite', '#84827e', { wear: 0.35 }),
  stone: S('limestone', '#9c978c', { wear: 0.25, rough: 0.6, bounce: 0.15 }),
  kerb: S('granite', '#7c7c7a', { wear: 0.5, rough: 0.7 }),
  deck: S('roof', '#7a7874', { wear: 0.5, sculpt: 'deck', age: 0.5 }),
  plant: S('concrete', '#a4a6a6', { wear: 0.4, rough: 0.8 }),
};
