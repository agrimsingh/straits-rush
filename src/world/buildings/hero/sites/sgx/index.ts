import { defineHero, type HeroBuilding } from '../../api';
import type { HeroFinish } from '../../reflections';
import type { Relight } from '../../relight/api';
import type { Vec2 } from '../../../core/types';
import { base, reach, serviceTop } from './base';
import { pick, PLAZA, PODIUM, SOFFIT, W, type K } from './kit';
import { P0, P1, podium } from './podium';
import { makeTower, tower } from './tower';

const rect = (s0: number, d0: number, s1: number, d1: number): Vec2[] => [W(s0, d1), W(s1, d1), W(s1, d0), W(s0, d0)];

/** Coated blue-green glazing that mirrors the neighbouring towers in long, even runs. */
const FINISH: HeroFinish = {
  preset: 'kept', weather: 0.35,
  glass: { gain: pick(0.9, 0.75), hue: 0.75, coat: 0.9, see: 0.35, distort: 0.15, grime: 0.1, blinds: 0.02, sat: 0.55, vary: 0.05, contrast: pick(0.6, 0.7), falloff: 0.5 },
};

/** Traced sky light over the fins and stone, and denser, calmer office light at night. */
const RELIGHT: Relight = {
  day: { contrast: pick(0.8, 1.1), form: 0.5, range: [0.7, 1.2], reach: 4, inter: 0.3, side: [-0.75, 0.66], sideK: 0.25, tint: 0.8, bounce: 1, tone: pick(0.9, 0.85), vertex: 0.6, glass: 0.4 },
  night: { fill: 0.4, dim: 0.3, peak: 0.6, neutral: 0.35, glow: 0.6, glowKnee: 0.6, desat: 0.3, wash: 0.025, washColor: '#dfe4ea' },
  lods: 2,
};

function towerHero(id: string, replaces: string, one: boolean): HeroBuilding {
  const t = makeTower(one);
  return defineHero({
    id, replaces: [replaces], shadowInset: 1.2, finish: FINISH, relight: RELIGHT,
    collision: (b) => {
      const g = b[0]?.groundY ?? 4;
      return [{ ring: t.ring, y0: g + SOFFIT, y1: g + 187 }, { ring: rect(t.s(4.4), -29.8, t.s(37), -9), y0: g - 3, y1: g + SOFFIT }, { ring: rect(t.s(37), -29.8, t.s(reach(t) - 1.5), -25.5), y0: g - 3, y1: g + serviceTop(t) }];
    },
    build({ lod, m, b }) { const k: K = { m, lod, g: b[0]?.groundY ?? 4 }; tower(k, t); base(k, t); },
  });
}

/** SGX Centre, 2 and 4 Shenton Way: KPF's mirrored twin towers on a long stone podium. */
export const SITE: HeroBuilding[] = [
  towerHero('sgx-one', 'w47345025', true),
  towerHero('sgx-two', 'w47345024', false),
  defineHero({
    id: 'sgx-podium', replaces: ['w45098518'], range: 1300, relight: RELIGHT,
    collision: (b) => {
      const g = b[0]?.groundY ?? 4;
      return [{ ring: rect(P0, -29.8, P1, -6.5), y0: g - 3, y1: g + PODIUM }, { ring: rect(P0, -6.5, P1, 0), y0: g + 6.3, y1: g + PODIUM }, { ring: rect(P0, -6.5, P1, 0), y0: g - 3, y1: g + PLAZA }];
    },
    build({ lod, m, b }) { podium({ m, lod, g: b[0]?.groundY ?? 4 }); },
  }),
];
