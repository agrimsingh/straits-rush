// Surfaces and colours of Great Eastern Centre, sampled from the reference photos.
import { shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.8, glow: 1, sign: 0.8, light: 1 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.1, rough: 0.55, detail: 0.2, bounce: 0.3, ...o });
export const lamp = (glowColor: Hex, glow = 1.4, tint: Hex = '#e4e0d8'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });
/** Surface inside a recess, darkened so the form reads in shade. */
export const sunk = (m: HeroSurface, k = 0.75): HeroSurface => ({ ...vary(m, 0.7 + 0.3 * k), ao: k });
export const art = (tile: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#8a8078', sculpt: tile, bounce: 0.5, ...o });

export const C = {
  stone: '#c8bcb2' as Hex, tower: '#cec3b9' as Hex, band: '#c2b6ac' as Hex, trim: '#cdc3b9' as Hex,
  red: '#b23c48' as Hex, blue: '#4a4f8c' as Hex, warm: '#ffc890' as Hex, wash: '#ffc48a' as Hex,
};

const stone = (tile: string, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'limestone', tint, sculpt: tile, rough: 0.72, detail: 0.3, wear: 0.1, age: 0.3, bounce: 0.42, weather: 0.3, ...o });

export const M = {
  stone: stone('ashlar', C.stone),
  band: stone('base', C.band, { age: 0.35 }),
  pier: stone('pier', C.stone),
  foot: stone('base', C.band, { age: 0.7, bounce: 0.4 }),
  inner: stone('base', '#bdb0a6', { age: 0.4, bounce: 0.6 }),
  tower: stone('tower', C.tower, { age: 0.2 }),
  strip: stone('strip', C.tower, { age: 0.2, bounce: 0.45 }),
  panel: stone('panel', '#c8beb6', { sculpt: { tile: 'panel', recess: [0.5, 0.5] }, age: 0.25, bounce: 0.6 }),
  spandrel: S('spandrel', '#7d8c90', { rough: 0.25, metal: 0.2 }),
  trim: stone('smooth', C.trim, { age: 0.2 }),
  column: stone('smooth', '#d6c9bd', { age: 0.3, bounce: 0.45 }),
  soffit: stone('soffit', '#c4b9ae', { bounce: 0.7, age: 0.15 }),
  pave: stone('pave', '#b3aca4', { mat: 'paving', age: 0.5, bounce: 0.45 }),
  deck: S('roof', '#8d8a85', { wear: 0.45, rough: 0.95 }),
  white: paint('#c9cbca', { rough: 0.4, metal: 0.15, bounce: 0.4 }),
  frame: paint('#b9b4ae', { rough: 0.45, metal: 0.2 }),
  dark: S('steel-dark', '#34363a', { rough: 0.45 }),
  alu: S('aluminium', '#a9acae', { rough: 0.4, metal: 0.6 }),
  bronze: S('bronze', '#6e5a44', { rough: 0.4, metal: 0.6, fill: 0.2 }),
  louvre: paint('#8a847e', { rough: 0.6, metal: 0.2, bounce: 0.5 }),
  void: paint('#2b2a29', { ao: 0.6, rough: 0.95, bounce: 0 }),
  plant: paint('#c9c9c6', { rough: 0.7, bounce: 0.5 }),
  glass: { mat: 'glass-clear', tint: '#8a9a9e', rough: 0.08 } as HeroSurface,
  red: paint(C.red, { rough: 0.4, detail: 0, fill: 0.1, bounce: 0.7, glow: 1.1, glowColor: '#ff3a2c' }),
  mane: paint('#e6dcd6', { rough: 0.4, detail: 0, fill: 0.2, bounce: 0.8, glow: 0.9, glowColor: '#fff0e8' }),
  blue: paint(C.blue, { rough: 0.4, detail: 0, fill: 0.25, bounce: 0.9, glow: 1.3, glowColor: '#3c58ff' }),
  sub: paint('#6f6c6a', { rough: 0.4, metal: 0.3, detail: 0, fill: 0.2, bounce: 0.6, glow: 0.7, glowColor: '#f4f4ff' }),
  ink: paint('#5e5650', { rough: 0.45, metal: 0.3, detail: 0, bounce: 0.5 }),
};

/** Stone washed from below at night. `k` is 0..1. */
export const washed = (m: HeroSurface, k: number): HeroSurface => (k < 0.02 ? m : { ...m, glow: +(k * WASH).toFixed(3), glowColor: C.wash });
export const WASH = 0.2;

export const office = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office', tint: '#6a8496', lit, kelvin: 4200, depth: 5, seed, reflect: 0.7, grade: { gain: 1.35, chroma: 0.35, steady: 0.6, recess: [0.15, 0.15] }, ...o,
});
export const slotGlass = (seed: number, lit = 0.18, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office', tint: '#3e4a58', lit, kelvin: 7500, depth: 6, seed, reflect: 0.6, grade: { gain: 0.9, chroma: 0.3, steady: 0.4, recess: [0.4, 0.4] }, ...o,
});
export const shopGlass = (seed: number, lit = 0.6, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'shop', tint: '#3a3836', lit, kelvin: 3000, depth: 8, seed, reflect: 0.35, grade: { gain: 0.9 }, ...o,
});
