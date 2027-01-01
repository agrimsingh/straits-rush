// Palms, hedges and beds on the hotel grounds, drawn by the vegetation system.
import { pointInRing, rng, type Vec3 } from '../../_kit/meta';
import { ORIGIN, eastF, type Fr, type V } from '../plan';
import { BED, BEDS, DECK, DECK_PALMS, DECK_POTS, EDGE, FLOOR, FRONT, GARDEN, LAMPS, PALMS, PATH, PLANTERS, POTS, POT_SIZE, STEPS, URNS, URN_TOP, WALK, edgeAt, gardenEdge, urnFloor } from './layout';

const at = (f: Fr, s: number, y: number, o: number): Vec3 => { const p = f.at(s, o); return [p[0], y, p[1]]; };
const E = (s: number, y: number, o: number) => at(eastF, s, y, o);
const F = (x: number, y: number, z: number) => at(FRONT, x, y, z);
const r = rng('fullerton-grounds');
const hash01 = (x: number) => Math.abs(Math.sin(x * 12.9898) * 43758.5453) % 1;

type Plant = { species: string; position: Vec3; height?: number; crown?: number; scale?: number; heading?: number };
const plants: Plant[] = [];
const fills: { species: string; polygon: V[]; y: number; opts?: { spacing?: number; scale?: [number, number]; max?: number } }[] = [];

const SEG: Record<string, [number, number, number]> = { 'hedge-low': [0.8, 0.8, 3], 'hedge-tall': [1.8, 1.0, 3], 'bed-layered': [1.3, 1.8, 4] };
/** Run of joined segments at a chosen height, facing right of travel. */
function hedge(f: Fr, species: string, a: V, e: V, y: number, h: number) {
  const [H, W, L] = SEG[species], len = Math.hypot(e[0] - a[0], e[1] - a[1]);
  if (len < 0.8) return;
  const n = Math.max(1, Math.round(len / ((L * h) / H))), p = f.at(a[0], a[1]), q = f.at(e[0], e[1]);
  const heading = Math.atan2(-(q[1] - p[1]), q[0] - p[0]) + Math.PI;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    plants.push({ species, position: [p[0] + (q[0] - p[0]) * t, y, p[1] + (q[1] - p[1]) * t], height: h, crown: W * (len / n / L) * 1.05, heading });
  }
}
const segDist = (p: V, a: V, e: V) => {
  const dx = e[0] - a[0], dz = e[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const toEdge = (p: V) => Math.min(...EDGE.slice(1).map((e, i) => segDist(p, EDGE[i], e)));
/** Open lawn, clear of paving, the path and fittings. */
const free = (p: V, m = 0.8) => pointInRing(p[0], p[1], GARDEN) && !pointInRing(p[0], p[1], EDGE) && toEdge(p) > m
  && (p[1] > WALK.o + m || p[0] < WALK.south - m || p[0] > WALK.north + m) && p[1] < gardenEdge(p[0]) - 0.4
  && segDist(p, PATH[0], PATH[1]) > 1.6 + m && LAMPS.every((l) => Math.hypot(l[0] - p[0], l[1] - p[1]) > 1);

// ---------- east garden ----------
for (const [s, o, h] of PALMS) {
  plants.push({ species: 'royal-palm', position: E(s, 0, o), height: h });
  for (let i = 0; i < 3; i++) plants.push({ species: 'groundcover', position: E(s + Math.cos(i * 2.1) * 0.7, 0, o + Math.sin(i * 2.1) * 0.7), scale: 0.8 });
}
for (const [s, o] of URNS) plants.push({ species: 'foxtail-palm', position: E(s, urnFloor(s) + URN_TOP, o), height: 2.8, crown: 1.8 });
// Narrow beds are too thin to fill reliably, so plant them one by one.
for (const [s0, s1, o0, o1] of PLANTERS.slice(1)) for (let s = s0 + 0.45, i = 0; s < s1 - 0.3; s += 0.6, i++)
  plants.push({ species: i % 3 === 1 ? 'ti-plant' : 'ixora', position: E(s, FLOOR + 0.4, (o0 + o1) / 2), scale: 0.55 + 0.15 * hash01(s) });
for (const [s0, s1, o0, o1] of PLANTERS.slice(0, 1)) fills.push({ species: 'mix-shrub', polygon: [[s0 + 0.2, o0 + 0.2], [s1 + 0.2, o0 + 0.2], [s1 + 0.2, o1 - 0.2], [s0 + 0.2, o1 - 0.2]].map(([s, o]) => eastF.at(s, o)), y: FLOOR + 0.42, opts: { spacing: 0.8, scale: [0.6, 0.9] } });

// Hedge and a red-leaved border wrapping the terrace.
for (let i = 0; i < EDGE.length - 1; i++) {
  const a = EDGE[i], e = EDGE[i + 1], L = Math.hypot(e[0] - a[0], e[1] - a[1]), { d, n } = edgeAt(i, 0);
  const pt = (t: number, k: number): V => [a[0] + d[0] * t + n[0] * k, a[1] + d[1] * t + n[1] * k];
  const t0 = i === 0 ? WALK.o + 0.3 : 0.2, t1 = i === EDGE.length - 2 ? L - WALK.o - 0.3 : L - 0.2;
  const g = L * STEPS.at, spans = i === STEPS.edge ? [[t0, g - 2.2], [g + 2.2, t1]] : [[t0, t1]];
  for (const [u, v] of spans) {
    hedge(eastF, 'hedge-tall', pt(u, 0.75), pt(v, 0.75), 0, i >= 3 && i <= 6 ? 1.15 : 1.0);
    if (i >= 3 && i <= 6) for (let t = u + 0.3; t < v - 0.2; t += 0.55) {
      const [s, o] = pt(t + (r() - 0.5) * 0.3, 1.6 + r() * 0.4);
      plants.push({ species: r() < 0.7 ? 'ti-plant' : 'ixora', position: E(s, 0, o), scale: 0.6 + r() * 0.35 });
      if (r() < 0.5) { const [s2, o2] = pt(t, 2.2); plants.push({ species: 'groundcover', position: E(s2, 0, o2), scale: 0.7 }); }
    }
  }
}
// Shrub masses in the wings of the garden, leaving lawn in front of the terrace.
const clumps: [number, number, number][] = [[-40, 6.5, 3], [-30, 6.5, 3], [-22, 11, 3], [-17, 16.5, 1.5], [27, 9, 3.5], [29, 20, 2], [36, 6.5, 3], [36, 17, 3], [45, 5, 4], [49, 8, 3], [-48, 2, 3]];
const kinds = ['broadleaf-cluster', 'ixora', 'heliconia', 'broadleaf-cluster', 'ti-plant', 'bougainvillea'];
clumps.forEach(([s, o, rad], k) => {
  for (let i = 0; i < rad * 5; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * rad, p: V = [s + Math.cos(a) * d * 1.3, o + Math.sin(a) * d];
    if (free(p, 1.2)) plants.push({ species: kinds[(k + (r() < 0.3 ? 1 : 0)) % kinds.length], position: E(p[0], 0, p[1]), scale: 0.8 + r() * 0.5 });
  }
});
// Rounded garden trees.
const trees: [string, number, number, number, number][] = [
  ['frangipani', -36, 6.5, 5.5, 5], ['tembusu', -27, 7, 9, 5], ['frangipani', -20, 9, 5, 4.5], ['tembusu', 34, 8, 9, 5.5],
  ['frangipani', 27, 12, 5, 4.5], ['tembusu', 40, 6.5, 10, 6], ['frangipani', 47, 6, 5.5, 5], ['mahogany', -47, 3, 9, 5],
];
for (const [species, s, o, height, crown] of trees) plants.push({ species, position: E(s, 0, o), height, crown });
// Low border inside the garden limit.
for (let s = -46; s < 48; s += 8) {
  const a: V = [s, gardenEdge(s) - 1.2], e: V = [s + 6, gardenEdge(s + 6) - 1.2];
  if (free(a) && free(e) && (s < -14 || s > 20)) hedge(eastF, 'bed-layered', a, e, 0, 1.0);
}

// ---------- pool podium ----------
for (const [x0, x1] of BEDS) hedge(FRONT, 'hedge-low', [x0 + 0.15, (BED.z0 + BED.z1) / 2], [x1 - 0.15, (BED.z0 + BED.z1) / 2], BED.h - 0.08, 0.7);
const POTTED: [string, number, number][] = [['heliconia', 1.1, 0.8], ['ti-plant', 1.2, 0.8], ['foxtail-palm', 2.4, 1.3], ['broadleaf-cluster', 0.9, 0.9], ['ixora', 0.9, 0.8]];
for (const [x, z, k] of POTS) { const [species, height, crown] = POTTED[k]; plants.push({ species, position: F(x, POT_SIZE[k][1] - 0.05, z), height, crown }); }
for (const [x, z] of DECK_PALMS) plants.push({ species: 'foxtail-palm', position: F(x, DECK + 0.5, z), height: 7, crown: 5.5 });
for (const [x, z] of DECK_POTS) plants.push({ species: 'travellers-palm', position: F(x, DECK + 0.6, z), height: 3.4, crown: 2.2 });

export default { frame: { origin: ORIGIN, rotationY: 0 }, plants, fills };
