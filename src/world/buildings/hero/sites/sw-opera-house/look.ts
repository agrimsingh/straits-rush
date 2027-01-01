import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

export const CLAY_ROOF: HeroSurface = { mat: 'clay-roof', tint: '#8a5442', scale: 1.25, wear: 0.45 };
export const CLAY_ROOF_17: HeroSurface = { mat: 'clay-roof', tint: '#82584a', scale: 1.25, wear: 0.55 };
export const CLAY_RIDGE: HeroSurface = { mat: 'plaster-rough', tint: '#7a4c3e', wear: 0.4 };
export const GLAZED_TILE: HeroSurface = { mat: 'paint', tint: '#3b6257', rough: 0.26, detail: 0.5, wear: 0.2 };
export const GLAZED_PAN: HeroSurface = { mat: 'paint', tint: '#31564c', rough: 0.32, detail: 0.6, wear: 0.25 };
export const TERRACOTTA_FLOOR: HeroSurface = { mat: 'terracotta-floor', tint: '#8c5a48', wear: 0.4 };
export const PLASTER_ROUGH: HeroSurface = { mat: 'plaster-rough', tint: '#d3cfc6', wear: 0.6 };
export const TIMBER_PAINTED: HeroSurface = { mat: 'timber-painted', tint: '#dcd8cf', scale: 2.5, detail: 0.5, wear: 0.25 };
export const TIMBER_SOFFIT: HeroSurface = { mat: 'timber-painted', tint: '#8d8478', wear: 0.3 };
export const CORRUGATED: HeroSurface = { mat: 'corrugated', tint: '#6e7472', metal: 0.3, wear: 0.5 };
export const BRICK: HeroSurface = { mat: 'brick', tint: '#8a5e4c' };

export const WALL_HEX: Hex = '#d8d4cb';
export const WALL: HeroSurface = { mat: 'plaster-rough', tint: WALL_HEX, wear: 0.3, detail: 0.6 };
/** Slightly different repaints along the frontage. */
export const WALL_TINTS: Hex[] = ['#d8d4cb', '#d3d0c8', '#dbd6cb', '#d5d2cc', '#dad7d0'];
export const TRIM: HeroSurface = { mat: 'plaster', tint: '#e3e0d8', wear: 0.2, detail: 0.7 };
export const SHUTTER_HEX: Hex = '#ddd9cf';
export const CREAM_HEX: Hex = '#d6cbae';
export const SHUTTER: HeroSurface = { mat: 'timber-painted', tint: SHUTTER_HEX, scale: 3, rough: 0.5, detail: 0.4, wear: 0.2 };
export const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#d2cec4', scale: 0.6, metal: 0, rough: 0.6, detail: 0.7, wear: 0.2 };
export const PIPE: HeroSurface = { mat: 'paint', tint: '#cfcbc3', rough: 0.4, detail: 0.5, wear: 0.3 };
export const DECK: HeroSurface = { mat: 'timber-painted', tint: '#8f867a', wear: 0.4 };
export const DARK: HeroSurface = { mat: 'steel-dark', tint: '#2c2c2e', rough: 0.4 };
export const BRASS: HeroSurface = { mat: 'bronze', tint: '#a88a55', rough: 0.3 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b8b8b6', rough: 0.28 };
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#d2dad8', rough: 0.06 };
export const LACQUER: HeroSurface = { mat: 'paint', tint: '#6e2a24', rough: 0.3, detail: 0.4, wear: 0.1 };
export const TEAK: HeroSurface = { mat: 'timber', tint: '#6e4c34', scale: 0.6 };
export const GRANITE: HeroSurface = { mat: 'granite', tint: '#87837c', scale: 0.7, wear: 0.5 };

export const paint = (tint: Hex, rough = 0.6): HeroSurface => ({ mat: 'paint', tint, rough, detail: 0.5, wear: 0.15 });
export const board = (tint: Hex): HeroSurface => ({ mat: 'panel', tint, rough: 0.32 });
export const surf = (mat: HeroMat, tint: Hex, extra: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...extra });
export const worn = (s: HeroSurface, wear: number): HeroSurface => ({ ...s, wear });
export const lamp = (color: Hex, glow = 1, tint: Hex = '#e6ddcc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor: color });

// Levels above ground.
export const STEP = 0.15;     // five-foot way floor
export const WAY = 2.3;       // five-foot way depth
export const CEIL = 3.85;     // five-foot way ceiling
export const L2 = 4.55;       // second storey floor
export const L3 = 9.05;       // third storey floor
export const TOP = 13.4;      // top of wall
export const BALC = 1.55;     // balcony projection
export const EAVE = 2.75;     // eave projection
export const PITCH = 0.36;
export const roofAt = (d: number) => TOP + 0.12 - d * PITCH;
