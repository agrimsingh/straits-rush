import { defineBake, tierSurfaces, type BakeLight, type Vec3 } from '../_kit/kit';
import { DECK_LAMPS, LOW_LAMPS } from './garden';
import { SUNK, w3 } from './grounds';
import { BASE, BRIDGES, FOOD, foodAt, ground, LINKWAY, MID, t3, TOP, TOWERS } from './layout';
import { M, WARM } from './palette';
import { PARK_LAMPS } from './park';

function lights(): BakeLight[] {
  const L: BakeLight[] = [];
  const soft = { color: WARM, soften: 0.4, wrap: 0.3, radius: 0.3, shadows: false };
  const v = (p: readonly number[], y: number): Vec3 => [p[0], y, p[1]];
  for (const t of TOWERS) {
    const h = t.L / 2, w = t.W / 2;
    for (const s of [-1, 1]) {
      L.push({ ...soft, type: 'strip', points: [t3(t, -h + 2, MID + 2.4, s * (w - 1.8)), t3(t, h - 2, MID + 2.4, s * (w - 1.8))], intensity: 1.0, reach: 1.5, range: 4, spacing: 6 });
      L.push({ ...soft, type: 'strip', points: [t3(t, -h + 2, TOP + 0.8, s * (w - 1)), t3(t, h - 2, TOP + 0.8, s * (w - 1))], intensity: 1.0, reach: 1.5, range: 5, spacing: 6 });
      // Under the gallery the light comes from its soffit.
      const gal = t.i === 2, ly = gal ? TOP + 6.2 : TOP + 1;
      L.push({ ...soft, type: 'strip', points: [t3(t, gal ? -8 : -h + 4, ly, s > 0 ? t.c1 + 1.5 : t.c0 - 1.5), t3(t, h - 4, ly, s > 0 ? t.c1 + 1.5 : t.c0 - 1.5)], intensity: gal ? 0.6 : 0.8, reach: 2, range: 7, spacing: 6 });
    }
  }
  for (const br of BRIDGES) for (const y of [MID, TOP]) for (const e of br.curves) {
    const pts = e.filter((_, i) => e.length < 13 || i % 3 === 0).map((p): Vec3 => { const mx = (br.a[0] + br.b[0]) / 2 - p[0], mz = (br.a[1] + br.b[1]) / 2 - p[1], l = Math.hypot(mx, mz) || 1; return [p[0] + mx / l, y + 0.8, p[1] + mz / l]; });
    L.push({ ...soft, type: 'strip', points: pts, intensity: 1.0, reach: 1.5, range: 5, spacing: 5 });
  }
  L.push({ ...soft, type: 'strip', points: LINKWAY.map((p) => v(p, BASE + 3.2)), intensity: 1.4, reach: 3, range: 10, spacing: 6 });
  for (const p of DECK_LAMPS) L.push({ ...soft, type: 'point', pos: v(p, BASE + 3.8), intensity: 1.6, reach: 4, range: 14 });
  for (const p of LOW_LAMPS) L.push({ ...soft, type: 'point', pos: v(p, SUNK + 2), intensity: 1.6, reach: 4, range: 14 });
  L.push({ ...soft, type: 'point', pos: w3(0, 2.3, 3), intensity: 1.4, reach: 3, range: 10 });
  for (const p of PARK_LAMPS) L.push({ ...soft, type: 'point', pos: v(p, ground(p[0], p[1]) + 4.2), intensity: 1.6, reach: 4, range: 14 });
  for (const p of [[-38, 48], [-16, 44], [-16, 62]]) L.push({ ...soft, type: 'point', pos: v(p, 4.6), intensity: 1.8, reach: 5, range: 16 });
  for (const [t, u] of [[TOWERS[6], -1]] as const) {
    const c = Math.cos(t.rot), s = Math.sin(t.rot);
    L.push({ ...soft, shadows: true, type: 'area', pos: t3(t, u, 2.2, t.W / 2 + 1.5), u: [c * 13, 0, -s * 13], v: [0, 1.2, 0], dir: [s, -0.2, c], intensity: 1.4, reach: 4, range: 16 });
  }
  for (const s of [-1, 1]) {
    const c = Math.cos(FOOD.rot), n = Math.sin(FOOD.rot);
    L.push({ ...soft, shadows: true, type: 'area', pos: v(foodAt(0, s * (FOOD.W / 2 + 1)), 2.5), u: [c * 10, 0, -n * 10], v: [0, 1.5, 0], dir: [n * s, -0.2, c * s], intensity: 1.4, reach: 4, range: 16 });
  }
  return L;
}

export default defineBake({
  lights,
  size: [3072, 1024, 0],
  aoRadius: 4,
  vertexAo: 0.3,
  spill: 0,
  rays: 24,
  lightGain: 0.7,
  tiers: { high: { surfaces: tierSurfaces(M, { pier: { scanStrength: 1 }, gable: { scanStrength: 1 }, gablePair: { scanStrength: 1 }, gableEdge: { scanStrength: 1 }, gablePlain: { scanStrength: 1 }, stripes: { scanStrength: 0.7 } }) } },
});
