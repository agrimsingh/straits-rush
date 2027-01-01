import { orient } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { coat, xz } from './kit';

// Local plan axes taken from the tower: s runs along Cross Street (SW face), d points out toward Cross Street.
const G = frameOn([-252.3, 201.3], [-224.8, 217.9]);
export const P = (s: number, d: number): Vec2 => xz(G, s, d);
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(P(...a), P(...b));
export const ring = (pts: Vec2[]): Vec2[] => orient(pts.map(([s, d]) => P(s, d)));

// Heights above ground.
export const FLOOR = 0.15, SOFFIT = 6.2, RIB0 = 8.3, RIB1 = 9.7, SCR0 = 12.8, BAND = 3.05, POD = SCR0 + 4 * BAND;
export const T0 = 32.6, FL = 3.1, NF = 36, T1 = T0 + NF * FL, TOP = 158;

export const TW = 32.2, TL = 41;
/** SW (Cross Street), SE (Raffles Quay), NE (Telegraph Street), NW (Robinson Road). */
export const TOWER = [F([0, 0], [TW, 0]), F([TW, 0], [TW, -TL]), F([TW, -TL], [0, -TL]), F([0, -TL], [0, 0])];

const S0 = -22.9, S1 = 36.7, D0 = -62.6, D1 = 7.5;
const A0 = -17, A1 = 30.7, B0 = -57.25, B1 = 1.5, CH = 3.1;
/** Podium outline with its four notched corners. */
export const PODIUM: Vec2[] = [
  [A0, D1], [A1, D1], [A1, B1 + CH], [A1 + CH, B1], [S1, B1],
  [S1, B0], [A1 + CH, B0], [A1, B0 - CH], [A1, D0],
  [A0, D0], [A0, B0 - CH], [A0 - CH, B0], [S0, B0],
  [S0, B1], [A0 - CH, B1], [A0, B1 + CH],
];
export const FACES = [0, 4, 8, 12].map((i) => F(PODIUM[i], PODIUM[i + 1]));
/** Inset of the shopfront line behind each podium face. */
export const INSET = [3.8, 4.4, 3.7, 3.9];
const g0 = S0 + 3.9, g1 = S1 - 4.4, e0 = D0 + 3.7, e1 = D1 - 3.8, c = 3.6;
export const GROUND: Vec2[] = [[g0 + c, e1], [g1 - c, e1], [g1, e1 - c], [g1, e0 + c], [g1 - c, e0], [g0 + c, e0], [g0, e0 + c], [g0, e1 - c]];

export const WHITE: Hex = '#d2d0ca';
export const AMBER: Hex = '#ffa848', WARM: Hex = '#ffd7a0';
export const M = {
  white: coat(WHITE, 0.6),
  white2: coat('#c9c7c1', 0.6),
  whiteIn: { ...coat('#b9b7b1', 0.7), ao: 0.8 },
  granite: { mat: 'granite', tint: '#85868a', wear: 0.05, scale: 0.8 },
  granite2: { mat: 'granite', tint: '#8b8c8f', wear: 0.05, scale: 0.8 },
  trim: { mat: 'granite', tint: '#aaa8a2', wear: 0.05 },
  gold: coat('#8c6a52', 0.5),
  bronze: coat('#7a5f48', 0.45),
  bronze2: coat('#9a7c5c', 0.45),
  bar: coat('#26303a', 0.45),
  soffit: coat('#a8a298', 0.7),
  roof: { mat: 'roof', tint: '#77787a' },
} satisfies Record<string, HeroSurface>;
