// Clarke Quay Block D, 3D River Valley Road.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { Kit } from './kit';
import { run } from './kit';
import { BW, F0, R0, ROW } from './plan';
import { row } from './row';
import { roof, sides } from './shell';
import { west } from './west';

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-clarke-quay-d',
  replaces: ['w172597222'],
  build(c) {
    const k = new Kit(c);
    row(k); roof(k); sides(k); west(k);
    if (k.near) for (const i of [1.5, 6.5, 11.5]) k.light(k.p(ROW.f, i * BW, 3.4, 0.8), '#ffbe80', 1.2, 13, undefined, undefined, true);
    // street spill in front of the five-foot way and the arcade
    for (const i of [3.2, 4.9, 8.2, 9.85]) k.spill(k.p(ROW.f, i * BW, 3.2, 0.9), i === 4.9 ? '#ffc8a0' : '#ffbe80', 0.9, 10);
    for (const s of [5, 15]) k.spill(k.p(run(F0, R0).f, s, 3.2, 0.9), '#ffc080', 0.9, 10);
  },
})];
