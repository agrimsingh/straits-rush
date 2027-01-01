// Surfaces and colours of Far East Square and The Clan Hotel, measured on rectified daylight photos.
import { shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.7, glow: 0.8, sign: 0.7, light: 0.8 };
export { GAIN } from './night';

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.2, rough: 0.6, ...o });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6dfd2'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });
export const ind = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.5, wear: 0, ...o });

export const TEAL: Hex = '#2f7a72', TEAL2: Hex = '#2a6e68';
export const BRONZE: Hex = '#7a5c58', BRONZE2: Hex = '#705452';
export const SMOKE: Hex = '#26323a';
export const COPPER: Hex = '#7a5a52';
export const CORTEN: Hex = '#3e322e';

const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, wear: 0.15, rough: 0.5, metal: 0.1, age: 0.25, bounce: 0.3, detail: 0.3, ...o });

export const M = {
  // Satin steel: part metal, part diffuse, so the highlight runs soft and upright.
  col: S('steel-brushed', '#b4bcc2', { rough: 0.34, metal: 0.5, wear: 0.1, detail: 0.25, weather: 0.3, mirror: 0.45}),
  colH: S('steel-brushed', '#b0aca8', { rough: 0.36, metal: 0.5, wear: 0.1, detail: 0.25, weather: 0.3, mirror: 0.4}),
  ring: paint('#4a4e52', { rough: 0.6, detail: 0 }),
  fascia: coat('#7c8286', { metal: 0.45, rough: 0.38, detail: 0.2, bounce: 0.1, age: 0.3, glow: 0.06, glowColor: '#e8ecf0' }),
  soffit: coat('#74787c', { sculpt: 'soffit', bounce: 0.15, age: 0.3, glow: 0.07, glowColor: '#ffe8d0' }),
  soffitF: coat('#70747a', { bounce: 0.15, age: 0.3, glow: 0.07, glowColor: '#ffe8d0' }),
  soffitH: coat('#3a3432', { sculpt: 'soffit', bounce: 0.15 }),
  soffitHF: coat('#3e3836', { bounce: 0.3 }),
  mull: paint('#262c30', { rough: 0.45, metal: 0.35, detail: 0 }),
  seam: paint('#2c4c4a', { rough: 0.45, metal: 0.3, detail: 0, glow: 0.05, glowColor: '#a0e0e0' }),
  mullH: paint('#4a3e3c', { rough: 0.4, metal: 0.4, detail: 0, glow: 0.04, glowColor: '#ffe0d8' }),
  white: coat('#c8ced0', { metal: 0.2 }),
  copper: coat(COPPER, { sculpt: 'copper', metal: 0.05, rough: 0.62, age: 0.2, weather: 0.3, bounce: 0.5 }),
  copperE: coat(shadeHex(COPPER, 0.8), { metal: 0.25, rough: 0.5, bounce: 0.4 }),
  corten: coat(CORTEN, { sculpt: 'corten', metal: 0.15, rough: 0.6, age: 0.45, bounce: 0.35, wear: 0.3, glow: 0.03, glowColor: '#ffd0a8' }),
  cortenE: coat(shadeHex(CORTEN, 0.85), { bounce: 0.3 }),
  grey: coat('#74787c', { sculpt: 'grey', bounce: 0.2, age: 0.45, weather: 0.6 }),
  greyE: coat('#686c70', { bounce: 0.2, age: 0.4, wear: 0.3 }),
  dark: coat('#4c5054', { sculpt: 'grey', bounce: 0.3 }),
  slats: S('timber', '#5e4a3e', { sculpt: 'slats', rough: 0.7 }),
  timber: S('timber', '#5e4638', { wear: 0.35, rough: 0.7, age: 0.3 }),
  timberD: S('timber', '#4e3c34', { wear: 0.35, rough: 0.7 }),
  red: paint('#7a2e28', { rough: 0.55, metal: 0.2 }),
  edge: coat('#6a6e70'),
  slat: coat('#9a9ea0'),
  slatD: paint('#3c4046', { rough: 0.6, metal: 0.2 }),
  louvre: coat('#a8aaac', { sculpt: 'louvre' }),
  void: paint('#1e2024', { ao: 0.6 }),
  steel: S('steel-brushed', '#a3a6a8', { rough: 0.4, wear: 0.3 }),
  canopy: S('aluminium', '#849396', { rough: 0.38, metal: 0.45, wear: 0.25, bounce: 0.2, age: 0.3, glow: 0.08, glowColor: '#e8f0f0' }),
  rib: paint('#3e4648', { rough: 0.5, metal: 0.3, detail: 0 }),
  letters: S('steel-brushed', '#d8d6d2', { rough: 0.35, metal: 0.5, wear: 0.05, glow: 1.4, glowColor: '#a8c4ff' }),
  pave: S('granite', '#7a5c52', { wear: 0.35, sculpt: 'pave', age: 0.45}),
  paveF: S('granite', '#6e5a54', { wear: 0.35 }),
  paveH: S('granite', '#73767e', { wear: 0.3, sculpt: 'pave', age: 0.4}),
  kerb: S('granite', '#7c7c7a', { wear: 0.5, rough: 0.7 }),
  deck: S('roof', '#66645f', { wear: 0.5, sculpt: 'deck', age: 0.5 }),
  deckH: S('roof', '#8a5e4c', { wear: 0.4, sculpt: 'deck' }),
  plant: S('concrete', '#9a9c9c', { wear: 0.4, rough: 0.8, age: 0.4 }),
  clear: S('glass-clear', '#9aa8ae', { transmit: '#f2f2f0' }),
  clearL: S('glass-clear', '#7aa4ac', { transmit: '#c8e2e4' }),
  frosted: paint('#5a6668', { rough: 0.35, metal: 0.2, bounce: 0.25, detail: 0 }),
};
