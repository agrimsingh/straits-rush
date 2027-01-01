// Planting of the MND Complex terraces and podium roof, drawn by the vegetation system.
import { BAY, BEDS, FACE, FL, GY, P, PALMS, S0, S1, TF, TOP } from './layout';
import type { UV } from './layout';

type V3 = [number, number, number];
const at = (u: number, h: number, v: number): V3 => { const [x, z] = P(u, v); return [x, GY + h, z]; };
const plants: { species: string; position: V3; height: number; crown?: number }[] = [];
const lines: { species: string; points: V3[]; opts: { spacing?: number; jitter?: number; scale?: [number, number]; flip?: boolean; seed?: number } }[] = [];

BEDS.forEach((b, i) => {
  const v = Math.max((b.v0 + b.v1) / 2, b.v1 - 0.6), low = b.h < 1;
  if (b.kind === 'hedge') {
    lines.push({ species: 'hedge-low', points: [at(b.u0 + 0.15, b.h - 0.08, v), at(b.u1 - 0.15, b.h - 0.08, v)], opts: { scale: [0.75, 0.75], flip: true, seed: i } });
    if (b.v1 - b.v0 > 1.4) lines.push({ species: 'hedge-low', points: [at(b.u0 + 0.15, b.h - 0.05, b.v0 + 0.4), at(b.u1 - 0.15, b.h - 0.05, b.v0 + 0.4)], opts: { scale: [0.8, 0.8], flip: true, seed: i + 50 } });
  } else {
    lines.push({ species: 'heliconia', points: [at(b.u0 + 0.5, b.h - 0.05, v - 0.15), at(b.u1 - 0.5, b.h - 0.05, v - 0.15)], opts: { spacing: 0.9, jitter: 0.25, scale: low ? [0.6, 0.8] : [0.7, 0.95], seed: i } });
    lines.push({ species: 'broadleaf-cluster', points: [at(b.u0 + 0.9, b.h - 0.05, v - 0.1), at(b.u1 - 0.7, b.h - 0.05, v - 0.1)], opts: { spacing: 1.1, jitter: 0.2, scale: low ? [0.5, 0.65] : [0.6, 0.8], seed: i + 200 } });
    lines.push({ species: 'ixora', points: [at(b.u0 + 0.5, b.h - 0.05, v + 0.2), at(b.u1 - 0.5, b.h - 0.05, v + 0.2)], opts: { spacing: 0.8, jitter: 0.15, scale: low ? [0.6, 0.75] : [0.7, 0.9], seed: i + 100 } });
  }
});
lines.push({ species: 'hedge-low', points: [at(0.6, FL + 0.2, 0.6), at(8.2, FL + 0.2, 0.6)], opts: { scale: [0.6, 0.6], flip: true } });
for (let i = 0; i < 5; i++) for (const q of [0, 1]) {
  const a = i * BAY + 0.5 + q * 2.75;
  lines.push({ species: 'ixora', points: [at(a + 0.4, FL + 0.4, FACE - 1.02), at(a + 2.15, FL + 0.4, FACE - 1.02)], opts: { spacing: 0.6, scale: [0.45, 0.6], seed: i * 2 + q } });
}
for (const [u, v, h] of PALMS) plants.push({ species: 'alexandra-palm', position: at(u, TOP - 0.2, v), height: h, crown: h * 0.6 });
lines.push({ species: 'hedge-low', points: [at(1.5, TOP - 0.15, TF + 0.9), at(S0, TOP - 0.15, TF + 0.9)], opts: { scale: [0.6, 0.6], flip: true } });

const box = (u0: number, v0: number, u1: number, v1: number): UV[] => [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
export default {
  plants, lines,
  // Keep city planting off the terraces and the entrance stair.
  clearances: [
    { polygon: box(0, -3, 94.2, 3.0), affects: 'all', margin: 0.3 },
    { polygon: box(S0 - 1, 0, S1 + 1, 6), affects: 'all' },
  ],
};
