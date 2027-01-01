import type { HeroSurface } from '../../api';

const S = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
/** Painted plaster. */
export const P = (tint: string, wear = 0.2, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', tint, { wear, ...o });
/** Older, weathered lime plaster. */
export const R = (tint: string, wear = 0.35, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster-rough', tint, { wear, ...o });
/** Painted joinery or coated panel. */
export const C = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('panel', tint, { rough: 0.62, wear: 0.15, ...o });
/** Tint scaled by k. */
export const shade = (tint: string, k: number): string => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(tint.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');
/** Slight per-part variation of a surface. */
export const vary = (s: HeroSurface, n: number): HeroSurface => {
  const h = Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
  return { ...s, tint: shade(s.tint ?? '#cccccc', 0.975 + h * 0.04), wear: +((s.wear ?? 0.15) * (0.8 + ((h * 7) % 1) * 0.5)).toFixed(2), rough: +(0.72 + ((h * 13) % 1) * 0.18).toFixed(2) };
};
/** Painted timber boards. */
export const PT = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('timber-painted', tint, { wear: 0.15, ...o });
/** Backlit sign panel. */
export const G = (tint: string, glow = 0.8, o: Partial<HeroSurface> = {}): HeroSurface => S('emissive', tint, { glow, rough: 0.55, wear: 0, ...o });
export const T = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('timber', tint, { wear: 0.1, ...o });
export const Fab = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('fabric', tint, { wear: 0.15, ...o });

export const CLAY_TILE: HeroSurface = S('clay-roof', '#8e6a5a', { wear: 0.4 });
export const clay = (tint: string): HeroSurface => ({ ...CLAY_TILE, tint });


const wall = (tint: string, wear = 0.2, rough = 0.82): HeroSurface => R(tint, wear, { detail: 0.4, rough });

export const M = {
  w247: wall('#648fc4', 0.22), t247: P('#7098c8', 0.18, { rough: 0.78 }), s247: C('#5c84b6', { rough: 0.65, wear: 0.2 }),
  w249: wall('#76a2d4', 0.2, 0.8), t249: P('#82aad6', 0.16, { rough: 0.78 }), s249: C('#7098c8', { rough: 0.65, wear: 0.2 }),
  flute: P('#dfe6ea', 0.12, { rough: 0.75 }),
  w251: wall('#eceeec', 0.16, 0.8), w253: wall('#e8eae8', 0.2, 0.84), olive: P('#5c6854', 0.22, { rough: 0.78 }),
  plaque: C('#4e6a54', { rough: 0.55 }), greenFab: Fab('#3a5e58', { wear: 0.25 }), granite: S('granite', '#9a968e', { scale: 1.2, wear: 0.35, rough: 0.7 }),
  frame251: C('#4a3c38', { rough: 0.6 }),
  w255: wall('#e2dccb', 0.28, 0.86), red255: C('#9a4a4c', { rough: 0.65, wear: 0.25 }), maroon: S('tile', '#4e3434', { wear: 0.3, rough: 0.5 }),
  w257: wall('#e6e6e4', 0.22), o257: P('#a09a7c', 0.22, { rough: 0.78 }), s257: C('#a39c7e', { rough: 0.65, wear: 0.2 }),
  w259: wall('#ecedef', 0.2, 0.8), p259: wall('#e4e0d6', 0.25),
  w261: wall('#e8d088', 0.18), s261: C('#d8b45a', { rough: 0.62, wear: 0.15 }),
  w263: wall('#9cc0d4', 0.22), dark263: C('#343c48', { rough: 0.6, wear: 0.2 }),
  w265: wall('#e4dccb', 0.25, 0.84), red265: C('#8a4a46', { rough: 0.6, wear: 0.2 }),
  trim: P('#eeeeec', 0.14, { rough: 0.78 }), white: C('#e8e8e4', { rough: 0.65, wear: 0.15 }), blackSh: C('#34363a', { rough: 0.6, wear: 0.2 }),
  gold: S('bronze', '#b09a68', { rough: 0.45 }),
  rear: R('#d4d2cc', 0.4), party: R('#dcdad4', 0.35), soffit: P('#d0cec8', 0.15, { bounce: 0.2 }),
  walk: S('terracotta-floor', '#9e7060', { wear: 0.3, rough: 0.7 }), floorGrey: S('granite', '#8e8e8c', { scale: 1.2, wear: 0.3, rough: 0.65 }), kerb: S('granite', '#8a8884', { wear: 0.4 }),
  void: C('#2a2826', { ao: 0.6, rough: 0.9 }), steel: C('#3b3a38', { rough: 0.4 }), alu: S('aluminium', '#b5b8b8', { rough: 0.35 }), iron: C('#2c2c2e', { rough: 0.6 }),
  glass: S('glass-clear', '#d6e2e0', { rough: 0.04 }),
  roof: S('roof', '#77736c', { wear: 0.3 }), ac: C('#c4c3bd', { wear: 0.3 }),
  lamp: S('emissive', '#fff0d8', { glow: 2.0, glowColor: '#ffd6a0' }),
  bin: C('#4a5e4e', { rough: 0.7, wear: 0.35 }),
  leaf: S('foliage', '#56783c'), leaf2: S('foliage', '#3c5a30'), leaf3: S('foliage', '#6a8a44'),
};
/** Wall surface of each unit. */
export const WALLS: HeroSurface[] = [M.w247, M.w249, M.w251, M.w253, M.w255, M.w257, M.w259, M.w261, M.w263, M.w265];
