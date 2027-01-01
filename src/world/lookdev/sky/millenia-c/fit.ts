// Measurements of Millenia Tower and Centennial Tower taken from photographs.
// Grid, proportions and colours of Millenia come from commons-71411154 (CC0) and commons-39958347 (CC BY 2.0).
// Night occupancy is a statistical model (share, run lengths, colour mix) observed in several night photos.

import { centennialNight, lightCentennial, lightMillenia, milleniaNight, nightLevels, STRENGTH } from './night';

export const MILLENIA_ID = 'w48035153';
export const CENTENNIAL_ID = 'w155988210';

export const MILLENIA = {
  centre: [812.53, -1064.98] as [number, number],
  /** Direction of the first footprint edge, radians in x/z. */
  angle: Math.atan2(19.4, 37),
  half: 20.7,
  /** Height of the colonnade under the shaft. */
  base: 13,
  floor: 4.4,
  lower: 29,
  upper: 10,
  /** Width of the corner zone holding the wide windows. */
  corner: 4.4,
  bays: 13,
  top: 223,
  /** Half width of the truncated top as a share of the base. */
  crownTop: 0.42,
  crownBands: 5,
};

export const CENTENNIAL = {
  centre: [810.45, -1152.6] as [number, number],
  angle: Math.atan2(0.2203, 0.9754),
  base: 12,
  floor: 4.0,
  floors: 34,
  top: 158,
  bay: 2.8,
};

/** One half of Centennial's rotationally symmetric plan, in metres along and across its axis. */
export const CENT_PLAN = {
  tip: [-35.7, 0] as [number, number],
  arcA: [[-35.7, 0], [-29, 12.5], [-19, 18.2], [-10.4, 19.7]] as [number, number][],
  notch: [[-10.4, 19.7], [-9.2, 17.4], [-4.6, 17.2], [-2.2, 19], [-1.6, 22]] as [number, number][],
  arcB: [[-1.6, 22], [8, 24.6], [20, 24.2], [29.5, 20.1]] as [number, number][],
  end: [[29.5, 20.1], [29.2, 17.6], [31, 16.4], [32.2, 10], [34.2, 4.5], [35.7, 0]] as [number, number][],
};

export const COLOURS = {
  stone: '#d4ccc2',
  stoneShade: '#b5b0aa',
  band: '#e2dfda',
  mullion: '#b9ad9a',
  crown: '#9c8f7e',
  crownRib: '#b5a894',
  plinth: '#b9b3aa',
  hood: '#b4aca2',
  centWall: '#6e6c6a',
  centPier: '#8a8682',
  roof: '#7d7a76',
  dark: '#3a3c3e',
};

/** Occupancy statistics: share of lit windows, share of dark floors, run-length weights, share of warm rooms. */
export const OCCUPANCY = {
  millenia: milleniaNight(),
  centennial: centennialNight(),
};

/** The earlier layout still seeds blinds and per-window variation, which keeps daylight unchanged. */
const SEED_LAYOUT = {
  millenia: { share: 0.27, dark: 0.22, runs: [0, 9, 8, 5, 3, 2, 1.2, 0.9, 0.7, 0.5, 0.5, 0.4], warm: 0.65 },
  centennial: { share: 0.26, dark: 0.25, runs: [0, 8, 7, 5, 3, 2, 1.2, 1, 0.6, 0.5, 0.4], warm: 0.35 },
};

export type Occupancy = (typeof SEED_LAYOUT)['millenia'];

/** Facade styles understood by the shader. */
export const K = {
  plain: 0, grid: 1, wide: 2, corner: 3, ribbon: 4, crown: 5, hood: 6, slot: 7, screen: 8, lobby: 9, metal: 10, pane: 11, hoodSolid: 12, centPane: 13,
} as const;

/** Opening inside one cell [x0, y0, x1, y1] and its recess in metres. */
export const OPEN = {
  grid: { r: [0.19, 0.31, 0.81, 0.69], depth: 0.3 },
  wide: { r: [0.24, 0.26, 0.76, 0.82], depth: 0.35 },
  corner: { r: [0.04, 0.34, 0.96, 0.98], depth: 0.12 },
  ribbon: { r: [0.04, 0.18, 0.96, 0.92], depth: 0.3 },
  hood: { r: [0.1, 0.42, 0.9, 0.92], depth: 0.5 },
  slot: { r: [0.02, 0.04, 0.98, 0.96], depth: 0.1 },
  lobby: { r: [0.03, 0.02, 0.97, 0.96], depth: 0.2 },
};

export const CELLS_W = 128, CELLS_H = 64;
/** First column of each region in the cell table. */
export const CELL_AT = { millenia: 0, milleniaFace: 16, cent: 64 };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function pickRun(w: number[], r: number) {
  const sum = w.reduce((a, b) => a + b, 0); let x = r * sum;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return i; }
  return 1;
}

/**
 * Per-window state: r light level, g warmth, b blind drop, a random.
 * Millenia faces take 16 columns each; Centennial takes the remaining 64.
 */
export function cellTable(seed = 1996, scale = 1, strength = STRENGTH): Uint8Array {
  const R = rng(seed), out = new Uint8Array(CELLS_W * CELLS_H * 4);
  const put = (x: number, y: number, c: number, v: number) => { out[(y * CELLS_W + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(v * 255))); };
  const fill = (x0: number, w: number, floors: number, o: Occupancy) => {
    const mean = o.runs.reduce((a, b, i) => a + b * i, 0) / o.runs.reduce((a, b) => a + b, 0);
    const perFloor = (o.share * scale * w) / (1 - o.dark) / mean;
    let carry = 0;
    for (let y = 0; y < floors; y++) {
      // Tenants span a few floors, so lit floors come in loose groups.
      const dark = R() < o.dark - carry;
      carry = dark ? -0.08 : 0.12;
      let blind = R() < 0.5 ? R() * 0.7 : 0;
      for (let x = 0; x < w; x++) {
        if (R() < 0.3) blind = R() < 0.55 ? R() * 0.8 : 0;
        put(x0 + x, y, 2, blind * (0.8 + 0.4 * R())); put(x0 + x, y, 3, R()); put(x0 + x, y, 1, 0.3);
      }
      if (dark) continue;
      const floorWarm = R() < o.warm ? 0.75 + 0.25 * R() : 0.15 + 0.3 * R();
      const floorGain = 0.6 + 0.4 * R();
      let n = Math.floor(perFloor + R());
      while (n-- > 0) {
        const len = Math.min(w, pickRun(o.runs, R())), at = Math.floor(R() * (w - len + 1));
        const warm = R() < 0.75 ? floorWarm : R() < o.warm ? 0.9 : 0.2;
        const gain = floorGain * (0.7 + 0.3 * R());
        for (let x = at; x < at + len; x++) {
          if (len > 4 && R() < 0.12) continue;
          put(x0 + x, y, 0, gain * (0.75 + 0.25 * R())); put(x0 + x, y, 1, warm + (R() - 0.5) * 0.1);
        }
      }
    }
  };
  for (let f = 0; f < 4; f++) {
    fill(f * CELL_AT.milleniaFace, 16, MILLENIA.lower + MILLENIA.upper + 1, SEED_LAYOUT.millenia);
    // A few whole floors stay lit, mostly in the upper shaft.
    const floors = [MILLENIA.lower + 1 + Math.floor(R() * 3), MILLENIA.lower + 5 + Math.floor(R() * 4), 8 + Math.floor(R() * 18)];
    for (const y of floors) {
      const a = 1 + Math.floor(R() * 4), b = 11 + Math.floor(R() * 4), warm = R() < 0.5 ? 0.8 : 0.25;
      for (let x = a; x < b; x++) { put(f * CELL_AT.milleniaFace + x, y, 0, 0.75 + 0.2 * R()); put(f * CELL_AT.milleniaFace + x, y, 1, warm); }
    }
  }
  fill(CELL_AT.cent, 32, CENTENNIAL.floors, SEED_LAYOUT.centennial);
  fill(CELL_AT.cent + 32, 32, CENTENNIAL.floors, SEED_LAYOUT.centennial);
  for (let i = 0; i < out.length; i += 4) { out[i] = 0; out[i + 1] = 77; }
  const N = rng(seed + 30), at = (x0: number) => (x: number, y: number, c: number, v: number) => put(x0 + x, y, c, v);
  for (let f = 0; f < 4; f++) lightMillenia(N, at(f * CELL_AT.milleniaFace), MILLENIA.lower, MILLENIA.upper, scale, milleniaNight(strength));
  for (const x0 of [0, 32]) {
    lightCentennial(N, at(CELL_AT.cent + x0), 23, CENTENNIAL.floors, centennialNight(strength), scale);
    lightCentennial(N, at(CELL_AT.cent + x0 + 26), 6, CENTENNIAL.floors, SEED_LAYOUT.centennial, scale);
  }
  return out;
}

/** Look controls, in display-referred units at night. */
export const LOOK = {
  ...nightLevels(),
  day: 0.9,
  glass: 1.0,
  relief: 1.0,
  proxy: 0.8,
};
export type Look = typeof LOOK;
