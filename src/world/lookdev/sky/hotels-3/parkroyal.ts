// Parkroyal: atrium roof hall, masts, name lettering, planted ledges, pool terrace and entrance canopy.
import { Rng } from '../../../buildings/core/geom';
import { FRONT, S, SIDES, TOPF, at, frame, xz, type C3, type Frame, type Kit, type V2, type V3 } from './kit';
import { cabana, loungers, pool } from './mandarin';
import { PARK, P_DRUM, P_EAST, P_H0, P_H1, P_HW, P_PROW, P_REACH, P_SPINE, P_TERRACE, P_WEST, half } from './plan';
import { SIGN } from './signs';

const WHITE: C3 = [0.8, 0.78, 0.73], LEAF: C3 = [0.065, 0.12, 0.035], LEAF2: C3 = [0.1, 0.15, 0.04], WARM: C3 = [1.1, 0.82, 0.52];
const f = PARK;
const P = (s: number, h: number, d: number) => at(f, s, h, d);
const W = (s: number, d: number) => xz(f, s, d);
const D = (s: number, d: number, y = 0): V3 => [f.t[0] * s + f.n[0] * d, y, f.t[1] * s + f.n[1] * d];
const face = (a: V2, b: V2): Frame => frame(W(...a), W(...b));
/** Point on a flank: q 0 at the prow, 1 at the spine; t 0 at the foot, 1 at the head. */
const flank = (sg: number, q: number, t: number, o = 0, dy = 0) => P(sg * (half(q, t) + o), P_H0 + (P_H1 - P_H0) * t + dy, P_REACH * (1 - q));

function crown(k: Kit) {
  const y = P_H1;
  // White parapet around the wedge roof, with a planted bed inside it.
  const n = k.pick(10, 6, 4);
  for (const sg of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, o = D(sg, 0.3), inn = D(-sg, -0.3);
    k.matte(WHITE, 0.7);
    k.quad(flank(sg, a, 1, 0.55, -0.3), flank(sg, b, 1, 0.55, -0.3), flank(sg, b, 1, 0.55, 1.3), flank(sg, a, 1, 0.55, 1.3), null, o);
    k.quad(flank(sg, a, 1, 0.55, 1.3), flank(sg, b, 1, 0.55, 1.3), flank(sg, b, 1, -0.4, 1.3), flank(sg, a, 1, -0.4, 1.3), null, [0, 1, 0]);
    if (!k.far) {
      k.quad(flank(sg, a, 1, -0.4, 0), flank(sg, b, 1, -0.4, 0), flank(sg, b, 1, -0.4, 1.3), flank(sg, a, 1, -0.4, 1.3), null, inn);
      k.use(S.leaf, LEAF, 0);
      k.quad(flank(sg, a, 1, -0.6, 0.9), flank(sg, b, 1, -0.6, 0.9), flank(sg, b, 1, -3.6, 1.6), flank(sg, a, 1, -3.6, 1.6), null, [0, 1, 0]);
      k.quad(flank(sg, a, 1, -3.6, 0), flank(sg, b, 1, -3.6, 0), flank(sg, b, 1, -3.6, 1.6), flank(sg, a, 1, -3.6, 1.6), null, inn);
    }
  }

  // The long hall over the atrium: a low pale vault of ribbed glazing narrowing toward the prow.
  const c = 1.3, d0 = 14, d1 = 53, w0 = 10, w1 = 5.2, eave = y + 1.6, rise = 3.6;
  const hw = (d: number) => w0 + ((w1 - w0) * (d - d0)) / (d1 - d0);
  const ring: V2[] = [W(c - w0, d0), W(c - w1, d1), W(c + w1, d1), W(c + w0, d0)];
  k.use(S.louvre, [0.5, 0.5, 0.49], 0.5, 0.5, 0).walls(ring, y, eave, false, 0.7);
  const vault = (u: number, v: number, dy = 0): V3 => {
    const d = d0 - 0.3 + (d1 - d0 + 0.6) * u, w = hw(d) + 0.4, x = 2 * v - 1;
    return P(c + x * w, eave + rise * (0.6 + 0.4 * (w / w0)) * (1 - x * x) + dy, d);
  };
  const nv = k.pick(10, 6, 4);
  k.use(S.seam, [0.42, 0.42, 0.4], 2.6, 0.01, 0.25).grid(2, nv, (u, v) => [vault(u, v), [u * (d1 - d0), v * 18]]);
  k.matte(WHITE, 0.5);
  for (const [u, o] of [[0, D(0, -1)], [1, D(0, 1)]] as [number, V3][]) {
    const m = vault(u, 0.5); m[1] = eave;
    for (let i = 0; i < nv; i++) k.tri(m, vault(u, i / nv), vault(u, (i + 1) / nv), o);
  }
  if (!k.far) {
    // plant either side of the hall
    for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) {
      const d = 18 + i * 9, s = c + sg * (hw(d) + 1.4);
      const [s0, s1] = sg > 0 ? [s, s + 2.4] : [s - 2.4, s];
      k.chiller(f, s0, d, s1, d + 5, y, 2);
    }
  }
  // Stair head beside the drum.
  k.matte(WHITE, 0.5).box(f, 12.5, y, 1, 17.5, y + 4.5, 9);
  k.matte(WHITE, 0.5).box(f, -16, y, 1, -10.5, y + 4, 8);

  // Antenna farm on the drum and along the spine.
  const masts: [number, number, number][] = [[-5, 4, 7], [7.5, 4, 8], [-3.5, 11, 6], [6, 11.5, 7.5], [1.3, 13.5, 6.5], [1, 6, 9], [-44, -3, 6], [-24, -14, 7], [-12, -4, 6], [14, -13, 7], [24, -4, 6.5], [40, -6, 7], [-8, -14, 5.5], [-6, 8, 6], [9, 7.5, 6.5], [-1, 15, 5.5], [4, 2, 7], [-26, -3, 5.5], [20, -14, 6]];
  masts.forEach(([s, d, h], i) => { if (k.far && i % 3) return; const [x, z] = W(s, d); k.mast(x, z, P_SPINE, h, i * 1.3); });
  // Raised plant deck on the drum.
  const drum = P_DRUM.map(([s, d]) => W(1.3 + (s - 1.3) * 0.55, 7 + (d - 7) * 0.55));
  k.use(S.louvre, [0.55, 0.55, 0.53], 0.8, 0.5).walls(drum, P_SPINE, P_SPINE + 2.2);
  k.matte([0.4, 0.4, 0.39], 0.6).cap(drum, P_SPINE + 2.2);
  if (!k.far) {
    for (let i = 0; i < 4; i++) k.chiller(f, -20 + i * 10, -12, -13 + i * 10, -8.5, P_SPINE, 2.4);
    k.matte([0.5, 0.5, 0.5], 0.6).box(f, -28, P_SPINE, -6.5, 26, P_SPINE + 1, -5.3, FRONT | 2 | TOPF);
  }
}

function signs(k: Kit) {
  // Rear band above the balconies.
  const r = face([35.8, -18.5], [-33, -18.5]);
  k.use(S.sign, WHITE, SIGN.long, 0, 1.1).rect(r, 6.5, 79.2, r.len - 6.5, 84.4, 0.12, [0, 0, 1, 1]);
  // Two short lines high on the prow, right of the slots.
  const p = face([-P_HW, P_REACH], [P_HW, P_REACH]);
  k.use(S.sign, WHITE, SIGN.park, 1, 1.3).rect(p, 12.9, P_PROW - 5, 22.7, P_PROW - 2, 0.12, [0, 0, 1, 1]);
  k.use(S.sign, WHITE, SIGN.coll, 3, 1.2).rect(p, 13.3, P_PROW - 7.6, 22.3, P_PROW - 5.2, 0.12, [0, 0, 1, 1]);
}

function ledges(k: Kit) {
  const rng = new Rng(21);
  // Greenery along the ledge at the foot of each flank.
  const n = k.pick(20, 12, 6);
  for (const sg of [-1, 1]) for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, o = D(sg, 0.3);
    const h0 = 1.1 + 0.7 * Math.sin(i * 2.3 + sg), h1 = 1.1 + 0.7 * Math.sin((i + 1) * 2.3 + sg);
    const g0 = -0.4 - 1.2 * Math.abs(Math.sin(i * 1.7 + sg)), g1 = -0.4 - 1.2 * Math.abs(Math.sin((i + 1) * 1.7 + sg));
    k.use(S.leaf, i % 3 ? LEAF : LEAF2, 0.06);
    k.quad(flank(sg, a, 0, 1.2, g0), flank(sg, b, 0, 1.2, g1), flank(sg, b, 0, 1.4, h1), flank(sg, a, 0, 1.4, h0), null, o, 0.6, 1);
    k.quad(flank(sg, a, 0, 1.4, h0), flank(sg, b, 0, 1.4, h1), flank(sg, b, 0, 0.2, h1 + 0.6), flank(sg, a, 0, 0.2, h0 + 0.6), null, [0, 1, 0]);
  }
  // Tall white planter walls around the garden wings.
  const wall = (a: V2, b: V2, y0: number, y1: number) => {
    const g = face(a, b);
    k.matte(WHITE).box(g, -0.4, y0, -0.6, g.len + 0.4, y1, 0.9, FRONT | 2 | 12 | TOPF, 0.8);
  };
  wall([-88, 35.2], [-26, 35], 13, P_WEST + 2.4); wall([-99.5, -25.6], [-88, 35.2], 13, P_WEST + 2.4); wall([-33, -26.7], [-99.5, -25.6], 13, P_WEST + 2.4);
  wall([20, 43], [46.5, 42.7], 13, P_EAST + 2); wall([46.5, 42.7], [47, 0], 13, P_EAST + 2);

  // Trees crowding the east garden wing.
  for (let i = 0; i < 9; i++) {
    const d = 5 + (34 * (i + 0.5)) / 9, lo = half(1 - d / P_REACH, 0) + 4, s = lo + rng.next() * Math.max(1, 43 - lo);
    const [x, z] = W(s, d);
    if (i % 4 === 1) k.palm(x, P_EAST, z, rng.range(12, 15), i);
    else k.tree(x, P_EAST, z, rng.range(9, 12), rng.range(9, 11), i);
  }
  // And the west wing, around the pool terrace.
  const put: V2[] = [];
  for (let i = 0; put.length < 26 && i < 600; i++) {
    const d = rng.range(-22, 31), west = -99.5 + ((d + 25.6) * 11.5) / 60.8 + 4;
    const east = d < -15 ? -37 : d < 0 ? -52 : -(half(1 - d / P_REACH, 0) + 4), s = rng.range(west, east);
    if (s > -93 && s < -51 && d > -17 && d < 11) continue;
    if (put.some(([a, b]) => Math.hypot(a - s, b - d) < 7)) continue;
    const [x, z] = W(s, d);
    if (put.length % 5 === 2) k.palm(x, P_WEST, z, rng.range(12, 16), put.length);
    else k.tree(x, P_WEST, z, rng.range(9, 13), rng.range(9, 12), put.length + 1);
    put.push([s, d]);
  }
}

function terrace(k: Kit) {
  const y = P_WEST + 0.2, ring = P_TERRACE.map(([s, d]) => W(s, d)), rng = new Rng(4);
  k.use(S.deck, [0.55, 0.49, 0.41], 0.2, 1.2).cap(ring, y);
  k.matte(WHITE).walls(ring, P_WEST - 0.1, y);
  pool(k, f, -84, -8, -62, 1, y);
  loungers(k, f, -83, -63, 2.6, y);
  if (!k.far) {
    for (let s = -82; s < -62; s += k.near ? 4 : 8) { const [x, z] = W(s, 5.6); k.umbrella(x, y, z); }
    cabana(k, f, -58, -9, y); cabana(k, f, -58, 2.5, y);
    for (let i = 0; i < 8; i++) {
      const t = i / 8, s = -89 + t * 34, d = i % 2 ? -13 : 7.5, [x, z] = W(s, d);
      k.palm(x, y, z, rng.range(8, 12), i + 3);
    }
  }
}

function entrance(k: Kit) {
  // Porte-cochere on the rear face, over the strip of mall deck behind the hotel.
  const r = face([35.8, -18.5], [-33, -18.5]), y = 13.55, m = r.len / 2;
  k.matte([0.12, 0.1, 0.09], 1, 0.2).box(r, m - 13, y, 0, m + 13, y + 9, 0.4, FRONT | 12);
  k.use(S.glaze, WARM, 3.2, 5.2, 1.0, 0.8).rect(r, m - 11.5, y, m + 11.5, y + 5.2, 0.48);
  k.use(S.sign, [0.12, 0.1, 0.09], SIGN.long, 2, 1.0).rect(r, m - 10, y + 6.6, m + 10, y + 8.5, 0.48, [0, 0, 1, 1]);
  k.matte([0.55, 0.53, 0.5], 1, 0.15).box(r, m - 16, y + 5.4, 0.4, m + 16, y + 6.2, 6.8, 1 | 12 | TOPF);
  k.use(S.soffit, [0.6, 0.52, 0.42], 1).flat(r, m - 16, 0.4, m + 16, 6.8, y + 5.4, undefined, true);
  if (!k.far) { k.matte(WHITE, 1, 0.3); for (const s of [-14, -5, 5, 14]) k.box(r, m + s - 0.4, y, 5.4, m + s + 0.4, y + 5.4, 6.2, SIDES); }
}

export function parkroyal(k: Kit) { crown(k); signs(k); ledges(k); terrace(k); entrance(k); }
