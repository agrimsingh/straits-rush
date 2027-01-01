// Dimensions and palette of Kreta Ayer Heights, 5 Banda Street.
import type { HeroRoom, HeroWindow } from '../../api';
import { hash, NIGHT, paint, S } from './kit';
import type { Hex, HeroSurface } from './kit';

/** Podium levels: ground, second and third storeys, then the first residential floor. */
export const WALK = 0.15, L2 = 4.1, L3 = 7.6, BASE = 11.0, FH = 2.8, NF = 18, ROOF = BASE + FH * NF;
export const fl = (i: number) => BASE + i * FH;
/** Front stacks [s0, s1] from southwest to northeast. */
export const STACKS: [number, number][] = [[0, 7.2], [12.5, 19.8], [24.7, 32.2], [37.1, 44.7], [57.1, 64.9], [69.6, 76.6]];
export const NOTCH = -3.2, BACKN = -13.2, BACKF = -16.0;
/** Extra height of the stacks over the main roof. */
export const RISE = 1.2;
/** Podium grid. */
export const P0 = -4.0, BAY = 6.4, NB = 12, P1 = P0 + BAY * NB, PF = 0.3;
export const col = (i: number) => P0 + i * BAY;

export const WHITE: Hex = '#dfe2e6', RED: Hex = '#963436', MAZE: Hex = '#8e4a4e', GREEN: Hex = '#6f9478';

export const wall = (c: Hex = WHITE, o: Partial<HeroSurface> = {}): HeroSurface => S('plaster', c, { wear: 0.12, rough: 0.88, detail: 0.5, age: 0.1, fill: 0.1, ...o });
export const WALL = wall();
export const WALL2 = wall('#d6d9dc');
export const REVEAL = wall('#c4c7ca', { ao: 0.8, fill: 0.08 });
export const SOFFIT = wall('#cdd0d2', { fill: 0.2, wear: 0.15 });
export const TRIM = S('concrete', '#d4d7da', { wear: 0.2, rough: 0.85, detail: 0.4, fill: 0.1 });
export const REDW = wall(RED, { wear: 0.2, fill: 0.1 });
export const ALU = S('aluminium', '#8e9294', { rough: 0.55, metal: 0.3, wear: 0.15 });
export const DARKF = paint('#4a4c4e', { rough: 0.6 });
export const RAIL = paint('#dcdcda', { rough: 0.6, wear: 0.2, fill: 0.15 });
export const VOID = S('paint', '#34343a', { ao: 0.6, wear: 0, rough: 0.9 });
export const DECK = S('roof', '#8a8782', { wear: 0.35 });
export const MESH: HeroSurface = { mat: 'glass-clear', tint: '#e4e4e0', screen: 0.28 };

const KELVIN = [3000, 3600, 4500, 5200, 6000];
const GRADE = { gain: 0.6, recess: [0.2, 0.3] as [number, number] };
/** One flat's window: most stay dark at night. */
export function home(seed: number, share = 0.16, r: HeroRoom = 'home'): HeroWindow {
  const on = hash(seed, 1) < share;
  return {
    room: r, lit: on ? (0.35 + Math.round(hash(seed, 2) * 3) * 0.15) * NIGHT : 0,
    kelvin: KELVIN[Math.floor(hash(seed, 3) * KELVIN.length)], blind: hash(seed, 4) < 0.7 ? 0 : 0.2 + Math.round(hash(seed, 5) * 2) * 0.15,
    depth: 4, seed, tint: '#5c626a', reflect: 0.4, grade: GRADE,
  };
}
export const WIN0: HeroWindow = { room: 'home', lit: 0, depth: 4, tint: '#5c626a', reflect: 0.4, grade: GRADE };
