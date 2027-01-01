// Surfaces of the colonnaded block: cream cladding that holds the dusk light, fine dark louvres and a softly lit drive-through.
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.1, rough: 0.6, detail: 0.1, bounce: 0.4, ...o });
export const lamp = (glowColor: Hex, glow = 1.4, tint: Hex = '#e8e2d6'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });

export const CREAM: Hex = '#e6e0d2', WARM: Hex = '#ffe2c4', DUSK: Hex = '#f4ece6';
/** Dusk light held by the outer cladding. */
export const AMB = 0.04;
/**
 * Gains per part, set from the median of six night photos of this block: lower piers brightest, the fascia near 0.8
 * of their luma, the back wall near 0.7, the upper frame near 0.5 and the louvres near 0.12. The end wall under its
 * canopy reads about 2.7 times as bright as the wall above.
 */
const PIER = 1.4, FASC = 1.1, BACK = 1.2, EAST = 1.9;
const clad = (sculpt: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint: CREAM, sculpt, wear: 0.05, weather: 0.15, age: 0.06, bounce: 0.2, glow: AMB, glowColor: DUSK, ...o });

export const M = {
  clad: clad('wall', { glow: AMB * 0.8, age: 0.15 }),
  east: clad('east', { glow: AMB * EAST, glowColor: '#fbe8d6', age: 0.15 }),
  cladIn: clad('wall', { tint: '#cfc8b8', glow: AMB * 0.8, glowColor: WARM }),
  pier: clad('pier', { glow: AMB * PIER, glowColor: '#ffe6d0' }),
  pierSide: clad('pier', { glow: AMB * PIER * 0.75, glowColor: '#ffe6d0', age: 0.12 }),
  pierIn: clad('pier', { tint: '#d6cfc0', glow: AMB * 0.8, glowColor: WARM }),
  fascia: clad('fascia', { tint: '#d8d2c0', glow: AMB * FASC, glowColor: '#ffe6d0' }),
  crown: clad('fascia', { glow: AMB * 0.18 }),
  back: clad('back', { tint: '#d8d0be', bounce: 0.2, glow: AMB * BACK, glowColor: WARM }),
  back2: clad('back2', { tint: '#d8d0be', bounce: 0.2, glow: AMB * BACK, glowColor: WARM }),
  soffit: S('panel', '#c4c0b6', { sculpt: 'soff', bounce: 0.3, glow: AMB * 0.6, glowColor: WARM }),
  soffitS: paint('#b8b4aa', { bounce: 0.3, glow: AMB * 0.35, glowColor: WARM }),
  trim: paint('#cfc9bc', { bounce: 0.25, glow: AMB * 0.12, glowColor: DUSK }),
  canopy: paint(CREAM, { bounce: 0.45, glow: AMB * 0.5, glowColor: WARM }),
  asph: S('concrete', '#3a3b3e', { sculpt: 'asph', bounce: 0.2, glow: 0.08, glowColor: WARM }),
  kerb: S('concrete', '#7a7975', { bounce: 0.25, wear: 0.2, glow: 0.06, glowColor: WARM }),
  line: paint('#a8862c', { bounce: 0.3, glow: 0.06, glowColor: WARM }),
  louv: S('paint', '#44484f', { sculpt: 'screen', wear: 0, bounce: 0.4, glow: 0.03, glowColor: '#e4e8f4' }),
  core: paint('#3a3e46', { rough: 0.5, detail: 0, bounce: 0.3, glow: 0.03, glowColor: '#e4e8f4' }),
  blade: paint('#484e58', { rough: 0.45, metal: 0.1, detail: 0, bounce: 0.45, glow: 0.05, glowColor: '#e4e8f4' }),
  post: paint('#34373e', { rough: 0.45, metal: 0.2, detail: 0, bounce: 0.3, glow: 0.04, glowColor: '#e4e8f4' }),
  steel: S('steel-brushed', '#a8acae', { rough: 0.35, metal: 0.6, bounce: 0.4, glow: 0.05, glowColor: WARM }),
  glass: S('glass-clear', '#a0a8ac', { rough: 0.05, transmit: '#e6e4de' }),
  roof: S('roof', '#8a8882', { wear: 0.3, age: 0.3 }),
};

/** Mean of each tile's glow mask below and above a split height, for LOD2, which drops masks. */
export const MASK: Record<string, [number, number, number]> = {
  wall: [0.7, 0.16, 5], east: [0.7, 0.1, 4.5], pier: [0.7, 0.06, 5.3], fascia: [0.75, 0.75, 0], back: [0.45, 0.45, 0], back2: [0.55, 0.55, 0],
  soff: [0.6, 0.6, 0], asph: [0.8, 0.8, 0], screen: [0.7, 0.7, 0],
};
