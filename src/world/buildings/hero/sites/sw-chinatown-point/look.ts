import type { Hex } from '../../../core/types';
import type { HeroSurface, HeroWindow } from '../../api';
import type { TileName } from './regions';

export const GOLD: Hex = '#ffb347';
export const LAMPW: Hex = '#ffd2a0';

/** A photographic tile in its own colours. `tint` stands in where the tile is dropped. */
export const ph = (name: TileName, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, sculpt: name, bounce: 0.3, wear: 0.1, age: 0.25, ...o });
/** A photographic tile coloured by `tint`. */
export const pht = (name: TileName, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, sculpt: name, bounce: 0.3, wear: 0.15, age: 0.3, ...o });

const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, metal: 0.05, detail: 0.2, weather: 0.4, bounce: 0.25, age: 0.35, ...o });
/** Grey coated panels of the beams and bands. */
export const BEAMC: Hex = '#958e86';
export const BEAM = pht('coat', BEAMC);
export const PARAPET = ph('beam', BEAMC);
export const BAND = pht('coat', '#9c9c9c');
export const BAND_J = ph('band', '#a8a9ab', { age: 0.05, wear: 0 });
export const FASCIA = ph('fascia', '#b6b9bd', { age: 0.05, wear: 0 });
/** Coping on the edges of the bands. */
export const TRIM = coat('#a8a8a8', { rough: 0.5, metal: 0.15 });
export const SPAN = ph('span', '#aaa294', { age: 0.05, wear: 0 });
/** Reveals and undersides, held darker so the relief reads in shade. */
export const CHEEK = pht('coat', '#8e8780', { ao: 0.85, bounce: 0.25 });
export const UNDER = pht('coat', '#847e78', { ao: 0.8, bounce: 0.4 });
export const GAP = coat('#2e2c2b', { ao: 0.6, rough: 0.8, bounce: 0.1 });
export const CLADC: Hex = '#94857c';
export const CLAD_FAR = coat(CLADC, { rough: 0.6 });

export const STONE: HeroSurface = pht('stone', '#9a8f86', { mat: 'granite', bounce: 0.25 });
export const STONE_FOOT: HeroSurface = pht('stone', '#a89c90', { mat: 'granite', bounce: 0.45 });
export const FIN: HeroSurface = ph('fin', '#b8a67e', { bounce: 0.35, glow: 0.2, glowColor: GOLD });
export const FIN_SIDE: HeroSurface = pht('coat', '#a39270', { bounce: 0.3, glow: 0.15, glowColor: GOLD });
export const FIN_FAR: HeroSurface = { mat: 'paint', tint: '#b8a67e', rough: 0.45, detail: 0.1, glow: 0.32, glowColor: GOLD };

export const PAVE: HeroSurface = ph('pave', '#8a8c90', { mat: 'paving', bounce: 0.5 });
export const STEP: HeroSurface = pht('granite', '#6e6a66', { mat: 'granite', bounce: 0.5 });
export const ASPHALT: HeroSurface = { mat: 'concrete', tint: '#55565a', rough: 0.85, wear: 0.3, bounce: 0.4 };
export const CEIL: HeroSurface = pht('render', '#9a958e', { bounce: 0.8 });
export const SHADE: HeroSurface = { mat: 'paint', tint: '#3e3b38', rough: 0.85, detail: 0.1, bounce: 0.4 };
export const DARK: HeroSurface = { mat: 'paint', tint: '#26272a', rough: 0.8, detail: 0.05, bounce: 0.3 };
export const DARKSTONE: HeroSurface = pht('stone', '#4a4644', { mat: 'granite', bounce: 0.45 });
export const FRAME: HeroSurface = { mat: 'steel-dark', tint: '#33353a', rough: 0.4, metal: 0.5, bounce: 0.3 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b4b6b6', rough: 0.35, bounce: 0.3 };
export const PERGOLA: HeroSurface = { mat: 'aluminium', tint: '#8c6e60', rough: 0.5, metal: 0.3, detail: 0.1, bounce: 0.3 };
export const ROOF: HeroSurface = { mat: 'roof', tint: '#8a8884', rough: 0.9, wear: 0.3 };
export const PLANT: HeroSurface = { mat: 'panel', tint: '#9a9a96', rough: 0.6, wear: 0.2 };
export const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#5a5650', rough: 0.6, bounce: 0.4 };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#efe6d6', glow: 1.3, glowColor: LAMPW };
export const CLEAR: HeroSurface = { mat: 'glass-clear', rough: 0.05 };

export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.55, detail: 0.1, bounce: 0.35, ...o });
export const inside = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.7, rough: 0.6, ...o });
export const tile = (name: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt: name, bounce: 0.25, ...o });
export const lit = (name: string, glow = 0.45, o: Partial<HeroSurface> = {}): HeroSurface => tile(name, { glow, glowColor: '#fff4e6', wear: 0, ...o });

/** Upper shop glazing: dark green-grey glass that mirrors the street. */
export const glass = (seed: number, l = 0.3, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office-open', tint: '#3c4c4c', lit: l, kelvin: 3400, depth: 8, seed, reflect: 0.6, see: 0.5, grade: { gain: 1.0, chroma: 0.25 }, ...o,
});
export const shopGlass = (seed: number, l = 0.5, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'restaurant', tint: '#4a4642', lit: l, kelvin: 3000, depth: 7, seed, reflect: 0.35, grade: { gain: 1.2 }, ...o,
});

/** Cells of the 'signs' sheet, in the order of the atlas generator, with a stand-in colour for LOD2. */
export const SIGNS = {
  kfc: [0, '#a82428'], pet: [1, '#b0303e'], hans: [2, '#e4e2de'], fp: [3, '#283e80'], hockhua: [4, '#d6b03c'], toast: [5, '#e8e4da'],
  nanban: [6, '#a0282c'], bk: [7, '#543428'], sushiro: [8, '#eae8e4'], wuwang: [9, '#c44e28'], dtf: [10, '#b22828'], songfa: [11, '#1e1e20'],
  mcd: [12, '#282828'], icbc: [13, '#eae8e4'], singtel: [14, '#be3250'], sbux: [15, '#1e5440'], tongue: [16, '#968e86'], nanban2: [17, '#968e86'],
  travel: [18, '#968e86'], nitori: [22, '#28786e'], tamjai: [23, '#962824'],
} as const satisfies Record<string, readonly [number, Hex]>;
export type SignId = keyof typeof SIGNS;
