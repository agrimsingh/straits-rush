// Taller palms along the west side of the SkyPark drive strip. The afternoon sun stands behind them,
// so their crowns throw dappled shade across the decking, as the palms beside the real pool do.
import { rng } from '../_kit/pure';
import { BED_Y, CLUSTERS, GARDEN, PERGOLAS } from './garden';
import { CORES, DECK, P, POOL0, POOL1, POOL_IN, stripD, wIn, type P3 } from './layout';

type Plant = { species: string; position: P3; height: number; crown?: number };
const PARASOLS = [100, 126, 131, 186, 191];

export function dayLightPalms(plants: Plant[]) {
  const R = rng('mbs-day-light-palms');
  const taken = (s: number, d: number, gap: number) =>
    PERGOLAS.some(([a, c]) => s > a - 1 && s < c + 1 && d > POOL_IN + 3) ||
    PARASOLS.some((p) => Math.hypot(p - s, d - (POOL_IN + 2.8)) < 2.2) ||
    GARDEN.some((g) => g.kind !== 'shrub' && Math.hypot(g.s - s, g.d - d) < gap);

  let n = 0;
  function palm(s: number, d: number, y: number) {
    const tall = n++ % 3 === 1;
    plants.push({ species: tall ? 'alexandra-palm' : 'foxtail-palm', position: P(s, d, y), height: tall ? 12.5 + R() * 1.5 : 11.5 + R() * 2, crown: 7 });
  }

  // Between the pool and the strip, in loose pairs with open gaps.
  for (let s = POOL0 + 2.5; s < POOL1 - 1; s += 0.5) {
    const d = [stripD(s) - 9.4, POOL_IN + 2.6].find((q) => !taken(s, q, 2.2));
    if (d === undefined) continue;
    const bed = d < POOL_IN + 3.3 && CLUSTERS.some((c) => s > c - 1.5 && s < c + 9.5);
    palm(s, d, bed ? BED_Y - 0.05 : DECK);
    if (!bed) plants.push({ species: 'groundcover', position: P(s, d, DECK), height: 0.3, crown: 1.1 });
    s += n % 2 ? 3 + R() * 1.5 : 6 + R() * 3;
  }
  // In the beds at either end of the pool, short of the lift core so its face stays clear.
  for (const [a, c] of [[59.5, POOL0 - 2], [POOL1 + 3, CORES[1].s - 24]])
    for (let s = a; s < c; s += 4.5 + R() * 2) {
      const d = wIn(s) - 1.5 - R() * 1.5;
      if (!taken(s, d, 1.0)) palm(s, d, BED_Y - 0.05);
    }
}
