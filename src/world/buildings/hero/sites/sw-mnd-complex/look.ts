// Surfaces and colours of MND Complex, read from the daylight reference photos.
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.8, glow: 0.8, sign: 0.8, light: 0.85 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.2, rough: 0.6, bounce: 0.35, ...o });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6e2da'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Interior surface with a little fill so rooms read by day. */
export const inner = (mat: HeroMat, tint: Hex, glow = 0.1, glowColor: Hex = '#e8eeff'): HeroSurface => ({ mat, tint, indoor: 0.2, glow, glowColor, wear: 0, rough: 0.7 });

export const WHITE: Hex = '#d6d5d2', GLASS: Hex = '#4d6890', COOL: Hex = '#e4ecff', WARM: Hex = '#ffdcb4';

const clad = (tint: Hex, sculpt: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, sculpt, rough: 0.62, wear: 0.1, weather: 0.2, age: 0.03, bounce: 0.35, ...o });

export const M = {
  fas: [clad(WHITE, 'fas0'), clad(WHITE, 'fas1'), clad(WHITE, 'fas2')],
  canopy: clad(WHITE, 'canopy'),
  end: [clad(WHITE, 'end0'), clad(WHITE, 'end1')],
  white: clad(WHITE, 'conc'),
  trim: paint(WHITE, { detail: 0.2, rough: 0.6 }),
  joint: paint('#8e8f90', { detail: 0, ao: 0.8 }),
  col: clad(WHITE, 'col', { bounce: 0.4 }),
  colS: paint('#c4c3c0', { detail: 0.2, bounce: 0.35 }),
  bal: paint('#7c8280', { detail: 0, wear: 0, bounce: 0.2 }),
  soffit: S('panel', '#8a8782', { sculpt: 'soff', rough: 0.6, bounce: 0.3 }),
  ceil: paint('#8c8884', { detail: 0.2, bounce: 0.3 }),
  coffer: paint('#6c6a68', { detail: 0.2, bounce: 0.25 }),
  cheek: S('panel', '#66787a', { sculpt: 'cheek', rough: 0.4, bounce: 0.3 }),
  under: clad('#a5a4a0', 'conc', { bounce: 0.35 }),
  plouvre: S('louvre', '#c4c5c6', { sculpt: 'plouvre', bounce: 0.35 }),
  fin: paint('#dcdcdc', { detail: 0.1, rough: 0.5, bounce: 0.4 }),
  blade: paint('#66748c', { rough: 0.6, metal: 0.1, detail: 0.1, bounce: 0.35 }),
  spandrel: paint('#36465e', { detail: 0, rough: 0.4, bounce: 0.3 }),
  mull: paint('#2e3034', { rough: 0.5, metal: 0.3, detail: 0 }),
  dark: S('granite-polished', '#2a2a2c', { rough: 0.35, bounce: 0.35 }),
  roof: S('roof', '#85837e', { wear: 0.5, age: 0.5 }),
  pave: S('granite', '#a29f9a', { sculpt: 'pave', rough: 0.6, bounce: 0.4 }),
  tile: S('tile', '#a9a397', { sculpt: 'mosaic', rough: 0.5, bounce: 0.35, age: 0.3 }),
  coping: S('granite', '#4a4748', { rough: 0.6, bounce: 0.35 }),
  soil: S('foliage', '#2f3d22', { rough: 0.9, bounce: 0.3 }),
  hedgeFar: S('foliage', '#667a36', { rough: 0.9, bounce: 0.3 }),
  riser: S('granite', '#2e2522', { rough: 0.75, bounce: 0.2, wear: 0.3 }),
  tread: S('granite', '#4a3f3a', { rough: 0.6, bounce: 0.25, wear: 0.3 }),
  stone: S('granite-polished', '#4e3a36', { rough: 0.4, bounce: 0.25 }),
  red: paint('#a8383f', { detail: 0, rough: 0.45, bounce: 0.5 }),
  steel: S('steel-brushed', '#b0b3b6', { rough: 0.4, wear: 0.3, bounce: 0.4 }),
  iron: paint('#33322f', { rough: 0.62, metal: 0.3 }),
  void: paint('#1e2024', { ao: 0.6, bounce: 0 }),
  glass: { mat: 'glass-clear', tint: '#4a5256', rough: 0.08 } as HeroSurface,
};

/** Blue coated curtain wall of the tower. */
export const curtain = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint: GLASS, lit, kelvin: 5200, depth: 8, seed, reflect: 0.9, grade: { gain: 1.05, chroma: 0.3, steady: 0.9, bar: 0.06 }, ...o });
/** Dark glazing under the podium. */
export const shade = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint: '#2c2c2e', lit, kelvin: 4000, depth: 8, seed, reflect: 0.35, grade: { gain: 0.5, steady: 0.5, bar: 0.06 }, ...o });
