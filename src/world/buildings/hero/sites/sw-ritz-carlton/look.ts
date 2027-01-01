// Surfaces and colours of The Ritz-Carlton, Millenia Singapore, read from the daylight reference photos.
import { mixHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Halfway between the night lighting before 08:00 (d36438da) and the later, brighter one. */
export const half = (old: number, cur: number) => +((0.5 * Math.sqrt(old) + 0.5 * Math.sqrt(cur)) ** 2).toFixed(4);
export const halfHex = (old: Hex, cur: Hex): Hex => mixHex(old, cur, 0.5);

/** Overall night levels, applied by the Kit to every emitter. `city` is the light on open cladding. */
export const NIGHT = { lit: 1.0, glow: 0.8, light: 0.8, sign: 0.6, lift: 0.012, city: 0.04, room: 0.95, washFar: 0.68 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.15, rough: 0.6, ...o });
export const ind = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.6, wear: 0, ...o });

export const STONE: Hex = '#c9c3b9';
export const GLASS: Hex = '#3a4044';
export const WARM: Hex = '#ffc98a';
/** Light from the city and the bay on the cladding, a little cooler on the end wall. */
export const CITY: Hex = halfHex('#fff0e6', '#f4f3f2'), CITY_END: Hex = halfHex('#fff0e2', '#f3f3f3'), SPILL: Hex = halfHex('#ffc078', '#ffc888');
/** Faint light from the city on the pale cladding after dark. */
const lift = (k = 1): Partial<HeroSurface> => ({ glow: +(NIGHT.lift * k).toFixed(3), glowColor: '#fff0e6' });
/** City light on plain surfaces, and on masked tiles whose open cladding sits below half strength. */
const city = (k = 1, glowColor: Hex = CITY): Partial<HeroSurface> => ({ glow: +(NIGHT.city * k).toFixed(4), glowColor });
const cityT = (k = 1, glowColor: Hex = CITY): Partial<HeroSurface> => city(k * 2.1, glowColor);

const stone = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'limestone', tint, sculpt: 'stone', wear: 0.05, rough: 0.65, age: 0.08, bounce: 0.4, weather: 0.12, ...cityT(), ...o });
/** City and garden light, strongest low down and easing off upward. Heights are world metres. */
const rise = (k: number, y: number, fall: number, glowColor: Hex = '#fff0e6'): Partial<HeroSurface> => ({ glow: +(NIGHT.lift * k).toFixed(4), glowColor, wash: [4 + y, fall] });
const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.12, rough: 0.5, metal: 0.15, detail: 0.2, bounce: 0.25, ...o });
const lit = (old: number, cur: number, glowColor: Hex = CITY): Partial<HeroSurface> => ({ glow: half(old, cur), glowColor });
const plainStone = (old: number, k: number, c: Hex = CITY): HeroSurface => S('limestone', shadeHex(STONE, 0.92), { rough: 0.7, wear: 0.15, detail: 0.3, bounce: 0.4, ...lit(old, 0.075 * k, c) });
/** The repeating cladding tile holds a mask of one half. */
const tiled = (old: number, cur: number, c: Hex = CITY) => lit(2.1 * old, 2.1 * 0.075 * cur, c);
const inner = shadeHex(STONE, 0.96);

export const M = {
  stone: stone(STONE, tiled(0.012, 0.9)),
  front: stone(STONE, { sculpt: 'front' }),
  endf: stone(STONE, { sculpt: 'endf', ...cityT(1, CITY_END) }),
  stoneEnd: stone(STONE, tiled(0.0127, 1.05, CITY_END)),
  revealEnd: plainStone(0.01, 0.45, CITY_END),
  // Reveals of the recesses and walls inside the portals carry their own baked light.
  chka: stone(inner, { sculpt: 'chka', bounce: 0.5, ...cityT(1, halfHex('#ffc080', '#fbf0e6')) }),
  chkb: stone(inner, { sculpt: 'chkb', bounce: 0.5, ...cityT(1, halfHex('#ffc080', '#fbf0e6')) }),
  chko: stone(inner, { sculpt: 'chko', bounce: 0.5, ...cityT(1, halfHex('#ffc080', '#fbf0e6')) }),
  cheek: plainStone(0.018, 0.55, halfHex('#ffc080', '#fbf0e6')),
  portal: stone(STONE, { sculpt: 'portal', bounce: 0.5, ...cityT(1) }),
  stoneIn: plainStone(0.0078, 0.6, halfHex('#fff0e6', '#ffe6cc')),
  stoneRec: plainStone(0.0078, 0.9),
  psof: S('limestone', '#c4bcb0', { sculpt: 'psof', wear: 0, bounce: 0.6, glow: 0.3, glowColor: '#ffd09a' }),
  stoneRear: stone(shadeHex(STONE, 0.99), { bounce: 0.45, ...tiled(0.0108, 0.85) }),
  reveal: plainStone(0.0096, 0.42),
  soffit: S('limestone', '#b8b2a8', { rough: 0.75, wear: 0.1, detail: 0.3, bounce: 0.6, joints: [1.5, 1.5, 0.02, 0.35], ...lit(0.0084, 0.075 * 0.45, '#ffeedd') }),
  soffitLit: S('limestone', '#b8b2a8', { rough: 0.75, wear: 0.1, detail: 0.3, bounce: 0.6, joints: [1.5, 1.5, 0.02, 0.35], glow: half(0.025, 0.04), glowColor: WARM }),
  hood: S('paint', halfHex('#94968f', '#a8a8a2'), { rough: 0.75, metal: 0, wear: 0, detail: 0, weather: 0.2, bounce: 0.3, ...lit(0.0108, 0.06) }),
  hoodU: S('paint', halfHex('#6e7270', '#8a8a86'), { rough: 0.75, metal: 0, wear: 0.1, detail: 0, bounce: 0.4, ...lit(0.0096, 0.03) }),
  frame: paint('#2e3032', { rough: 0.45, metal: 0.3, detail: 0 }),
  // podium
  red: S('granite', '#9a7a70', { sculpt: 'granite', wear: 0.2, rough: 0.6, age: 0.25, bounce: 0.3, ...lift(0.8) }),
  redE: S('granite', '#8c6e66', { wear: 0.25, rough: 0.6, detail: 0.5, bounce: 0.3, ...lift(0.8) }),
  band: S('limestone', '#c4c0ba', { wear: 0.2, rough: 0.7, detail: 0.4, bounce: 0.3, joints: [1.5, 0, 0.02, 0.4], ...lift(0.6) }),
  block: S('limestone', '#b0ada6', { sculpt: 'block', wear: 0.25, rough: 0.7, age: 0.45, bounce: 0.25, ...rise(1.75, 0, 13, '#ffe2c0') }),
  blockE: S('limestone', '#a5a29b', { wear: 0.3, rough: 0.75, detail: 0.5, age: 0.4, bounce: 0.25, ...rise(1.75, 0, 13, '#ffe2c0') }),
  white: coat('#cfd0cc', lift(0.6)),
  // The drive's frames: off-white render with joints, a little weathered.
  colonnade: S('plaster', '#bdbab2', { wear: 0.3, rough: 0.75, detail: 0.5, age: 0.45, bounce: 0.2, joints: [1.2, 0.6, 0.02, 0.4], ...rise(1.2, 6, 5, '#ffd8a8') }),
  lawn: S('foliage', '#4a5c36', { sculpt: 'lawn', rough: 0.9, age: 0.4 }),
  deck: S('roof', '#7a7a78', { wear: 0.4, sculpt: 'deck', age: 0.4 }),
  deckL: S('roof', '#a4a4a0', { wear: 0.35, sculpt: 'deck', age: 0.35 }),
  pave: S('paving', '#8c847c', { sculpt: 'pave', wear: 0.3, age: 0.3 }),
  setts: S('paving', '#a08c80', { sculpt: 'setts', wear: 0.25, age: 0.3 }),
  kerb: S('granite', '#a49c94', { wear: 0.35, rough: 0.75, detail: 0.5 }),
  driveSoffit: S('paint', '#a8a49c', { wear: 0.2, rough: 0.8, detail: 0.3, age: 0.4, bounce: 0.4, glow: 0.015, glowColor: WARM }),
  paveF: S('paving', '#8c847c', { wear: 0.3 }),
  louvre: coat('#8a8c8c', { sculpt: 'louvre' }),
  void: paint('#1e2022', { ao: 0.6 }),
  steel: S('steel-brushed', '#a8aaac', { rough: 0.4, wear: 0.2 }),
  brass: S('bronze', '#a88a58', { rough: 0.35, wear: 0.1 }),
  plant: S('concrete', '#9a9a98', { wear: 0.4, rough: 0.8 }),
  clear: S('glass-clear', '#b8c4c4'),
  vault: S('paint', '#8a9492', { sculpt: 'vaultmid', glow: half(0.32, 0.55), glowColor: halfHex('#ffbc78', '#ffcc94'), bounce: 0.3 }),
  vaultLo: S('paint', '#8a9492', { sculpt: 'vaultlo', glow: half(0.25, 0.4), glowColor: halfHex('#ffb470', '#ffc48c'), bounce: 0.3 }),
  canopy: S('paint', '#b0b4b2', { sculpt: 'canopy', glow: 0.16, glowColor: '#ffd29a', bounce: 0.5 }),
};
