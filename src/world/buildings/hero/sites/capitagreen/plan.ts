import { frameOn, type HeroFrame, type HeroSurface } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { clad, frames } from './kit';

// Local plan: u runs along Cross Street toward Marina Bay, v runs back toward Raffles Place.
const O: Vec2 = [-356.1, 147.9], U: Vec2 = [0.845987, 0.533203], V: Vec2 = [0.533203, -0.845987];
export const W = (u: number, v: number): Vec2 => [O[0] + U[0] * (u - 8.7) + V[0] * v, O[1] + U[1] * (u - 8.7) + V[1] * v];
export const W3 = (u: number, v: number, y: number): Vec3 => { const p = W(u, v); return [p[0], y, p[1]]; };
export const poly = (p: Vec2[]): Vec2[] => p.map(([u, v]) => W(u, v));
export const fr = (a: Vec2, b: Vec2): HeroFrame => frameOn(W(...a), W(...b));

/** u of the long Market Street edge at depth v. */
export const eastU = (v: number) => 56.4 - ((v - 29.9) * 22) / 32.3;

export const OUTLINE: Vec2[] = [[8.7, 0], [56.4, 0], [56.4, 29.9], [34.4, 62.2], [0, 62.2], [0, 14]];
export const PODIUM: Vec2[] = [[8.7, 0], [56.4, 0], [56.4, 29.9], [eastU(81.4), 81.4], [0, 81.4], [0, 14]];
export const WING: Vec2[] = [[0, 62.2], [34.4, 62.2], [eastU(81.4), 81.4], [0, 81.4]];
export const FACES = frames(poly(OUTLINE));
export const BAYS = [7, 4, 5, 5, 7, 2];

export const L3 = 15.6, FH = 4.8;
export const lv = (n: number) => L3 + (n - 3) * FH;
export const L37 = lv(37), L38 = L37 + 6.5, L40 = L38 + 11.5, CAGE = 231, TIP = 245;
export const CAV = 2;

export const CORE: Vec2[] = [[15, 18], [39, 18], [39, 34], [31, 47], [15, 47]];

export interface Terrace { from: number; to: number; /** open bays per face [a, b) */ open: [number, number][]; enclosed: Vec2[]; voids: Vec2[][] }
const c0 = 8.7 + (4 / 7) * 47.7, c1 = 8.7 + (3 / 7) * 47.7, w1 = 62.2 - (5 / 7) * 48.2, n0 = 34.4 - 3 * 6.88, e1 = (3 / 4) * 29.9;
export const TERRACES: Terrace[] = [
  { from: 14, to: 17, open: [[0, 4], [0, 0], [0, 4], [0, 3], [0, 0], [0, 2]],
    enclosed: [[c0, 0], [56.4, 0], [56.4, 29.9], [45, 36.5], [39, 33], [31, 47], [n0, 47], [n0, 62.2], [0, 62.2], [0, 18], [c0, 18]],
    voids: [[[8.7, 0], [c0, 0], [c0, 18], [0, 18], [0, 14]], [[39, 33], [45, 36.5], [56.4, 29.9], [34.4, 62.2], [n0, 62.2], [n0, 47], [31, 47]]] },
  { from: 26, to: 29, open: [[0, 3], [3, 4], [0, 4], [0, 0], [5, 7], [0, 2]],
    enclosed: [[c1, 0], [56.4, 0], [56.4, e1], [39, e1], [39, 34], [31, 47], [31, 62.2], [0, 62.2], [0, w1], [15, w1], [15, 18], [c1, 18]],
    voids: [[[8.7, 0], [c1, 0], [c1, 18], [15, 18], [15, w1], [0, w1], [0, 14]], [[39, e1], [56.4, e1], [56.4, 29.9], [34.4, 62.2], [31, 62.2], [31, 47], [39, 34]]] },
];
export const terraceAt = (n: number) => TERRACES.find((t) => n >= t.from && n <= t.to);
export const isOpen = (face: number, bay: number, n: number) => { const t = terraceAt(n); return !!t && bay >= t.open[face][0] && bay < t.open[face][1]; };

/**
 * Facade kind per bay for each zone, left to right seen from outside:
 * u glazed outer skin, g planted bays behind narrow glass strips, o planted bays with the frame left open.
 */
const ZONES: { to: number; p: string[] }[] = [
  { to: 8, p: ['gguuuuu', 'oooo', 'ggguu', 'ggggg', 'ooggggg', 'gg'] },
  { to: 11, p: ['gguuuuu', 'uuoo', 'ggggg', 'ggguu', 'uuugggg', 'gg'] },
  { to: 13, p: ['gguuuuu', 'uugo', 'ggggg', 'ggguu', 'uuugggg', 'gg'] },
  { to: 17, p: ['gggguuu', 'uugo', 'ggggg', 'ggguu', 'uuuuggg', 'gg'] },
  { to: 21, p: ['ggggggg', 'gggo', 'uuggg', 'ggggg', 'ggggggg', 'gg'] },
  { to: 23, p: ['ggggggg', 'uuuu', 'uuugg', 'ggggg', 'ggggguu', 'gg'] },
  { to: 25, p: ['ggguuuu', 'uuuu', 'uuugg', 'ggggg', 'ggggguu', 'gg'] },
  { to: 29, p: ['ggguuuu', 'uggg', 'ggggg', 'ggguu', 'ugggggg', 'gg'] },
  { to: 31, p: ['uuuuuuu', 'uugg', 'uuuug', 'gguuu', 'uuuuuug', 'gg'] },
  { to: 36, p: ['gguuugg', 'gggg', 'uuugg', 'ggguu', 'ggguuuu', 'gg'] },
];
export type Kind = 'u' | 'g' | 'o';
export const kindOf = (face: number, bay: number, n: number) => ZONES.find((z) => n <= z.to)!.p[face][bay] as Kind;
export const ZONE_SPANS: [number, number][] = ZONES.map((z, i) => [i ? ZONES[i - 1].to + 1 : 3, z.to]);

export const WHITE: HeroSurface = clad('#d6d8d6', 0.5);
export const WHITE_IN: HeroSurface = clad('#c4ccce', 0.5, { ao: 1.4 });
export const SLAB: HeroSurface = clad('#b4bfc2', 0.45);
export const STEEL: HeroSurface = { mat: 'aluminium', tint: '#b9c0c2', ao: 1.6 };
export const MULLION: HeroSurface = clad('#9aa3a6', 0.4);
export const DARKF: HeroSurface = { mat: 'steel-dark', tint: '#3a3d3f', ao: 1.6 };
export const GLASS: Hex = '#4f7f8c';
export const SKIN: HeroSurface = { mat: 'glass-clear', tint: '#a8ccd4' };
export const WARM: Hex = '#ffd9a8';
