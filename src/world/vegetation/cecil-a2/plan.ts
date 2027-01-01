/**
 * Cecil Street on chinatown-sprint, s 1555–1640, refitted by hand from street photos: tall upright trees before
 * Capital Tower and spaced conical crowns along the verge where the park shortcut rejoins.
 */
import type { Plan2 } from './types';

export const TRACK = 'chinatown-sprint';

export const PLAN: Plan2 = {
  fits: [-647.43, 538.86],
  drop: [
    { s: 1617.91, side: 1, e: 9.62, xz: [-635.96, 529.48] },
    { s: 1620.52, side: 1, e: 7.29, xz: [-632.59, 528.52] },
    { s: 1626.5, side: 1, e: 6.24, xz: [-628.49, 524.03] },
    { s: 1610.65, side: 1, e: 19.49, xz: [-648.27, 530.31] },
    { s: 1602.71, side: 1, e: 20.16, xz: [-653.3, 536.53] },
  ],
  trees: [
    { s: 1626.5, side: 1, e: 6.24, sp: 'young-street-tree', v: 0, h: 12, c: 8, xz: [-630.5, 523.5], lean: 80, from: 2 },
  ],
  fell: [
    [-647.43, 538.86],
    [-638.71, 536.51],
    [-645.25, 598.25],
    [-636, 583.69],
    [-632.88, 578.67],
    [-626.92, 568.86],
    [-624.41, 564.51],
  ],
  over: [],
  saplings: [
    { s: 1557, side: -1, e: 1.9, form: 'airy', h: 14, c: 6.4, clear: 4.2, up: 0.45, tone: 1.15, turn: 0, fill: 1.2, tint: 'cffresh', lean: 0.3 },
    { s: 1569, side: -1, e: 1.9, form: 'airy', h: 14.5, c: 6.6, clear: 4.3, up: 0.45, tone: 1.15, turn: 70, fill: 1.2, tint: 'card', lean: 0.3 },
    { s: 1578.5, side: -1, e: 1.9, form: 'airy', h: 13.2, c: 6.2, clear: 4, up: 0.45, tone: 1.15, turn: 140, fill: 1.2, tint: 'cffresh', lean: 0.3 },
    { s: 1591, side: -1, e: 1.9, form: 'airy', h: 12, c: 5.8, clear: 3.6, up: 0.45, tone: 1.15, turn: 210, fill: 1.2, tint: 'cfdeep', lean: 0.3 },
    { s: 1600.77, side: 1, e: 17.3, form: 'cone', h: 8, c: 3.3, xz: [-651.99, 539.65], clear: 1.5, fill: 0.9, tone: 1.15, tint: 'cffresh', turn: 0, up: 0.6 },
    { s: 1605.16, side: 1, e: 12.77, form: 'spire', h: 8.5, c: 3.43, xz: [-645.66, 538.44], clear: 1.5, fill: 0.9, tone: 1.15, tint: 'cffresh', turn: 80, up: 0.51 },
    { s: 1609.85, side: 1, e: 8.65, form: 'cone', h: 7.7, c: 3.22, xz: [-639.54, 536.75], clear: 1.5, fill: 0.9, tone: 1.15, tint: 'card', turn: 160, up: 0.44 },
    { s: 1614.14, side: 1, e: 5.5, form: 'cone', h: 8.3, c: 3.38, xz: [-634.53, 534.84], clear: 1.5, fill: 0.9, tone: 1.15, tint: 'cffresh', turn: 240, up: 0.4 },
    { s: 1625, side: 1, e: 1.8, form: 'cone', h: 7.4, c: 3.1, clear: 1.4, fill: 0.95, tone: 1.15, tint: 'cffresh', turn: 50, up: 0.45 },
    { s: 1637, side: 1, e: 1.8, form: 'spire', h: 7.2, c: 3, clear: 1.4, fill: 0.95, tone: 1.15, tint: 'card', turn: 140, up: 0.45 },
    { s: 1630.5, side: -1, e: 1.3, form: 'oval', h: 7.8, c: 3.7, clear: 2.1, fill: 1, tone: 1.1, tint: 'cffresh', turn: 40, up: 0.35 },
    { s: 1638, side: -1, e: 1.3, form: 'vase', h: 7.2, c: 3.5, clear: 2.1, fill: 1, tone: 1.1, tint: 'card', turn: 150, up: 0.35 },
  ],
};
