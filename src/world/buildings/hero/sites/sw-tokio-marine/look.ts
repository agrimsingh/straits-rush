// Surfaces of Tokio Marine Centre: fair-faced concrete over dark glazing and a dark metal podium.
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.15, rough: 0.6, detail: 0.2, bounce: 0.35, ...o });
export const lamp = (glowColor: Hex, glow = 1.5, tint: Hex = '#e6e2da'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });

export const CONC: Hex = '#b3b4b2', SLAB: Hex = '#c6c6c3', WARM: Hex = '#ffdcb4', COOL: Hex = '#e6eeff';
const conc = (sculpt: string, tint: Hex = CONC, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'concrete', tint, sculpt, wear: 0.25, weather: 0.5, age: 0.3, bounce: 0.4, ...o });

export const M = {
  col: [conc('col0'), conc('col1', '#adaeac')],
  colSide: S('concrete', '#a3a4a2', { wear: 0.3, age: 0.3, bounce: 0.35 }),
  colFar: S('concrete', '#c0c1bf', { bounce: 0.4 }),
  slab: conc('slab', SLAB, { age: 0.2 }),
  slabFar: S('concrete', '#cacac7', { bounce: 0.4 }),
  deck: S('concrete', '#8e8c87', { wear: 0.4, bounce: 0.3 }),
  soff: S('concrete', '#9c9a95', { sculpt: 'soff', bounce: 0.55 }),
  soffLit: S('concrete', '#9c9a95', { sculpt: 'soff', bounce: 0.55, glow: 0.26, glowColor: WARM }),
  soffDim: S('concrete', '#9c9a95', { sculpt: 'soff', bounce: 0.55, glow: 0.12, glowColor: WARM }),
  wall: conc('wall', '#a8a59e'),
  core: conc('wall', '#8f8d88'),
  spandrel: paint('#23272c', { detail: 0, rough: 0.35, metal: 0.2, bounce: 0.2 }),
  mull: paint('#2b2f34', { rough: 0.45, metal: 0.3, detail: 0, bounce: 0.2 }),
  louvre: S('louvre', '#46443f', { sculpt: 'louvre', bounce: 0.4 }),
  park: S('louvre', '#46443f', { sculpt: 'park', bounce: 0.4, glow: 0.9, glowColor: '#ffd9a6' }),
  clad: S('panel', '#2e3033', { sculpt: 'clad', bounce: 0.3 }),
  dark: paint('#2a2c2f', { rough: 0.4, metal: 0.3, bounce: 0.3 }),
  canopy: paint('#3a3b3d', { rough: 0.5, bounce: 0.5, glow: 0.05, glowColor: WARM }),
  band: S('paint', '#6c8c3e', { sculpt: 'band', bounce: 0.4, glow: 0.18, glowColor: '#b4d47c' }),
  steel: S('steel-brushed', '#b4b7ba', { rough: 0.35, metal: 0.7, bounce: 0.4 }),
  white: paint('#d8d8d4', { bounce: 0.5, glow: 0.08, glowColor: '#ffffff' }),
  pave: S('granite', '#9a9894', { sculpt: 'pave', bounce: 0.4 }),
  planter: S('granite', '#3e3f41', { rough: 0.5, bounce: 0.3 }),
  soil: S('soil', '#3a3028'),
  leaf: S('foliage', '#3f5a2c', { bounce: 0.3 }),
  roof: S('roof', '#85837e', { wear: 0.5, age: 0.5 }),
  rail: S('glass-clear', '#7d8c94', { frost: 0.15 }),
};

/** Office glazing set back behind the slab edges. */
export const office = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint: '#4a5563', lit, kelvin: 3800, depth: 8, seed, reflect: 0.7, grade: { gain: 1.0, chroma: 0.1, steady: 0.6, bar: 0.07 }, ...o });
