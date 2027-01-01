// Surfaces and colours of Fook Hai Building, read from the daylight reference photos.
import { shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.8, glow: 0.8, sign: 0.8, light: 0.85 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.25, rough: 0.6, bounce: 0.35, ...o });
export const wood = (tint: Hex): HeroSurface => ({ mat: 'timber', tint, wear: 0.35, rough: 0.7, bounce: 0.35 });
export const cloth = (tint: Hex, wear = 0.5): HeroSurface => ({ mat: 'fabric', tint, scale: 2.5, wear, bounce: 0.4 });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e6dfd2'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });
/** Interior surface with a little fill so rooms read by day. */
export const inner = (mat: HeroMat, tint: Hex, glow = 0.1, glowColor: Hex = '#ffdcb0'): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor, wear: 0, rough: 0.7 });

export const WHITE: Hex = '#dcd8d0', BLUE: Hex = '#4f7aa6', NAVY: Hex = '#1c2664';
export const TWHITE: Hex = '#d2d0cb', TGREY: Hex = '#a3a19d', TDARK: Hex = '#5e5c5b';

const wall = (tint: Hex, sculpt: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, sculpt, rough: 0.8, wear: 0.1, age: 0.12, bounce: 0.4, ...o });
const under = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => wall(tint, 'conc', { bounce: 0.5, fill: 0.03, age: 0.05, wear: 0, weather: 0.3, ...o });

export const M = {
  band: wall(WHITE, 'band', { age: 0.18 }),
  span: wall(WHITE, 'span'),
  blue: wall(BLUE, 'span', { age: 0.2 }),
  blueB: wall(BLUE, 'band', { age: 0.2 }),
  white: wall(WHITE, 'conc'),
  lip: S('plaster', '#c4c0b8', { rough: 0.8, detail: 0.3, bounce: 0.5 }),
  grey: wall('#74767a', 'grey0', { mat: 'panel', metal: 0.15, age: 0.1 }),
  grey1: wall('#74767a', 'grey1', { mat: 'panel', metal: 0.15, age: 0.1 }),
  core: wall('#9a9b9c', 'core', { age: 0.2 }),
  soffit: S('plaster', '#c0b9ae', { rough: 0.75, detail: 0.2, bounce: 0.7, fill: 0.05 }),
  rib: S('panel', '#b9b2a7', { rough: 0.6, detail: 0.2, bounce: 0.65, fill: 0.04 }),
  inner: under('#c8c4bc'),
  cream: under('#ccc3aa'),
  twhite: wall(TWHITE, 'tspan', { age: 0.25 }),
  tgrey: wall(TGREY, 'tspan', { age: 0.25 }),
  tdark: wall(TDARK, 'tspan', { age: 0.25 }),
  tc: wall(TWHITE, 'conc', { age: 0.25 }),
  tgc: wall(TGREY, 'conc', { age: 0.25 }),
  tdc: wall(TDARK, 'conc', { age: 0.25 }),
  deckIn: S('concrete', '#8e8b86', { rough: 0.9, bounce: 0.45, ao: 0.8 }),
  deckBack: S('concrete', '#77746f', { sculpt: 'park0', rough: 0.9, ao: 0.8, bounce: 0.35 }),
  deckBack1: S('concrete', '#77746f', { sculpt: 'park1', rough: 0.9, ao: 0.8, bounce: 0.35 }),
  roof: S('roof', '#85827c', { wear: 0.5, age: 0.5 }),
  pave: S('tile', '#a8a6a2', { sculpt: 'pave', rough: 0.5, bounce: 0.4, age: 0.15 }),
  nose: S('granite-polished', '#2c3038', { rough: 0.4, bounce: 0.4 }),
  noseB: S('panel', '#2a4a9a', { rough: 0.35, detail: 0, bounce: 0.5 }),
  plinth: S('concrete', '#77736c', { wear: 0.7, rough: 0.9, bounce: 0.3 }),
  step: S('granite', '#a9acae', { wear: 0.4, rough: 0.6, bounce: 0.5 }),
  navy: S('panel', NAVY, { rough: 0.25, detail: 0, metal: 0.1, bounce: 0.5, fill: 0.03, glow: 0.04, glowColor: '#8090ff' }),
  mull: paint('#3a3d42', { rough: 0.5, metal: 0.3, detail: 0 }),
  mullL: paint('#a4a7aa', { rough: 0.45, metal: 0.3, detail: 0 }),
  steel: S('steel-brushed', '#b0b3b6', { rough: 0.4, wear: 0.3, bounce: 0.4 }),
  iron: paint('#33322f', { rough: 0.62, metal: 0.3 }),
  galv: S('steel-brushed', '#8e9498', { rough: 0.5, metal: 0.6, wear: 0.5, bounce: 0.3 }),
  pvc: paint('#c4c2bb', { wear: 0.5 }),
  void: paint('#1e2024', { ao: 0.6, bounce: 0 }),
  shutter: S('aluminium', '#c4c6c6', { sculpt: 'shutter', rough: 0.5, bounce: 0.6 }),
  louvre: S('louvre', '#8a8c8e', { sculpt: 'louvre', bounce: 0.4 }),
  glass: { mat: 'glass-clear', tint: '#d2dcdc', rough: 0.08 } as HeroSurface,
};

/** Dark tinted office glazing. */
export const office = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office', tint: '#3a4048', lit, kelvin: 4800, depth: 6, seed, reflect: 0.45, grade: { gain: 0.6, steady: 0.5, recess: [0, 0.5] }, ...o });
export const shopGlass = (room: HeroWindow['room'], seed: number, lit = 0.4, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room, tint: '#3c4044', lit, kelvin: 3800, depth: 7, seed, reflect: 0.3, grade: { gain: 0.8, steady: 0.4 }, ...o });
