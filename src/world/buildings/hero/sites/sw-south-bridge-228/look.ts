import type { Hex } from '../../../core/types';
import type { HeroSurface } from '../../api';

const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const C = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('panel', tint, { rough: 0.6, wear: 0.15, ...o });
export const T = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('timber', tint, { wear: 0.1, ...o });
export const Fab = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('fabric', tint, { wear: 0.15, ...o });
export const shade = (tint: Hex, k: number): Hex => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(tint.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');

const G = 4;
/** Light from the shops and street lamps, fading up the facade. */
export const lit = (s: HeroSurface, glow: number, glowColor: Hex = '#e8ecff', at = 3.6, fall = 9): HeroSurface => ({ ...s, glow, glowColor, wash: [G + at, fall] });
/** Painted plaster from the generated photograph. */
export const P = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', tint, { sculpt: 'plaster', wear: 0.2, age: 0.25, bounce: 0.2, ...o });
/** Colour photograph from the atlas. */
export const A = (tile: string, tint: Hex, glow = 0, glowColor: Hex = '#ffffff', o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint, sculpt: tile, wear: 0, ...(glow ? { glow, glowColor } : {}), ...o });

/** Tinted plaster tile carrying baked light. */
export const skin = (tile: string, tint: Hex, glow: number, glowColor: Hex = '#e8ecff'): HeroSurface => S('plaster', tint, { sculpt: tile, wear: 0.2, age: 0.25, glow, glowColor });

export const WALL: Hex = '#d8d8d4';
export const M = {
  wall: P(WALL),
  trim: P('#e0e0dc', { age: 0.25 }),
  low: P('#c8c7c2', { age: 0.5, wear: 0.4 }),
  reveal: P('#a4a5a2', { ao: 0.7 }),
  rear: P('#b0afaa', { age: 0.6, wear: 0.4 }),
  soffit: S('plaster', '#b8b6b0', { wear: 0.15, bounce: 0.3 }),
  frame: C('#25272b', { rough: 0.45, wear: 0.1 }),
  floor: S('terracotta-floor', '#8e5640', { wear: 0.2, age: 0.3 }),
  kerb: S('granite', '#8a8884', { wear: 0.4 }),
  void: C('#1e1d1c', { ao: 0.6, rough: 0.9 }),
  steel: C('#3b3a38', { rough: 0.4 }), alu: S('aluminium', '#b5b8b8', { rough: 0.35 }), iron: C('#2c2c2e', { rough: 0.6 }),
  glass: S('glass-clear', '#c8d4d4', { rough: 0.05 }),
  roof: S('roof', '#77736c', { wear: 0.4 }), tile: S('clay-roof', '#86665a', { wear: 0.4 }),
  ac: C('#c4c3bd', { wear: 0.3 }),
  lamp: S('emissive', '#fff0d8', { glow: 1.6, glowColor: '#ffe2c0' }),
  leaf: S('foliage', '#56783c'), leaf2: S('foliage', '#3c5a30'), leaf3: S('foliage', '#6a8a44'),
};
