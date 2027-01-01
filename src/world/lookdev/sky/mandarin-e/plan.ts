// Dimensions of the hotel at 5 Raffles Avenue, measured from photographs. Metres above ground.
import { Rng } from '../../../buildings/core/geom';

export const SYSTEM = 'lookdev-sky-mandarin-e';
export const FLAG = 'sky.mandarin-e';
export const BUILDING = 'w46594816';
export const SLAB = 'w741934166', CORE = 'w393090402', PODIUM = 'w743776032', ROOFBOX = 'w741934151';

export const BAYS = 12, FLOORS = 16, FLOOR = 3.3;
/** Foot and head of the window grid, top of the sign band and of the end fins. */
export const BASE = 22.4, HEAD = BASE + FLOORS * FLOOR, TOP = HEAD + 6.8, FIN_TOP = TOP + 2.0;
/** Widths along a wing from its outer end: solid fin, stair slot; at the inner end: open bay and chamfer. */
export const FIN = 10.4, FIN_EAST = 11.8, SLOT = 2.7, BAY = 4.0, CUT = 2.3;
/** Share of a storey taken by the slab edge, half width of a pier, depth of the recess. */
export const BAND = 0.24, PIER = 0.13, DEPTH = 0.75;
/** Distances at which LOD1 and LOD2 take over. */
export const LOD_AT = [260, 1000];

export const K = { solid: 0, green: 1, grid: 2, bay: 3, stair: 4, slot: 5, sign: 6, mark: 7, podium: 8, rear: 9, roof: 10, lobby: 11, leaf: 12, glass: 13 } as const;

export const CELLS_W = 32, CELLS_H = 32;
export interface Cell { lit: number; warm: number; curtain: number; seed: number }

/** Offsets of each floor's lit share from the mean, one set per eight floors. */
const SPREAD = [-0.3, -0.2, -0.1, -0.04, 0.04, 0.1, 0.22, 0.28];

/** Room states: wing 0 in columns 0..11, wing 1 in 16..27, podium rows above. Row 0 is the lowest floor.
 * `share` of rooms is lit, in short runs along each floor, with a mix of full, middling and dim rooms. */
export function roomCells(share = 0.52): Cell[] {
  const r = new Rng(2023), out: Cell[] = [];
  for (let i = 0; i < CELLS_W * CELLS_H; i++) out.push({ lit: 0, warm: 0.5, curtain: 0, seed: r.next() });
  const put = (x: number, y: number, lit: number) => {
    const c = out[y * CELLS_W + x];
    c.lit = lit; c.warm = r.next();
    const q = r.next();
    c.curtain = q < 0.62 ? r.range(0.02, 0.1) : q < 0.9 ? r.range(0.2, 0.4) : r.range(0.5, 0.75);
  };
  for (let w = 0; w < 2; w++) {
    let prev = new Array<number>(BAYS).fill(0);
    for (let y = 0; y < FLOORS; y++) {
      const score: { x: number; s: number; k: number }[] = []; let run = 0, v = 0;
      for (let x = 0; x < BAYS; x++) {
        if (run-- <= 0) { run = r.int(0, 3); v = r.next(); }
        // A slight pull away from the floor below keeps dark patches from stacking.
        score.push({ x, s: 0.62 * v + 0.38 * r.next() - 0.08 * prev[x], k: r.next() });
      }
      score.sort((a, b) => b.s - a.s);
      // This first layout stays fixed so that curtains and seeds, seen by day, do not move.
      const n = Math.round(Math.min(1, Math.max(0, 0.66 + r.range(-0.16, 0.16))) * BAYS);
      const now = new Array<number>(BAYS).fill(0);
      score.forEach((c, i) => {
        now[c.x] = i < n ? 1 : 0;
        put(w * 16 + c.x, y, i < n ? (c.k < 0.22 ? 0.45 + c.k : 0.8 + 0.2 * c.k) : c.k < 0.2 ? 0.14 + 0.6 * c.k : 0);
      });
      prev = now;
    }
  }
  for (let w = 0; w < 2; w++) for (let y = 0; y < 2; y++) for (let x = 0; x < 14; x++) put(w * 16 + x, 20 + y, r.chance(y ? 0.45 : 0.7) ? r.range(0.6, 1) : 0);
  relight(out, share, new Rng(38));
  return out;
}

/** Quiet and busy floors in each half of a wing, lit in runs of two or three rooms, as in night photos from 2024–2026. */
function relight(out: Cell[], share: number, r: Rng) {
  for (let w = 0; w < 2; w++) {
    let prev = new Array<number>(BAYS).fill(0), owed = 0;
    const spread: number[] = [];
    for (let h = 0; h < FLOORS; h += SPREAD.length) {
      const s = SPREAD.slice();
      for (let i = s.length - 1; i > 0; i--) { const j = r.int(0, i); [s[i], s[j]] = [s[j], s[i]]; }
      spread.push(...s);
    }
    for (let y = 0; y < FLOORS; y++) {
      const score: { x: number; s: number; k: number }[] = []; let run = 0, v = 0;
      for (let x = 0; x < BAYS; x++) {
        if (run-- <= 0) { run = r.int(0, 3); v = r.next(); }
        score.push({ x, s: 0.6 * v + 0.4 * r.next() + 0.06 * prev[x], k: r.next() });
      }
      score.sort((a, b) => b.s - a.s);
      owed += Math.min(1, Math.max(0, share + spread[y])) * BAYS;
      const n = Math.min(BAYS, Math.max(0, Math.round(owed))); owed -= n;
      prev = new Array<number>(BAYS).fill(0);
      score.forEach((c, i) => {
        prev[c.x] = i < n ? 1 : 0;
        out[y * CELLS_W + w * 16 + c.x].lit = i < n ? (c.k < 0.22 ? 0.45 + c.k : 0.8 + 0.2 * c.k) : c.k < 0.12 ? 0.08 + 0.4 * c.k : 0;
      });
    }
  }
}
