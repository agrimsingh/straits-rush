import type { HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type {} from '../../sculpt/api';
import type {} from '../../reflections';
import { hash } from './kit';
import { TUNE } from './tune';

/** Heights above ground, metres. */
export const H = {
  walk: 0.1, gTop: 3.5, terr: 4.3,
  /** slab of the first banded podium floor and its storey height */
  pod0: 8.6, pod: 4.3,
  deck: 21.5, para: 22.7,
  base: 24.0, storey: 3.05, floors: 20,
  crown0: 85.0, pent: 3.3, roof: 91.8, top: 93.0,
};
export const slab = (k: number) => H.pod0 + k * H.pod;

export interface C { m: HeroMesh; lod: 0 | 1 | 2; g: number }

const S = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const WALL = '#f2e7cc';
export const WALL_FAR = '#e8e0cc';
const B = TUNE.bounce;
const bk = (k: number) => Math.round(B * k * 50) / 50;
/** Clean painted render. */
const P = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, wear: 0.12, detail: 0.45, rough: 0.82, scale: 1.6, bounce: B, age: 0.2, ...o });
/** Baked relief tile with its own colours. */
export const tile = (name: string, o: Partial<HeroSurface> = {}, glow = 0.5): HeroSurface => ({ mat: 'plaster', tint: WALL, sculpt: name, wear: 0, bounce: B, glow, glowColor: '#ffdcb4', ...o });

/** Slight per-unit variation of a plaster or paint surface. */
export const vary = (s: HeroSurface, i: number, k = 0.02): HeroSurface => {
  const n = parseInt(s.tint!.slice(1), 16), o = (hash(i, 71) - 0.5) * 2 * k * 255, w = (hash(i, 72) - 0.5) * 6;
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return { ...s, tint: `#${ch((n >> 16) + o + w)}${ch(((n >> 8) & 255) + o)}${ch((n & 255) + o - w)}`, wear: Math.round(Math.max(0, Math.min(1, (s.wear ?? 0.15) + (hash(i, 73) - 0.3) * 0.15)) * 20) / 20 };
};

export const M = {
  wall: P(WALL),
  wall2: P('#ebdfc3', { wear: 0.18 }),
  /** weathered plaster under sills and along wall feet */
  sill: P('#e9ddc0', { wear: 0.25 }),
  foot: P('#e4d9be', { wear: 0.3, age: 0.3 }),
  band: P('#f6ecd4', { wear: 0.08, rough: 0.7 }),
  /** large rendered walls with faint panel joints */
  render: P('#fcf2da', { sculpt: 'render', age: TUNE.age }),
  /** curved render with horizontal joints */
  course: P('#fcf2da', { sculpt: 'course', age: TUNE.age }),
  /** parapet faces with coping, drip groove and joints */
  parapet: P('#fef5de', { sculpt: 'band', age: TUNE.age }),
  balc: P('#fef5de', { sculpt: 'balc' }),
  soffit: P('#e7dcc2', { bounce: bk(0.85) }),
  /** pale ceiling inside the car-park slots */
  slotCeil: P('#cfc6b0', { bounce: bk(0.8) }),
  shade: P('#e5dabf', { bounce: bk(0.75) }),
  reveal: P('#e7dcc2', { bounce: bk(0.7), ao: 0.85 }),
  /** inside the tower's service gap */
  gapWall: P('#cfc6b0', { bounce: bk(0.45), ao: 0.75 }),
  joint: P('#bdb5a2'),
  lift: P('#ecd6a8', { joints: [0, 3.0, 0.025, 0.3] }),
  liftHead: P('#ecd6a8'),
  /** shaded cheeks of the lift fins */
  finSide: S('paint', '#3a3632', { rough: 0.6, wear: 0 }),
  /** round white columns beside the lift */
  column: P('#fff8e8', { sculpt: 'course', bounce: bk(1.15) }),
  frame: S('aluminium', '#2e2c2b', { rough: 0.45 }),
  /** handrail tone that stays calm at chase distance */
  railSoft: S('paint', '#4e4944', { rough: 0.5, metal: 0.2 }),
  railRed: S('paint', '#5a3a30', { rough: 0.45, metal: 0.3 }),
  mesh: S('glass-clear', '#3a3634', { screen: 0.25 }),
  cage: S('aluminium', '#8e949c', { rough: 0.4, bounce: bk(0.5) }),
  void: S('paint', '#1e1d1e', { ao: 0.5, wear: 0, rough: 0.9 }),
  stone: S('limestone', '#cdbb9c', { rough: 0.8, wear: 0.3, bounce: bk(0.9), joints: [0.8, 0.45, 0.015, 0.4] }),
  canopy: S('paint', '#eeede8', { rough: 0.5, wear: 0.1, bounce: bk(0.9) }),
  frameLite: S('aluminium', '#b4b1a9', { rough: 0.35 }),
  bronze: S('bronze', '#6e5c4c', { rough: 0.35 }),
  rail: S('steel-dark', '#2f2d2b', { rough: 0.45 }),
  steel: S('steel-brushed', '#b8bab8', { rough: 0.3 }),
  ac: S('panel', '#c4c1b8', { wear: 0.5, rough: 0.5 }),
  acGrill: S('louvre', '#4a4844', { scale: 0.5 }),
  darkGlass: S('spandrel', '#24262b', { rough: 0.15, mirror: 0.5 }),
  carpark: S('concrete', '#7d7a73', { wear: 0.5 }),
  roof: S('roof', '#8d8a83', { wear: 0.5 }),
  deck: S('terracotta-floor', '#9a8272', { wear: 0.4 }),
  paving: S('paving', '#8f8a82', { wear: 0.4 }),
  granite: S('granite', '#8a857c', { rough: 0.55, wear: 0.4 }),
  graniteDark: S('granite-polished', '#3b3836', { rough: 0.18 }),
  timber: S('timber', '#80604a', { wear: 0.25 }),
  timberDark: S('timber', '#4e3a2c'),
  green: S('paint', '#58766a', { rough: 0.5, wear: 0.3, bounce: B * 0.6 }),
  louvre: S('louvre', '#8a8a84', { wear: 0.35 }),
  plant: S('panel', '#a6a59f', { wear: 0.45, rough: 0.5 }),
  sheet: S('corrugated', '#a3a29b', { metal: 0, wear: 0.45 }),
  plantDark: S('steel-dark', '#45484a'),
  pool: S('spandrel', '#4f8a96', { rough: 0.06, glow: 0.12, glowColor: '#6ab8c8' }),
  lawn: S('foliage', '#526a3c', { scale: 0.6 }),
  leaf: S('foliage', '#425c32'),
  leaf2: S('foliage', '#5a703c'),
  leaf3: S('foliage', '#36492c'),
  bloom: S('foliage', '#8e4a66'),
  trunk: S('concrete', '#7d6f5c', { scale: 0.4 }),
  glass: S('glass-clear', '#c4ccce', { rough: 0.06 }),
  awning: S('fabric', '#6b5c4c', { scale: 2, wear: 0.35 }),
  awning2: S('fabric', '#38434c', { scale: 2, wear: 0.35 }),
  awning3: S('fabric', '#c2b8a4', { scale: 2, wear: 0.35 }),
  signBack: S('panel', '#262321', { rough: 0.45 }),
  blue: S('panel', '#3a5480', { rough: 0.4 }),
  white: S('panel', '#ddd9cf', { wear: 0.2 }),
  lamp: S('emissive', '#fff0d8', { glow: 1.2, glowColor: '#ffd29a' }),
  lampCool: S('emissive', '#eef2f4', { glow: 0.6, glowColor: '#e4eeff' }),
  lampSoft: S('emissive', '#ffe6c4', { glow: 0.5, glowColor: '#ffc888' }),
  tank: S('emissive', '#4a7a8c', { glow: 0.3, glowColor: '#6aa8c8' }),
  beacon: S('emissive', '#e04838', { glow: 1.2, glowColor: '#ff3a28' }),
};

/** Interior copy of a surface. */
export const ind = (s: HeroSurface, k = 0.3): HeroSurface => (s.mat === 'emissive' ? s : { ...s, indoor: k, bounce: 0 });

export const GLASS_T = '#444a50';
export const GLASS_P = '#2c2e34';

const TEMPS = [2700, 2900, 3000, 3200, 3500, 4000, 5000];
/** Night state of one apartment. */
export function home(a: number, b: number, c: number, share = 0.34): Partial<HeroWindow> {
  const on = hash(a, b, c) < share;
  const r = hash(a, b, c + 77), q = hash(a, b, c + 131);
  return {
    lit: on ? [0.25, 0.35, 0.45, 0.55, 0.7][Math.floor(r * 5)] : 0,
    kelvin: on ? TEMPS[Math.floor(q * TEMPS.length)] : 3000,
    blind: [0, 0, 0, 0.15, 0.25, 0.4][Math.floor(hash(a, b, c + 9) * 6)],
  };
}
export const HOME: HeroWindow = { room: 'home', tint: GLASS_T, lit: 0, reflect: 0.4, depth: 4, grade: { gain: 1.0, steady: 0.5, bar: 0.1, recess: [0.25, 0.25] } };
