// Trees and shrubs for the vegetation renderer, in the forecourt beds and around the pool deck.
import { rng, type Vec3 } from '../_kit/meta';
import { BEDS, BOLLARDS, ROOF_BEDS, type Run } from './grounds-plan';
import { CLUB, F1, FP, ORIGIN, POOL } from './layout';

const bed = POOL.y + 0.5, deck = POOL.y;
const row = (species: string, n: number, height: number, at: (i: number) => [number, number, number]) =>
  Array.from({ length: n }, (_, i) => ({ species, position: at(i), height }));
const R = rng('mbfc-planting');

const plants: { species: string; position: Vec3; height?: number; crown?: number; scale?: number }[] = [
  ...row('young-street-tree', 4, 6.5, (i) => FP.at3(-2 + i * 9.5, bed, -10.3)),
  ...row('young-street-tree', 3, 5.5, (i) => FP.at3(-6 + i * 16, deck, 11)),
];
const lines: { species: string; points: Vec3[]; opts?: { spacing?: number; scale?: [number, number] } }[] = [
  { species: 'hedge-low', points: [FP.at3(-5, bed, -11.8), FP.at3(29, bed, -11.8)] },
  { species: 'bed-layered', points: [FP.at3(-5, bed, -9), FP.at3(29, bed, -9)] },
];

/** Point k along a run, `o` metres to its right. */
function on(r: Run, k: number, y: number, o = 0): Vec3 {
  const dx = r.b[0] - r.a[0], dz = r.b[1] - r.a[1], l = Math.hypot(dx, dz);
  return r.F.at3(r.a[0] + dx * k - (dz / l) * o, y, r.a[1] + dz * k + (dx / l) * o);
}
const length = (r: Run) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);

for (const r of BEDS) {
  const l = length(r), m = 0.6 / l, y = 0.37, side = r.w / 2 - 0.65;
  for (let i = 0; i < r.trees; i++) {
    const tall = r.F === FP || (r.F === F1 && r.a[0] > 50), h = (tall ? 9 : 7) + R() * 2;
    plants.push({ species: tall ? 'gelam' : 'young-street-tree', position: on(r, (i + 0.5) / r.trees, y), height: h, crown: h * 0.55 });
  }
  lines.push({ species: 'hedge-low', points: [on(r, m, y, side), on(r, 1 - m, y, side)], opts: { scale: [1, 1.25] } });
  lines.push({ species: 'bed-layered', points: [on(r, m, y, -side), on(r, 1 - m, y, -side)], opts: { scale: [0.9, 1.1] } });
}
for (const r of BOLLARDS) {
  if (!r.pots) continue;
  const n = Math.max(1, Math.round(length(r) / 2.2));
  for (let i = 0; i < n; i++) for (const k of [0.35, 0.65]) plants.push({ species: 'groundcover', position: on(r, (i + k) / n, 0.72), scale: 0.7 });
}
for (const r of ROOF_BEDS) {
  const y = CLUB.y + 0.5;
  lines.push({ species: 'hedge-low', points: [on(r, 0.02, y), on(r, 0.98, y)] });
  const n = Math.floor(length(r) / 11);
  for (let i = 0; i < n; i++) plants.push({ species: 'young-street-tree', position: on(r, (i + 0.5) / n, y), height: 5 + R() * 1.5 });
}

export default { frame: { origin: ORIGIN, rotationY: 0 }, plants, lines };
