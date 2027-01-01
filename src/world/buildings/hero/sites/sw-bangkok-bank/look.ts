// Surfaces of the Bangkok Bank Building: white coated cladding over dark blue glazing.
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.15, rough: 0.6, detail: 0.2, bounce: 0.35, ...o });
export const lamp = (glowColor: Hex, glow = 1.5, tint: Hex = '#e6e2da'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });

export const WHITE: Hex = '#d6d7d6', COOL: Hex = '#e8eeff', WARM: Hex = '#ffe2c0';
const clad = (sculpt: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint: WHITE, sculpt, wear: 0.1, weather: 0.25, age: 0.08, bounce: 0.4, ...o });

export const M = {
  pier: [clad('pier'), clad('pier2')],
  wash: clad('wash', { glow: 0.22, glowColor: '#fff0dc' }),
  core: clad('core'),
  wall: clad('wall'),
  base: clad('wall', { tint: '#d2d1cc', age: 0.15, bounce: 0.5 }),
  fascia: clad('fascia', { age: 0.04, weather: 0.1 }),
  col: clad('col', { bounce: 0.5 }),
  colS: paint('#c4c5c3', { bounce: 0.45 }),
  trim: paint(WHITE, { bounce: 0.4 }),
  reveal: paint('#a9abad', { ao: 0.8, bounce: 0.3 }),
  soffit: S('panel', '#b4b2ae', { sculpt: 'soff', bounce: 0.6, glow: 0.06, glowColor: '#ffe8cc' }),
  spandrel: paint('#262c34', { detail: 0, rough: 0.3, metal: 0.2, bounce: 0.2 }),
  mull: paint('#2a2e34', { rough: 0.45, metal: 0.3, detail: 0, bounce: 0.2 }),
  steel: S('steel-brushed', '#a9adb0', { rough: 0.3, metal: 0.8, bounce: 0.4 }),
  band: S('steel-brushed', '#8f9294', { rough: 0.22, metal: 0.9, bounce: 0.4 }),
  plinth: S('granite', '#b9b6b0', { rough: 0.6, bounce: 0.4, wear: 0.3 }),
  step: S('granite', '#a8a49c', { rough: 0.65, bounce: 0.4, wear: 0.3 }),
  pave: S('granite', '#9a9894', { sculpt: 'pave', bounce: 0.4 }),
  roof: S('roof', '#85837e', { wear: 0.5, age: 0.5 }),
  plant: S('louvre', '#8c8e90', { bounce: 0.3 }),
};

/** Dark blue glazing in the slots of the tower. */
export const slot = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office', tint: '#34404f', lit, kelvin: 5600, depth: 6, seed, reflect: 0.75, grade: { gain: 0.95, chroma: 0.15, steady: 0.7, bar: 0.06, recess: [0.3, 0.2] }, ...o });
