// Surfaces of 71 Robinson Road: pale coated aluminium bands, sea-green glazing and a warm timber-lined lobby.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 1, glow: 1, sign: 0.8, light: 1 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, wear: 0.12, rough: 0.45, metal: 0.05, detail: 0.3, weather: 0.5, bounce: 0.4, ...o });
export const lamp = (glowColor: Hex, glow = 1.3, tint: Hex = '#e4e0d8'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
const inner = (mat: HeroMat, tint: Hex, glow: number, glowColor: Hex = WARM, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.7, glow, glowColor, wear: 0.05, ...o });

export const PALE: Hex = '#c9cdcd', WARM: Hex = '#ffd6a8', COOL: Hex = '#e4ecf6', GLASS: Hex = '#5f8c88';

export const M = {
  band: coat('#b4b8b8', { joints: [1.5, 0, 0.025, 0.5], glow: 0.04, glowColor: COOL, bounce: 0.5 }),
  lip: coat('#bcc0c0', { glow: 0.03, glowColor: COOL }),
  under: coat('#9a9e9e', { bounce: 0.6 }),
  fin: coat('#a8acac', { rough: 0.5, glow: 0.07, glowColor: '#f2ece4', bounce: 0.6 }),
  mull: coat('#8e9494', { detail: 0.1, glow: 0.03, glowColor: COOL }),
  dark: coat('#4a5052', { metal: 0.2 }),
  col: coat('#9a9ea0', { rough: 0.45, metal: 0.2, bounce: 0.5, joints: [0, 1.6, 0.02, 0.5], glow: 0.06, glowColor: '#f4e8da' }),
  soffit: coat('#b0aca6', { bounce: 0.7, glow: 0.08, glowColor: '#ffe0bc', joints: [1.5, 1.5, 0.015, 0.4] }),
  pave: S('granite', '#9c9a96', { rough: 0.6, wear: 0.3, bounce: 0.4, glow: 0.05, glowColor: '#ffe0bc' }),
  stone: S('granite', '#8e9092', { rough: 0.6, wear: 0.25, bounce: 0.4, glow: 0.05, glowColor: '#f0e4d4', joints: [1.5, 0.9, 0.015, 0.5] }),
  stair: S('granite', '#a6a8aa', { rough: 0.55, bounce: 0.5, glow: 0.06, glowColor: WARM }),
  planter: S('limestone', '#d8d4cc', { rough: 0.6, bounce: 0.5, glow: 0.14, glowColor: WARM }),
  leaf: S('foliage', '#4c6440', { rough: 0.9, bounce: 0.5 }),
  roof: S('roof', '#8a8a86', { rough: 0.9, wear: 0.4 }),
  plant: S('louvre', '#9a9e9e', { rough: 0.6 }),
  clear: { mat: 'glass-clear', tint: '#9ab4b0', rough: 0.06 } as HeroSurface,
  rail: { mat: 'glass-clear', tint: '#a8bcb8', rough: 0.06 } as HeroSurface,
  timberCeil: inner('timber', '#b8845a', 0.32, '#ffb878', { joints: [0.3, 0, 0.06, 0.7] }),
  hall: inner('limestone', '#d8c8b0', 0.3, '#ffd09a', { joints: [1.5, 3, 0.015, 0.4] }),
  hallFloor: inner('marble', '#cfc6b8', 0.3, '#ffd09a'),
  desk: inner('marble', '#e0dcd4', 0.4),
  door: inner('timber', '#5a4030', 0.12),
  logo: lamp('#f4f6f4', 0.45, '#e8ecea'),
  logoInk: coat('#3a4446', { metal: 0.2 }),
};

let R = new Rng(71);
export const reseed = () => { R = new Rng(71); };
export const rnd = (a = 0, b = 1) => R.range(a, b);

/** Lighting of one office floor: long tenant runs with a few gaps. */
export function floorRuns(n: number, level: number): HeroWindow[] {
  const share = [0.6, 0.3, 0.7, 0.15, 0.55, 0.2, 0.6, 0.25, 0.45, 0.15, 0.5, 0.25][level % 12];
  const kelvin = [4200, 5000, 3800, 5600][level % 4], out: HeroWindow[] = [];
  let i = 0, seed = level * 17;
  while (i < n) {
    const len = Math.round(rnd(5, 14)), on = rnd() < share, lit = on ? +rnd(0.4, 0.75).toFixed(1) : 0;
    const blind = rnd() < 0.35 ? +rnd(0.2, 0.6).toFixed(1) : 0, room = rnd() < 0.5 ? 'office' : 'office-open';
    seed++;
    for (let j = 0; j < len && i < n; j++, i++) out.push({ room, tint: GLASS, lit: on && rnd() < 0.08 ? 0.2 : lit, kelvin, blind, depth: 7, seed, reflect: 0.6 });
  }
  return out;
}

