import type { Hex } from '../../../core/types';
import type { HeroSurface, HeroWindow } from '../../api';

export const WARM: Hex = '#ffbf80';
export const WHITE: Hex = '#f0ece3';

export const BRICK: HeroSurface = { mat: 'brick', tint: '#96705e', sculpt: 'brick', age: 0.25, bounce: 0.3 };
export const BRICK_IN: HeroSurface = { mat: 'brick', tint: '#86624f', sculpt: 'brick', age: 0.3, bounce: 0.5 };
export const bayBrick = (i: number, glow: number): HeroSurface => ({ mat: 'brick', tint: '#8f6a58', sculpt: `bay${i % 2}`, age: 0.25, bounce: 0.3, glow, glowColor: WARM });

export const trim = (tint: Hex = WHITE, glow = 0): HeroSurface => ({ mat: 'plaster', tint, sculpt: 'plaster', age: 0.12, bounce: 0.32, ...(glow ? { glow, glowColor: WARM } : {}) });
export const TRIM = trim();
export const TRIM_IN = { ...trim('#e2ddd3'), bounce: 0.5 };
export const SOFFIT: HeroSurface = { mat: 'plaster', tint: '#dcd6ca', sculpt: 'plaster', age: 0.15, bounce: 0.6 };
export const TRIM2: HeroSurface = { mat: 'plaster', tint: '#e2ddd2', wear: 0.2, detail: 0.35, bounce: 0.4 };
export const REVEAL: HeroSurface = { mat: 'plaster', tint: '#e4dfd5', sculpt: 'plaster', age: 0.12, bounce: 0.4, ao: 0.85 };
export const RAIL: HeroSurface = { mat: 'paint', tint: '#8d9492', wear: 0.15, rough: 0.55, metal: 0.2 };
export const PLINTH: HeroSurface = { mat: 'granite', tint: '#c4beb2', wear: 0.35, detail: 0.5, rough: 0.7, age: 0.3, bounce: 0.3 };
export const JOINERY: HeroSurface = { mat: 'timber-painted', tint: '#e8e5de', wear: 0.15, detail: 0.3, rough: 0.5 };
export const PIPE: HeroSurface = { mat: 'paint', tint: '#e2dfd8', wear: 0.2, detail: 0.2, rough: 0.4, metal: 0.1 };
export const IRON: HeroSurface = { mat: 'steel-dark', tint: '#3a3d3e', wear: 0.1 };
export const FLOOR: HeroSurface = { mat: 'terracotta-floor', tint: '#9a6a55', wear: 0.3, bounce: 0.5 };
export const CLAY: HeroSurface[] = ['#9c6652', '#96614f', '#a06a56'].map((tint) => ({ mat: 'clay-roof', tint: tint as Hex, wear: 0.35 }));
export const RIDGE: HeroSurface = { mat: 'clay-roof', tint: '#7f5446', wear: 0.3, detail: 0.4 };
export const COPPER: HeroSurface = { mat: 'paint', tint: '#8a9892', sculpt: 'copper', age: 0.25, bounce: 0.4 };
export const RIB: HeroSurface = { mat: 'paint', tint: '#94a09b', wear: 0.2, detail: 0.2, rough: 0.45, metal: 0.3 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#ffe0b0', glow: 2.2, glowColor: WARM };
export const BACK: HeroSurface = { mat: 'plaster', tint: '#b8b0a4', wear: 0.4 };
export const tile = (name: string, tint: Hex = WHITE, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, sculpt: name, age: 0.1, bounce: 0.4, ...o });

export const glass = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'restaurant', tint: '#5d6468', lit, kelvin: 2800, depth: 5, seed, reflect: 0.6, grade: { gain: 0.75, recess: [0.3, 0.3] }, ...o,
});
