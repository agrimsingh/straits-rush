// SkyPark deck planting: full, mostly green beds under foxtail palms.
import { rng } from '../_kit/pure';
import { BED_Y, CLUSTERS, GARDEN } from './garden';
import { CORES, eIn, eOut, GARDEN_E, GARDEN_W, P, POOL0, POOL1, POOL_IN, stripD, STRIP_W, wIn, wOut, type P3 } from './layout';

type Plant = { species: string; position: P3; height: number; crown?: number };
type Line = { species: string; points: P3[]; opts?: { spacing?: number; jitter?: number; scale?: [number, number] } };

export function deckPlants(plants: Plant[], lines: Line[]) {
  const R = rng('skypark-dress-plants');
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const put = (species: string, s: number, d: number, height: number, crown?: number) => plants.push({ species, position: P(s, d, BED_Y - 0.05), height, crown });
  const crown = (s: number, d: number, c: number) => Math.min(c, 2 * (Math.abs(d - stripD(s)) - STRIP_W / 2 - 0.5));
  const palm = (s: number, d: number, h: number) => put(R() < 0.8 ? 'foxtail-palm' : 'alexandra-palm', s, d, h, crown(s, d, 5.5));
  const green = ['broadleaf-cluster', 'broadleaf-cluster', 'fern-clump', 'ornamental-grass', 'fern-clump', 'ti-plant'];

  for (const g of GARDEN) {
    if (g.kind === 'palm') palm(g.s, g.d, g.h * 0.9);
    else if (g.kind === 'tree') {
      if (R() < 0.45) palm(g.s, g.d, 7 + R() * 3);
      else put(R() < 0.6 ? 'bucida' : 'frangipani', g.s, g.d, g.h, g.r * 2);
    }
  }
  // Eastern garden: a low soft edge, then layered shrubs rising toward the back.
  const edge: P3[] = [];
  for (let s = GARDEN_E[0] + 2; s <= GARDEN_E[1] - 2; s += 12) edge.push(P(s, eIn(s) + 1.3, BED_Y - 0.05));
  lines.push({ species: 'hedge-low', points: edge, opts: { jitter: 0.25, scale: [0.9, 1.25] } });
  for (let s = GARDEN_E[0] + 1.5; s < GARDEN_E[1] - 1.5; s += 1.5) {
    put(pick(['fern-clump', 'ornamental-grass', 'groundcover', 'ixora'].slice(0, R() < 0.85 ? 3 : 4)), s, eIn(s) + 0.6, 0.6 + R() * 0.4, 1.4);
    put(pick(green), s + R(), eIn(s) + 2.8 + R(), 1.2 + R() * 0.7, 2);
    put(pick(green), s + R(), eIn(s) + 5 + R() * 1.5, 1.5 + R() * 0.9, 2.4);
    put(pick(['broadleaf-cluster', 'golden-cane-palm', 'broadleaf-cluster', 'bougainvillea']), s + R(), eOut(s) - 1.3 - R(), 1.8 + R() * 1.4, 2.6);
  }
  for (const [a, c] of [[58, POOL0 - 1], [POOL1 + 1.5, CORES[1].s - 10.5], GARDEN_W])
    for (let s = a + 1; s < c - 1; s += 1.4) for (const k of [0.2, 0.5, 0.8])
      put(pick(k === 0.5 ? ['broadleaf-cluster', 'golden-cane-palm', 'broadleaf-cluster'] : green), s + R() * 0.5, wOut(s) + (wIn(s) - wOut(s)) * k, (k === 0.5 ? 1.8 : 1.1) + R() * 0.8, 2);
  for (const c of CORES) for (let s = c.s - 10; s < c.s + 10; s += 1.3) put(pick(green), s, -17.5, 1 + R() * 0.8, 1.6);
  for (const c of CLUSTERS) for (let s = c - 1; s < c + 9.3; s += 2.2) put('groundcover', s, POOL_IN + 2.6, 0.3, 1.2);
}
