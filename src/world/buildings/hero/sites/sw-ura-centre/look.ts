// Surfaces, glazing and light colours of the URA Centre, read from the reference photos.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroSurface, HeroWindow } from '../../api';
import { F } from './kit';
import { G, P } from './layout';
import { NIGHT } from './tune';

export const W = (s: number, h: number, d: number): Vec3 => { const [x, z] = P(s, d); return [x, G + h, z]; };
export const face = (s0: number, d0: number, s1: number, d1: number): HeroFrame => F(P(s0, d0), P(s1, d1));

export const GREY: Hex = '#c2bbb2';
/** Downlights in the colonnade: warm white, kept low in saturation. */
export const LAMPW: Hex = '#ffd4a8';
export const DUSK: Hex = '#f0ece6';

const fill = (k = 1): Partial<HeroSurface> => ({ fill: 0.26, ...(NIGHT.fill > 0 ? { glow: +(NIGHT.fill * k).toFixed(4), glowColor: DUSK } : {}) });

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.6, detail: 0.15, wear: 0.15, bounce: 0.35, ...o });
export const stone = (o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'granite', tint: GREY, sculpt: 'granite', rough: 0.6, wear: 0.1, weather: 0.4, age: 0.22, bounce: 0.35, ...fill(), ...o });
export const lamp = (glow = 1.3, glowColor: Hex = LAMPW): HeroSurface => ({ mat: 'emissive', tint: '#ece8e0', glow, glowColor });
export const art = (tile: string, glow = NIGHT.wash, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint: '#b8b4ae', sculpt: tile, glow, glowColor: LAMPW, wear: 0, bounce: 0.4, ...o });
export const washed = (tile: string, tint: Hex, glow = NIGHT.wash, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, sculpt: tile, glow, glowColor: LAMPW, wear: 0.05, bounce: 0.4, ...o });
/** A photographed interior on the back wall of a modelled room. */
export const inside = (tile: string, k = 1): HeroSurface => art(tile, +(NIGHT.room * k).toFixed(3), { glowColor: '#ffe0c0', indoor: 0.6, bounce: 0 });
export const indoor = (tint: Hex, k = 0.3, o: Partial<HeroSurface> = {}): HeroSurface => paint(tint, { rough: 0.7, detail: 0.1, wear: 0, indoor: 0.6, bounce: 0, glow: +(NIGHT.room * k).toFixed(3), glowColor: '#ffe0c0', ...o });

/** Built per bake so that tuned levels apply. */
export const mats = () => ({
  stone: stone(),
  stone2: stone({ tint: '#bfb8af' }),
  tower: stone({ tint: '#c6c2bc', ...fill(1.5) }),
  fascia: stone({ sculpt: 'fascia' }),
  trim: paint('#bdb9b3', { rough: 0.6, ...fill() }),
  reveal: paint('#8c9094', { rough: 0.65, ao: 0.8, ...fill(0.5) }),
  pier: stone({ tint: '#c2bbb2', age: 0.2 }),
  pierIn: stone({ tint: '#bdb6ad', age: 0.1, bounce: 0.45, fill: 0.15, glow: 0.11, glowColor: LAMPW, wash: [G + 4.4, 3.6] }),
  skirt: stone({ tint: '#a8a49e', age: 0.1, bounce: 0.45, fill: 0.15, glow: 0.015, glowColor: LAMPW }),
  ceil: paint('#b8b6b2', { rough: 0.8, bounce: 0.5, glow: 0.12, glowColor: LAMPW }),
  wall: paint('#c4c0ba', { rough: 0.8, bounce: 0.45, glow: 0.07, glowColor: LAMPW }),
  pave: S('granite', '#968c88', { sculpt: 'pave', rough: 0.6, wear: 0.2, bounce: 0.45, glow: 0.06, glowColor: LAMPW }),
  floor: S('granite', '#a09690', { sculpt: 'floor', wear: 0.1, bounce: 0.45, glow: NIGHT.wash * 0.6, glowColor: LAMPW }),
  drive: S('concrete', '#747476', { rough: 0.8, wear: 0.3, bounce: 0.4, glow: 0.1, glowColor: LAMPW }),
  lawn: S('foliage', '#4a5e34', { rough: 0.95, bounce: 0.3 }),
  soil: S('soil', '#4a3c34', { rough: 0.95 }),
  kerb: S('granite', '#9a948f', { rough: 0.7, wear: 0.2, bounce: 0.35, ...fill(0.8) }),
  blade: paint('#bcc0c2', { rough: 0.5, metal: 0.1, detail: 0.05, ...fill(1.3) }),
  band: paint('#c8caca', { rough: 0.5, metal: 0.1, detail: 0.05, ...fill(1.8) }),
  bladeU: paint('#848c90', { rough: 0.5, metal: 0.1, detail: 0.05, bounce: 0.4, ...fill(0.8) }),
  bandU: paint('#7c8084', { rough: 0.6, detail: 0.05, bounce: 0.4, ...fill(0.5) }),
  post: paint('#bcc0c2', { rough: 0.5, metal: 0.1, detail: 0.05, ...fill(1.4) }),
  postS: paint('#8a9296', { rough: 0.5, metal: 0.1, detail: 0.05, ao: 0.9, ...fill(0.9) }),
  spine: paint('#5c6468', { rough: 0.5, metal: 0.1, detail: 0.05, ...fill(0.6) }),
  bladesFar: S('louvre', '#6c8280', { sculpt: 'blades', rough: 0.5, bounce: 0.3, ...fill() }),
  frame: paint('#7c8286', { rough: 0.45, metal: 0.35, detail: 0 }),
  darkF: paint('#3a3d40', { rough: 0.45, metal: 0.4, detail: 0 }),
  dark: paint('#2c2f32', { rough: 0.8, ao: 0.8 }),
  spandrel: paint('#2c4e4c', { rough: 0.35, detail: 0, metal: 0.2 }),
  roof: S('roof', '#8a8884', { rough: 0.9, wear: 0.3 }),
  timber: S('timber', '#9a7a58', { rough: 0.6, bounce: 0.4, glow: 0.05, glowColor: LAMPW }),
  iron: paint('#3c3c3e', { rough: 0.55, metal: 0.3 }),
  steel: S('steel-brushed', '#b4b8bc', { rough: 0.4, bounce: 0.4, ...fill(1.5) }),
  cast: { mat: 'glass-clear', tint: '#4a8a80', rough: 0.05, transmit: NIGHT.cast } as HeroSurface,
  clear: { mat: 'glass-clear', rough: 0.05, transmit: '#e8e6e2' } as HeroSurface,
});
export type Mats = ReturnType<typeof mats>;

/** Teal glazing behind the sun blades. */
export const teal = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint: '#2c8478', lit, kelvin: 5000, depth: 8, seed, reflect: 0.8, frameColor: '#2c3a3c', grade: { gain: 1.2, chroma: 0.65, steady: 0.7, bar: 0.07 }, ...o });
/** Punched office windows of the tower. */
export const office = (seed: number, lit: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office', tint: '#34505a', lit, kelvin: 5200, depth: 6, seed, reflect: 0.45, frameColor: '#5a6064', grade: { gain: 0.9, chroma: 0.25, bar: 0.08, recess: [0.5, 0.5] }, ...o });
/** Clear glazing at street level. */
export const lobby = (seed: number, lit = 0.6, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'lobby', tint: '#3c4446', kelvin: 3600, depth: 8, seed, reflect: 0.35, see: 0.65, frameColor: '#3a3d40', grade: { gain: 0.65, steady: 0.4, bar: 0.07 }, ...o, lit: +(lit * 0.8).toFixed(3) });
/** Photographed coated glazing for the unlit runs behind the blades. */
export const glaze = (k = 1): HeroSurface => ({ mat: 'spandrel', tint: '#2e5c58', sculpt: 'glass', glow: +(NIGHT.glass * k).toFixed(3), glowColor: '#e4f4f2', wear: 0, bounce: 0.2, fill: 0.15 });
/** The same glazing with the room behind switched on. */
export const glazeLit = (k = 1): HeroSurface => ({ mat: 'spandrel', tint: '#8aa8a4', sculpt: 'glasslit', glow: +(NIGHT.screen * k).toFixed(3), glowColor: '#f4f6f4', wear: 0, bounce: 0.2, fill: 0.1 });
/** A lit office window and the reveal that catches its light. */
export const litwin = (k = 1, warm = false): HeroSurface => ({ mat: 'spandrel', tint: '#c8c4ba', sculpt: 'litwin', glow: +(NIGHT.litwin * k).toFixed(3), glowColor: warm ? '#ffecd6' : '#f2f6ff', wear: 0, weather: 0 });
export const revealLit = (): HeroSurface => paint('#b0aca6', { rough: 0.65, glow: +(NIGHT.litwin * 0.45).toFixed(3), glowColor: '#fff4e6' });
