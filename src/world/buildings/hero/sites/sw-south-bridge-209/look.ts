import type { HeroSurface } from '../../api';

const S = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
/** Painted plaster. */
export const P = (tint: string, wear = 0.2, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', tint, { wear, ...o });
/** Older, weathered lime plaster. */
export const R = (tint: string, wear = 0.35, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster-rough', tint, { wear, ...o });
/** Painted joinery or coated panel. */
export const C = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('panel', tint, { rough: 0.5, wear: 0.1, ...o });
/** Painted timber boards. */
export const PT = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('timber-painted', tint, { wear: 0.15, ...o });
/** Backlit sign panel. */
export const G = (tint: string, glow = 0.8, o: Partial<HeroSurface> = {}): HeroSurface => S('emissive', tint, { glow, rough: 0.4, wear: 0, ...o });
export const T = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('timber', tint, { wear: 0.1, ...o });
export const Fab = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => S('fabric', tint, { wear: 0.15, ...o });

export const CLAY_TILE: HeroSurface = S('clay-roof', '#a06048', { wear: 0.3 });
export const clay = (tint: string): HeroSurface => ({ ...CLAY_TILE, tint });

export const M = {
  // 209
  w209: P('#d8d5ce', 0.15), t209: P('#e0ddd6', 0.1), g209: P('#b4b5b6', 0.15), sh209: C('#dcd9d2', { rough: 0.55 }),
  lacquer: C('#1d1715', { rough: 0.25 }), gold: S('bronze', '#c09a50', { rough: 0.3 }), darkWood: T('#3a2419', { rough: 0.4 }),
  // 211-217
  wBeat: P('#d9d7d1', 0.2), maroon: P('#86403c', 0.22), maroonT: C('#7a3a36', { rough: 0.55 }), orange: G('#c27a48', 0.5),
  // 219-225
  w219: R('#d8cfbb', 0.35, { detail: 0.6 }), w221: R('#d0d2cc', 0.35, { detail: 0.6 }), w223: P('#dedcd6', 0.18), w225: P('#dbd7cf', 0.22),
  trim: P('#e0ded8', 0.12), shutter: C('#dad8d1', { rough: 0.6 }), green: C('#2a6450'), greenFab: Fab('#2a6250'),
  black: Fab('#2a2a2e'), purple: G('#5a3c52', 0.35), brown: P('#7a5044', 0.2),
  // general
  rear: R('#c8c4ba', 0.45), party: R('#c6c2b9', 0.4), foot: R('#a8a398', 0.6), soffit: P('#d6d3cc', 0.1),
  walk: S('terracotta-floor', '#a0604a', { wear: 0.25 }), walkGrey: S('paving', '#9a968e', { scale: 0.8, wear: 0.3 }), kerb: S('granite', '#8a8884', { wear: 0.4 }),
  void: C('#2a2826', { ao: 0.6, rough: 0.9 }), steel: C('#3b3a38', { rough: 0.4 }), alu: S('aluminium', '#b5b8b8', { rough: 0.35 }), iron: C('#262628', { rough: 0.45 }),
  glass: S('glass-clear', '#d6e2e0', { rough: 0.04 }), frosted: S('glass-clear', '#d6e2e0', { frost: 0.8 }),
  roof: S('roof', '#77736c', { wear: 0.3 }), zinc: S('corrugated', '#8f8a82', { wear: 0.4 }), ac: C('#c4c3bd', { wear: 0.3 }),
  lamp: S('emissive', '#fff0d8', { glow: 2.0, glowColor: '#ffd6a0' }),
  leaf: S('foliage', '#3a5a2c', { scale: 0.2, ao: 1.2 }), leaf2: S('foliage', '#56753a', { scale: 0.2, ao: 1.3 }),
  stem: T('#6b5a44'), pot: P('#a06048', 0.3), potDark: C('#2e2c2a'), potWhite: C('#cfcac0', { rough: 0.3 }),
  bin: C('#40584a', { rough: 0.6, wear: 0.3 }), cone: C('#cc6a3a'),
};
