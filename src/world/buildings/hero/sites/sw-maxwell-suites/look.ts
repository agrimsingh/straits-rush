// Dimensions shared with the light-tile generator, and the evening lighting scheme of Maxwell Chambers Suites.
import { S } from './kit';
import type { Hex, HeroSurface } from './kit';

/** Wall between piers, storey height and pier width. */
export const BW = 3.33, BH = 3.25, PW = 1.25, PW2 = 1.9;
/** Three-light window: width, sill above the storey line, height and casement height. */
export const WW = 2.2, WS = 0.8, WH = 2.0, CASE = 1.4;
/** Uplight fixture beside each ground-floor window. */
export const FX = 0.3, FY = 0.85;
/** Stair pavilion wall, its four-light window, and the door opening. */
export const SW = 3.1, S4 = 2.5, DW = 2.0, DH = 2.95;
/** Half of the entrance pavilion, the corner block and its window. */
export const EW = 3.8, CW = 5.36, CWW = 1.95;
/** Top storey bay. */
export const TW = 4.58, TH = 2.9, TWS = 0.6, TWH = 1.75;
export const PH = 9.25;

export const BASE = 0.5;
export const F = [BASE, BASE + BH, BASE + 2 * BH];
export const CORNICE = BASE + 3 * BH;
export const TOPF = CORNICE + 0.6;
export const EAVE = TOPF + TH;
/** Depths from the footprint line. */
export const WALL = -0.4, BACK = -1.3, OVER = 1.3;

/**
 * Levels of the scheme. `peak` is the glow of a fully lit texel in the masked tiles; the tiles keep 10% of it as fill.
 * `win` and `dark` light the painted rooms. Shares are of windows showing a lit room, per storey from the ground up.
 * The race runs at dusk, when the street's own light stage doubles emission.
 */
const SCHEMES = {
  a: { peak: 0.48, crown: 1.1, wash: 0.9, door: 0.55, win: 1.3, dark: 1.1, share: [0.5, 0.45, 0.45, 0.55], white: '#eceef2' as Hex, warm: '#fff4ea' as Hex, hues: ['#ffdcb8', '#ffe8d0', '#f6f2ec', '#ffd4ac'] as Hex[] },
  b: { peak: 0.4, crown: 1.4, wash: 1.2, door: 0.65, win: 1.5, dark: 1.0, share: [0.6, 0.6, 0.6, 0.7], white: '#f0f0f0' as Hex, warm: '#ffe8d2' as Hex, hues: ['#ffd2a6', '#ffe0c0', '#fff0e0', '#ffcc9c'] as Hex[] },
};
export const L = SCHEMES['a'];

export const WHITE = L.white, WARM = L.warm;
export const FLOOR = 0.1;
/** Fill and fixture colours for surfaces without a mask. */
export const COOL: Hex = '#eef1f6', HOT: Hex = '#ffd2a8';
const r3 = (v: number) => +v.toFixed(4);
/** Even fill matching the floor of the masked tiles. */
export const fill = (k = 1): Partial<HeroSurface> => ({ glow: r3(L.peak * FLOOR * k), glowColor: COOL });
/** Fixture light on an unmasked surface, `k` of the peak over the fill. */
export const hot = (k: number, o: Partial<HeroSurface> = {}): HeroSurface =>
  S('plaster', WHITE, { rough: 0.8, detail: 0.25, wear: 0.1, bounce: 0.25, glow: r3(L.peak * (FLOOR + (1 - FLOOR) * k)), glowColor: HOT, ...o });

/** Masked tile: `k` scales its fixtures. */
export const lit = (tile: string, k = 1, tint: Hex = WHITE, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'plaster', tint, sculpt: tile, age: 0.15, bounce: 0.25, ao: 1.2, glow: r3(L.peak * k), glowColor: WARM, ...o });
export const tile = (name: string, k = 1, tint: Hex = WHITE, o: Partial<HeroSurface> = {}) => lit(name, k, tint, o);
/** Colour tile with its own glow mask. */
export const art = (name: string, glow: number, glowColor: Hex = WARM, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint: '#8a847c', sculpt: name, bounce: 0.25, wear: 0, glow: r3(glow), glowColor, ...o });

export const plain = (tint: Hex = WHITE, glow = L.peak * FLOOR, o: Partial<HeroSurface> = {}): HeroSurface =>
  S('plaster', tint, { rough: 0.8, detail: 0.25, wear: 0.1, bounce: 0.25, ao: 1.2, glow: r3(glow), glowColor: COOL, ...o });

export const RUST = tile('rust');
export const PLASTER = tile('plaster');
export const PLINTH = tile('plinth', 1, '#dde1e6');
export const TRIM = plain();
export const SOFFIT = plain('#d6dae0', L.peak * FLOOR * 0.8, { bounce: 0.5 });
export const REVEAL = plain('#cfd3d8', L.peak * FLOOR * 0.7, { ao: 1 });
export const FRAME = S('timber-painted', '#c4c2bc', { rough: 0.55, detail: 0.2, bounce: 0.3, ...fill(0.9) });
export const SHUTTERS: HeroSurface[] = ['#857c74', '#7a726b', '#8e857c'].map((c) => ({ mat: 'timber-painted', tint: c, sculpt: 'shutter', bounce: 0.3, glow: r3(L.peak * FLOOR * 5), glowColor: COOL }));
export const SHUTTER_LIT: HeroSurface = { mat: 'timber-painted', tint: '#857c74', sculpt: 'shutterlit', bounce: 0.3, glow: r3(L.peak * FLOOR * 5), glowColor: '#fbeee0' };
export const SHUTTER_EDGE = S('timber-painted', '#7a726b', { rough: 0.6, detail: 0.2, bounce: 0.3, ...fill(1) });
export const STONE = S('granite', '#8f8d89', { rough: 0.75, wear: 0.3, bounce: 0.3, ...fill(1) });
export const PIPE = S('paint', '#d8dce2', { rough: 0.45, detail: 0.2, wear: 0.15, bounce: 0.3, ...fill() });
export const IRON = S('steel-dark', '#3a3c40', { rough: 0.5 });
export const LAMP = S('emissive', '#f4eee4', { glow: r3(L.peak * 2), glowColor: '#ffe6cc' });
export const ROOF: HeroSurface = { mat: 'clay-roof', tint: '#9a6450', sculpt: 'roof', ...fill(0.5) };
export const RIDGE = S('clay-roof', '#8a5a48', { rough: 0.8, detail: 0.4, wear: 0.3, ...fill(0.5) });
export const FAR = S('plaster', '#cfd3d8', fill());
