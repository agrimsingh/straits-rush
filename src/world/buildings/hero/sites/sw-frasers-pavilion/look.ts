// Plan, levels and materials of the restaurant pavilion in front of Frasers Tower.
import { orient } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';
import { edges } from './kit';

/** Floor level, just above the highest terrain under the walls. */
export const G = 4.45;

/** Wall line. Edges 0–3 are the glazed west and south fronts, 4–6 the clad service end, 7 the entrance. */
export const WALL: Vec2[] = orient([[-644.9, 517.4], [-644.8, 526.0], [-641.8, 525.5], [-633.8, 521.7], [-628.8, 518.1], [-625.8, 512.0], [-631.4, 509.3], [-636.2, 514.2]]);
/** Eave edge, one corner per wall corner. The east corner runs out into a prow. */
export const EAVE: Vec2[] = [[-646.9, 515.8], [-646.8, 528.6], [-640.8, 527.6], [-632.6, 523.7], [-626.3, 519.4], [-621.6, 510.6], [-631.5, 506.6], [-637.0, 512.1]];
/** Raised planter box on the roof. */
export const CROWN: Vec2[] = [[-644.4, 517.7], [-644.3, 525.4], [-642.0, 525.0], [-634.1, 521.3], [-630.1, 518.4], [-627.1, 512.5], [-631.4, 510.4], [-635.3, 514.4]];
/** Back of the dining room, about 2.5 m behind the glass. */
export const CORE: Vec2[] = [[-642.4, 518.6], [-642.4, 522.8], [-635.2, 519.5], [-631.0, 516.6], [-628.8, 517.9], [-626.1, 512.1], [-631.4, 509.6], [-636.2, 514.5], [-637.6, 516.2]];
export const FACES = edges(WALL);
export const glazed = (i: number) => i <= 3 || i === 7;

export const FOOT = -1.2;
export const LEDGE = 2.65, RAIL = 3.85, HEAD = 4.65, SPRING = 4.95, LIP = 6.15, DECK = 6.3, TOP = 7.35;

export const WARM: Hex = '#ffd6a6';
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}, mat: HeroMat = 'paint'): HeroSurface => ({ mat, tint, rough: 0.55, detail: 0.15, wear: 0.2, bounce: 0.3, ...o });
export const CLAD: HeroSurface = { mat: 'aluminium', tint: '#66696d', sculpt: 'clad', metal: 0.15, bounce: 0.3, age: 0.35 };
export const CLAD_UP: HeroSurface = { ...CLAD, tint: '#808387' };
export const TRIM = paint('#8f9295', { rough: 0.5, metal: 0.15, bounce: 0.35 }, 'aluminium');
export const FRAME = paint('#4b4d50', { rough: 0.45, metal: 0.35, bounce: 0.35 }, 'aluminium');
export const FIN = paint('#7d8083', { rough: 0.5, metal: 0.2, bounce: 0.35 }, 'aluminium');
export const DECKS: HeroSurface = { mat: 'roof', tint: '#8c8c8a', rough: 0.85, wear: 0.4 };
export const LAWN: HeroSurface = { mat: 'foliage', tint: '#56683c', scale: 2, rough: 0.95 };
export const PLINTH: HeroSurface = { mat: 'granite', tint: '#6f7072', sculpt: 'pave', wear: 0.4, bounce: 0.3 };
export const GLASS: HeroSurface = { mat: 'glass-clear', rough: 0.05, transmit: '#dcdcd6' };
export const BULB: HeroSurface = { mat: 'emissive', tint: '#f2e2c8', glow: 1.6, glowColor: '#ffc98a', indoor: 0.6 };

/** One facet of the folded soffit; `k` varies its tone and `glow` the light washing it. */
export const soffit = (k: number, glow: number): HeroSurface => ({
  mat: 'aluminium', tint: (['#7a7d80', '#878a8d', '#707376', '#8e9093'] as Hex[])[k % 4], rough: 0.55, metal: 0.12, detail: 0.15, wear: 0.2, bounce: 0.5,
  glow, glowColor: '#ffe6cc', wash: [G + SPRING - 0.2, 1.5],
});

/** Surface inside the dining room, lit by its own lamps. */
export const inner = (tint: Hex, glow = 0.3, mat: HeroMat = 'paint', o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, rough: 0.7, detail: 0.2, wear: 0, weather: 0, indoor: 0.4, glow, glowColor: '#ffdcb4', ...o });
export const art = (sculpt: string, glow: number, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt, wear: 0, weather: 0, bounce: 0.3, glow, glowColor: '#ffffff', ...o });
export const drape = (glow: number): HeroSurface => ({ mat: 'fabric', tint: '#d6cfc2', sculpt: 'drape', rough: 0.9, wear: 0, weather: 0, indoor: 0.4, bounce: 0.25, glow, glowColor: '#ffe4c8' });

export const farRoom = (seed: number, len: number): HeroWindow => ({ room: 'restaurant', tint: '#3a3a36', lit: 0.8, kelvin: 3000, depth: 5, seed, reflect: 0.3, cell: [len / Math.max(1, Math.round(len / 2.1)), HEAD], litShare: 1, frame: [0.08, 0.02], frameColor: '#4b4d50', bars: [1, 2] });
export const CLERE: HeroSurface = { mat: 'glass-clear', tint: '#5a7a72', rough: 0.05, transmit: '#a8c4ba' };
