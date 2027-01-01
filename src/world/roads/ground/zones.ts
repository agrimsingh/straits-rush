import { toX, toZ } from '../../../core/geo';

export type Zone = 'core' | 'bay' | 'civic' | 'river' | 'old' | 'open' | 'port' | 'town';
/** [zone, lat, lon, greenness 0..1]: how likely unmapped open ground is lawn. */
const SEEDS: [Zone, number, number, number][] = [
  ['core', 1.2840, 103.8515, 0.05], ['core', 1.2805, 103.8505, 0.05], ['core', 1.2785, 103.8480, 0.1], ['core', 1.2795, 103.8540, 0.2],
  ['core', 1.2820, 103.8528, 0.05],
  ['bay', 1.2835, 103.8590, 0.45], ['bay', 1.2900, 103.8560, 0.45], ['bay', 1.2915, 103.8600, 0.5], ['bay', 1.2900, 103.8640, 0.7],
  ['civic', 1.2905, 103.8520, 0.45], ['civic', 1.2940, 103.8500, 0.45], ['civic', 1.2950, 103.8470, 0.5],
  ['river', 1.2868, 103.8490, 0.2], ['river', 1.2895, 103.8460, 0.3], ['river', 1.2910, 103.8400, 0.4], ['river', 1.2920, 103.8340, 0.5],
  ['old', 1.2835, 103.8440, 0.1], ['old', 1.2815, 103.8475, 0.05], ['old', 1.2775, 103.8440, 0.2], ['old', 1.2855, 103.8475, 0.1],
  ['open', 1.2760, 103.8600, 1], ['open', 1.2730, 103.8650, 1], ['open', 1.2780, 103.8580, 0.9], ['open', 1.2815, 103.8640, 1],
  ['open', 1.2855, 103.8665, 1], ['open', 1.2900, 103.8700, 1], ['open', 1.2785, 103.8700, 1], ['open', 1.2960, 103.8700, 0.9],
  ['port', 1.2700, 103.8450, 0], ['port', 1.2700, 103.8350, 0], ['port', 1.2660, 103.8500, 0], ['port', 1.2650, 103.8350, 0], ['port', 1.2735, 103.8520, 0.2],
  ['town', 1.2810, 103.8370, 0.6], ['town', 1.2860, 103.8350, 0.6], ['town', 1.2760, 103.8380, 0.6], ['town', 1.2760, 103.8320, 0.6],
  ['town', 1.2990, 103.8550, 0.35], ['town', 1.2995, 103.8400, 0.35], ['town', 1.2990, 103.8620, 0.45], ['town', 1.2960, 103.8330, 0.6], ['town', 1.2880, 103.8310, 0.6],
];
const P = SEEDS.map(([zone, lat, lon, g]) => ({ zone, x: toX(lon), z: toZ(lat), g }));

export function zoneAt(x: number, z: number): Zone {
  let best = P[0], d = Infinity;
  for (const p of P) { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < d) { d = q; best = p; } }
  return best.zone;
}
/** Smoothly blended likelihood of lawn on unmapped ground. */
export function greenness(x: number, z: number): number {
  let s = 0, w = 0;
  for (const p of P) {
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2 + 14400;
    const k = 1 / (d2 * d2);
    s += p.g * k; w += k;
  }
  return s / w;
}

/** Value noise in [0,1]. */
export function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const h = (a: number, b: number) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}
