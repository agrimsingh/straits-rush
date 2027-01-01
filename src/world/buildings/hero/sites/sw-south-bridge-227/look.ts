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

export const M = {
  // 227-231
  w227: R('#eceef0', 0.16, { detail: 0.4, rough: 0.8 }), w229: R('#e8eaec', 0.2, { detail: 0.4, rough: 0.84 }), w231: R('#ebeae8', 0.18, { detail: 0.4, rough: 0.78 }), coping: C('#3c3f44', { rough: 0.6 }),
  char: C('#3a3c42', { rough: 0.55 }), blackSh: C('#34363a', { rough: 0.6, wear: 0.2 }), stripeW: Fab('#d6d4ce'), stripeK: Fab('#303134'),
  gold: S('bronze', '#b09a68', { rough: 0.45 }), dome: G('#c09a50', 0.6),
  // 233-235
  w233: R('#e9eaec', 0.26, { detail: 0.5, rough: 0.85 }), cheers: G('#d4bc5c', 0.6), w235: R('#a8c8d8', 0.22, { detail: 0.35, rough: 0.82 }), t235: P('#b4d0dc', 0.22, { rough: 0.75 }),
  // 237-243
  wBank: R('#eeeeee', 0.2, { detail: 0.4, rough: 0.8 }), wBank2: R('#eaeae8', 0.24, { detail: 0.4, rough: 0.85 }), deco: P('#9a9c9e', 0.2), steelWin: C('#6c7478', { rough: 0.5, metal: 0.2 }),
  mustard: C('#a8943c', { rough: 0.55, wear: 0.15 }), canvas: Fab('#d2d4ce', { wear: 0.2 }), floorGrey: S('granite', '#8e8e8c', { scale: 1.2, wear: 0.3, rough: 0.65 }),
  // 245
  w245: R('#e4dcc8', 0.3, { detail: 0.5, rough: 0.85 }), t245: P('#e8e2d2', 0.22, { rough: 0.8 }),
  trim: P('#eeeeec', 0.14, { rough: 0.78 }), shutter: C('#e2e2de', { rough: 0.65, wear: 0.25 }), greenFab: Fab('#34504c', { wear: 0.25 }),
  // general
  rear: R('#d4d2cc', 0.4), party: R('#d2d0ca', 0.35), soffit: P('#e2e0dc', 0.1),
  walk: S('terracotta-floor', '#a27460', { wear: 0.3, rough: 0.7 }), walkGrey: S('paving', '#9a968e', { scale: 0.8, wear: 0.3 }), kerb: S('granite', '#8a8884', { wear: 0.4 }),
  void: C('#2a2826', { ao: 0.6, rough: 0.9 }), steel: C('#3b3a38', { rough: 0.4 }), alu: S('aluminium', '#b5b8b8', { rough: 0.35 }), iron: C('#2c2c2e', { rough: 0.6 }),
  glass: S('glass-clear', '#d6e2e0', { rough: 0.04 }),
  roof: S('roof', '#77736c', { wear: 0.3 }), ac: C('#c4c3bd', { wear: 0.3 }),
  lamp: S('emissive', '#fff0d8', { glow: 2.0, glowColor: '#ffd6a0' }),
  bin: C('#4a5e4e', { rough: 0.7, wear: 0.35 }),
};
