import { orient } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { coat, xz } from './kit';

// Local plan axes: s runs along the Cross Street (SW) face, d points out toward Cross Street.
const G = frameOn([-473.1, 82.9], [-441.6, 101.5]);
export const P = (s: number, d: number): Vec2 => xz(G, s, d);
export const F = (a: Vec2, b: Vec2): HeroFrame => frameOn(P(...a), P(...b));
export const ring = (pts: Vec2[]): Vec2[] => orient(pts.map(([s, d]) => P(s, d)));

// Heights above ground. Rows 0-3 are levels 2-5, then the transfer floor and 23 office floors.
export const FLOOR = 0.15, SOFFIT = 5.0;
export const L0 = 6.8, LP = 4.4, POD = L0 + 4 * LP;
export const T0 = 30, FL = 4.1, NF = 23, T1 = T0 + NF * FL, T2 = T1 + FL, TOP = 136;

export const LONG = 38, SHORT = 26.5, CH = 6.4, BACK = -60;
const S0 = -CH, S1 = LONG + CH, D1 = -(SHORT + 2 * CH);
/** Chamfered tower plan, regularised from the OSM outline. */
export const TOWER: Vec2[] = [[0, 0], [LONG, 0], [S1, -CH], [S1, D1 + CH], [LONG, D1], [0, D1], [S0, D1 + CH], [S0, -CH]];
/** 0 SW (Cross Street), 1 S corner, 2 SE (Cecil Street), 3 E, 4 NE, 5 N, 6 NW (Telok Ayer Street), 7 W corner. */
export const FACES = TOWER.map((a, i) => F(a, TOWER[(i + 1) % 8]));
export const PODIUM: Vec2[] = [[0, 0], [LONG, 0], [S1, -CH], [S1, BACK], [S0, BACK], [S0, -CH]];
/** Carpark wing behind the tower: SE side, rear, NW side. */
export const WING = [F([S1, D1 + CH], [S1, BACK]), F([S1, BACK], [S0, BACK]), F([S0, BACK], [S0, D1 + CH])];
export const WING_ROOF: Vec2[] = [[S1, D1 + CH], [S1, BACK], [S0, BACK], [S0, D1 + CH], [0, D1], [LONG, D1]];

export interface Col { a: number; b: number; /** 0 beside the chamfer, 1 beside the curtain wall */ inner: boolean; right: boolean }
export interface Layout { cols: Col[]; piers: [number, number][]; c0: number; c1: number; bays: number; panes: number }

export function layout(fi: number): Layout {
  const len = FACES[fi].len;
  if (fi % 2) { const e = 1.15; return { cols: [{ a: e, b: len - e, inner: false, right: false }], piers: [[0, e], [len - e, len]], c0: 0, c1: 0, bays: 0, panes: 4 }; }
  const long = fi % 4 === 0, bays = long ? 10 : 5, cw = long ? 15.5 : 8, side = (len - cw) / 2;
  const pier = long ? 1.2 : 1.1, w = (side - 3 * pier) / 2;
  const x = [pier, pier * 2 + w];
  const cols: Col[] = [
    { a: x[0], b: x[0] + w, inner: false, right: false }, { a: x[1], b: x[1] + w, inner: true, right: false },
    { a: len - x[1] - w, b: len - x[1], inner: true, right: true }, { a: len - x[0] - w, b: len - x[0], inner: false, right: true },
  ];
  const piers: [number, number][] = [[0, x[0]], [x[0] + w, x[1]], [x[1] + w, side], [len - side, len - x[1] - w], [len - x[1], len - x[0] - w], [len - x[0], len]];
  return { cols, piers, c0: side, c1: len - side, bays, panes: 2 };
}

// Granite and coated glass measured on daylight photographs of the tower.
export const STONE: Hex = '#cbb6ac', STONE2: Hex = '#c3ada3';
export const GLASS: Hex = '#4a90b8', SPANDREL: Hex = '#4688b0', BAR: Hex = '#5a6c7c', REFL = 0.85;
/** Even sky-lit tone of the coated glass, with a trace of the neighbours it mirrors. */
export const GRADE = { gain: 0.36, chroma: 0.35, steady: 0.75 };
/** Brightness of a fully lit office. */
export const LIGHT = 1.3;
export const WARM: Hex = '#ffdcb0';
/** Faint city light on the granite after dusk, and warm bounce on the shaded faces by day. */
export const AMBIENT = { glow: 0.003, glowColor: '#ece6e8' as Hex, bounce: 0.2 };
const stone = (tint: Hex): HeroSurface => ({ mat: 'granite', tint, detail: 0.3, wear: 0.05, rough: 0.6, scale: 1.5, ...AMBIENT });
export const M = {
  stone: stone(STONE),
  stone2: stone(STONE2),
  stone3: stone('#c7b2a8'),
  stone4: stone('#bfa99f'),
  stoneIn: { ...stone('#b7a399'), ao: 0.95 },
  stripe: { mat: 'granite-polished', tint: '#3a3432', detail: 0.3 },
  bar: coat(BAR, 0.4),
  grille: coat('#a8705e', 0.5),
  fin: { ...coat('#2f6a66', 0.45), metal: 0.3 },
  fin2: coat('#2c4a46', 0.5),
  void: coat('#1c2424', 0.9),
  deck: { mat: 'concrete', tint: '#5a605e', detail: 0.5, ao: 0.8 },
  soffit: coat('#bdb4aa', 0.7),
  canopy: { ...coat('#b4b8ba', 0.4), metal: 0.3 },
  roof: { mat: 'roof', tint: '#7a7a78' },
} satisfies Record<string, HeroSurface>;
