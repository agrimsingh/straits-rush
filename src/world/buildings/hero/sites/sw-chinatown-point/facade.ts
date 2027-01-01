// The podium's repeated parts: finned piers, bays of recessed cladding over shop glazing, the roof pergola and signs.
import { Rng } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { LOCAL } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { F, Q } from './kit';
import type { Kit } from './kit';
import * as L from './look';
import { BEAM, CLAD, FASCIA, FIN, HEAD, LOW, LOWFIN, SILL, SOF, TOP } from './plan';

export const HW = 0.62; // half width of a pier
const OUTD = 0.2, RECESS = -0.8, GLAZE = -0.15;

/** One cell of the sign sheet on a backing box. */
export function board(k: Kit, f: HeroFrame, id: L.SignId, s0: number, h0: number, s1: number, h1: number, d: number, glow = 0.5) {
  const [i, c] = L.SIGNS[id];
  if (k.far) { k.use(L.paint(c, { glow: glow * 0.5, glowColor: c })).rect(f, s0, h0, s1, h1, d + 0.05); return; }
  if (k.near) k.use(L.paint(c)).box(f, s0, h0, d - 0.1, s1, h1, d + 0.08, 60);
  const e = 0.015, w = (s1 - s0) / (1 - 2 * e), h = (h1 - h0) / (1 - 2 * e), x = s0 - ((i % 4) + e) * w, y = h0 - (5 - Math.floor(i / 4) + e) * h;
  // pale boards would glare at full strength
  const pale = parseInt(c.slice(3, 5), 16) > 170;
  k.use(L.lit('signs', glow * (pale ? 0.7 : 1.8))).mrect(f, s0, h0, s1, h1, d + 0.08, [x, y, x + 4 * w, y + 6 * h]);
}

/** A framed picture from a single tile. */
export function picture(k: Kit, f: HeroFrame, name: string, c: Hex, s0: number, h0: number, s1: number, h1: number, d: number, glow = 0.45, frame: HeroSurface = L.FRAME) {
  if (k.far) { k.use(L.paint(c, { glow: glow * 0.5, glowColor: c })).rect(f, s0, h0, s1, h1, d); return; }
  k.use(frame).box(f, s0 - 0.15, h0 - 0.15, d - 0.4, s1 + 0.15, h1 + 0.15, d, k.near ? 63 : 61);
  k.use(L.lit(name, glow)).rect(f, s0, h0, s1, h1, d + 0.03);
}

/** Upright member whose underside slopes back into the wall. */
function skeg(k: Kit, f: HeroFrame, hw: number, h0: number, h1: number, d0: number, d1: number, cut: number) {
  k.mould(f, -hw, hw, [[d0, h0], [d1, h0 + cut], [d1, h1], [d0, h1]]);
}

function pierBody(k: Kit, f: HeroFrame, top: number, foot: number, rise: number) {
  const y0 = FASCIA - 0.5, back = RECESS - 0.5, w = 0.4;
  if (!k.near) {
    k.use(L.STONE).box(f, -HW, foot, back, HW, top, 0.35, 13);
    k.use(L.FIN_FAR).box(f, -w, y0, 0.35, w, rise, 0.75, 12);
    k.use(L.FIN).rect(f, -w, y0, w, rise, 0.75);
    return;
  }
  // granite foot with a darker plinth
  k.use(L.STONE_FOOT).box(f, -0.45, foot, -1.1, 0.45, SOF + 0.2, 0.1, 13);
  k.use(L.STEP).box(f, -0.48, foot, -1.1, 0.48, 0.45, 0.13, 29);
  // granite shaft: two cheeks either side of the dark channel that holds the fin
  k.use(L.STONE).box(f, -HW, SOF + 0.2, back, HW, top, 0.25, 45);
  for (const s of [-1, 1]) k.box(f, s < 0 ? -HW + 0.03 : 0.48, y0 + 0.1, 0.25, s < 0 ? -0.48 : HW - 0.03, top, 0.45, 45);
  k.use(L.GAP).rect(f, -0.48, y0 + 0.1, 0.48, top, 0.26);
  // the gold fin: a broad box of jointed panels, cut back underneath
  k.use(L.FIN_SIDE); skeg(k, f, w, y0, rise, 0.25, 0.8, 0.3);
  k.use(L.FIN).rect(f, -w, y0 + 0.3, w, rise, 0.81);
  // a slim uplight under the fin
  k.use({ mat: 'emissive', tint: '#8a7a60', glow: 1.2, glowColor: L.GOLD }).box(f, -0.15, y0 - 0.5, 0.25, 0.15, y0 - 0.42, 0.35, 61);
  k.contact(f, 0, -0.3, 0.12, 1.1, 1.0, 0.45);
}

/** Pier centred on the origin of `f` shifted by s. `stop` cuts the fin short under a billboard. */
export function pier(k: Kit, f: HeroFrame, s = 0, low = false, stop = 0) {
  const top = low ? LOW : TOP, rise = stop || (low ? LOWFIN : FIN);
  if (k.far) { k.use(L.FIN_FAR).rect(f, s - 0.35, FASCIA, s + 0.35, rise, 0.5); return; }
  k.inst(`pier${low ? 'L' : 'T'}${stop}`, f, s, 0, 0, (q) => pierBody(q, LOCAL, top, -0.3, rise));
}

export interface Bay {
  kind?: 'clad' | 'glass' | 'low' | 'hidden';
  /** Projects the glazing as a faceted bay window: [share of the width, projection] of its two folds. */
  bow?: [number, number, number, number];
  sign?: L.SignId; head?: L.SignId;
  room?: HeroRoom; lit?: number; rich?: boolean;
  /** What each face of the glazing mirrors, left to right. */
  look?: Look[];
}

const UPPER: Partial<Record<HeroRoom, HeroRoom>> = { shop: 'office-open', restaurant: 'meeting', cafe: 'office', lobby: 'office-open' };

export type Look = 'dark' | 'dark2' | 'sky' | 'mix' | 'film';
const BAKED: Record<Look, string> = { dark: 'gdark', dark2: 'gdark2', sky: 'gsky', mix: 'gmix', film: 'gfilm' };

/** Glazing between two points: separate lights with slim mullions. */
function lights(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, seed: number, l: number, room: HeroRoom, n: number, rows = 1, recess?: [number, number], look?: Look) {
  // shop room sets ignore the reflective coating, so the upper storey borrows the office sets
  const w = L.glass(seed, l, { room: UPPER[room] ?? room });
  if (look && !k.far) {
    const name = BAKED[look], span = Math.max(s1 - s0, 7), off = ((seed * 0.37) % 1) * (span - (s1 - s0));
    k.use(L.lit(name, 0.25, { tint: look === 'sky' ? '#9fb8d0' : '#2c3436', bounce: 0.9, fill: look === 'sky' ? 1.3 : look === 'mix' ? 0.8 : 0.5 })).mrect(f, s0, h0, s1, h1, d, [s0 - off, h0, s0 - off + span, h1]);
  } else if (!k.near) { k.pane(f, s0, h0, s1, h1, d, { ...w, bars: [n, rows], frameColor: '#2e3236' }); return; }
  else if (recess) k.pane(f, s0, h0, s1, h1, d, { ...w, bars: [n, rows], frameColor: '#2e3236', grade: { ...w.grade, bar: 0.06, recess } });
  else {
    const m = (s1 - s0) / n, r = (h1 - h0) / rows;
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) k.pane(f, s0 + i * m, h0 + j * r, s0 + (i + 1) * m, h0 + (j + 1) * r, d, { ...w, crop: [i / n, j / rows, (i + 1) / n, (j + 1) / rows] });
  }
  if (!k.near) return;
  const m = (s1 - s0) / n, r = (h1 - h0) / rows;
  k.use(L.FRAME);
  for (let i = 1; i < n; i++) k.box(f, s0 + i * m - 0.035, h0, d, s0 + i * m + 0.035, h1, d + 0.06, 13);
  for (let j = 1; j < rows; j++) k.box(f, s0, h0 + j * r - 0.035, d, s1, h0 + j * r + 0.035, d + 0.06, 49);
  k.box(f, s0, h0, d, s1, h0 + 0.06, d + 0.05, 17); k.box(f, s0, h1 - 0.07, d, s1, h1, d + 0.05, 33);
}

/** Horizontal band between the piers with a fine chamfer on both edges. */
function band(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, back: number, surf: HeroSurface, top = true) {
  k.use(surf);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, d); return; }
  const c = 0.03;
  k.rect(f, s0, h0 + c, s1, h1 - c, d);
  k.use(L.TRIM).mould(f, s0, s1, [[d - c, h0], [d, h0 + c]], 0.001, 0.001);
  k.mould(f, s0, s1, [[d, h1 - c], [d - c, h1]], 0.001, 0.001);
  if (top) k.use(L.BAND).flat(f, s0, s1, back, d - c, h1);
  k.use(L.UNDER).flat(f, s0, s1, back, d - c, h0, true);
}

/** Spandrel panels in the plane of the glazing, one per light. */
function spandrel(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, n: number) {
  k.use(L.SPAN).rect(f, s0, FASCIA, s1, SILL, d);
  if (!k.near) return;
  const m = (s1 - s0) / n;
  k.use(L.FRAME);
  for (let i = 1; i < n; i++) k.box(f, s0 + i * m - 0.03, FASCIA, d, s0 + i * m + 0.03, SILL, d + 0.04, 1);
}

/** Angular bay window. */
function bow(k: Kit, f: HeroFrame, s0: number, s1: number, seed: number, l: number, [u0, o0, u1, o1]: [number, number, number, number], look: Look[] = ['dark']) {
  const w = s1 - s0, pts: [number, number][] = [[s0, -0.2], [s0 + w * u0, o0], [s0 + w * u1, o1], [s1, -0.2]];
  const R = pts.map(([s, d]) => Q(f, s, d));
  for (let i = 0; i < 3; i++) {
    const g = F(R[i], R[i + 1]), n = Math.max(1, Math.round(g.len / 2.2)), e = k.near ? 0.03 : 0;
    band(k, g, -e, g.len + e, SOF, FASCIA, 0.12, -0.5, L.FASCIA);
    spandrel(k, g, 0, g.len, -0.04, n);
    lights(k, g, 0, g.len, SILL, HEAD, -0.04, seed + i * 7, l, 'restaurant', n, 1, undefined, look[Math.min(i, look.length - 1)]);
    band(k, g, -e, g.len + e, HEAD, CLAD, 0.06, -0.5, L.BAND_J);
  }
  k.use(L.ROOF).cap(R, CLAD - 0.01);
  k.use(L.CEIL).cap(R, SOF + 0.01, true);
}

export function bay(k: Kit, f: HeroFrame, a: number, b: number, o: Bay, seed: number) {
  const kind = o.kind ?? 'clad', low = kind === 'low', top = low ? LOW : TOP, beam = low ? LOW - 1.4 : BEAM;
  const s0 = a + HW, s1 = b - HW, w = s1 - s0, r = new Rng(seed * 31 + 7);
  const l = o.lit ?? r.pick([0.3, 0.35, 0.4, 0.45]), room = o.room ?? r.pick<HeroRoom>(['shop', 'restaurant', 'cafe', 'office']);
  const n = Math.max(2, Math.round(w / 2.4));
  const cladName = w < 5.5 ? 'clad5' : w > 8.6 ? 'clad9' : 'clad7';
  const field = (name: string, c: Hex, h0: number, h1: number, d: number) => {
    if (k.far) { k.use(L.paint(c, { rough: 0.6 })).rect(f, a, h0, b, h1, 0); return; }
    k.use(L.tile(name, { tint: c, bounce: 0.4, sculpt: k.near ? { tile: name, recess: [0.6, 0.6] } : name })).rect(f, s0, h0, s1, h1, d);
  };
  if (k.far) {
    k.use(L.BAND).rect(f, a, SOF, b, SILL);
    if (o.sign) board(k, f, o.sign, s0, SOF + 0.1, s1, FASCIA, 0);
    k.pane(f, a, SILL, b, HEAD, 0, L.glass(seed, 0.35, { cell: [b - a, HEAD - SILL], litShare: 0.6 }));
    k.use(L.BAND).rect(f, a, HEAD, b, CLAD); k.rect(f, a, beam, b, top);
    if (kind === 'glass' || low) k.pane(f, a, CLAD, b, beam, 0, L.glass(seed, 0.3, { cell: [b - a, 4.5], litShare: 0.4, frame: [0.15, 0.1], frameColor: L.BEAMC }));
    else field('', L.CLADC, CLAD, beam, 0);
    return;
  }
  // LOD1 keeps the same depths on the faces the route sees, so the shadow proxy stays behind them
  const deep = k.near || !!o.rich;
  const D = deep ? OUTD : 0, G = deep ? GLAZE : 0, C = deep ? RECESS : 0;
  const e0 = k.near ? s0 - 0.1 : a, e1 = k.near ? s1 + 0.1 : b;
  // lower storey
  if (o.bow) { bow(k, f, s0 - 0.1, s1 + 0.1, seed, l, o.bow, o.look); k.use(L.BAND).rect(f, e0, SOF, e1, CLAD, -0.25); k.flat(f, e0, e1, C, -0.25, CLAD); }
  else {
    band(k, f, e0, e1, SOF, FASCIA, D, -0.6, L.FASCIA);
    spandrel(k, f, e0, e1, G, n);
    lights(k, f, e0, e1, SILL, HEAD, G, seed, l, room, n, 1, [0.4, 0.3], o.look?.[0]);
        band(k, f, e0, e1, HEAD, CLAD, D - 0.1, C - 0.05, L.BAND_J);
    if (k.near) { k.use(L.CHEEK); k.jamb(f, s0 + 0.02, FASCIA, HEAD, G, D, 1); k.jamb(f, s1 - 0.02, FASCIA, HEAD, G, D, -1); }
    if (!k.near && deep) k.use(L.BAND).flat(f, e0, e1, C, D - 0.1, CLAD);
  }
  if (o.sign && !o.bow) board(k, f, o.sign, s0 + 0.1, SOF + 0.08, s1 - 0.1, FASCIA - 0.08, D);
  if (o.head) { const hw = Math.min(w - 0.8, 4.6), c = (s0 + s1) / 2; board(k, f, o.head, c - hw / 2, HEAD + 0.12, c + hw / 2, CLAD - 0.12, D - 0.15, 0.4); }
  // upper field
  if (kind === 'glass' || low) {
    const m = low ? 0 : 0.5, rows = low ? 4 : 6;
    if (m) { k.use(L.CLAD_FAR); k.rect(f, e0, CLAD, s0 + m, beam, D - 0.1); k.rect(f, s1 - m, CLAD, e1, beam, D - 0.1); if (k.near) { k.use(L.CHEEK); k.jamb(f, s0 + m, CLAD, beam, C, D - 0.1, 1); k.jamb(f, s1 - m, CLAD, beam, C, D - 0.1, -1); } }
    const g0 = s0 + m, g1 = s1 - m;
    if (k.near) {
      const half = (CLAD + beam) / 2;
      lights(k, f, g0, g1, CLAD, half, C, seed + 100, l, 'office-open', 4, rows / 2);
      lights(k, f, g0, g1, half, beam, C, seed + 200, r.pick([0.25, 0.3, 0.35]), 'office-open', 4, rows / 2);
      k.use(L.FRAME).box(f, g0, half - 0.08, C, g1, half + 0.08, C + 0.1, 49);
    } else k.pane(f, low ? a : g0, CLAD, low ? b : g1, beam, 0, L.glass(seed, 0.35, { cell: [b - a, (beam - CLAD) / 2], litShare: 0.4, bars: [4, 2], frameColor: '#3a3e42' }));
  } else if (kind === 'hidden') k.use(L.CLAD_FAR).rect(f, e0, CLAD, e1, beam, C);
  else field(cladName, L.CLADC, CLAD, beam, C);
  // parapet beam
  band(k, f, e0, e1, beam, top, D + 0.05, RECESS - 0.4, L.PARAPET);
  if (!k.near && deep) k.use(L.CHEEK).flat(f, e0, e1, C, D + 0.05, beam, true);
  if (k.near) {
    const bk = RECESS - 0.4;
    k.use(L.CHEEK).quad(k.p(f, e1, top - 0.8, bk), k.p(f, e0, top - 0.8, bk), k.p(f, e0, top, bk), k.p(f, e1, top, bk));
    // coated cheeks lining the recess
    if (kind === 'clad') {
      k.use(L.CHEEK);
      k.box(f, s0 - 0.1, CLAD, C, s0 + 0.16, beam, D - 0.1, 9);
      k.box(f, s1 - 0.16, CLAD, C, s1 + 0.1, beam, D - 0.1, 5);
      // downlights under the beam and a flashing over the head band
      const lamps = Math.max(2, Math.round(w / 2.2));
      for (let i = 0; i < lamps; i++) {
        const x = s0 + (w * (i + 0.5)) / lamps;
        k.use(L.FRAME).box(f, x - 0.14, beam - 0.14, C + 0.5, x + 0.14, beam, C + 0.72, 33);
        k.use(L.LAMP).flat(f, x - 0.1, x + 0.1, C + 0.54, C + 0.68, beam - 0.15, true);
      }
      k.use(L.TRIM).box(f, s0, CLAD, C, s1, CLAD + 0.08, C + 0.1, 17);
    }
  }
}

/** Slatted pergola over the roof edge behind a bay. */
export function pergola(k: Kit, f: HeroFrame, a: number, b: number, low = false) {
  if (k.far) return;
  const top = low ? LOW : TOP, y = (low ? LOWFIN : FIN) - 0.9, depth = 6, slope = 0.8;
  const at = (s: number, d: number, up = 0): Vec3 => k.p(f, s, y + up + (slope * -d) / depth, d);
  const beamAlong = (s: number) => {
    const p = (ds: number, d: number, up: number) => at(s + ds, d, up);
    const t: Vec3 = [f.t[0], 0, f.t[1]];
    k.quadT(p(-0.12, 0.3, -0.35), p(-0.12, -depth, -0.35), p(-0.12, -depth, 0), p(-0.12, 0.3, 0), [-t[0], 0, -t[2]]);
    k.quadT(p(0.12, 0.3, -0.35), p(0.12, -depth, -0.35), p(0.12, -depth, 0), p(0.12, 0.3, 0), t);
    k.quadT(p(-0.12, 0.3, -0.35), p(0.12, 0.3, -0.35), p(0.12, -depth, -0.35), p(-0.12, -depth, -0.35), [0, -1, 0]);
    k.quadT(p(-0.12, 0.3, 0), p(0.12, 0.3, 0), p(0.12, -depth, 0), p(-0.12, -depth, 0), [0, 1, 0]);
  };
  k.use(L.PERGOLA);
  beamAlong(a);
  if (k.near) k.box(f, a - 0.12, top - 1, -depth, a + 0.12, y + slope, -depth + 0.24, 15);
  const n = k.near ? 9 : 3;
  for (let i = 0; i < n; i++) {
    const d = -0.2 - ((depth - 0.4) * i) / (n - 1), h = y + (slope * -d) / depth;
    k.box(f, a, h, d - (k.near ? 0.3 : 0.8), b, h + 0.1, d, k.near ? (low ? 49 : 51) : 49);
  }
}
