// Colours and light levels of the facade, matched to day and night photographs.
import type { Hex } from '../../../core/types';
import type { HeroSurface, HeroWindow } from '../../api';
import type {} from '../../sculpt/api';

export const LOOK = {
  glass: '#2f6c94' as Hex,
  gain: 1.2, chroma: 0.4, steady: 0.45,
  railGain: 1.25, railChroma: 0.4,
  /** Brightness of the glazing at the back of the balconies, relative to the skin. */
  rearGain: 0.55,
  /** Daylight lifted into the balcony recesses. */
  fill: 1.1,
  /** Night level of a fully lit room drawn as a tile, and as a window. */
  glow: 0.22, lit: 0.95,
  /** Faint light along the slab edges, in unlit rooms and on the glass, so the facade stays readable. */
  line: 0.012, body: 0.008, sheen: 0.12,
  depth: 1.0, rail: 1.8,
  /** Draw the balconies through the glazing shader at LOD0 too. */
  flat: false,
};

/** Night lighting fitted to photographs of the tower from 2023 and 2024. */
export const FIT = {
  /** Share of rooms lit on the blade, the north and south balconies and the narrower glass. */
  blade: 0.31, north: 0.24, south: 0.26, side: 0.19,
  /** How strongly lit flats gather on a few storeys, how far a dozen storeys may stray from the average, and the share with cool light. */
  gather: 0.5, slack: 0.2, cool: 0.15,
  /** Brightness behind the curtain wall and at LOD2. */
  wall: 2.7, far: 0.8,
  /** Share of each lit balcony room's panes that glow at LOD1. */
  part: 0.75, amenPart: 0.6,
  /** Level of the amenity floors, share of their bays lit, and the lit band atop the blade. */
  lounge: 0.6, spa: 0.45, amenShare: 0.7, band: 0.7,
  /** Faint light in unlit balcony rooms, on the balustrades and along their edges. */
  dim: 0.035, rail: 0.1, railFar: 0.12, edge: 0.022, dimK: 5600, sheenK: 6000,
};

const q = (v: number) => Math.round(v * 32) / 32;
export const grade = (bar = 0, k = 1): NonNullable<HeroWindow['grade']> => ({ gain: q(LOOK.gain * k), chroma: LOOK.chroma, steady: LOOK.steady, ...(bar ? { bar } : {}) });
export const railGrade = (bar = 0): NonNullable<HeroWindow['grade']> => ({ gain: q(LOOK.railGain), chroma: LOOK.railChroma, steady: LOOK.steady, ...(bar ? { bar } : {}) });

export const LINE: Hex = '#b8c4d0', GRID: Hex = '#7c94ae', BAND: Hex = '#a4b4c6', NIGHT: Hex = '#d8d6d8';
export const WARM: Hex[] = ['#ffcc8c', '#ffd6a0', '#ffe0b4', '#ffe8c8'];
export const COOL: Hex[] = ['#fff4e8', '#f2f4f4', '#e4ecf8'];

export const edge = (): HeroSurface => ({ mat: 'panel', tint: LINE, wear: 0, rough: 0.5, detail: 0, fill: 0.15, glow: FIT.edge, glowColor: NIGHT });
export const tile = (name: string, glow = 0, color: Hex = '#ffd0a2', fill = LOOK.fill): HeroSurface =>
  ({ mat: 'panel', tint: '#5a6470', sculpt: { tile: name, far: true }, fill, ...(glow > 0 ? { glow: Math.round(glow * 1000) / 1000, glowColor: color } : {}) });
