import { dressed } from '../../finishmats/group';
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import type { HeroFinish } from '../../reflections';
import type { K } from './kit';
import { ground } from './ground';
import { tower } from './tower';

/** Coated blue glass with faint interiors, filtered mullions and room light that gathers under the ceiling. */
const FINISH: HeroFinish = {
  preset: 'new',
  probes: [],
  glass: { gain: 1.2, hue: 0.8, coat: 0.6, see: 0.4, distort: 0.35, vary: 0.4, grime: 0.1, blinds: 0, sat: 0.9, contrast: 0.6, falloff: 0.8 },
  mullions: { width: 0.11, color: '#7c8c9a' },
  weather: 0.4,
  clear: 0.8,
  combine: true,
};

/** Manulife Tower, 8 Cross Street: chamfered stone-and-glass tower over a grilled carpark podium. */
export const SITE: HeroBuilding[] = [dressed(defineHero({
  id: 'manulife-tower',
  replaces: ['w171999340'],
  // The source massing carries a pyramid roof that belongs to another tower.
  range: 5000,
  shadowInset: 1.2,
  finish: FINISH,
  sculpt: 'skyb1/sculpt.json',
  build({ m, lod, b }) {
    const k: K = { m, lod, g: b[0]?.groundY ?? 4 };
    ground(k); tower(k);
    // The coarsest LOD has no modelled reveals or dense transoms, so its glass is toned down to match.
    if (lod === 2) m.wins = m.wins.map((w) => ((w.reflect ?? 0) > 0.6 ? { ...w, reflect: (w.reflect ?? 0) - 0.25 } : w));
  },
}))];
