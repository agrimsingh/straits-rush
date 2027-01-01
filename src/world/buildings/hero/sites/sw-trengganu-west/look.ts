import { hexToRgb, rgbToHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Scale a colour's brightness. */
export const shade = (c: Hex, k: number): Hex => { const [r, g, b] = hexToRgb(c); return rgbToHex(r * k, g * k, b * k); };

export const CLAY_ROOF: HeroSurface = { mat: 'clay-roof', tint: '#8a5c50', scale: 1.2, wear: 0.5, rough: 0.8 };
export const ROOF_TINTS: Hex[] = ['#8a5c50', '#84605a', '#8e5e50', '#7f5a52', '#88625a'];
export const CLAY_RIDGE: HeroSurface = { mat: 'plaster-rough', tint: '#7a564e', wear: 0.55, rough: 0.85 };
export const TERRACOTTA_FLOOR: HeroSurface = { mat: 'terracotta-floor', tint: '#8a5e4e', wear: 0.45, rough: 0.7 };
export const PLASTER_ROUGH: HeroSurface = { mat: 'plaster-rough', tint: '#e2e0dc', wear: 0.5, rough: 0.9, ao: 1.1 };
export const TIMBER_SOFFIT: HeroSurface = { mat: 'timber-painted', tint: '#b8b2a8', wear: 0.4, rough: 0.75, ao: 1.15 };
export const CORRUGATED: HeroSurface = { mat: 'corrugated', tint: '#55575a', metal: 0.15, wear: 0.5, rough: 0.6 };

export const WALL_HEX: Hex = '#eeece8';
export const WALL: HeroSurface = { mat: 'plaster-rough', tint: WALL_HEX, wear: 0.22, detail: 0.6, rough: 0.88, ao: 1.15 };
/** Slightly different repaints along the frontage. */
export const WALL_TINTS: Hex[] = ['#eeece8', '#ebe9e5', '#f0ede7', '#eae9e7', '#efedea', '#ece9e3'];
export const TRIM: HeroSurface = { mat: 'plaster', tint: '#f2f0ec', wear: 0.2, detail: 0.6, rough: 0.85, ao: 1.15 };
export const DUSTY: HeroSurface = { mat: 'plaster', tint: '#e2e0dc', wear: 0.45, detail: 0.7, rough: 0.95, ao: 1.15 };
export const SHUTTER_HEX: Hex = '#e6dcc8';
export const SHUTTER_TINTS: Hex[] = ['#e6dcc8', '#e2d8c5', '#e8dfcc', '#dfd6c4'];
/** Cream surrounds of the shuttered windows. */
export const SURROUND: HeroSurface = { mat: 'plaster', tint: '#e9dfcc', wear: 0.25, detail: 0.5, rough: 0.85, ao: 1.15 };
export const SHUTTER: HeroSurface = { mat: 'timber-painted', tint: SHUTTER_HEX, scale: 3, rough: 0.62, detail: 0.35, wear: 0.25 };
export const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#d2c6b0', scale: 0.7, metal: 0, rough: 0.7, detail: 0.7, wear: 0.25 };
export const JOINERY: HeroSurface = { mat: 'timber-painted', tint: '#74383a', scale: 3, rough: 0.55, detail: 0.35, wear: 0.15 };
export const PIPE: HeroSurface = { mat: 'paint', tint: '#e6e4e0', rough: 0.55, detail: 0.6, wear: 0.4 };
export const DARK: HeroSurface = { mat: 'steel-dark', tint: '#2e2e30', rough: 0.55, metal: 0.4 };
export const BRASS: HeroSurface = { mat: 'bronze', tint: '#a08a5e', rough: 0.45 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#a8a8a6', rough: 0.42 };
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#b8c2c0', rough: 0.08 };
export const LACQUER: HeroSurface = { mat: 'paint', tint: '#7a2e2c', rough: 0.45, detail: 0.4, wear: 0.15 };
export const TEAK: HeroSurface = { mat: 'timber', tint: '#6e4e38', scale: 0.6, rough: 0.6 };
export const GRANITE: HeroSurface = { mat: 'granite', tint: '#8a8782', scale: 0.7, wear: 0.55, rough: 0.8 };
export const RED: Hex = '#8e2e36';

export const paint = (tint: Hex, rough = 0.65): HeroSurface => ({ mat: 'paint', tint, rough, detail: 0.5, wear: 0.2 });
export const cloth = (tint: Hex): HeroSurface => ({ mat: 'fabric', tint, rough: 0.95, detail: 0.5, wear: 0.1 });
export const board = (tint: Hex, rough = 0.5): HeroSurface => ({ mat: 'panel', tint, rough });
export const surf = (mat: HeroMat, tint: Hex, extra: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...extra });
export const worn = (s: HeroSurface, wear: number): HeroSurface => ({ ...s, wear });
export const lamp = (color: Hex, glow = 1, tint: Hex = '#e6ddcc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor: color });

/** Window seeds that select interior variant 0..3 of a room set. */
export const VAR = [[5, 48, 12, 55], [4, 15, 7, 23], [1, 8, 9, 11], [2, 3, 6, 10]];

// Plan extents.
export const U0 = -31.9, U1 = -8.0, V0 = 1.0, V1 = 44.4, UNIT = 6.2;
export const PAV = 4.4;       // depth of each corner pavilion along the side street
export const CORNER = 7.8;    // width of the corner bay on each side street

// Levels above ground.
export const STEP = 0.15;     // walkway floor
export const WAY = 2.2;       // walkway depth
export const CEIL = 3.75;     // walkway ceiling
export const L2 = 4.5;        // second storey floor
export const L3 = 8.7;        // third storey floor
export const TOP = 12.9;      // top of wall
export const ATTIC = 14.5;    // top of the pavilion wall
export const EAVE = 0.75;     // eave projection
export const PITCH = 0.42;
export const roofAt = (d: number) => TOP + 0.3 - d * PITCH;
