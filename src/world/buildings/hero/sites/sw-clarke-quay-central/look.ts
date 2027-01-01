import type { Hex } from '../../../core/types';
import type { HeroSurface } from '../../api';

/** Heights above ground. */
export const Y = {
  deck: 1.1, // raised terrace on the river side
  soffit: 5.6,
  floor: 4.4, // podium storey
  roof: 23.2,
  parapet: 24.3,
  office: 4.5,
  officeFloors: 20,
  officeTop: 113.2,
  crown: 119,
  soho: 4.1,
  sohoFloors: 9,
  sohoTop: 60.1,
  sohoCrown: 64.6,
};

export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const I = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 1, wear: 0, ...o });
export const lamp = (glowColor: Hex, glow = 0.7, tint: Hex = '#e9e5dc', indoor?: number): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor, ...(indoor ? { indoor } : {}) });

export const GLASS: Hex = '#8fa8c8';
export const SOHO_GLASS: Hex = '#b0c8d4';
export const MALL_GLASS: Hex = '#c4d8dc';
export const FRIT: Hex = '#dceaea';

/** Scale a colour's brightness. */
export const tone = (c: Hex, k: number): Hex => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
/** A few close variants of one finish. */
export const vary = (s: HeroSurface, spread = 0.04): HeroSurface[] => [-1, 0, 0.7, 1.2].map((k, i) => ({ ...s, tint: tone(s.tint ?? '#808080', 1 + k * spread), rough: Math.min(1, (s.rough ?? 0.5) + [0.06, 0, -0.04, 0.1][i]), wear: (s.wear ?? 0.15) + [0.12, 0, 0.05, 0.08][i] }));

export const M = {
  fin: S('panel', '#d8e0e8', { rough: 0.5, wear: 0, ao: 1.6 }),
  finSun: S('panel', '#a8b4c0', { rough: 0.5, ao: 1.3, glow: 0.02, glowColor: '#d8e0f0' }),
  crownFin: S('panel', '#9aa6b0', { rough: 0.55, ao: 1.4 }),
  crownEdge: S('panel', '#8a98a8', { rough: 0.55, ao: 1.4, glow: 0.1, glowColor: '#c0cce8' }),
  crownBack: S('panel', '#7c8894', { rough: 0.6, ao: 1.5 }),
  blueLamp: lamp('#98a8e0', 0.2, '#6c7884'),
  frit: vary(S('panel', FRIT, { rough: 0.45, wear: 0.1, ao: 1.6, detail: 0.4 }), 0.025),
  endFrit: vary(S('panel', '#b8ccce', { rough: 0.45, wear: 0.1, ao: 1.4, detail: 0.4 }), 0.03),
  laneFrit: vary(S('panel', '#90aaae', { rough: 0.45, wear: 0.1, ao: 1.2, detail: 0.4 }), 0.03),
  darkBand: vary(S('spandrel', '#7a848c', { rough: 0.45, ao: 1.6 }), 0.05),
  litFrit: vary(S('panel', '#dfe6e6', { rough: 0.45, ao: 1.5, glow: 0.22, glowColor: '#f4f6ff' }), 0.015),
  slat: S('corrugated', '#c4cace', { rough: 0.6, ao: 1.5, scale: 0.6 }),
  laneDark: vary(S('spandrel', '#4e565c', { rough: 0.5, ao: 1.2 }), 0.05),
  podFrame: S('panel', '#8e989c', { rough: 0.6, ao: 1.4 }),
  podFrameDark: S('panel', '#555c60', { rough: 0.6 }),
  accent: ['#dcc46c', '#aaa2c4', '#b87064', '#90b0c8', '#a6b67c', '#d4a4ac'].map((t): HeroSurface => ({ mat: 'paint', atlas: 'white', tint: t, wear: 0, glow: 0.02, glowColor: '#ffffff' })),
  white: S('panel', '#d6d8d4', { rough: 0.5, wear: 0.15 }),
  white2: S('panel', '#cdd0cd', { rough: 0.55, wear: 0.2 }),
  grey: vary(S('panel', '#c8ced2', { rough: 0.6, wear: 0.15, ao: 1.6 }), 0.025),
  column: S('panel', '#d3d5d2', { rough: 0.5, wear: 0.15 }),
  columnJoint: S('paint', '#a8aba9', { rough: 0.6 }),
  grime: S('concrete', '#9c9a94', { wear: 0.7, rough: 0.8 }),
  soffit: S('paint', '#d0d1ce', { rough: 0.7, wear: 0.12, ao: 1.3 }),
  alu: S('aluminium', '#b6babb', { rough: 0.45, wear: 0.15 }),
  steel: S('steel-brushed', '#aeb1b2', { rough: 0.42 }),
  dark: S('steel-dark', '#35383a', { rough: 0.55 }),
  clear: S('glass-clear', '#d2e0de', { rough: 0.06, photo: 'clear' }),
  canopyGlass: S('glass-clear', '#c8d6d6', { frost: 0.35 }),
  granite: S('granite', '#a4a39e', { wear: 0.35, rough: 0.75, detail: 0.5 }),
  graniteDark: S('granite', '#626362', { wear: 0.4, rough: 0.7 }),
  paving: vary(S('paving', '#a3a09a', { wear: 0.3, rough: 0.75 }), 0.04),
  roof: S('roof', '#8b8a86', { wear: 0.4 }),
  roofPale: S('concrete', '#aeaba3', { wear: 0.4 }),
  concrete: S('concrete', '#a8a69f', { wear: 0.4 }),
  plant: S('paint', '#a2a4a2', { wear: 0.35, rough: 0.6 }),
  louvre: S('louvre', '#80868a'),
  leaf: S('foliage', '#3d5a2e', { scale: 0.2, ao: 1.2 }),
  leaf2: S('foliage', '#56723a', { scale: 0.2, ao: 1.3 }),
  hedge: S('foliage', '#3f5a30', { scale: 0.5 }),
  soil: S('soil', '#4a3d30'),
  timber: S('timber', '#8a6e54', { wear: 0.3, rough: 0.65 }),
  decking: vary(S('timber', '#3e3834', { wear: 0.3, rough: 0.75 }), 0.06),
  orange: S('panel', '#ff9a28', { rough: 0.5, wear: 0, ao: 1.6, indoor: 1, glow: 0.4, glowColor: '#ff9420' }),
  orangeSide: S('panel', '#e08420', { rough: 0.5, wear: 0, ao: 1.4, indoor: 1, glow: 0.2, glowColor: '#ff9420' }),
};
