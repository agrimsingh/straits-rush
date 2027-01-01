import { toX, toZ } from '../../../core/geo';
// Coarse district lookup used for style variation.
const SEEDS: [string, number, number][] = [
  ['cbd', 1.2840, 103.8515], ['cbd', 1.2810, 103.8505], ['marina-bay', 1.2800, 103.8545], ['marina-bay', 1.2835, 103.8590],
  ['marina-bay', 1.2905, 103.8580], ['marina-bay', 1.2760, 103.8620], ['gardens-by-the-bay', 1.2815, 103.8640], ['gardens-by-the-bay', 1.2855, 103.8660],
  ['civic-district', 1.2910, 103.8520], ['civic-district', 1.2945, 103.8475], ['singapore-river', 1.2870, 103.8490], ['singapore-river', 1.2900, 103.8450],
  ['singapore-river', 1.2910, 103.8390], ['chinatown', 1.2835, 103.8440], ['chinatown', 1.2820, 103.8470], ['tanjong-pagar', 1.2770, 103.8440],
  ['tanjong-pagar', 1.2760, 103.8485], ['outram', 1.2810, 103.8380], ['bugis', 1.2990, 103.8550], ['orchard', 1.2995, 103.8400], ['kallang', 1.2980, 103.8680],
];
const P = SEEDS.map(([id, lat, lon]) => ({ id, x: toX(lon), z: toZ(lat) }));
export function districtAt(x: number, z: number): string {
  let best = 'cbd', d = Infinity;
  for (const p of P) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = p.id; } }
  return best;
}
/** One centre per district. */
export const DISTRICTS = [...new Set(P.map((p) => p.id))].map((id) => P.find((p) => p.id === id)!);
