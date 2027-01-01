// Which rooms are lit at night, generated to match the lit share and clustering measured in recent night photographs.
import { Rng, hashStr } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import { H } from './kit';
import { COOL, FIT, NIGHT, WARM } from './look';

export interface Lamp { level: number; color: Hex; kelvin: number; }
export const OFF: Lamp = { level: 0, color: NIGHT, kelvin: 4200 };

interface Pattern {
  /** Share of rooms lit. */
  share: number;
  /** Rooms across and storeys up that one lit flat may span. */
  wide: number[]; tall: number[];
  /** 0 spreads flats evenly; 1 gathers them on a few busy storeys. */
  gather: number;
  /** Share of lit flats with neutral or cool light. */
  cool: number;
  /** Dimmest and brightest level. */
  level: [number, number];
}

function lamp(level: number, warm: boolean, i: number): Lamp {
  return warm
    ? { level: Math.round(level * 20) / 20, color: WARM[i % 4], kelvin: [3000, 3300, 3600, 4000][i % 4] }
    : { level: Math.round(level * 20) / 20, color: COOL[i % 3], kelvin: [4800, 5600, 7000][i % 3] };
}

const cache = new Map<string, Lamp[][]>();

/** Lit rooms of one face, `cols` across, over storeys [r0, r1). Exactly `share` of them are lit. */
export function lights(key: string, cols: number, r0: number, r1: number, p: Pattern): (r: number, c: number) => Lamp {
  const id = `${key}:${cols}:${r0}:${r1}`;
  let g = cache.get(id);
  if (!g) {
    const rng = new Rng(hashStr(`night:${key}:0`)), rows = r1 - r0, want = Math.round(p.share * cols * rows);
    g = Array.from({ length: rows }, () => Array<Lamp>(cols).fill(OFF));
    // Busy and quiet stretches of a few storeys.
    const busy: number[] = [];
    for (let r = 0; r < rows;) {
      const n = rng.int(2, 5), w = (1 - p.gather) + p.gather * 2.2 * rng.next() ** 2;
      for (let k = 0; k < n && r < rows; k++) busy[r++] = w;
    }
    const total = busy.reduce((s, v) => s + v, 0);
    const pickRow = () => { let t = rng.next() * total; for (let r = 0; r < rows; r++) { t -= busy[r]; if (t <= 0) return r; } return rows - 1; };
    let on = 0;
    // A lit band runs across the top of the blade.
    if (key === 'e') for (let x = 0; x < cols; x++) { g[rows - 1][x] = lamp(FIT.band * rng.range(0.8, 1.1), true, 2); on++; }
    // Each stretch of about a dozen storeys stays near the average.
    const nz = Math.max(1, Math.round(rows / 12)), zOf = (r: number) => Math.floor((r * nz) / rows);
    const zone = new Array<number>(nz).fill(0), size = new Array<number>(nz).fill(0);
    for (let r = 0; r < rows; r++) size[zOf(r)] += cols * p.share;
    if (on) zone[nz - 1] += on;
    for (let tries = 0; on < want && tries < 20000; tries++) {
      const r = pickRow(), w = Math.min(cols, rng.pick(p.wide)), h = rng.pick(p.tall), c = rng.int(0, cols - w), z = zOf(r);
      if (g[r][c].level) continue;
      if (tries < 4000 && zone[z] >= size[z] * (tries < 1500 ? 1 - FIT.slack : 1 + FIT.slack)) continue;
      const warm = !rng.chance(p.cool), i = rng.int(0, 11), lv = p.level[0] + (p.level[1] - p.level[0]) * rng.next() ** 0.8;
      for (let y = r; y < Math.min(rows, r + h); y++) {
        // Upper storeys of a stack often stop short or shift by a room.
        const shift = y > r && rng.chance(0.5) ? rng.int(-1, 1) : 0, ww = y > r ? Math.max(1, w - rng.int(0, 1)) : w;
        for (let x = c + shift; x < c + shift + ww && on < want; x++) {
          if (x < 0 || x >= cols || g[y][x].level) continue;
          g[y][x] = lamp(Math.min(1.2, lv * rng.range(0.8, 1.1)), warm, i); on++; zone[zOf(y)]++;
        }
      }
    }
    cache.set(id, g);
  }
  const G = g;
  return (r, c) => G[r - r0]?.[Math.min(cols - 1, Math.max(0, c))] ?? OFF;
}

export const bladePattern = (): Pattern => ({ share: FIT.blade, wide: [1, 2, 2, 2, 3, 3], tall: [1, 1, 1, 1, 2, 2, 3], gather: FIT.gather, cool: FIT.cool, level: [0.5, 1] });
export const balconyPattern = (share: number): Pattern => ({ share, wide: [1, 1, 1, 2, 2, 3], tall: [1, 1, 1, 1, 2], gather: FIT.gather * 0.7, cool: FIT.cool, level: [0.45, 1] });
export const sidePattern = (): Pattern => ({ share: FIT.side, wide: [1, 1, 2], tall: [1, 1, 2], gather: FIT.gather, cool: FIT.cool, level: [0.45, 0.9] });

/** The amenity floors glow in broken stretches, brighter on the upper storey of each pair. */
export function amenityLight(key: string, r: number, j: number, color: Hex, kelvin: number): Lamp {
  const top = r === H.spa + 1 || r === H.lounge + 1, rng = new Rng(hashStr(`amen:${key}:${r}:${j}`));
  const k = (r >= H.lounge ? FIT.lounge : FIT.spa) * (top ? 1 : 0.45);
  if (!rng.chance(top ? FIT.amenShare : FIT.amenShare * 0.6)) return OFF;
  return { level: Math.round(k * rng.range(0.6, 1) * 20) / 20, color, kelvin };
}
