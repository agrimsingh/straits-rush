// Surfaces and colours of the Singapore Flyer car park, sampled from the reference photos.
import { shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.8, glow: 1, deck: 0.36, sign: 0.8, light: 1 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.15, rough: 0.6, detail: 0.25, bounce: 0.3, ...o });
export const lamp = (glowColor: Hex, glow = 1.4, tint: Hex = '#dcdcd6'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });
export const art = (tile: string, glow: number, glowColor: Hex = '#ffffff', o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#8a8a88', sculpt: tile, glow, glowColor, bounce: 0.3, ...o });

export const C = {
  white: '#c9cbc9' as Hex, core: '#b4b6b0' as Hex, cap: '#9a9b96' as Hex, fascia: '#a9a9a8' as Hex,
  cool: '#dfeaf2' as Hex, neutral: '#f0ece4' as Hex, warm: '#ffc27e' as Hex,
};

const conc = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, rough: 0.78, detail: 0.35, wear: 0.25, age: 0.35, bounce: 0.35, weather: 0.6, ...o });

export const M = {
  white: conc(C.white),
  core: conc(C.core, { sculpt: 'clad', age: 0.3, bounce: 0.25 }),
  cap: conc(C.cap, { age: 0.4 }),
  fascia: paint(C.fascia, { rough: 0.5, metal: 0.15, joints: [1.5, 0, 0.012, 0.35], age: 0.2 }),
  col: conc('#b4b8b8', { bounce: 0.25 }),
  inner: conc('#7c7d7a', { bounce: 0.08, ao: 0.65, wear: 0.3 }),
  beam: conc('#62635f', { bounce: 0, ao: 0.6, wear: 0.3 }),
  soffit: conc('#62635f', { bounce: 0, ao: 0.6 }),
  floor: S('concrete', '#4c4b48', { rough: 0.6, wear: 0.4, ao: 0.6 }),
  void: paint('#2c2c2b', { ao: 0.6, rough: 0.95, bounce: 0 }),
  rail: paint('#b8bcbe', { rough: 0.5, metal: 0.2, detail: 0.1, bounce: 0.3 }),
  mull: paint('#9c9b9a', { rough: 0.45, metal: 0.25, detail: 0.1, bounce: 0.3 }),
  dark: S('steel-dark', '#3a3b3d', { rough: 0.5 }),
  steel: S('steel-brushed', '#a2a5a7', { rough: 0.38, metal: 0.6 }),
  door: paint('#8a98a8', { rough: 0.55, metal: 0.1 }),
  roof: S('roof', '#9a9a96', { wear: 0.4, rough: 0.9 }),
  pave: S('paving', '#a8a49c', { sculpt: 'pave', rough: 0.8, age: 0.4, bounce: 0.2 }),
  step: S('concrete', '#9a8f7c', { rough: 0.85, wear: 0.3, bounce: 0.3 }),
  lawn: S('foliage', '#5a6a38', { sculpt: 'lawn', rough: 0.95, age: 0.3 }),
  glass: { mat: 'glass-clear', tint: '#9aa6a8', rough: 0.08 } as HeroSurface,
  mesh: { mat: 'glass-clear', tint: '#3e3a38', screen: 0.72, rough: 0.6 } as HeroSurface,
};

/** Parapet bay. */
export const band = (tile: string, k = 1): HeroSurface => conc(shadeHex(C.white, k), { sculpt: tile });
export const litBand = (k = 1): HeroSurface => conc(C.white, { sculpt: 'parlit', glow: +(0.8 * k).toFixed(2), glowColor: C.warm });
/** Light falling on a surface through a glow mask. */
export const lit = (tile: string, tint: Hex, glow: number, glowColor: Hex = C.cool, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'concrete', tint, sculpt: tile, glow: +glow.toFixed(2), glowColor, rough: 0.8, bounce: 0.08, ao: 0.7, ...o });
