/** Fixture positions and seating shared by geometry, lighting and crowds. */
import { AISLES, frameZ, GAP0, GAP1, hash, Rng, stalls, tables, VALLEYS, type Table } from './layout';

/** Half span of a truss and the rise of its lower chord. */
export const trussSpan = (h: number) => h - 0.45;
export const TIE_END = 4.12, TIE_RISE = 0.62;
/** Height of the cambered lower chord at local x. */
export function tieY(x: number) {
  const i = x < VALLEYS[1] ? 0 : x < VALLEYS[2] ? 1 : 2, m = (VALLEYS[i] + VALLEYS[i + 1]) / 2, s = trussSpan((VALLEYS[i + 1] - VALLEYS[i]) / 2);
  return TIE_END + TIE_RISE * Math.max(0, 1 - Math.abs(x - m) / s);
}
/** Height of the downlight cans under the trusses. */
export const LAMP_Y = 3.95;
export const LAMP_STEP = (frameZ[1] - frameZ[0]) * 2;
/** Two rows of downlights over each aisle, on alternate trusses. */
export const LAMP_ROWS = AISLES.map((a) => { const c = (a.x0 + a.x1) / 2, o = (a.x1 - a.x0) * 0.24; return [c - o, c + o]; });
export interface Lamp { x: number; z: number; k: number }
export const lamps: Lamp[] = [];
for (let i = 2; i < frameZ.length - 1; i += 2) for (const row of LAMP_ROWS) for (const x of row) lamps.push({ x, z: frameZ[i], k: 0.85 + 0.3 * hash(i * 3.3 + x) });

/** Continuous runs of stall fronts: [front x, facing, z0, z1]. */
export const RUNS: [number, number, number, number][] = [];
for (let row = 0; row < 5; row++) for (const half of [0, 1]) {
  const l = stalls.filter((s) => s.row === row && (s.z > GAP0) === !!half);
  RUNS.push([l[0].x, l[0].face, Math.min(...l.map((s) => s.z - s.w / 2)), Math.max(...l.map((s) => s.z + s.w / 2))]);
}

export const RACKS: [number, number, number][] = [[-10.3, GAP1 - 0.45, Math.PI], [8.3, GAP1 - 0.45, Math.PI]];

/** Seat indices taken at each table. Busier toward the entrance and the famous stalls. */
export const seating = new Map<Table, number[]>();
{
  const r = new Rng(2024);
  for (const t of tables) {
    const away = Math.min(1, Math.max(0, (t.z - 8) / 28)), busy = 1.0 - 0.28 * away;
    const taken: number[] = [];
    if (r.next() < busy) {
      const n = t.z < GAP0 ? 2 + Math.min(2, Math.floor(0.3 + r.next() * 3)) : 1 + Math.floor(0.6 + r.next() * 3.3), o = Math.floor(r.next() * 4), gap = n === 2 && r.next() < 0.5 ? 2 : 1;
      for (let i = 0; i < n; i++) taken.push((o + i * gap) % 4);
    }
    seating.set(t, t.bare ? [] : taken);
  }
}
