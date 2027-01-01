// 17–22 North Canal Road with 83 and 81 South Bridge Road.
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding } from '../../api';
import { orient } from '../../../core/geom';
import { corner, sbr } from './corner';
import { Pen } from './kit';
import type { Vec2 } from './kit';
import { lucky } from './lucky';
import { house, HOUSES } from './row';

const IDS = ['w172020995', 'w172021010', 'w172021004', 'w172021061', 'w172021066', 'w172021029', 'w172779742', 'w172779741'];

/** Oriented ring starting at the corner nearest South Canal Road on the west side. */
function ring(poly: Vec2[]): Vec2[] {
  const r = orient(poly), score = (p: Vec2) => p[1] * 0.91 - p[0] * 0.41 - (p[0] * 0.91 + p[1] * 0.41) * 0.5;
  let i = 0;
  r.forEach((p, j) => { if (score(p) > score(r[i])) i = j; });
  return [...r.slice(i), ...r.slice(0, i)];
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-canal-road',
  replaces: IDS,
  relief: false,
  shadowInset: 0.12,
  sculpt: 'r1/sculpt.json',
  atlas: { fallback: '#b8b4ae' },
  finish: { preset: 'kept', probes: [], glass: { gain: 0.9, distort: 0.4, grime: 0.2, blinds: 0.1, see: 0.8, falloff: 0.7 }, clear: 1.2, weather: 0.12 },
  build({ lod, m, b }) {
    const g = b[0]?.groundY ?? 4;
    const on = (p: Vec2, q: Vec2) => new Pen(m, frameOn(p, q), g, lod);
    const R = b.map((x) => ring(x.parts[0].poly));
    lucky(on(R[0][0], R[0][1]));
    HOUSES.forEach((h, i) => house(on(R[i + 1][0], R[i + 1][1]), h));
    corner(on(R[5][0], R[5][1]), R[5], on);
    sbr(R[6], on, '#5e4c48', '#d8d4cc', 13.4, 600, 'covo');
    sbr(R[7], on, '#e2e0da', '#5a4a40', 13.8, 700);
  },
})];
