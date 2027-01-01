// Tower slab, wing, drum and crown.
import type { HeroFrame } from '../../api';
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { BEAM, SKEW, bay, column, girder, skew } from './facade';
import type { Kind } from './facade';
import { ALL, BAY, BLANK, CR, CU, CV, FIN, FLOORS, GLASS, LEDGE, LOCAL, LOW, MAST, P, PITCH, REFL, S, T0, TOP, U0, U1, U2, V0, V1, W, W3, WING, WTOP, bevel, bx, cap, chord, drumArc, drumRing, fl, framed, lf, light, louvreAt, onDrum, paneOf, place, pn, post, rc, room, strut, xz } from './kit';
import type { C } from './kit';
import { lettering } from '../../skyface/kit';
import { LOOK, frameWhite, signFront, signSide } from './look';

const DEPTH = V1 - V0, NB = DEPTH / 2;
/** Where the west return meets the drum. */
const RET = CV + Math.sqrt(CR * CR - (CU - U0) ** 2);

const kindAt = (i: number): Kind => (framed(i) ? 'glass' : 'flush');

function east(c: C) {
  const f = lf(U0, V0, U2, V0);
  for (let i = 0; i < FLOORS; i++) {
    const h = fl(i), k = kindAt(i), upper = i >= WING;
    // At each transition the outer bays swing back in plan.
    const swing = i % 10 >= 8, right = swing && i >= 10;
    if (i % 10 === 8) skew(c, f, 0, BAY, h, i, 2, 0, true);
    if (i === 0) skew(c, f, 0, BAY, h, i, 1, 0, true);
    if (right && i % 10 === 8) skew(c, f, BAY, BAY, h, i, 2, 1, false, [i === 28 ? 'vent' : 'glass']);
    if (!swing && i > 0) bay(c, f, 0, BAY, h, i, 0, k);
    if (!right) bay(c, f, BAY, BAY, h, i, 1, k, upper && k === 'flush' ? { nr: 1.1 } : {});
    if (i % 10 === 8) girder(c, f, 0, right ? 2 * BAY : BAY, h - 0.8, h, -0.7, 0.14);
    if (i < WING) bay(c, f, 2 * BAY, BAY, h, i, 2, i === 18 ? 'vent' : 'glass');
    column(c, f, 0, h, { full: swing || i === 0 });
    if (k === 'glass') column(c, f, BAY, h);
    column(c, f, 2 * BAY, h, { full: upper });
    if (i < WING) column(c, f, 3 * BAY, h, { full: true });
  }
  girder(c, f, 0, 2 * BAY, T0 - 1.0, T0, -0.8, 0.14);
  // The wing continues down beside the galleria to the podium roof.
  for (let i = -2; i < 0; i++) {
    bay(c, f, 2 * BAY, BAY, fl(i), i, 2, 'glass');
    column(c, f, 2 * BAY, fl(i)); column(c, f, 3 * BAY, fl(i), { full: true });
  }
}

function north(c: C) {
  // Upper face, seen from the north: s runs from the east corner inland.
  const up = lf(U1, V0, U1, V1);
  for (let i = WING; i < FLOORS; i++) {
    const h = fl(i), k: Kind = i < WING + 2 ? 'glass' : kindAt(i);
    bay(c, up, 0, NB, h, i, 4, k, k === 'flush' ? { nl: 1.1 } : {});
    bay(c, up, NB, NB, h, i, 5, i === 28 ? 'vent' : k, k === 'flush' ? { nr: 1.1 } : {});
    if (k === 'glass') column(c, up, NB, h);
    column(c, up, DEPTH, h, { full: true });
  }
  const lo = lf(U2, V0, U2, V1);
  for (let i = -2; i < WING; i++) {
    const h = fl(i), lv = i >= -1 && i <= 1;
    for (let b = 0; b < 2; b++) bay(c, lo, b * NB, NB, h, i, 6 + b, lv ? 'louvre' : 'glass');
    column(c, lo, NB, h); column(c, lo, DEPTH, h, { full: true });
    if (i < 0) column(c, lo, 0, h, { full: true });
  }
}

function west(c: C) {
  // Seen from the west, s runs south from the north corner.
  const f = lf(U2, V1, U0, V1), wb = (2 * BAY) / 3;
  for (let i = 0; i < FLOORS; i++) {
    const h = fl(i);
    if (i < WING) bay(c, f, 0, BAY, h, i, 8, 'glass', { fine: false });
    for (let b = 0; b < 3; b++) {
      const s = BAY + b * wb;
      bay(c, f, s, wb, h, i, 9 + b, 'glass', { fine: false });
      if (b > 0 || i < WING) column(c, f, s, h, { square: true });
    }
    column(c, f, 3 * BAY, h, { square: true });
    if (c.lod === 2 && i >= WING) { c.m.use(S.white); rc(c.m, f, BAY, h, BAY + 0.5, h + PITCH, 0); }
  }
  const r = lf(U0, V1, U0, RET - 0.3);
  if (c.lod === 2) { c.m.use(S.span); rc(c.m, r, 0, fl(0), r.len, TOP, -0.6); }
  else for (let i = 0; i < FLOORS; i++) bay(c, r, 0, r.len, fl(i), i, 12, 'glass', { fine: false });
  // Corner pier under the mast.
  c.m.use(S.white); bx(c.m, f, 3 * BAY - 0.5, fl(0), -0.6, 3 * BAY + 0.25, TOP, c.lod ? 0 : 0.25, 13);
}

// ---------- drum ----------
const SOLID = 78, END = 182, NF = 12, NS = 9;

function drum(c: C) {
  const m = c.m, h0 = LOW, seg = c.lod === 0 ? 14 : c.lod === 1 ? 8 : 5;
  // Solid south-east quarter.
  m.use(S.drum); drumArc(m, CR, h0, TOP, -8, SOLID, seg);
  if (c.lod < 2) {
    for (let i = 0; i < FLOORS; i++) {
      m.use(S.blue);
      if (c.lod) drumArc(m, CR + 0.03, fl(i) + BEAM + 0.4, fl(i) + BEAM + 0.75, -8, SOLID, seg);
      else drumRing(m, CR, CR + 0.08, fl(i) + BEAM + 0.4, fl(i) + BEAM + 0.72, -8, SOLID, seg);
    }
  }
  if (!c.lod) {
    m.use(S.joint);
    for (let k = 1; k < NS; k++) { const a = -8 + ((SOLID + 8) * k) / NS; drumArc(m, CR + 0.012, h0, TOP, a - 0.25, a + 0.25, 1); }
  }
  // Glazed south-west and west.
  const step = (END - SOLID) / NF, cw = chord(SOLID, SOLID + step).len;
  const mod = c.lod ? null : m.module('drumfacet', (q) => {
    q.use(S.span).rect(LOCAL, 0, 0, cw, 1.2);
    q.pane(LOCAL, 0, 1.2, cw, 3.4, -0.04, BLANK);
    q.use(S.span2).rect(LOCAL, 0, 3.4, cw, 3.9);
    q.use(S.mull).box(LOCAL, -0.04, 0, -0.1, 0.04, 3.9, 0.06, FIN);
    q.box(LOCAL, 0, 1.16, -0.04, cw, 1.24, 0.05, LEDGE);
    q.use(S.blue).box(LOCAL, -0.05, 3.9, -0.1, cw + 0.05, PITCH, 0.4, LEDGE);
    q.use(S.white).rect(LOCAL, -0.05, 4.05, cw + 0.05, 4.25, 0.41);
  });
  if (c.lod === 2) {
    for (let k = 0; k < 4; k++) {
      const f = chord(SOLID + k * 3 * step, SOLID + (k + 1) * 3 * step, CR + 0.1);
      pn(m, f, 0, fl(-2), f.len, TOP, 0, { room: 'office', tint: GLASS, lit: 0.6, kelvin: 4000, reflect: REFL, cell: [f.len, PITCH], litShare: 0.12, seed: 40 + k, frame: [0.05, 0.5], frameColor: LOOK.span });
    }
    return;
  }
  for (let i = -2; i < FLOORS; i++) {
    const h = fl(i);
    if (mod) {
      for (let k = 0; k < NF; k++) place(m, mod, chord(SOLID + k * step, SOLID + (k + 1) * step), 0, h, 0, { win: paneOf(room(i, 60 + Math.floor(k / 3)), k % 3, 3) });
    } else {
      for (let k = 0; k < NF; k += 2) {
        const f = chord(SOLID + k * step, SOLID + (k + 2) * step, CR - 0.05);
        m.use(S.span); rc(m, f, 0, h, f.len, h + 1.2); rc(m, f, 0, h + 3.4, f.len, h + PITCH);
        pn(m, f, 0, h + 1.2, f.len, h + 3.4, 0, { ...room(i, 60 + Math.floor(k / 3)), bars: [2, 1] });
      }
    }
  }
  m.use(S.white); drumArc(m, CR, h0, fl(-2), SOLID, END, 6);
  // Close the gap between drum and slab at the east.
  m.use(S.white); bx(m, lf(U0 - 1, V0 + 0.4, U0 + 1, V0 + 0.4), 0, h0, -1.5, 2, TOP, 0, 13);
}

// ---------- crown ----------
function crown(c: C) {
  const m = c.m, seg = [40, 20, 12][c.lod], r = CR - 1.0, h1 = TOP + 5.4, h2 = TOP + 10.6;
  const discPts = (rr: number): Vec2[] => Array.from({ length: seg }, (_, k) => onDrum((k / seg) * 360, rr));
  m.use(S.white); cap(m, discPts(CR), TOP);
  m.use(S.void); drumArc(m, r - 0.3, TOP, h2, 0, 360, seg);
  for (const [a, b] of [[TOP, h1], [h1, h2]]) {
    m.use(c.lod ? frameWhite : S.white); drumRing(m, r - 0.4, CR + 0.1, b - 1.1, b, 0, 360, seg);
    m.use(S.blue); drumArc(m, CR + 0.13, b - 0.75, b - 0.45, 0, 360, seg);
    if (c.lod === 2) { m.use(S.louvre); drumArc(m, r, a, b - 1.1, 0, 360, seg); continue; }
    const n = c.lod ? 20 : 40;
    for (let k = 0; k < n; k++) {
      const f = chord((k * 360) / n, ((k + 1) * 360) / n, r);
      m.use(S.louvre); rc(m, f, 0, a + 0.6, f.len, b - 1.1, -0.15);
      m.use(S.white); rc(m, f, 0, a, f.len, a + 0.6, 0);
      bx(m, f, -0.09, a, -0.3, 0.09, b - 1.1, 0.12, FIN);
      if (!c.lod) { m.use(S.blade); for (let h = a + 0.9; h < b - 1.2; h += 0.4) bx(m, f, 0, h, -0.15, f.len, h + 0.08, -0.02, LEDGE); }
    }
  }
  m.use(S.roof); cap(m, discPts(CR + 0.1), h2);
  // Piers and the open halo on the west side.
  const piers = [70, 110, 150, 190, 230, 300, 0];
  m.use(S.white);
  for (const a of piers) {
    const f = chord(a - 3, a + 3, CR + 0.2);
    bx(m, f, 0, TOP, -1.4, f.len, h2 + 0.4, 0.1, c.lod === 2 ? 1 : 31);
    if (a >= 70 && a <= 230 && c.lod < 2) bx(m, f, 0.15, h2 - 0.6, 0, f.len - 0.15, h2 + 0.1, 3.6, ALL);
  }
  if (c.lod < 2) {
    m.use(S.white);
    const hs = c.lod ? 10 : 24;
    for (let k = 0; k < (c.lod ? 2 : 4); k++) { const rr = CR + 1.2 + k * (c.lod ? 2 : 0.8); drumRing(m, rr, rr + 0.3, h2 - 0.5, h2, 60, 240, hs, true); }
  } else { m.use(S.white); drumArc(m, CR + 3.6, h2 - 0.6, h2, 60, 240, 6); }
  // Mast rising from the south-west pier.
  const mp = W(U0, V1 - 0.1), ms = c.lod ? 6 : 12;
  m.use(S.white); post(m, mp, 0.75, TOP - 2, TOP + 14, ms, true, 0.6);
  post(m, mp, 0.4, TOP + 14, MAST - 4, ms, true, 0.3);
  m.use(S.steel); post(m, mp, 0.12, MAST - 4, MAST, 6);
  m.use(S.blue); post(m, mp, 1.3, TOP + 18, TOP + 18.8, ms, true); post(m, mp, 0.8, MAST - 5, MAST - 4.4, ms, true);
  m.use(S.red); post(m, mp, 0.25, MAST - 0.4, MAST + 0.1, 6, true);
  if (!c.lod) {
    m.use(S.steel);
    for (const o of [-0.9, 0.9]) strut(m, W3(U0 + o, TOP, V1 + 0.5), W3(U0 + o * 0.5, TOP + 18, V1 + 0.3), 0.12, 0.12, [1, 0, 0]);
    light(m, W3(U0 - 3, TOP + 2, V1 + 3), '#dfe8ff', 1.2, 22);
  }
  // Short fin at the north-west corner.
  m.use(S.white); post(m, W(U1, V1), 0.45, TOP, TOP + 6, ms, true);
  m.use(S.blue); post(m, W(U1, V1), 0.55, TOP + 3.5, TOP + 4.3, ms, true);
}

function plant(c: C, u: number, v: number, w: number, d: number, h: number, base: number) {
  const m = c.m, f = lf(u, v, u + w, v);
  m.use(S.plant);
  if (c.lod) { bx(m, f, 0, base, -d, w, base + h, 0, 31); return; }
  bevel(m, f, 0, base + 0.3, -d, w, base + h, 0, 0.08, true);
  m.use(S.dark); bx(m, f, 0.2, base, -d + 0.2, w - 0.2, base + 0.3, -0.2, 15);
  louvreAt(c, f, 0.4, base + 0.6, w - 0.4, base + h - 0.4, 0.16);
  for (let s = 1; s < w - 0.5; s += 1.8) { const p = xz(f, s, -d / 2); m.use(S.dark); post(m, p, 0.6, base + h, base + h + 0.3, 10, true); }
}

function roof(c: C, u0: number, u1: number, h: number, seed: number) {
  const m = c.m, deck = h - 0.6;
  m.use(S.roof); cap(m, [[u0, V0], [u1, V0], [u1, V1], [u0, V1]], c.lod ? h : deck);
  if (c.lod === 2) return;
  const edges = [lf(u1, V0, u0, V0), lf(u1, V1, u1, V0), lf(u0, V1, u1, V1)];
  if (!c.lod) for (const f of edges) {
    m.use(S.white2); bx(m, f, 0, deck, -0.2, f.len, h, 0.25, 17);
    m.use(S.steel); bx(m, f, 0, h + 1.05, -0.05, f.len, h + 1.12, 0.02, 51);
    for (let s = 0.5; s < f.len; s += 2) bx(m, f, s - 0.03, h, -0.04, s + 0.03, h + 1.05, 0.02, 15);
  }
  const r = new Rng(seed), b = c.lod ? h : deck;
  if (u1 - u0 > 15) {
    plant(c, u0 + 10, V0 + 12, 7, 5, 3.2, b); plant(c, u0 + 11, V0 + 4, 5, 3.5, 2.4, b);
  } else plant(c, u0 + 3, V0 + 13, 3.5, 3, 2.6, b);
  if (!c.lod) for (let k = 0; k < 5; k++) {
    const u = u0 + (u1 - u0 > 15 ? 10 : 1.5) + r.range(0, 5), v = V0 + r.range(8.5, 11);
    m.use(S.steel); bx(m, lf(u, v, u + 2.4, v), 0, b, -0.8, 2.4, b + 0.7, 0, 31);
  }
}

function signs(c: C) {
  const m = c.m;
  const put = (f: HeroFrame, s0: number, s1: number) => {
    const h = 4.2, h0 = fl(28) + 2.2, y0 = P(f, 0, h0)[1];
    lettering(m, f, c.lod === 2 ? 'Revolut@12' : 'Revolut@20', s0, y0, s1 - s0, h, 0.8, signFront, c.lod ? undefined : signSide, 0.3);
    if (c.lod) return;
    m.use(S.dark);
    for (const q of [h0 + 0.8, h0 + h - 1.2]) bx(m, f, s0 + 1, q, 0.2, s1 - 1, q + 0.12, 0.55, 51);
  };
  put(lf(U0, V0, U1, V0), 1.2, 2 * BAY - 1.2);
  put(lf(U1, V0, U1, V1), 1.6, DEPTH - 1.6);
}

export function tower(c: C) {
  east(c); north(c); west(c); drum(c); crown(c); signs(c);
  roof(c, U0, U1, TOP, 5); roof(c, U1, U2, WTOP, 9);
  // Fill behind the facades so no gap shows daylight.
  const m = c.m.use(S.void), i = 1.3;
  const core = (u0: number, u1: number, v0: number, h0: number, h1: number) => {
    const pts: Vec2[] = [[u0, v0], [u1, v0], [u1, V1 - i], [u0, V1 - i]];
    pts.forEach((p, k) => { const q = pts[(k + 1) % 4], f = lf(p[0], p[1], q[0], q[1]); rc(m, f, 0, h0, f.len, h1); });
  };
  core(U0 + i, U1 - i, V0 + SKEW + 1.2, T0, TOP - 0.8);
  core(U1 - i, U2 - i, V0 + i, fl(-2), WTOP - 0.8);
}
