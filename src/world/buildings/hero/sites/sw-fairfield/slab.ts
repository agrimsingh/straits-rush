// The tall emblem wall on Maxwell Road.
import { frameOn } from '../../api';
import { emblem } from './emblem';
import type { Hole, Kit } from './kit';
import { flat, letters } from './letters';
import { C, lamp, M, paint, sunk, tex } from './look';
import { across, back, dimw, facade, louvre, win } from './parts';
import type { Win } from './parts';
import { E, FASCIA, fe, INSET, SLAB0, SLAB1, SOFFIT, TOP } from './plan';
import { REGIONS } from './regions';

const L = SLAB1 - SLAB0, c = 4.6, y = 12.4, fy = y - 4.75;
const grid: Hole = [L - 4.15, FASCIA + 0.25, L - 0.32, FASCIA + 2.6], vent: Hole = [10.0, y - 1.35, 10.55, y - 0.85];
/** Layout shared with the generator of the wall's texture. */
export const SLAB = { L, c, y, fy, grid, vent, h0: FASCIA, h1: TOP };

export function slab(k: Kit) {
  const f = fe(SLAB1, SLAB0);
  const w: Win = { win: dimw({ room: 'lobby', tint: '#4a5a66', blind: 0, reflect: 0.5 }), cols: 8, rows: 4, depth: 0.22, t: 0.08 };
  // One even mesh over the whole wall carries its own weathering and the floodlight wash.
  k.use(tex());
  k.mapped(REGIONS.slab, [0, FASCIA, L, TOP], () => k.wall(f, 0, FASCIA, L, TOP, 0, k.near ? [grid, vent] : k.far ? [] : [grid], 0.4));
  win(k, f, grid, w);
  if (k.near) {
    k.use(sunk(M.cream, 0.7)); k.reveal(f, ...vent, -0.1, 0);
    k.use(louvre('#77756f')); k.rect(f, ...vent, -0.1);
    // Two rows of top-hung lights propped open.
    const [s0, h0, s1, h1] = grid, rh = (h1 - h0) / 4;
    for (const r of [1, 2]) for (let i = 0; i < 7; i++) {
      const a = s0 + ((s1 - s0) * i) / 8 + 0.04, b = a + (s1 - s0) / 8 - 0.08, lo = h0 + r * rh + 0.04, hi = lo + rh - 0.08;
      k.m.window(k.p(f, a, lo + 0.08, 0.12), k.p(f, b, lo + 0.08, 0.12), k.p(f, b, hi, -0.14), k.p(f, a, hi, -0.14), { ...w.win, seed: 40 + i + r * 8 });
      k.use(M.frame); k.box(f, a, lo + 0.05, 0.09, b, lo + 0.11, 0.15, 49);
      k.stick(f, [a, lo + 0.08, 0.12], [a, hi, -0.14], 0.03, 3); k.stick(f, [b, lo + 0.08, 0.12], [b, hi, -0.14], 0.03, 3);
    }
  }
  // Fascia band, slightly proud.
  k.use(M.trim); k.box(f, 0, SOFFIT, 0, L, FASCIA, 0.06, k.near ? 61 : 1);

  emblem(k, f, c, y);
  const on = flat(f);
  letters(k, on, c, y - 2.05, 0.06, 'FAIRFIELD', { size: 0.42, width: 5.1, color: C.blue, face: 'serif', stretch: 1.1, depth: 0.06 });
  letters(k, on, c, y - 2.45, 0.06, 'METHODIST CHURCH', { size: 0.25, width: 5.5, color: C.blue, face: 'condensed' });
  letters(k, on, c, y - 3.1, 0.06, '卫理公会花菲教堂', { size: 0.29, width: 3.3, color: '#a8473f', face: 'hanSerif' });

  // Floodlights on brackets.
  if (!k.far) {
    k.use(M.steel); k.box(f, c - 1.9, fy, 1.05, c + 1.9, fy + 0.07, 1.12, k.near ? 63 : 33);
    for (const o of [-1.4, 1.4]) {
      k.box(f, c + o - 0.03, fy, 0, c + o + 0.03, fy + 0.06, 1.08, 60);
      if (k.near) { k.box(f, c + o - 0.08, fy - 0.2, 0, c + o + 0.08, fy + 0.25, 0.04); k.stick(f, [c + o, fy - 0.18, 0.03], [c + o, fy + 0.02, 0.7], 0.02, 4); }
    }
    for (const o of [-1.4, 1.4]) {
      k.use(paint('#3a3b3d', { rough: 0.5, metal: 0.3 }));
      k.box(f, c + o - 0.03, fy, 1.05, c + o + 0.03, fy + 0.3, 1.12, 15);
      k.slab(f, [[c + o - 0.28, fy + 0.3], [c + o + 0.28, fy + 0.3], [c + o + 0.28, fy + 0.55], [c + o - 0.28, fy + 0.55]], 0.95, 1.3);
      if (k.near) { k.use(lamp(C.cool, 1.5, '#b8bcc0')); k.floor(f, c + o - 0.24, 0.98, c + o + 0.24, 1.26, fy + 0.56); }
      k.light(k.p(f, c + o, fy - 0.3, 2.2), '#9cb6ff', 3.0, 13, [-f.n[0] * 0.55 - f.t[0] * o * 0.06, 1, -f.n[1] * 0.55 - f.t[1] * o * 0.06], 0.62);
    }
  }
  // Street light reaching the lower wall.
  k.light(k.p(f, L / 2, 2.5, 9), '#fff0dc', 0.8, 20, [-f.n[0], 0.3, -f.n[1]], 1.0);

  // Returns and roof.
  const ret = across(f, L, -1.2, 1.2, 1);
  k.use(tex()); k.mapped(REGIONS.ret, [0, FASCIA, 1.2, TOP], () => k.wall(ret, 0, FASCIA, 1.2, TOP, 0, [], 1.0));
  if (k.near) {
    // Conduit and junction boxes on the return beside the glazing.
    k.use(paint('#cfc4b8', { rough: 0.6, wear: 0.3 })); k.post(ret, 0.95, 0.05, 0.025, FASCIA, TOP, 5, 0.025, false);
    for (const [h, ht] of [[10.4, 0.36], [11.2, 0.26]]) {
      k.use(paint('#8e8a84', { rough: 0.6, wear: 0.3 })); k.box(ret, 0.45, h, 0, 0.75, h + ht, 0.12, 61);
      k.use(M.void); k.rect(ret, 0.5, h + 0.05, 0.7, h + ht - 0.05, 0.125);
    }
  }
  const r = frameOn(E(SLAB1, INSET + 0.5), E(SLAB1, 0));
  const slits: [Hole, Win][] = [9.0, 12.5, 16.0].map((h) => [[1.1, h, 2.6, h + 0.5], { win: dimw({ room: 'dark', blind: 0 }), cols: 2, rows: 1, depth: 0.2 }]);
  facade(k, r, 0, FASCIA, r.len, TOP, M.cream, slits);
  k.use(M.cream);
  const b = back(f, -6), low = 16.5; k.rect(b, 0, low, L, TOP);
  k.side(f, L, -6, -1.2, low, TOP, 1); k.side(f, 0, -6, -INSET - 0.5, low, TOP, -1);
  k.cap([E(SLAB0, 0), E(SLAB1, 0), E(SLAB1, 0.3), E(SLAB0, 0.3)], TOP);
  k.use(M.deck); k.floor(f, 0.3, -5.7, L - 0.3, -0.3, TOP - 0.6);
  k.use(M.cream); k.rect(back(f, -0.3), 0, TOP - 0.6, L, TOP); k.rect(f, 0, TOP - 0.6, L, TOP, -5.7);
  k.side(f, 0.3, -6, 0, TOP - 0.6, TOP, 1); k.side(f, L - 0.3, -6, 0, TOP - 0.6, TOP, -1);
  k.floor(f, 0, -6, L, -5.7, TOP); k.floor(f, 0, -5.7, 0.3, -0.3, TOP); k.floor(f, L - 0.3, -5.7, L, -0.3, TOP);
  if (!k.far) {
    k.use(M.alu);
    for (const h of [0.5, 1.0]) k.box(f, 0.3, TOP + h, -0.2, L - 0.3, TOP + h + 0.05, -0.15, k.near ? 51 : 1);
    for (let s = 0.3; s <= L - 0.2; s += (L - 0.6) / 7) k.box(f, s - 0.025, TOP, -0.2, s + 0.025, TOP + 1.05, -0.15, k.near ? 15 : 1);
  }
}
