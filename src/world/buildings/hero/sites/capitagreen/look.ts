// Facade colours, glazing and night occupancy measured from photographs of CapitaGreen.
import type { HeroSurface, HeroWindow } from '../../api';
import type { HeroFinish } from '../../reflections';
import type { Hex } from '../../../core/types';
import { clad, rngOf } from './kit';
import { BAYS, W3 } from './plan';

export const LOOK = {
  /** true models the outer skin as clear glass over the cavity; false folds both skins into one pane. */
  double: false,
  glass: '#4a7a84' as Hex,
  /** Reflectivity of the outer skin and of the inner glazing behind the cavity. */
  skinRefl: 0.3,
  innerRefl: 0.2,
  skinSee: 1.1,
  innerSee: 1.0,
  gain: 0.6,
  coat: 0.5,
  vary: 0.4,
  clear: 1.3,
  clearShade: 0.3,
  transmit: '#b8d4d6' as Hex,
  frit: 0.4,
  cavity: 0.9,
  /** Share of a module covered by each glass strip of the planted zones. */
  strip: 0.28,
  stripColor: '#93aab0',
  stripVeil: 0,
  slab: '#a4a8a8',
  column: '#bcc2c2',
  columnIn: '#a0a8a9',
  soffit: '#77736c',
  band: '#9db4ba',
  ghost: '#8aa2a8',
  mullion: '#26333a',
  mullionW: 0.14,
  rail: '#8aa0a6',
  plant: '#3a4c30',
  midRefl: 0.22,
  midSee: 0.8,
  midInnerRefl: 0.18,
  midNight: 1.25,
  midShare: 0.85,
  midBand: '#7f98a0',
  midStrip: '#84999f',
  farGlass: '#4a7a84',
  farRefl: 0.5,
  farStrip: '#8a9ea4',
  night: 0.85,
  innerNight: 1.0,
  share: 1,
  floor: 0.22,
};

export const FINISH: HeroFinish = {
  preset: 'new',
  probes: [{ pos: W3(27, 30, 4 + 110), heights: [4 + 15, 4 + 240], reach: 180, near: 2, upright: true }],
  glass: { gain: LOOK.gain, hue: 0.7, distort: 0.4, grime: 0.15, blinds: 0.15, see: LOOK.skinSee, sat: 0.8, vary: LOOK.vary, contrast: 0.85, coat: LOOK.coat, falloff: 0.8 },
  mullions: { width: LOOK.mullionW, color: LOOK.mullion },
  clear: LOOK.clear,
  clearShade: LOOK.clearShade,
  weather: 0.35,
};

const veil = (tint: Hex, k: number, solid: HeroSurface): HeroSurface => (k ? { mat: 'glass-clear', tint, screen: k } : solid);
export const SURF = {
  strip: veil(LOOK.stripColor, LOOK.stripVeil, clad(LOOK.stripColor, 0.3, { metal: 0.2, bounce: 0.15 })),
  slab: clad(LOOK.slab, 0.5, { bounce: 0.1 }),
  column: clad(LOOK.column, 0.55, { bounce: 0.25 }),
  columnIn: clad(LOOK.columnIn, 0.55, { bounce: 0.25 }),
  soffit: clad(LOOK.soffit, 0.7, { bounce: 0.45 }),
  deck: clad('#5d6466', 0.7),
  head: clad('#3c464b', 0.5),
  rail: veil(LOOK.rail, LOOK.stripVeil * 0.8, clad(LOOK.rail, 0.35, { bounce: 0.1 })),
  handrail: clad('#646c6e', 0.4),
  ghost: clad(LOOK.ghost, 0.4, { bounce: 0.3 }),
  ghostSoffit: clad('#6c8086', 0.6, { bounce: 0.5 }),
  midBand: clad(LOOK.midBand, 0.35, { metal: 0.2, bounce: 0.15 }),
  midStrip: clad(LOOK.midStrip, 0.35, { metal: 0.2, bounce: 0.15 }),
  mullion: clad(LOOK.mullion, 0.4),
  outer: { mat: 'glass-clear', tint: '#6f9fb0', rough: 0.05, transmit: LOOK.transmit },
  frit: { mat: 'glass-clear', tint: LOOK.band, screen: LOOK.frit },
} satisfies Record<string, HeroSurface>;

export const SKIN_W: HeroWindow = { room: 'office-open', lit: 0, tint: LOOK.glass, reflect: LOOK.skinRefl, depth: 8, bars: [4, 1], frameColor: LOOK.mullion, see: LOOK.skinSee };
export const INNER_W: HeroWindow = { room: 'office-open', lit: 0, tint: LOOK.glass, reflect: LOOK.innerRefl, depth: 8, bars: [4, 1], frameColor: '#2a3338', see: LOOK.innerSee };

// ---------- night occupancy ----------
// Lit share per floor, read off night photographs: a few bright floors high up, a bright pair in the mid zone
// and denser runs through the low zone. Other floors keep a scatter of lit rooms.
const PROFILE: Record<number, number> = {
  36: 0.3, 34: 0.35, 32: 0.75, 30: 0.35, 25: 0.85, 24: 0.8, 21: 0.5, 20: 0.45,
  18: 0.6, 17: 0.35, 16: 0.55, 15: 0.5, 14: 0.35, 13: 0.55, 12: 0.5, 11: 0.5, 10: 0.55, 9: 0.45, 8: 0.55, 7: 0.5, 6: 0.5, 5: 0.45, 4: 0.4, 3: 0.5,
};
const KELVIN = [3500, 3800, 4000, 4200, 4500, 5000];

export interface Cell { lit: number; kelvin: number; blind: number; seed: number }

const NB = BAYS.reduce((a, b) => a + b, 0);
const START = BAYS.map((_, i) => BAYS.slice(0, i).reduce((a, b) => a + b, 0));

const table: Cell[][] = [];
{
  const r = rngOf(2014);
  let from = r.int(0, NB - 1), k = r.pick(KELVIN), lvl = 0.8;
  for (let L = 0; L <= 36; L++) {
    const share = Math.min(1, Math.max(LOOK.floor, PROFILE[L] ?? 0) * LOOK.share);
    const prev = PROFILE[L - 1] ?? 0;
    if (!(prev > 0.4 && share > 0.4 && r.chance(0.6))) { from = r.int(0, NB - 1); k = r.pick(KELVIN); lvl = r.range(0.65, 1); }
    // several short clusters around the perimeter, so every face shows some
    const n = Math.round(share * NB), parts = n > 12 ? 3 : n > 5 ? 3 : 2, on = new Set<number>();
    for (let p = 0; p < parts; p++) {
      const len = Math.round(n / parts), at = from + Math.round((p / parts) * NB + r.range(-2, 2));
      for (let i = 0; i < len; i++) on.add((at + i + NB) % NB);
    }
    const blind = r.chance(0.25) ? r.pick([0.33, 0.66]) : 0;
    const row: Cell[] = [];
    for (let i = 0; i < NB; i++) {
      const lit = on.has(i) && !r.chance(0.1) ? Math.round(lvl * r.range(0.75, 1.1) * 10) / 10 : !on.has(i) && r.chance(0.04) ? 0.5 : 0;
      row.push({ lit, kelvin: k, blind: blind || (r.chance(0.08) ? 0.33 : 0), seed: 100 + L * 40 + i });
    }
    table.push(row);
  }
}
export const cellAt = (face: number, bay: number, L: number): Cell => table[L][START[face] + bay];
export const cellAny = (i: number, L: number): Cell => table[L][((i % NB) + NB) % NB];

export function winOf(c: Cell, gain = 1): Partial<HeroWindow> {
  return { lit: Math.round(c.lit * LOOK.night * gain * 100) / 100, kelvin: c.kelvin, blind: c.blind, seed: c.seed };
}
