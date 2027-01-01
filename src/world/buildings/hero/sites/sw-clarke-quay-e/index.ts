// Clarke Quay Block E, 3E River Valley Road.
import { defineHero } from '../../api';
import type { HeroBuilding } from '../../api';
import { REGIONS } from './atlas';
import { GROUND, Kit, W, on } from './kit';
import { BW, DEPTH, E, G, H, ROW, WING0, WING_DEPTH } from './plan';
import { row } from './row';
import { step, west } from './sides';
import { terrace } from './terrace';
import { wing } from './wing';

const at = (s: number, h: number, d: number): [number, number, number] => { const [x, z] = W(...on(ROW, s, d)); return [x, GROUND + h, z]; };

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-clarke-quay-e',
  replaces: ['w172597227'],
  atlas: { albedo: 'cqe_albedo.png', normal: 'cqe_normal.png', orm: 'cqe_orm.png', regions: REGIONS, maxSize: 2048, fallback: '#6a5048' },
  finish: {
    probes: [{ pos: at(24, 2.2, 2.5), heights: [GROUND - 2, GROUND + 4.2], self: true, reach: 14, near: 0.3, box: { axis: ROW.f.n, front: 30, back: 4.4, side: 40, down: 2.2, up: 40 } }],
    glass: { gain: 1.1, distort: 0.6, grime: 0.4, see: 1.0, falloff: 0.6 },
    clear: 1.5,
    clearShade: 0.25,
    weather: 0.5,
  },
  collision: () => [
    { ring: [on(ROW, 0, -1.9), on(ROW, ROW.len, -1.9), on(ROW, ROW.len, -DEPTH), on(ROW, 0, -DEPTH)].map((p) => W(...p)), y0: GROUND - 1, y1: GROUND + 12 },
    { ring: [on(WING0, 1.5, -1.9), on(WING0, WING0.len, -1.9), on(WING0, WING0.len, -WING_DEPTH), E, G, H].map((p) => W(...p)), y0: GROUND - 1, y1: GROUND + 12 },
  ],
  build(c) {
    // The baker lights from the mapped ground height, which sits 1.65 m above the quay here.
    if (c.b[0]) c.b[0].groundY = GROUND;
    const k = new Kit(c);
    row(k); west(k); step(k); wing(k); terrace(k);
    if (k.near) for (const i of [1, 4.5, 7.5]) k.light(k.p(ROW.f, i * BW, 2.4, 1.5), '#ffa860', 0.9, 7, undefined, undefined, true);
    for (const i of [2.7, 6.1, 9.2]) k.spill(k.p(ROW.f, i * BW, 2.4, 0.6), '#ffaa60', 0.8, 6);
    k.spill(k.p(WING0.f, 9, 2.4, 0.6), '#ffaa60', 0.8, 6);
    k.spill(k.w([-1, -3], 2.6), '#ffb878', 0.7, 6);
  },
})];
