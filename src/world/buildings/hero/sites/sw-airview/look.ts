import type { Hex } from '../../../core/types';
import type { HeroSurface, HeroWindow } from '../../api';

export const WARM: Hex = '#ffc48a';
export const GREY: Hex = '#cfd3d7';
export const PALE: Hex = '#dfe2e4';
export const ROSE: Hex = '#9a6563';

export const wall = (tint: Hex = GREY, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, sculpt: 'plaster', age: 0.06, bounce: 0.35, weather: 0.2, ...o });
export const WALL = wall();
export const WALLS: HeroSurface[] = [wall(GREY), wall('#ccd0d4'), wall('#d2d5d8'), wall('#ced1d4')];
export const ARC = wall('#c9cdd1', { age: 0.12 });
export const INNER = wall('#d2d0cc', { bounce: 0.6, age: 0.12 });
export const TRIM: HeroSurface = { mat: 'plaster', tint: PALE, rough: 0.62, detail: 0.15, wear: 0.05, bounce: 0.35, weather: 0.25 };
export const SOFFIT: HeroSurface = { mat: 'plaster', tint: '#d2d2cf', rough: 0.85, detail: 0.15, bounce: 0.7 };
export const REVEAL: HeroSurface = { mat: 'plaster', tint: '#c6c9cc', rough: 0.85, detail: 0.3, bounce: 0.45, ao: 0.8 };
export const STONES: HeroSurface[] = ['#c4bbaa', '#b9b0a0', '#cbc2b2'].map((tint) => ({ mat: 'limestone', tint: tint as Hex, rough: 0.8, wear: 0.3, detail: 0.6, age: 0.35, bounce: 0.35 }));
export const KERB: HeroSurface = { mat: 'granite', tint: '#a8a49c', rough: 0.75, wear: 0.35, bounce: 0.3 };
export const FLOOR: HeroSurface = { mat: 'terracotta-floor', tint: '#a8614a', rough: 0.6, wear: 0.3, bounce: 0.55 };
export const ROSES: HeroSurface[] = [ROSE, '#95615f', '#9f6a67'].map((tint) => ({ mat: 'timber-painted', tint: tint as Hex, rough: 0.5, detail: 0.35, wear: 0.12, bounce: 0.3 }));
export const PANEL: HeroSurface = { mat: 'timber-painted', tint: '#8f5c5b', rough: 0.55, detail: 0.3, bounce: 0.3, ao: 0.85 };
export const STAINED: HeroSurface[] = ['#5f6f7c', '#62756a', '#6b6a78'].map((tint) => ({ mat: 'paint', tint: tint as Hex, rough: 0.25, metal: 0.2, detail: 0, bounce: 0.3 }));
export const JOINERY: HeroSurface = { mat: 'timber-painted', tint: '#e4e1d8', rough: 0.45, detail: 0.25, bounce: 0.4 };
export const DARK: HeroSurface = { mat: 'paint', tint: '#2a2b2c', rough: 0.9, detail: 0 };
export const SLAT: HeroSurface = { mat: 'timber-painted', tint: '#6f6d69', rough: 0.6, detail: 0.2, bounce: 0.25, ao: 0.75 };
export const SHOP: HeroSurface = { mat: 'timber-painted', tint: '#2e2724', rough: 0.4, detail: 0.3, bounce: 0.4 };
export const PIPE: HeroSurface = { mat: 'paint', tint: '#dfe1e2', rough: 0.4, detail: 0.2, wear: 0.15, bounce: 0.3 };
export const IRON: HeroSurface = { mat: 'steel-dark', tint: '#3b3d3f', rough: 0.45 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b4b6b6', rough: 0.35 };
export const FIXTURE: HeroSurface = { mat: 'aluminium', tint: '#9a9d9f', rough: 0.4 };
export const CLAY: HeroSurface[] = ['#a25f48', '#9c5a45', '#a8654d'].map((tint) => ({ mat: 'clay-roof', tint: tint as Hex, rough: 0.8, wear: 0.3 }));
export const RIDGE: HeroSurface = { mat: 'clay-roof', tint: '#8c5443', rough: 0.75, detail: 0.4, wear: 0.3 };
export const FASCIA: HeroSurface = { mat: 'timber-painted', tint: '#6e3f36', rough: 0.55, detail: 0.3, bounce: 0.3 };
export const RAFTER: HeroSurface = { mat: 'timber', tint: '#7a5a4c', rough: 0.7, bounce: 0.6 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#f2ead8', glow: 1.6, glowColor: WARM };
export const BACK: HeroSurface = { mat: 'plaster', tint: '#cfd1d2', wear: 0.3, detail: 0.5 };
export const WOOD: HeroSurface = { mat: 'timber', tint: '#8a5a3a', rough: 0.6, bounce: 0.4 };
export const RED: HeroSurface = { mat: 'paint', tint: '#9c2a26', rough: 0.4, detail: 0.1, bounce: 0.4 };
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, detail: 0.1, bounce: 0.4, ...o });
export const tile = (name: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt: name, bounce: 0.5, ...o });

export const glass = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office', tint: '#4c5256', lit, kelvin: 3200, depth: 5, seed, reflect: 0.55, grade: { gain: 0.7, recess: [0.3, 0.3] }, ...o,
});
export const shopGlass = (seed: number, lit = 0.5, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'restaurant', tint: '#34322f', lit, kelvin: 2900, depth: 7, seed, reflect: 0.65, grade: { gain: 0.55 }, ...o,
});
