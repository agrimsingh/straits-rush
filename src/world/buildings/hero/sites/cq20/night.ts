// Night light of 20 Collyer Quay's curtain wall, baked per room so it holds at every distance.
import type { HeroWindow } from '../../api';

const q2 = (v: number) => Math.round(v * 100) / 100;
const q3 = (v: number) => Math.round(v * 1000) / 1000;
function h01(a: number, b = 0, c = 0): number {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export const NL = {
  /** Brightness of a fully lit office seen through the coated glass. */
  lit: 1.5,
  /** Light left on in unlit rooms. */
  rest: 0.02,
  /** City light on the spandrel glass, its extra under lit rooms and its colour temperature. */
  sheen: 0.21, spill: 0.3, skel: 7000,
  /** How far room light falls off below the ceiling fittings. */
  falloff: 0.85,
  /** Faint night glow on the mullion grid, which keeps the dark wall readable. */
  grid: 0.3, gridc: '#ccd4e0',
  /** Scale of podium rooms, and glow of the crown sign. */
  pod: 0.7, sign: 1.2,
  /** How strongly the sheen follows the curve of the drum, toward the direction (lx, lz). */
  turn: 0.55, lx: 0.85, lz: -0.5,
  /** Scale of the sheen on straight podium runs. */
  psheen: 0.45,
  /** Most a blind covers a lit pane, spread of pane brightness, and shares of dimmed and half-shaded panes. */
  cut: 0.33, vary: 0.6, gap: 0.12, half: 0.25,
  /** Panes per window of a lit row, the last of them dimmed to `sep`, and spread of brightness between rooms. */
  unit: 4, sep: 0.2, spread: 0.35,
  /** Scale of room light on the flat slab, which the race camera sees at a grazing angle. */
  slab: 1.5,
  /** Scale of room light on the three lowest floors, seen closest from the track. */
  low: 0.8,
  /** Share of rooms lit on the rear faces. */
  back: 0.3,
  /** Share of unlit rooms with a dim standby light, and its level. */
  idle: 0.1, idlel: 0.08,
};

/**
 * Lit stretches over the slab and the drum, lowest floor first, after a busy weekday evening in November 2026:
 * pairs of tenant floors with dark floors between them. One character per room of about 4.5 m: the slab takes the
 * first six, the drum the rest.
 */
const FRONT = [
  '0000000066600000', '7770770777700060', '7770770777000000', '0000000000000000',
  '0077777777000000', '7777777788000077', '0000000770000000', '7770000007770000',
  '7777770078870000', '0007770777700000', '0000000000000000', '0077707770000000',
  '0007770778000700', '0000000000000000', '0000000007770000', '7770000078800060',
  '7770000077700000', '0000000000000000', '0000000000000000',
];
/** Podium fronts, lowest floor first; the top floor stays quiet under the signs. */
const PODFRONT = ['000000000000', '066600006600', '000000000660', '000000000000'];
const FK = [4800, 4800, 5000, 4600, 5400, 5400, 5200, 4400, 4400, 4600, 5000, 5000, 5200, 4800, 4600, 4600, 4800, 5000, 4600];

/** First column and width of each front run in the layouts. */
const COLS: Record<number, [number, number]> = { 1: [0, 6], 11: [6, 0], 2: [6, 7], 3: [13, 3] };
const PCOLS: Record<number, [number, number]> = { 20: [0, 5], 21: [5, 1.5], 22: [6.5, 1.5], 23: [8, 4] };

function glowAt(run: number, floor: number, along: number) {
  const pod = run >= 20, col = (pod ? PCOLS : COLS)[run];
  if (col) {
    const i = pod ? Math.max(0, Math.min(3, floor - 1)) : Math.max(0, Math.min(18, floor - 5));
    const row = pod ? PODFRONT[i] : FRONT[i], c = Math.floor(col[0] + col[1] * along);
    const v = col[1] ? +row[Math.min(row.length - 1, c)] / 9 : 0;
    const off = h01(run, floor, 40 + c) < NL.idle ? NL.idlel * (0.6 + 0.8 * h01(run, floor, 80 + c)) : NL.rest;
    const on = v * (pod ? NL.pod : (run === 1 ? NL.slab : 1) * (i < 3 ? NL.low : 1)) * (1 + NL.spread * (h01(run, floor, 120 + c) - 0.5));
    return { lit: v ? on : off, kelvin: pod ? 4800 : FK[i], on: v > 0 };
  }
  // Rear faces: stretches shared by pairs of floors.
  const k = Math.floor(along * 3), pair = Math.floor(floor / 2);
  const on = h01(run, pair, 3) < NL.back * 1.5 && h01(run, pair, 10 + k) < 0.75 && h01(run, floor, 20 + k) < 0.9;
  const kelvin = FK[(pair * 7) % 19];
  return on ? { lit: (0.7 + 0.2 * h01(run, floor, k)) * (pod ? NL.pod : 1), kelvin, on } : { lit: NL.rest, kelvin, on };
}

/** The same room with its night light replaced. */
export function relight(w: HeroWindow, run: number, floor: number, along: number): HeroWindow {
  const g = glowAt(run, floor, along);
  return { ...w, lit: q2(g.lit * NL.lit), kelvin: g.kelvin, ...(g.on ? { blind: Math.min(w.blind ?? 0, NL.cut) } : {}) };
}
export const isOn = (w: HeroWindow) => w.lit > Math.max(NL.rest, NL.idlel * 1.4) * NL.lit + 0.03;

/** One pane of a relit room. `key` ends in the pane's index along its run, so lit rows break into separate windows. */
export function repane(w: HeroWindow, key: number): HeroWindow {
  if (!isOn(w)) return w;
  const i = key % 1000, row = (key - i) / 1000, n = NL.unit - (h01(row, 10) < 0.4 ? 1 : 0), j = i + Math.floor(h01(row, 9) * n), u = Math.floor(j / n);
  const a = h01(row, 7, u), b = h01(row, 8, u), p = h01(key, 7, 2);
  const blind = a > 1 - NL.half ? 0.33 : Math.min(w.blind ?? 0, NL.cut);
  const k = j % n === n - 1 ? NL.sep : a < NL.gap ? 0.25 : (1 + NL.vary * (b - 0.5)) * (0.9 + 0.2 * p);
  return { ...w, blind, lit: q2(w.lit * k) };
}

/** Faint city light on the spandrel glass, stronger under lit rooms. `face` scales it around the drum. */
export function sheen(w: HeroWindow, run: number, floor: number, along: number, face: number): HeroWindow {
  const g = glowAt(run, floor, along), s = NL.sheen * face * (1 + (g.on ? NL.spill * g.lit : 0));
  return { ...w, lit: q3(Math.round(s * 50) / 50), kelvin: g.on ? 5200 : NL.skel };
}
