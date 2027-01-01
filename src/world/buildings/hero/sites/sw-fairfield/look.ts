// Surfaces and colours of Fairfield Methodist Church, sampled from the reference photos.
import { hexToRgb, rgbToHex, shadeHex } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroMat, HeroSurface } from '../../api';

/** Overall night levels, applied by the Kit to every emitter. */
export const NIGHT = { lit: 0.7, glow: 0.8, sign: 0.8, light: 1 };

/** Pull a colour part of the way toward its own grey. */
export function calm(c: Hex, k = 0.04): Hex {
  const [r, g, b] = hexToRgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return rgbToHex(r + (l - r) * k, g + (l - g) * k, b + (l - b) * k);
}

export const S = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const plaster = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, wear: 0.1, rough: 0.9, detail: 0.35, weather: 0.35, ...o });
export const paint = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, wear: 0.15, rough: 0.6, ...o });
export const lamp = (glowColor: Hex, glow = 1.2, tint: Hex = '#e4e2dc'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
/** Surface inside a recess, darkened so the form reads in shade. */
export const sunk = (m: HeroSurface, k = 0.7): HeroSurface => ({ ...m, ao: k, tint: m.tint && shadeHex(m.tint, 0.8 + k * 0.2) });
export const weathered = (m: HeroSurface, more = 0.3): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, 0.97), wear: Math.min(1, (m.wear ?? 0.15) + more) });
export const vary = (m: HeroSurface, k: number, wear = 0): HeroSurface => ({ ...m, tint: m.tint && shadeHex(m.tint, k), wear: +((m.wear ?? 0.15) + wear).toFixed(2) });

/** Plaster carrying its own unique weathering from the site atlas. */
export const tex = (o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', atlas: { scan: 0.35, normal: 0.8 }, wear: 0.05, rough: 0.88, weather: 0.15, ...o });

export const C = {
  cream: '#eee7dc' as Hex, peach: '#d6ae96' as Hex, yellow: '#d2a63c' as Hex, blue: '#34489a' as Hex, red: '#b4332f' as Hex,
  glass: '#4d7aa6' as Hex, cool: '#e6eeff' as Hex, white: '#f2f0ea' as Hex,
};

export const M = {
  cream: plaster(C.cream),
  hall: plaster('#ebe5dc', { joints: [1.7, 1.9, 0.015, 0.28], rough: 0.86, wear: 0.14, detail: 0.4 }),
  trim: plaster('#f1ece3', { wear: 0.12, rough: 0.8, detail: 0.4 }),
  peach: plaster(C.peach, { wear: 0.18, rough: 0.93, detail: 0.5, bounce: 0.35 }),
  peachUp: plaster('#dcb8a2', { wear: 0.14, rough: 0.92 }),
  plinth: plaster('#dfc0ae', { wear: 0.28, rough: 0.95, bounce: 0.35 }),
  yellow: paint(C.yellow, { rough: 0.55, wear: 0.2, bounce: 0.3 }),
  /** Underside of the drum ledges, a duller ochre than their edge. */
  under: paint('#b59a66', { rough: 0.85, wear: 0.25, bounce: 0.35 }),
  frame: paint('#e4e0d8', { rough: 0.42, wear: 0.1, detail: 0.3 }),
  soffit: paint('#e6e0d6', { wear: 0.2, rough: 0.88, bounce: 0.7 }),
  steel: paint('#e8e6e0', { rough: 0.4, metal: 0.15, wear: 0.12 }),
  iron: paint('#2c2c2e', { rough: 0.5, metal: 0.35 }),
  alu: S('aluminium', '#b4b6b6', { rough: 0.45, metal: 0.6 }),
  blue: paint(C.blue, { rough: 0.4, wear: 0.05, detail: 0.2 }),
  red: paint(C.red, { rough: 0.42, wear: 0.05, detail: 0.2 }),
  deck: S('roof', '#8f8c86', { wear: 0.5, rough: 0.95 }),
  floor: S('terracotta-floor', '#a8604a', { wear: 0.3, rough: 0.7, bounce: 0.4 }),
  floor2: S('tile', '#c8a888', { wear: 0.3, rough: 0.7, bounce: 0.4 }),
  void: paint('#2a2826', { ao: 0.6, rough: 0.95 }),
  block: S('concrete', '#e2ddd4', { wear: 0.25, rough: 0.95, bounce: 0.6 }),
  ac: paint('#d6d4cc', { wear: 0.35, rough: 0.55 }),
  curtain: S('fabric', '#b4b0a8', { scale: 2, wear: 0.1, rough: 0.95, bounce: 0.4 }),
  glass: { mat: 'glass-clear', tint: '#b8c4c8', rough: 0.1 } as HeroSurface,
};
