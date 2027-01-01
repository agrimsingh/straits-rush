// Cheapest silhouette, drawn with the site's shared material so it adds no draw call.
import type { Vec3 } from '../../_kit/kit';
import { M, type G, blk, front, hip, on, pane, spot } from '../geom';
import { S, washed } from '../masonry';
import { H, nwF, swF, inFrame } from '../plan';
import { SCREEN_TOP } from './deck';
import { AT, ATTIC, CT, HOUSE, HS, RING, RUNS, WELL, Y, bayX, lightsIn, openHalf, pierHalf } from './layout';
import { lettering } from './letters';
import { HALL, TENTS, TERRACE } from './lighthouse';
import { POLE } from './lower';

const band = washed(0xd3d1ca, 0.03, { weather: 0.3, rough: 0.7, light: 0xffd8b0 });
const gold = S({ color: 0xc9982e, roughness: 0.4, metalness: 0.5, glow: { mode: 'emit', color: 0xffdcb0, intensity: 1.4 } });
const metal = S({ color: 0xa9acad, roughness: 0.6 });
const stone = washed(0xb3a693, 0.14, { skin: 'ashlar', weather: 0.5, rough: 0.8, light: 0xffd0a0 });
const sky = S({ color: 0x8c7a5c, color2: 0x3a352e, pattern: 'curtain', coated: true, cell: [1.0, 2.0], fill: [0.88, 0.92], reflect: 0.25, glow: { mode: 'emit', color: 0xffb070, intensity: 0.02 } });

export function far(b: G) {
  b.extrude(stone, ATTIC, H.deck, AT.y1, { smooth: 0, top: M.deck });
  b.extrude(M.washSoot, RING, H.deck, Y.floor, { smooth: 0, top: false });
  b.extrude(band, RING, Y.floor, Y.top, { smooth: 0, top: metal });
  for (const r of RUNS) on(b, r.F, () => {
    const h = pierHalf(r), o = openHalf(r) - 0.1;
    for (let k = 0; k < r.n; k++) pane(b, M.bayLow, bayX(r, k) - o, bayX(r, k) + o, Y.sill, Y.t1, 0, lightsIn(r), 2, 600 + r.i * 20 + k);
    for (let k = 0; r.n && k <= r.n; k++) { const x = r.s0 + k * r.step; spot(b, M.pilaster, x - h, x + h, Y.floor, Y.c0, 0.5, x, Y.floor + 0.3); }
    if (r.n) front(b, M.white, 0, r.L, Y.c0, Y.c1, 0.6);
    if (r.kind === 'bays') front(b, M.hedge, 0.5, r.L - 0.5, Y.floor, Y.floor + 0.7, 1.0);
    if (r.sign) lettering(b, gold, null, r.L / 2, Y.b0 + 0.1, r.sign, Math.min(1.42, r.sign / 15.5), 0.4, 0.4, 6);
  });
  b.cap(sky, WELL, Y.top + 0.05);
  const [a, c] = [WELL[0], WELL[WELL.length - 1]];
  b.extrude(M.white, [a, c, [c[0] - 1.2, c[1]], [a[0] - 1.2, a[1]]], Y.top, SCREEN_TOP, { smooth: 0 });
  for (const [f, inn, p, q] of [[swF, CT.sw, WELL[0], WELL[1]], [nwF, CT.nw, WELL[7], WELL[8]]] as const) on(b, f, () => {
    const x0 = inFrame(f, p)[0] + 2, x1 = inFrame(f, q)[0] - 3;
    blk(b, M.white, x0, x1, Y.top, H.top + 1.6, inn, inn + 3, 'tk');
  });
  on(b, HOUSE, () => {
    const { w, d, floor, head, deck, eave, peak } = HS;
    b.extrude(M.white, HALL, Y.top, head, { smooth: 0, top: false });
    for (const [x0, x1, z] of [[-w + 0.3, -3, d], [3, w - 0.3, d], [-1.5, 1.5, d + HS.bay]]) pane(b, M.hall, x0, x1, floor, head, z, 3, 1, 850 + x0);
    b.extrude(M.white, TERRACE, head, deck + 0.6, { smooth: 0, top: M.deck });
    hip(b, -2.95, 2.95, -d + 0.3, d - 0.9, eave, 1.25, M.fabric, 2.9);
    blk(b, M.white, -2.8, 2.8, deck, eave, -d + 0.4, -d + 2, 'k');
    for (const [x, z] of TENTS) {
      const c: Vec3[] = [[x - 1.75, eave, z + 1.75], [x + 1.75, eave, z + 1.75], [x + 1.75, eave, z - 1.75], [x - 1.75, eave, z - 1.75]];
      c.forEach((p, i) => b.poly(M.fabric, [p, c[(i + 1) % 4], [x, peak, z]]));
      blk(b, M.white, x - 0.1, x + 0.1, deck, eave, z - 0.1, z + 0.1, 'k');
    }
  });
  b.cylinder(M.frame, POLE[0], Y.top, POLE[1], 0.25, H.crown + 0.8 - Y.top, 3, { top: false });
}
