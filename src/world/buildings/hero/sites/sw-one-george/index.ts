// One George Street: a slab in a stand-off aluminium screen, lifted on round columns over fritted glass drums.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { CAL, calibrate } from './calibrate';
import { ground } from './ground';
import { K, rectPts, ringOf } from './kit';
import { E0, V, E1, EP, K_POD, K_TOP, U0, U1, fl } from './look';
import { tower } from './tower';

export const SITE: HeroBuilding[] = [calibrate(defineHero({
  id: 'sw-one-george', replaces: ['w47300930'],
  sculpt: V.data, atlas: { fallback: '#7c848a', fine: true },
  shadowInset: 0.9, relief: false,
  finish: {
    preset: 'kept', combine: true, probes: [],
    glass: { gain: 1.0, hue: 0.5, coat: 0.3, see: 0.9, contrast: 1.0, falloff: 0, blinds: 0, grime: 0.1, vary: 0.2, distort: 0.4, sat: 0.6 },
    mullions: { width: 0.07, color: '#e4e8ec' },
    weather: 0.3, clear: V.clear, clearShade: 0.1,
  },
  collision: (b) => ({ mode: 'replace', prisms: [
    { ring: ringOf(rectPts(U0, E0, U1, EP)), y0: b[0].groundY - 3, y1: b[0].groundY + fl(K_POD) },
    { ring: ringOf(rectPts(U0, E0, U1, E1)), y0: b[0].groundY + fl(K_POD), y1: b[0].groundY + fl(K_TOP) },
  ] }),
  build({ m, lod, b }) {
    const k = new K(m, lod, b[0].groundY);
    tower(k); ground(k);
  },
}), CAL)];
