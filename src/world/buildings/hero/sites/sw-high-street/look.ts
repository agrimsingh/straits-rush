import type { HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { hash } from './kit';

/** Heights above ground, metres. */
export const H = {
  walk: 0.15,
  /** top of the recessed lower arcade and underside of the cantilevered canopy */
  low: 2.55, mezz: 3.25, can0: 5.9, can1: 7.6,
  /** underside of the upper podium */
  soffit: 8.6,
  rib0: 10.2, rib1: 12.3,
  lv0: 14.0, lv1: 20.0,
  top0: 21.6, top1: 23.6,
  roof: 23.9, para: 24.9,
  /** tower */
  t0: 8.4, storey: 3.25, floors: 30, crown: 116.2, mast: 120.5,
};
export const fl = (k: number) => H.t0 + k * H.storey;

/** Plan, site grid metres. */
export const PL = {
  u0: 0.8, u1: 99.5, v0: -49, v1: 0,
  /** tower core */
  cu0: 20.8, cu1: 50.6, cv0: -30.6, cv1: -3.6,
  /** front glass slab, standing proud of the core */
  gu0: 22.8, gu1: 47.8, gv: 0.2,
};

export interface C { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const S = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const CLAD = '#d8d9d8';

/** Slight per-unit variation of tint, roughness and wear. */
export const vary = (s: HeroSurface, i: number, k = 0.018): HeroSurface => {
  const n = parseInt(s.tint!.slice(1), 16), o = (hash(i, 71) - 0.5) * 2 * k * 255, w = (hash(i, 72) - 0.5) * 4;
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  const out: HeroSurface = { ...s, tint: `#${ch((n >> 16) + o + w)}${ch(((n >> 8) & 255) + o)}${ch((n & 255) + o - w)}`, wear: +Math.max(0, Math.min(1, (s.wear ?? 0.15) + (hash(i, 73) - 0.4) * 0.25)).toFixed(2) };
  if (s.rough !== undefined) out.rough = +Math.max(0.05, Math.min(1, s.rough + (hash(i, 74) - 0.5) * 0.12)).toFixed(2);
  return out;
};

// Coated cladding uses 'paint' so that wear and streaking show; 'panel' takes no grime.
export const M = {
  clad: S('paint', CLAD, { wear: 0.3, rough: 0.42, metal: 0.1, scale: 1.5 }),
  cladT: S('paint', '#d3d4d3', { wear: 0.28, rough: 0.45, metal: 0.1, scale: 2 }),
  /** weathered cladding under sills and along ledges */
  sill: S('paint', '#cfcdc8', { wear: 0.75, rough: 0.62, scale: 1.5 }),
  dust: S('concrete', '#a9a8a3', { wear: 0.6 }),
  joint: S('paint', '#74777a', { wear: 0.2, rough: 0.8, ao: 0.7 }),
  /** inner faces of openings */
  reveal: S('paint', '#c4c5c4', { wear: 0.4, rough: 0.5, ao: 0.72 }),
  /** ground-floor columns and band */
  pier: S('paint', '#e6e8ea', { wear: 0.3, rough: 0.55, metal: 0 }),
  pierFoot: S('granite', '#9a9c9c', { wear: 0.7, rough: 0.7 }),
  band: S('paint', '#eceeef', { wear: 0.25, rough: 0.45, metal: 0 }),
  brick: S('brick', '#8a5a4a', { wear: 0.5, rough: 0.9 }),
  stair: S('granite', '#d0b4aa', { wear: 0.3, rough: 0.6 }),
  stairRiser: S('granite', '#c4a69c', { wear: 0.4, rough: 0.7, ao: 0.9 }),
  tileW: S('paving', '#c2aea4', { wear: 0.45, rough: 0.75 }),
  trim: S('aluminium', '#c6c9cc', { rough: 0.32, metal: 0.5, wear: 0.3 }),
  fin: S('paint', '#c2c6c8', { rough: 0.4, metal: 0.2, wear: 0.25 }),
  soffit: S('concrete', '#cfcbc4', { wear: 0.45, rough: 0.9, ao: 0.95 }),
  beamC: S('plaster', '#dcd9d2', { wear: 0.4, rough: 0.85 }),
  wall: S('plaster', '#d2d1cc', { wear: 0.4, rough: 0.85, scale: 1.5 }),
  foot: S('plaster', '#cfcfc9', { wear: 0.85, scale: 1.5 }),
  salmon: S('paint', '#a8705c', { wear: 0.45, rough: 0.6 }),
  salmonFoot: S('paint', '#9a6858', { wear: 0.85, rough: 0.65 }),
  frame: S('aluminium', '#3a3c3e', { rough: 0.38, metal: 0.6 }),
  frameLite: S('aluminium', '#b0b4b6', { rough: 0.35, metal: 0.7 }),
  mull: S('aluminium', '#34424e', { rough: 0.4, metal: 0.5 }),
  bronze: S('bronze', '#4a4038', { rough: 0.4, metal: 0.5 }),
  rail: S('steel-dark', '#333433', { rough: 0.55 }),
  railG: S('paint', '#56685e', { rough: 0.6, wear: 0.4 }),
  steel: S('steel-brushed', '#b4b6b5', { rough: 0.4 }),
  vent: S('paint', '#14181c', { rough: 0.8 }),
  void: S('concrete', '#44443f', { wear: 0.4, rough: 0.9, ao: 0.6 }),
  blade: S('aluminium', '#6c7072', { rough: 0.55, wear: 0.4 }),
  bladeLite: S('aluminium', '#a3a6a6', { rough: 0.55, wear: 0.4 }),
  louvre: S('louvre', '#5f6365', { wear: 0.4 }),
  louvreLite: S('louvre', '#969a9a', { wear: 0.4 }),
  darkGlass: S('spandrel', '#26292c', { rough: 0.15 }),
  roof: S('concrete', '#9a948c', { wear: 0.8, rough: 0.95, scale: 3 }),
  paving: S('paving', '#8a837a', { wear: 0.5 }),
  asphalt: S('concrete', '#66655f', { wear: 0.6 }),
  granite: S('granite', '#8f8b84', { rough: 0.65, wear: 0.5 }),
  marble: S('marble', '#cfccc5', { rough: 0.45, wear: 0.35 }),
  timber: S('timber', '#7a6452', { wear: 0.25 }),
  timberDark: S('timber', '#4e4036'),
  plant: S('paint', '#a8a8a3', { wear: 0.6, rough: 0.6 }),
  sheet: S('corrugated', '#a3a39e', { metal: 0, wear: 0.55 }),
  plantDark: S('steel-dark', '#45484a', { rough: 0.55 }),
  acGrill: S('louvre', '#4a4844', { scale: 0.5 }),
  glass: S('glass-clear', '#c4d0d0', { rough: 0.06, photo: 'clear' }),
  navy: S('paint', '#2c3450', { rough: 0.5, wear: 0.25 }),
  white: S('paint', '#dededb', { wear: 0.3, rough: 0.55 }),
  red: S('paint', '#9a4c44', { wear: 0.4, rough: 0.55 }),
  lamp: S('emissive', '#f4ead8', { glow: 0.9, glowColor: '#ffd8ac' }),
  lampCool: S('emissive', '#eceff0', { glow: 0.6, glowColor: '#e4ecf8' }),
  lampSoft: S('emissive', '#f4e6d0', { glow: 0.5, glowColor: '#ffd09c' }),
  beacon: S('emissive', '#c85040', { glow: 1.0, glowColor: '#ff4030' }),
};

/** Interior copy of a surface. */
export const ind = (s: HeroSurface, k = 0.45): HeroSurface => (s.mat === 'emissive' ? s : { ...s, indoor: k });

// The shader mutes glass hue, so the authored tint is stronger than the sampled #6c8ba0.
export const GLASS_T = '#4a92b0';
export const REFL_T = 0.72;
export const GLASS_P = '#4e5a60';
export const GLASS_G = '#6c9484';
export const SHARE_T = 0.12;

const TEMPS = [3800, 4200, 4600, 5000, 5600, 6200];
/** Night state of one office; a few scattered rooms are lit. */
export function office(a: number, b: number, c: number, share = SHARE_T): HeroWindow {
  const on = hash(a, b, c + 5) < share * (hash(a, b, 6) < 0.4 ? 1.8 : 0.45);
  const r = hash(a, b, c + 77);
  return {
    room: hash(a, b, 3) < 0.65 ? 'office-open' : 'office', tint: GLASS_T, reflect: REFL_T, depth: 6, photo: 'tower',
    lit: on ? +(0.3 + r * 0.3).toFixed(2) : 0,
    kelvin: TEMPS[Math.floor(hash(a, b, c + 131) * TEMPS.length)],
    blind: 0,
    seed: 100 + a * 1000 + b * 20 + c,
  };
}
