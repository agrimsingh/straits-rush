// Relighting of V on Shenton's facades: traced sky and bounce light spread over the podium frames and the towers.
import type { Relight, RelightDay } from '../../relight/api';
import { DECK, pick, W } from './kit';

const O = W(0, 0), U = W(1, 0), V = W(0, 1);
const uOf = (x: number, z: number) => (x - O[0]) * (U[0] - O[0]) + (z - O[1]) * (U[1] - O[1]);
const vOf = (x: number, z: number) => (x - O[0]) * (V[0] - O[0]) + (z - O[1]) * (V[1] - O[1]);
const G = 4;

/** Folded frames at the south-west end. */
const FRAMES: RelightDay = pick<RelightDay>(
  { contrast: 0.9, form: 0.6, range: [0.65, 1.3], reach: 4, inter: 0.3, tint: 0.35, bounce: 1.1, even: 0.4, tone: 0.92, lift: 1.15, cool: 0.03, vertex: 0.8, glass: 0.5, glassGain: 0.8 },
  { contrast: 1.3, form: 0.8, range: [0.55, 1.4], reach: 4, inter: 0.25, tint: 0.5, bounce: 1.4, even: 0.6, tone: 0.88, lift: 1.25, cool: 0.04, vertex: 1, glass: 0.7, glassGain: 0.7 },
);
/** Cladding and colonnade along the rest of the podium. */
const CLAD: RelightDay = pick<RelightDay>(
  { contrast: 0.8, form: 0.8, range: [0.7, 1.2], reach: 5, inter: 0.3, tint: 0.35, bounce: 1, even: 0.3, tone: 0.9, lift: 1.1, cool: 0.03, vertex: 0.7, glass: 0.4, glassGain: 0.9 },
  { contrast: 1.1, form: 1.1, range: [0.6, 1.3], reach: 5, inter: 0.3, tint: 0.5, bounce: 1.2, even: 0.4, tone: 0.85, lift: 1.15, cool: 0.04, vertex: 0.9, glass: 0.6, glassGain: 0.8 },
);
const TOWERS: RelightDay = pick<RelightDay>(
  { contrast: 0.6, form: 0.4, range: [0.75, 1.2], reach: 4, tint: 0.4, bounce: 0.8, even: 0.2, vertex: 0.5, glass: 0.25 },
  { contrast: 0.9, form: 0.6, range: [0.7, 1.25], reach: 4, tint: 0.5, bounce: 1, even: 0.3, vertex: 0.7, glass: 0.35 },
);

export const RELIGHT: Relight = {
  // the sky over the street is brightest toward the open south-west
  day: { side: [-0.75, 0.66], sideK: 0.25 },
  night: { fill: 0.3, dim: 0.28, peak: 0.6, neutral: 0.3, glow: 0.6, glowKnee: 0.6, desat: 0.25, wash: 0.03, fixtures: 0.85 },
  zone: (p, n) => {
    const h = p[1] - G, u = uOf(p[0], p[2]), v = vOf(p[0], p[2]);
    if (h > DECK + 0.6) return TOWERS;
    // the deck and the plinth top keep their own light
    if (n[1] > 0.9 && (h > DECK - 0.5 || h < 1.4)) return null;
    if (Math.abs(v) > 17.5 && h < 1.5) return null;
    return u < -49.5 ? FRAMES : CLAD;
  },
};
