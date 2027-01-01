// Night occupancy of MYP Centre, read from 2024–2026 night photos: about half the glazing lit in neutral
// white, in long bands that wrap the corner facing the bay, with a few dim rooms on the floors between.
import type { HeroFrame } from '../../api';
import { relight, rngOf } from '../../skyface/kit';
import type { FloorLight, Run } from '../../skyface/kit';

type Band = [number, number];
interface Floor { lit: number; k: number; on: Band[] }

/**
 * Bands along the faces seen from the bay, from the south-east corner (0) round the east face to the
 * north-west corner (1). The east face ends near 0.43.
 */
const FLOORS: Record<number, Floor> = {
  // Lower block.
  6: { lit: 0.6, k: 4800, on: [[0.5, 0.8]] },
  7: { lit: 0.9, k: 5200, on: [[0.05, 0.9]] },
  8: { lit: 0.8, k: 4800, on: [[0.3, 0.62], [0.68, 0.95]] },
  9: { lit: 0.5, k: 5000, on: [[0.1, 0.3], [0.75, 0.9]] },
  10: { lit: 0.95, k: 5600, on: [[0, 1]] },
  11: { lit: 0.85, k: 5000, on: [[0.1, 0.85]] },
  12: { lit: 0.6, k: 5200, on: [[0.4, 0.7]] },
  // Middle block.
  15: { lit: 0.95, k: 5400, on: [[0.1, 0.95]] },
  16: { lit: 0.45, k: 5000, on: [[0.55, 0.75]] },
  17: { lit: 0.9, k: 4800, on: [[0, 0.55], [0.6, 0.9]] },
  18: { lit: 1.0, k: 5800, on: [[0.05, 1]] },
  19: { lit: 0.9, k: 5400, on: [[0.1, 0.7], [0.75, 1]] },
  20: { lit: 0.5, k: 5000, on: [[0.2, 0.35], [0.6, 0.72]] },
  // Top block.
  23: { lit: 1.0, k: 5600, on: [[0, 1]] },
  24: { lit: 1.0, k: 5800, on: [[0.05, 0.72], [0.77, 1]] },
  25: { lit: 0.45, k: 5000, on: [[0.6, 0.8]] },
  26: { lit: 0.8, k: 4800, on: [[0.05, 0.5]] },
  27: { lit: 0.85, k: 5200, on: [[0.05, 0.95]] },
  28: { lit: 0.7, k: 5000, on: [[0.15, 0.6]] },
};

/** Faces from the third on face the bay and share one run of bands. */
export function nightRuns(fs: HeroFrame[], fi: number, level: number, R: Run[], n: number): Run[] {
  const f = FLOORS[level], r = rngOf('mypn', level, fi);
  if (!f) return relight(R, n, [], r);
  let on: FloorLight[];
  if (fi >= 3) {
    const total = fs.slice(3).reduce((s, q) => s + q.len, 0), u0 = fs.slice(3, fi).reduce((s, q) => s + q.len, 0) / total, du = fs[fi].len / total;
    on = f.on.map(([a, b]) => ({ from: (a - u0) / du, to: (b - u0) / du, lit: f.lit, k: f.k }));
  } else {
    const q = rngOf('mypw', level, fi), a = q.range(0, 0.4);
    on = [{ from: a, to: a + q.range(0.4, 0.7), lit: f.lit, k: f.k }];
  }
  return relight(R, n, on, r, 0.2, 0.12);
}
