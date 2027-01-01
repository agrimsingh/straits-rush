// Dimensions, materials and the knobs that differ between variants.
import type { HeroSurface, HeroWindow } from '../../api';
import type { Hex } from '../../../core/types';
import { hash } from './kit';

export const V = {
  data: 'st-hokien-a-r1b/sculpt.json',
  reflect: 0.7,
  gain: 1.0,
  drumGlow: 0.45,
  northFill: 0.5,
  drumFill: 0.4,
  podiumFill: 0.8,
  finDepth: 0.2,
  finWidth: 0.08,
  blade: 0.065,
  clear: 1.0,
  /** Centre and half-length of the lower southern drum along the street. */
  lowU: 63.2,
  lowR: 7.2,
  /** Height of the planted bed along the colonnade. */
  hedge: 1.3,
  /** Position along the street and scale of each tree in the colonnade, as in the December 2026 photographs. */
  trees: [[7, 1.0], [16, 1.05], [24, 1.0], [32.5, 1.05], [41, 1.0], [51, 1.0], [59.5, 1.05], [67, 1.0], [74, 0.95]] as [number, number][],
  /** Northern end of the first drum. */
  drumN: 9.5,
};

/** The rebuilt north end of the first drum. */
export const N = {
  /** Angle on the drum where the rebuilt glazing ends. */
  end: -20,
  inside: 0.7,
  transmit: '#b4d4d0' as Hex,
  frame: '#262e30' as Hex,
};

export const BAY = 1.5, ST = 4.5, SOF = 10.5, WALK = 0.15;
export const fl = (k: number) => SOF + k * ST;
/** Screen outline on the site grid. */
export const U0 = 1.2, E0 = 0.6, LEN = 75, DEP = 43.5, POD = 52.5;
export const U1 = U0 + LEN, E1 = E0 + DEP, EP = E0 + POD;
export const K_POD = 5, K_VOID = 10, K_SW0 = 14, K_SW1 = 17, K_NE0 = 17, K_NE1 = 20.5, K_ROOF = 24, K_TOP = 31.5;
export const VOID = 18, SWG = 16.5, NEU = 6, NEE = 18, CRU = 4.5, CRE = 13.5;
/** Column grid. */
export const CU0 = U0 + 1.5, CE0 = E0 + 1.2, CR = 0.72;

export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, wear: 0.1, ...o });
const art = (tile: string, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('paint', tint, { sculpt: tile, wear: 0, weather: 0, ...o });

export const COOL: Hex = '#d6e8f0', WARM: Hex = '#ffd9a8';

export const M = {
  fin: S('paint', '#d0d6dc', { rough: 0.4, metal: 0.1, detail: 0, bounce: 0.85, glow: 0.035, glowColor: COOL, weather: 0.2 }),
  finSide: S('paint', '#8c96a0', { rough: 0.42, metal: 0.1, detail: 0, bounce: 0.7, glow: 0.025, glowColor: COOL, weather: 0.2 }),
  blade: S('paint', '#eef2f6', { rough: 0.45, metal: 0.1, detail: 0, bounce: 1.3, mullion: true, glow: 0.025, glowColor: COOL, weather: 0.2 }),
  bladeU: S('paint', '#b0b8c0', { rough: 0.5, metal: 0.1, detail: 0, bounce: 0.9, mullion: true, glow: 0.02, glowColor: COOL, weather: 0.2 }),
  rail: S('paint', '#a8aeb4', { rough: 0.4, metal: 0.1, detail: 0, bounce: 0.6, glow: 0.03, glowColor: COOL, weather: 0.2 }),
  spandrel: art('spandrel', '#6a6a6a', { bounce: 0.5, glow: 0.02, glowColor: COOL }),
  veil: art('veil', '#8a8c8e', { sculpt: { tile: 'veil', repeat: true }, bounce: 0.6, glow: 0.08, glowColor: '#cfe4ec' }),
  far: art('far', '#6c747c', { bounce: 0.5, glow: 0.4, glowColor: '#e6e2d8' }),
  farLit: art('farlit', '#6c747c', { bounce: 0.5, glow: 0.4, glowColor: '#dfe6ec' }),
  column: S('paint', '#b0b0b2', { sculpt: 'column', metal: 0.3, wear: 0, weather: 0, bounce: 0.5, glow: 0.03, glowColor: COOL }),
  columnFar: S('paint', '#94969a', { rough: 0.4, metal: 0.3, detail: 0, bounce: 0.5, glow: 0.03, glowColor: COOL }),
  soffit: S('paint', '#5c6062', { sculpt: 'soffit', wear: 0, bounce: 0.35, glow: 0.04, glowColor: COOL }),
  soffitFar: S('paint', '#5c6062', { rough: 0.7, detail: 0.1, bounce: 0.35, glow: 0.03, glowColor: COOL }),
  pave: S('granite', '#8e8a86', { sculpt: 'pave', wear: 0.2, age: 0.3, bounce: 0.3 }),
  paveFar: S('granite', '#8a8682', { rough: 0.6, wear: 0.3, bounce: 0.5 }),
  core: S('tile', '#8a8076', { sculpt: 'core', wear: 0.1, bounce: 0.7, glow: 0.03, glowColor: WARM }),
  coreLit: S('tile', '#a8a49c', { sculpt: 'core', wear: 0.1, bounce: 0.6, glow: 0.35, glowColor: '#eef0f2' }),
  roof: S('roof', '#7c7c7a', { wear: 0.3 }),
  deck: S('granite', '#8a8884', { rough: 0.7, wear: 0.3, bounce: 0.4 }),
  steel: S('steel-brushed', '#b0b4b6', { rough: 0.35, metal: 0.6, detail: 0.2, bounce: 0.6 }),
  dark: S('paint', '#2a2e30', { rough: 0.5, metal: 0.2, detail: 0, bounce: 0.5 }),
  trim: S('paint', '#3c4a4a', { rough: 0.4, metal: 0.3, detail: 0, bounce: 0.6 }),
  joint: S('paint', '#34403f', { rough: 0.4, metal: 0.2, detail: 0, bounce: 0.6, weather: 0 }),
  lobby: art('lobby', '#3c6a62', { fill: V.drumFill + 0.1, glow: V.drumGlow, glowColor: '#e8f4f4' }),
  gap: art('gap', '#141c1c', { fill: 0.3, glow: 0.4, glowColor: '#f0ece4' }),
  podium: art('podium', '#6a7884', { fill: V.podiumFill, glow: 0.35, glowColor: '#f0ece4' }),
  rib: S('paint', '#c0c8c8', { rough: 0.4, metal: 0.1, detail: 0, bounce: 0.6, glow: 0.05, glowColor: COOL }),
  roofGlass: S('paint', '#8a9c9c', { rough: 0.3, metal: 0.1, detail: 0, bounce: 0.6, glow: 0.12, glowColor: COOL }),
  rail2: S('glass-clear', '#b0c4c4', { rough: 0.06 }),
  lamp: S('emissive', '#f4f0e8', { indoor: 0.4, glow: 0.8, glowColor: '#eef2f4' }),
  signs: art('signs', '#303030', { fill: 1.0, glow: 0.25, glowColor: '#ffffff' }),
  leaf: art('leaf', '#34502a', { mat: 'foliage', bounce: 0.8 }),
  hedge: art('hedge', '#2c4420', { mat: 'foliage', bounce: 0.7 }),
  leaves: ['#1a2e14', '#28401e', '#3c5a2c', '#56763e'].map((c) => S('foliage', c, { scale: 0.35, bounce: 0.8, ao: 1.3, weather: 0 })),
  canopy: art('canopy', '#3a5428', { mat: 'foliage', bounce: 0.8 }),
  bark: art('bark', '#6a5040', { bounce: 0.5 }),
  kerb: S('granite', '#6e6c68', { rough: 0.7, wear: 0.3, bounce: 0.5 }),
  water: S('paint', '#3a4a4c', { rough: 0.08, metal: 0.6, detail: 0, mirror: 0.8 }),
};

export const drumSkin = (tile: string): HeroSurface => art(tile, '#3e5c5a', { fill: tile === 'drumN' ? V.northFill : V.drumFill, glow: V.drumGlow, glowColor: '#f4f0e8' });

const px = (x0: number, y0: number, x1: number, y1: number): [number, number, number, number] => [(x0 + 2) / 512, 1 - (y1 - 2) / 256, (x1 - 2) / 512, 1 - (y0 + 2) / 256];
export const SIGN = {
  seven: px(0, 0, 128, 256), fifteen: px(128, 0, 256, 128), e: px(128, 128, 256, 256),
  flash: px(256, 0, 512, 64), salad: px(256, 64, 512, 128),
};

export const GLASS: Hex = '#6a7884';

/** Office glazing for room `i` of storey `k` on face `f`. Tenants light runs of rooms along a floor. */
export function office(f: number, k: number, i: number, o: Partial<HeroWindow> = {}): HeroWindow {
  // night photos show most offices dark, with a few tenant floors lit in runs
  const floorOn = hash(k, f, 1) < 0.35, run = hash(k, f, 10 + Math.floor((i + (k % 3)) / 3));
  const on = floorOn ? run < 0.6 : run < 0.06;
  // the podium sits below the per-tower night look, so it is held back here
  const lit = on ? +(k < 6 ? 0.2 + 0.2 * hash(k, i, f) : 0.45 + 0.4 * hash(k, i, f)).toFixed(1) : 0;
  const kelvin = [3800, 4300, 4800, 4300][Math.floor(hash(k, f, 3) * 4)];
  const b = hash(k, i, f + 20), blind = b < 0.12 ? [0.33, 0.5, 0.67][Math.floor(b * 23) % 3] : 0;
  // broad patches of bright sky and dark reflected trees across the lower floors
  const patch = Math.sin(i * 0.9 + k * 1.3 + f) * 0.5 + Math.sin(i * 0.37 - k * 0.8 + f * 2) * 0.5 + (hash(k, i, f + 30) - 0.5) * 0.6;
  const g = k < 6 ? (patch + k * 0.15 > 0.6 ? 1.7 : patch + k * 0.15 < 0.1 ? 0.5 : 1.0) : [0.9, 1, 1.1][Math.floor(hash(k, i, f + 31) * 3)];
  return { room: hash(k, i, f + 5) < 0.5 ? 'office' : 'office-open', tint: GLASS, lit, kelvin, blind, depth: 7, seed: 1 + Math.floor(hash(k, i, f + 9) * 40), reflect: V.reflect, grade: { gain: V.gain * g, steady: k < 6 ? 0.1 : 0.6 }, ...o };
}
