// Plan, levels and materials of the Tung Ann Association Building. `s` runs along McCallum Street from the Cecil Street corner; `d` points out to McCallum Street.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { F } from './kit';
import type { Hole } from './kit';

export const G = 4;
const O: Vec2 = [-528.4, 412.2], LEN = Math.hypot(24.7, 15.4);
export const T: Vec2 = [24.7 / LEN, 15.4 / LEN], N: Vec2 = [-T[1], T[0]];
export const P = (s: number, d: number): Vec2 => [O[0] + T[0] * s + N[0] * d, O[1] + T[1] * s + N[1] * d];
export const W = (s: number, h: number, d: number): Vec3 => { const [x, z] = P(s, d); return [x, G + h, z]; };
export const face = (s0: number, d0: number, s1: number, d1: number): HeroFrame => F(P(s0, d0), P(s1, d1));
export const boxR = (s0: number, d0: number, s1: number, d1: number): Vec2[] => [P(s0, d1), P(s1, d1), P(s1, d0), P(s0, d0)];

export const LEN_M = 29.1, LEN_C = 23.3, CHAMF = 3.2;
export const FLOOR = 0.24, SOF = 3.5, CAN0 = 3.4, CAN1 = 4.9;
export const B0 = 4.9, STOREY = 3.4, ROWS = 7, SILL = 1.45, HEAD = 3.25;
export const fy = (i: number) => B0 + i * STOREY;
export const C0 = fy(ROWS), TOP = 44.2;
/** Window rows inside the finned crown. */
export const CROWN: [number, number][] = [[C0 + 1.4, C0 + 6.2], [C0 + 7.6, C0 + 9.9], [C0 + 11.3, C0 + 13.7]];

export const LAMPW: Hex = '#ffd2a0';
export const WHITE: Hex = '#e2e2de';
export const conc = (o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint: WHITE, sculpt: 'wall', bounce: 0.3, age: 0.1, ...o });
export const CONC = conc();
export const CONC_IN = conc({ tint: '#b8b9b6', bounce: 0.35, ao: 0.8 });
export const SOFFIT = conc({ tint: '#a4a5a2', bounce: 0.4, ao: 0.75 });
export const MULL: HeroSurface = { mat: 'paint', tint: '#c4c5c2', rough: 0.6, detail: 0.1, bounce: 0.3 };
export const FRAME: HeroSurface = { mat: 'aluminium', tint: '#4a4644', rough: 0.45, metal: 0.4, bounce: 0.3 };
export const DARKF: HeroSurface = { mat: 'steel-dark', tint: '#2c2a2a', rough: 0.45, metal: 0.5, bounce: 0.3 };
export const DARK: HeroSurface = { mat: 'paint', tint: '#262424', rough: 0.8, detail: 0.05, bounce: 0.3 };
export const GRANITE: HeroSurface = { mat: 'granite-polished', tint: '#4a3a36', rough: 0.3, detail: 0.4, bounce: 0.4 };
export const CLAD: HeroSurface = { mat: 'aluminium', tint: '#86888a', sculpt: 'clad', metal: 0.2, bounce: 0.35 };
export const CEIL: HeroSurface = { mat: 'paint', tint: '#6a645e', rough: 0.8, detail: 0.1, bounce: 0.5 };
export const PAVE: HeroSurface = { mat: 'paving', tint: '#8a847c', rough: 0.8, wear: 0.3, bounce: 0.5 };
export const TILEF: HeroSurface = { mat: 'terracotta-floor', tint: '#8a6e5c', rough: 0.6, wear: 0.3, bounce: 0.5 };
export const ROOF: HeroSurface = { mat: 'roof', tint: '#8a8884', rough: 0.9, wear: 0.3 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#efe6d6', glow: 1.6, glowColor: LAMPW };
export const AWNING: HeroSurface = { mat: 'fabric', tint: '#6a2a30', sculpt: 'awning', bounce: 0.6, fill: 0.15, wear: 0 };
export const AWNING_U: HeroSurface = { mat: 'fabric', tint: '#5a2428', rough: 0.9, bounce: 0.5, glow: 0.1, glowColor: '#ffb080' };
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, detail: 0.1, bounce: 0.4, ...o });

export const office = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office', tint: '#34363a', lit, kelvin: 4000, depth: 6, seed, reflect: 0.35, ...o });
export const lobby = (seed: number, lit = 0.3, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'lobby', tint: '#3a3432', lit, kelvin: 3400, depth: 8, seed, reflect: 0.4, see: 0.7, ...o });

/** Atlas art with its own colours. */
export const art = (sculpt: string, glow: number, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt, wear: 0, weather: 0, bounce: 0.3, ...(glow ? { glow, glowColor: '#ffffff' } : {}), ...o });

const E = 0.006;
/** One of the four coffee-shop interiors. */
export const roomUV = (i: number): Hole => { const c = i % 2, r = 1 - Math.floor(i / 2); return [c / 2 + E, r / 2 + E, c / 2 + 0.5 - E, r / 2 + 0.5 - E]; };
/** Part of one of the four office strips. */
export const officeUV = (i: number, u0 = 0, u1 = 1): Hole => [Math.max(E, u0), (3 - i) / 4 + E, Math.min(1 - E, u1), (4 - i) / 4 - E];
const px = (x0: number, y0: number, x1: number, y1: number): Hole => [(x0 + 3) / 1024, 1 - (y1 - 3) / 768, (x1 - 3) / 1024, 1 - (y0 + 3) / 768];
export const SIGN = {
  name: px(0, 0, 1024, 192), num: px(0, 192, 512, 384), logo: px(512, 192, 1024, 384),
  yellow: px(0, 384, 1024, 544), valance: px(0, 544, 1024, 640),
  stall: (i: number) => px(i * 256 + 6, 640, i * 256 + 256, 768),
};
