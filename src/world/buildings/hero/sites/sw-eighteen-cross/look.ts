import type { Hex } from '../../../core/types';
import type { HeroSurface, HeroWindow } from '../../api';
import { blend, scale } from './stripes';
import type { Stripes } from './stripes';
import { TUNE } from './tune';

/** World height of the ground, for washes fixed in world space. */
export const GY = 4;

export const WARM: Hex = '#ffb56a';
export const LAMPW: Hex = '#ffc890';
/** Timber-look infill. The cladding between stripes is the same tone darkened, so both read as one surface. */
export const WOODC: Hex = TUNE.wood;
export const GAP = 0.78;
export const GREENC: Hex = TUNE.green;

const coat = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.5, metal: 0.1, detail: 0.1, weather: 0.4, wear: 0.1, ...o });
export const GREEN = coat(GREENC, { joints: [0, 2.4, 0.02, 0.45] });
export const GREEN_IN = coat(scale(GREENC, 0.8), { ao: 0.8 });
export const GREEN_J = coat(GREENC, { joints: [1.4, 2.9, 0.016, 0.45] });
/** Flanks of piers, picking up a little light from the shopfronts. */
export const GREEN_SIDE = coat(GREENC, { joints: [0, 2.4, 0.02, 0.45], glow: 0.1, glowColor: TUNE.wash, wash: [GY + 3.0, 2.5] });
export const GREEN_FAR = coat(GREENC);

/** Striped cladding washed from height `h`. */
export const clad = (h: number, fall: number, glow = TUNE.clad, o: Partial<HeroSurface> = {}, cross?: [number, number]): Stripes =>
  ({ base: coat(WOODC, { mat: 'timber', rough: 0.55, metal: 0.1, detail: 0.4, bounce: 0.25, glow, glowColor: TUNE.wash, wash: [GY + h, fall], ...o }), k: GAP, cross });
/** Fades a pattern up its taper until its gaps end in the tone of the cladding above. */
export const fade = (S: Stripes, t: number): Stripes => {
  const m = Math.min(1, Math.max(0, (t - 0.35) / 0.65)), e = m * m * (3 - 2 * m);
  return { ...S, base: { ...S.base, tint: blend(WOODC, scale(GREENC, 1 / (1 - S.k)), e), glow: Math.round((S.base.glow ?? 0) * (1 - 0.9 * e) * 1000) / 1000 } };
};
/** Modelled rib and its flanks, dropped by the renderer once too fine to draw. */
export const RIB: HeroSurface = coat(GREENC, { rough: 0.6, detail: 0.3, bounce: 0.25, mullion: true });
export const RIB_FLANK: HeroSurface = coat(blend(GREENC, WOODC, 0.3), { rough: 0.6, detail: 0.3, bounce: 0.25, mullion: true, glow: 0.06, glowColor: TUNE.wash });

const wood = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'timber', tint, rough: 0.55, detail: 0.5, bounce: 0.3, weather: 0.2, ...o });
export const WOOD = wood(WOODC);
export const WOOD_IN = wood('#aa947a', { bounce: 0.5, glow: 0.04, glowColor: TUNE.wash });
export const WOOD_FAR = wood('#a8947c');
export const MIX_FAR: HeroSurface = { mat: 'paint', tint: blend(WOODC, GREENC, 0.35), rough: 0.5, detail: 0.1, bounce: 0.3, glow: 0.08, glowColor: TUNE.wash };

export const LED: HeroSurface = { mat: 'emissive', tint: '#c8aa88', rough: 0.5, glow: TUNE.led, glowColor: TUNE.amber };
export const LAMP: HeroSurface = { mat: 'emissive', tint: '#efe6d6', glow: 1.3, glowColor: '#ffd0a0' };
export const CLEAR: HeroSurface = { mat: 'glass-clear', rough: 0.05 };

const stone = (glow: number, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'limestone', tint: '#a08e76', rough: 0.75, sculpt: 'stone', glow, glowColor: TUNE.wash, bounce: 0.4, ...o });
export const STONE = stone(0.02, { bounce: 0.3 });
export const STONE_B = stone(0.03, { bounce: 0.4 });
export const STONE_IN = stone(0.03, { bounce: 0.3 });
export const PAVE: HeroSurface = { mat: 'paving', tint: '#a39b90', rough: 0.6, wear: 0.3, bounce: 0.5, joints: [1.2, 0.6, 0.015, 0.4] };
export const SPILL: HeroSurface = { mat: 'paving', tint: '#a39b90', sculpt: 'spill', bounce: 0.5, glow: TUNE.spill, glowColor: '#ffc088' };
export const ASPHALT: HeroSurface = { mat: 'concrete', tint: '#55565a', rough: 0.85, wear: 0.3, bounce: 0.4 };
export const CEIL: HeroSurface = { mat: 'paint', tint: '#5a544c', rough: 0.8, detail: 0.2, bounce: 0.5 };
export const SHADE: HeroSurface = { mat: 'paint', tint: '#4a433b', rough: 0.85, detail: 0.1, bounce: 0.4 };
export const BRONZE: HeroSurface = { mat: 'bronze', tint: '#6a5a48', rough: 0.4, bounce: 0.35 };
export const FRAME: HeroSurface = { mat: 'steel-dark', tint: '#2c2e2f', rough: 0.4, metal: 0.5, bounce: 0.3 };
export const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b8bab9', rough: 0.35 };
export const ROOF: HeroSurface = { mat: 'roof', tint: '#8a8884', rough: 0.9, wear: 0.3 };
export const PLANT: HeroSurface = { mat: 'panel', tint: '#9a9a96', rough: 0.6, wear: 0.2 };
export const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#5a5650', rough: 0.6, bounce: 0.4 };
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.55, detail: 0.1, bounce: 0.35, ...o });
export const inside = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.6, rough: 0.6, ...o });
export const tile = (name: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#808080', sculpt: name, bounce: 0.4, ...o });

export const glass = (seed: number, lit = 0, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'office-open', tint: TUNE.glass, lit, kelvin: 3200, depth: 8, seed, reflect: 0.9, mullion: false, grade: { gain: TUNE.glassGain, chroma: 0.35, steady: TUNE.steady, recess: [0.3, 0.3] }, ...o,
});
export const shopGlass = (seed: number, lit = 0.45, o: Partial<HeroWindow> = {}): HeroWindow => ({
  room: 'restaurant', tint: '#3c3a38', lit, kelvin: 3000, depth: 7, seed, reflect: 0.45, grade: { gain: 0.8 }, ...o,
});
