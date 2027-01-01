// SkyPark planting layout, pure data.
import { rng } from '../_kit/pure';
import { CORES, DECK, eIn, eOut, GARDEN_E, GARDEN_W, P, POOL0, POOL1, POOL_IN, stripD, STRIP_W, wIn, wOut, type P3 } from './layout';

export interface DeckPlant { kind: 'palm' | 'tree' | 'shrub'; species: string; pos: P3; h: number; r: number; s: number; d: number; bloom?: boolean }

export const BED_Y = DECK + 0.5;
/** Palm clusters between the pool and the strip. */
export const CLUSTERS = [84, 112, 150, 171, 203];
/** White pergolas between the pool and the strip, [s0, s1]. */
export const PERGOLAS: [number, number][] = [[102.5, 110], [135, 146], [158, 167.5], [194, 200.5]];
const out: DeckPlant[] = [];
const R = rng('skypark-garden');
const PALMS = ['foxtail-palm', 'alexandra-palm', 'foxtail-palm', 'royal-palm'];

function add(kind: DeckPlant['kind'], s: number, d: number, h: number, r: number, y = BED_Y) {
  // Keep every crown clear of the drive strip.
  const room = Math.abs(d - stripD(s)) - STRIP_W / 2 - (kind === 'shrub' ? 0.4 : 0.8);
  if (room < 0.8) return;
  const k = Math.min(r, room);
  const bloom = kind === 'shrub' && R() < 0.3;
  const species = kind === 'palm' ? PALMS[Math.floor(R() * PALMS.length)] : kind === 'tree' ? 'frangipani' : bloom ? 'bougainvillea' : 'broadleaf-cluster';
  out.push({ kind, species, pos: P(s, d, y), h, r: k, s, d, bloom });
}
const grove = (s0: number, s1: number, d0: (s: number) => number, d1: (s: number) => number, gap: number, tall: number) => {
  for (let s = s0 + 1.5; s < s1 - 1; s += gap * (0.75 + R() * 0.5)) {
    const a = d0(s), c = d1(s);
    add('palm', s, a + (c - a) * R(), tall * (0.95 + R() * 0.5), 4);
    const s2 = s + gap / 2;
    if (s2 < s1 - 1) add('shrub', s2, d0(s2) + (d1(s2) - d0(s2)) * R(), 1.6, d1(s2) - d0(s2) < 2 ? 0.9 : 1.5 + R() * 0.6);
  }
};

// Groves crowding each lift core.
for (const c of CORES) grove(c.s - 10, c.s + 11, () => -17.8, () => -17.2, 3.4, 8.5);
grove(POOL1 + 2, CORES[1].s - 10, () => wOut(240), (s) => wIn(s) - 1, 3.2, 8.5);
grove(GARDEN_W[0], GARDEN_W[1], (s) => wOut(s), (s) => wIn(s) - 1, 3.5, 7);
grove(58, 71.5, () => -17, (s) => wIn(65) - 1, 3, 8);
// Small clusters between the pool and the strip, so the pool stays visible.
for (const c of CLUSTERS) for (let i = 0; i < 3; i++) add('palm', c + i * 3.4 + R(), POOL_IN + 2.4 + (i % 2) * 0.4, 7 + R() * 3, 3.2);
// Eastern garden, with groves over the towers.
for (let s = GARDEN_E[0] + 2; s < GARDEN_E[1] - 2; s += 3.2 + R() * 2) {
  const cluster = (s > 128 && s < 170) || (s > 228 && s < 256) || (s > 74 && s < 92);
  const m = (eIn(s) + eOut(s)) / 2;
  if (cluster) add('palm', s, m + (R() - 0.2) * 3, 8 + R() * 3.5, 3.6);
  else if (R() < 0.7) add('tree', s, m + 0.5 + R() * 1.2, 4 + R() * 1.8, 2.6 + R() * 0.6);
  add('shrub', s + 1.5, eIn(s) + 1.4 + R(), 1.4, 1.3 + R() * 0.5);
  add('shrub', s + 2.5, eOut(s) - 1.2, 1.4, 1.5);
}
export const GARDEN: readonly DeckPlant[] = out;
