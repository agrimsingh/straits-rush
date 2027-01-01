// SkyPark and forecourt planting, drawn by the vegetation system (declarative form, no dependency).
import { rng } from '../_kit/pure';
import { deckPlants } from './deckplants';
import { PLANTS } from './mbs-day-rebuild-plan';
import { APRON_D, BED_TOP, FLOOR, FOOTS, LINK_FRONTS, LOBBIES, PORTE, POT_H, SOUTH } from './forecourt';
import { GARDEN } from './garden';
import { dayLightPalms } from './mbs-day-light-palms';
import { CORES, DECK, P, GARDEN_E, GARDEN_W, ORIGIN, POOL0, POOL1, type P2, type P3 } from './layout';

const R = rng('mbs-beds');
const plants: { species: string; position: P3; height: number; crown?: number }[] = [];
const lines: { species: string; points: P3[]; opts?: { spacing?: number; jitter?: number; scale?: [number, number] } }[] = [];

// The forecourt beds continue the stream that the earlier deck planting drew from.
for (const g of GARDEN) if (g.kind === 'shrub') { R(); R(); R(); R(); }
for (let s = GARDEN_E[0] + 3; s < GARDEN_E[1] - 3; s += 2.6) { R(); R(); }
for (const [a, c] of [[58, POOL0 - 1], [POOL1 + 1.5, CORES[1].s - 10.5], GARDEN_W])
  for (let s = a + 1.5; s < c - 1; s += 1.8) { R(); R(); R(); R(); }

const frame = { origin: ORIGIN, rotationY: 0 };
/** Planting of the earlier deck, which deckswitch.system.ts can bring back. */
export const earlierDeck = { frame, plants: [] as typeof plants, lines: [] as typeof lines };
deckPlants(earlierDeck.plants, earlierDeck.lines);
dayLightPalms(earlierDeck.plants);
export const rebuiltDeck = { frame, plants: PLANTS.map((q): (typeof plants)[number] => ({ species: q.species, position: P(q.s, q.d, DECK + q.y - 0.05), height: q.h, crown: q.c })) };

// Forecourt beds.
const clearances: { polygon: P2[]; yMax: number; affects: string }[] = [];
const rect = (F: (typeof FOOTS)[number]['F'], x0: number, x1: number, z0: number, z1: number): P2[] =>
  [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const p = F.at(x, 0, z); return [p[0], p[2]]; });
for (const { F, half, beds } of FOOTS) {
  clearances.push({ polygon: rect(F, -half - 2, half + 2, -3, APRON_D + 1), yMax: 40, affects: 'all' });
  beds.forEach((e, i) => {
    const y = BED_TOP - 0.1, m = (e.z0 + e.z1) / 2, wide = e.z1 - e.z0 > 2.4;
    if (wide) lines.push({ species: 'hedge-low', points: [F.at(e.x0 + 0.8, y, e.z1 - 0.75), F.at(e.x1 - 0.8, y, e.z1 - 0.75)] });
    for (let x = e.x0 + 1.0; x < e.x1 - 0.8; x += wide ? 1.5 : 1.1) {
      const v = R();
      plants.push({ species: v < 0.15 ? 'bougainvillea' : v < 0.4 ? 'ixora' : v < 0.6 ? 'heliconia' : 'broadleaf-cluster', position: F.at(x, y, wide ? m - 0.45 : m), height: 0.9 + R() * 0.5, crown: wide ? 1.5 : 1.2 });
    }
    if (wide && i % 2 === 0) plants.push({ species: 'frangipani', position: F.at((e.x0 + e.x1) / 2, y, m - 0.3), height: 3.4, crown: 3 });
  });
}
for (const { F, half } of LINK_FRONTS) clearances.push({ polygon: rect(F, -half, half, -3, 8), yMax: 40, affects: 'all' });
clearances.push({ polygon: rect(SOUTH.F, PORTE.x0 - 3, PORTE.x1 + 3, -3, 30), yMax: 40, affects: 'all' });

// Indoor planting.
for (const { F, pots, islands, style } of LOBBIES) {
  pots.forEach(([x, z, h], i) => plants.push({ species: i % 2 ? 'bucida' : 'golden-cane-palm', position: F.at(x, FLOOR + POT_H - 0.1, z), height: h + 0.6, crown: 2 }));
  for (const [x, z] of islands) {
    const y = FLOOR + 0.42;
    plants.push({ species: style === 'garden' ? 'macarthur-palm' : 'golden-cane-palm', position: F.at(x, y, z), height: style === 'garden' ? 3.6 : 3.2, crown: 2.6 });
    for (let k = 0; k < 4; k++) plants.push({ species: k % 2 ? 'fern-clump' : 'broadleaf-cluster', position: F.at(x + Math.cos(k * 1.57) * 0.9, y, z + Math.sin(k * 1.57) * 0.9), height: 0.9, crown: 1.2 });
  }
}

export default [{ frame, plants, lines, clearances }, rebuiltDeck];
