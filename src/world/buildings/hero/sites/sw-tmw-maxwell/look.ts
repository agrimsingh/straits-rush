// Surfaces and colours of TMW Maxwell in December 2026, taken from the Mapillary photos.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface, HeroWindow } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 1, glow: 1, sign: 0.6, light: 1 };

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.15, rough: 0.6, detail: 0.25, bounce: 0.25, ...o });
export const lamp = (glowColor: Hex, glow = 1.4, tint: Hex = '#d8d8d2'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const vary = (m: HeroSurface, k: number): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k) });
const conc = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, rough: 0.8, detail: 0.4, wear: 0.3, age: 0.4, bounce: 0.3, weather: 0.8, ...o });
const art = (tile: string, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, sculpt: tile, bounce: 0.3, ...o });

export const C = {
  pale: '#9fa3a5' as Hex, slab: '#9e9e9a' as Hex, tan: '#6c675f' as Hex, dark: '#3c3d3f' as Hex,
  cool: '#e2ecf4' as Hex, warm: '#ffc98a' as Hex, glass: '#5a6266' as Hex,
};

export const M = {
  pier: conc(C.pale, { sculpt: 'clad', age: 0.35 }),
  frame: conc('#aaacad', { age: 0.3 }),
  slab: conc(C.slab, { age: 0.4, bounce: 0.25 }),
  soffit: conc('#a6a298', { bounce: 0.65, age: 0.3 }),
  deck: S('concrete', '#8e8c86', { rough: 0.9, wear: 0.4 }),
  tan: S('timber', C.tan, { sculpt: 'batten', rough: 0.7, age: 0.35, bounce: 0.3 }),
  back: conc('#5e5e5c', { sculpt: 'raw', bounce: 0.25, age: 0.4 }),
  raw: S('concrete', '#9c9a94', { sculpt: 'raw', rough: 0.85, age: 0.5, bounce: 0.3 }),
  core: S('concrete', '#8a8e90', { sculpt: 'raw', rough: 0.85, age: 0.4, bounce: 0.25 }),
  room: conc('#8a8882', { sculpt: 'raw', bounce: 0.45, age: 0.3 }),
  roomFloor: S('concrete', '#74726e', { rough: 0.7, bounce: 0.35 }),
  inner: conc('#6a6a68', { bounce: 0.2, ao: 0.75 }),
  reveal: conc('#9a9c9c', { bounce: 0.35 }),
  spandrel: paint('#a4a6a6', { rough: 0.55, bounce: 0.3, age: 0.3 }),
  spandrelDark: paint('#7a7c7e', { rough: 0.5, bounce: 0.3 }),
  col: paint(C.dark, { rough: 0.55, metal: 0.1, bounce: 0.2 }),
  steel: paint('#34363a', { rough: 0.5, metal: 0.2, bounce: 0.2 }),
  mull: paint('#3a3c3e', { rough: 0.45, metal: 0.25, detail: 0.1 }),
  bronze: paint('#7a6450', { rough: 0.45, metal: 0.3, detail: 0.1, bounce: 0.3 }),
  galv: S('steel-brushed', '#9a9ea0', { rough: 0.5, metal: 0.5 }),
  rail: { mat: 'glass-clear', tint: '#34373a', screen: 0.5, rough: 0.6 } as HeroSurface,
  railFar: art('rail', '#44474a'),
  net: art('net', '#3a5a58', { mat: 'fabric', bounce: 0.35 }),
  netLite: art('netlite', '#628474', { mat: 'fabric', bounce: 0.35 }),
  netScreen: { mat: 'glass-clear', tint: '#305e64', screen: 0.84, rough: 0.8 } as HeroSurface,
  void: paint('#26282a', { ao: 0.6, rough: 0.95, bounce: 0 }),
  wrap: paint('#b0b0ac', { rough: 0.7, bounce: 0.3 }),
  ply: S('timber', '#a88a62', { rough: 0.85, wear: 0.3, bounce: 0.3 }),
  board: S('timber', '#9c8262', { rough: 0.85, wear: 0.4, bounce: 0.3, age: 0.5, joints: [1.2, 2.4, 0.015, 0.6] }),
  roof: S('roof', '#8e8e8a', { wear: 0.4, rough: 0.9 }),
  fascia: paint('#3e3f40', { rough: 0.55, metal: 0.15, joints: [1.5, 0, 0.012, 0.4] }),
  timber: S('timber', '#a08a74', { sculpt: 'batten', rough: 0.7, age: 0.35, bounce: 0.4 }),
  timberSoffit: S('timber', '#a8907a', { sculpt: 'batten', rough: 0.75, bounce: 0.7 }),
  pave: S('paving', '#8e8a84', { rough: 0.85, wear: 0.4, age: 0.5 }),
  soil: S('soil', '#5a4a3c', { rough: 0.95 }),
  leaf: art('leaf', '#465a44', { mat: 'foliage', bounce: 0.5 }),
  trunk: S('timber', '#5a4c40', { rough: 0.9 }),
  glass: { mat: 'glass-clear', tint: '#a8b4b4', rough: 0.08 } as HeroSurface,
  hoard: art('hoard', '#3a4276'),
  hoardName: art('hoardname', '#3a4276'),
  hoardPlain: paint('#303e76', { rough: 0.55, joints: [2.4, 0, 0.02, 0.5], wear: 0.4, age: 0.4 }),
  louvre: S('louvre', '#6e7072', { rough: 0.6 }),
  gridFar: art('gridfar', '#96989a'),
  openFar: art('openfar', '#7e8082'),
  podFar: art('podfar', '#4a4e50'),
  water: paint('#5c7c84', { rough: 0.15, detail: 0 }),
};

/** Shell interior behind clear glass; `glow` lights it at night. */
export const shell = (glow = 0): HeroSurface => art('shell', '#6a6864', { glow, glowColor: C.cool, bounce: 0.5 });

let R = new Rng(31);
export const reseed = () => { R = new Rng(31); };
export const rnd = (a = 0, b = 1) => R.range(a, b);

/** Unoccupied flat behind dark glass. */
export function flat(): HeroWindow {
  const r = R.next();
  return { room: r < 0.55 ? 'dark' : 'home', tint: r < 0.8 ? C.glass : '#565c5e', lit: 0, reflect: +R.range(0.45, 0.65).toFixed(1), blind: r > 0.9 ? 0.6 : 0, see: 0.8, depth: 4 };
}
