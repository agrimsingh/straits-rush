import { defineHero } from '../../api';
import type { HeroFinish } from '../../reflections';
import type { HeroBuilding } from '../../api';
import { crowns } from './crown';
import { ground } from './ground';
import type { K } from './kit';
import { BRIDGES, DECK, G, GOLD, PODIUM, ring, SOFFIT, TOP1, TOP2, W } from './plan';
import { podium } from './podium';
import { bridges, outline, tower, TOWERS } from './tower';

const g0 = 4;
const FINISH: HeroFinish = {
  probes: [
    // Over Shenton Way in front of the towers.
    { pos: W(20, 8, g0 + 110), heights: [g0 + SOFFIT + 0.05, g0 + 230], reach: 200, near: 1 },
    // Under the colonnade.
    { pos: W(37, -3, g0 + 2.5), heights: [g0 - 5, g0 + SOFFIT + 0.05], self: true, reach: 12, near: 0.3,
      box: { axis: G.n, front: 45, back: 4, side: 50, down: 2.35, up: 60, canopy: [SOFFIT - 2.5, 3] } },
  ],
  glass: { gain: 1, hue: 0.8, distort: 0.6, grime: 0.25, blinds: 0.1 },
  clear: 0.8,
  weather: 0.5,
};

/** One Shenton, 1 Shenton Way: twin residential towers in gold and silver glass, joined by three sky bridges over a mesh-clad carpark. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'one-shenton',
  replaces: ['w47345021'],
  shadowInset: 1,
  finish: FINISH,
  // The mapped outline of Tower 1 is about half its real width.
  collision: (b) => {
    const g = b[0]?.groundY ?? 4;
    return [{ ring: ring(PODIUM), y0: g - 3, y1: g + DECK }, ...TOWERS.map((t, i) => ({ ring: outline(t), y0: g + DECK, y1: g + (i ? TOP2 : TOP1) }))];
  },
  build({ m, lod, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4 };
    ground(k); podium(k);
    for (const t of TOWERS) tower(k, t);
    bridges(k, BRIDGES); crowns(k);
    // `finish` strengthens the gold tint at LOD0 only, so distant LODs take a stronger tint to match.
    if (lod) m.wins = m.wins.map((w) => (w.tint && GOLD.tints.includes(w.tint) ? { ...w, tint: '#b8842a' } : w));
  },
})];
