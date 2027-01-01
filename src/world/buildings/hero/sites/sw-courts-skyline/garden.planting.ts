// Shrubs, palms and small trees of the terraces, sky garden and ground beds, drawn by the vegetation system.
import { BALC, BAND, FH, Y0, BEDS, COLS, FL, GY, L, N, T, TH, TIERS, W, hash, lobe, on, path, tierY } from './pickering-layout';

interface Plant { species: string; position: [number, number, number]; height?: number; crown?: number; scale?: number; heading?: number; variant?: number }
const plants: Plant[] = [];
const r2 = (v: number) => Math.round(v * 100) / 100;
let seed = 1;
const R = () => hash(seed++, 17.3, 5.1);
const pick = <X,>(a: readonly X[]) => a[Math.floor(R() * a.length)];
const put = (species: string, s: number, h: number, d: number, o: Omit<Plant, 'species' | 'position'> = {}) => { const [x, z] = on(s, d); plants.push({ species, position: [r2(x), r2(GY + h), r2(z)], ...o }); };
const along = (ns: number, nd: number) => r2(Math.atan2(-(T[0] * ns + N[0] * nd), -(T[1] * ns + N[1] * nd)));
const clearOfCols = (s: number, d: number, r: number) => COLS.every((c) => Math.hypot(c[0] - s, c[1] - d) > r);

// Green foliage only: [species, variant, share of the nominal height].
const SHRUBS: [string, number, number][] = [['wild-scrub', 0, 1], ['fern-clump', 0, 0.8], ['broadleaf-cluster', 0, 1], ['wild-scrub', 1, 1], ['broadleaf-cluster', 1, 1], ['fern-clump', 1, 0.8], ['broadleaf-cluster', 2, 1], ['ornamental-grass', 1, 0.9]];
const shrub = (s: number, h: number, d: number, size: number) => { const [sp, variant, k] = pick(SHRUBS); put(sp, s, h, d, { variant, height: r2(size * k * (0.85 + R() * 0.3)) }); };

const st = path(0.5).slice(0, -1);
for (let t = 0; t < TIERS; t++) {
  const top = tierY(t) + BAND, last = t === TIERS - 1, gap = TH - BAND;
  let next = 0, nextTree = 3 + R() * 4;
  for (const q of st) {
    const o = lobe(q.u, t, 1), at = (off: number): [number, number] => [q.s + q.ns * (o + off), q.d + q.nd * (o + off)];
    const seen = q.side !== 2;
    if (q.u >= next) {
      next = q.u + (seen ? 1.6 : 4);
      const [s, d] = at(-0.8);
      put('bed-layered', s, top + 0.05, d, { scale: r2(0.8 + R() * 0.2), heading: along(q.ns, q.nd), variant: 1 });
      if (seen) { const [a, b] = at(-0.1); if (R() < 0.5) put('fern-clump', a, top - 0.25, b, { height: r2(1.0 + R() * 0.4), crown: 1.8 }); else put('broadleaf-cluster', a, top - 0.2, b, { height: r2(1.0 + R() * 0.4) }); }
    }
    if (q.u >= nextTree) {
      nextTree = q.u + (seen ? 3.5 : 9) + R() * 4;
      const [s, d] = at(last ? -2.2 : -1.5);
      if (!clearOfCols(s, d, 1.2)) continue;
      if (last) put(pick(['golden-cane-palm', 'golden-cane-palm', 'macarthur-palm', 'frangipani', 'foxtail-palm']), s, top, d, { height: r2(4 + R() * 2.5) });
      else if (R() < 0.5) put('golden-cane-palm', s, top, d, { height: r2(gap - 0.1) });
      else { shrub(s, top, d, 1.6); const [a, b] = at(0); put('wild-scrub', a, top - 0.9, b, { variant: 0, height: 1.8, crown: 2.6 }); }
    }
  }
}

// Sky garden in the notch of the tower.
const deck = tierY(TIERS - 1) + BAND;
for (let s = 16; s < 30; s += 4.5) put(pick(['foxtail-palm', 'macarthur-palm', 'bucida']), s, deck, -4.5 - R() * 1.5, { height: r2(5 + R() * 3) });
for (let s = 15; s < 30; s += 2) shrub(s, deck, -6.5 + R(), 1.4);

for (const [i, s0, s1, reach] of BALC) {
  const y = Y0 + i * FH + 0.5;
  for (let s = s0 + 0.8; s < s1 - 0.5; s += 1.3) shrub(s, y, -7.8 + reach - 0.6, 1.3);
  put('bucida', (s0 + s1) / 2, y, -7.8 + reach * 0.5, { height: 4.5, crown: 3.6 });
}

for (const [s0, d0, s1, d1] of BEDS) {
  const wide = s1 - s0 > d1 - d0, len = wide ? s1 - s0 : d1 - d0, y = FL + 0.25;
  for (let u = 0.6; u < len - 0.4; u += 0.7) {
    const s = wide ? s0 + u : (s0 + s1) / 2, d = wide ? (d0 + d1) / 2 : d0 + u;
    if (R() < 0.5) put('hero-shrub', s, y, d, { height: r2(0.8 + R() * 0.3), crown: 1.3 }); else shrub(s, y, d, 1.2);
  }
  if (!wide) for (let u = 2; u < len - 1; u += 3.5) put('golden-cane-palm', (s0 + s1) / 2, y, d0 + u, { height: r2(3.2 + R()) });
}

export default {
  plants,
  clearances: [{ polygon: [on(0, -0.5), on(L, -0.5), on(L, -W), on(0, -W)], affects: 'all', margin: 0.3 }],
};
