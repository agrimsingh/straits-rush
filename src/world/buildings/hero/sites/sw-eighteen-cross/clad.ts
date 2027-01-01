// The 2025 cladding: green ribs over slatted timber-look infill that rolls under into the soffit.
import { Rng } from '../../../core/geom';
import type { Vec3 } from '../../../core/types';
import { LOCAL } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { Q, roll } from './kit';
import type { Hole, Kit, Prof } from './kit';
import { LAY } from './layout';
import * as L from './look';
import { DECK, HI, LO, SOF, SOF_HI, TOP } from './plan';
import { lit, photoRoom, repOf, room, stretch, sweep, trect, twall, uvMap } from './skin';
import type { Map1 } from './skin';
import { arcV, clamp01, ease, even, scale, steps, tapered } from './stripes';
import type { Stripes } from './stripes';
import { TUNE } from './tune';

export const PIER = 0.74; // half width of the green pier between bays
const MARGIN = TUNE.margin, PITCH = TUNE.pitch, FULL = TUNE.fill, TIP = 0.03;
const SLAT: [number, number] | undefined = TUNE.slat > 0 ? [0.13, TUNE.slat] : undefined;

/** 'two' rows of windows, 'west' the same with a taller skirt, 'one' upper row over a low soffit, 'high' upper row over the tall undercroft. */
export type Kind = 'two' | 'west' | 'one' | 'high';
interface Spec { sof: number; r: number; wins: [number, number][]; taper: [number, number] }
const SPEC: Record<Kind, Spec> = {
  two: { sof: SOF, r: TUNE.roll, wins: [LO, HI], taper: [11.6, 15.6] },
  west: { sof: 4.0, r: TUNE.roll, wins: [[7.6, 11.0], HI], taper: [12.6, 16.2] },
  one: { sof: SOF, r: TUNE.roll, wins: [HI], taper: [10.5, 15.0] },
  high: { sof: SOF_HI, r: 1.6, wins: [HI], taper: [12.6, 16.0] },
};
export interface Bay {
  kind: Kind;
  w: number;
  /** Depth the soffit runs back. */
  back: number;
  panes?: number;
  taper?: [number, number];
  /** No modelled ribs on faces seen less. */
  lite?: boolean;
  /** One narrow light in place of the full window. */
  slot?: boolean;
  /** Textured cladding baked for this bay. */
  skin?: Skin;
}
export type Skin = keyof typeof LAY.BAYS;
export const soffitOf = (k: Kind) => SPEC[k].sof;

/** Nearly straight taper of the timber spikes. */
export const spike = (h: number, a: number, b: number, full = FULL, tip = TIP) => { const t = clamp01((h - a) / (b - a)); return tip + (full - tip) * (1 - (0.75 * t + 0.25 * ease(t))); };

const holesOf = (b: Bay, s: number): Hole[] => {
  const a = s + PIER + MARGIN, c = s + b.w - PIER - MARGIN;
  return SPEC[b.kind].wins.map(([h0, h1]): Hole => (b.slot ? [a, h0, a + 1.7, h1] : [a, h0, c, h1]));
};

/** Recessed ribbon window of separate panes. */
export function windowAt(k: Kit, f: HeroFrame, o: Hole, panes: number, w: HeroWindow, seed: number, out = 0.05) {
  const [s0, h0, s1, h1] = o, d = -TUNE.recess, r = new Rng(seed);
  k.use(L.GREEN_IN).reveal(f, s0, h0, s1, h1, d, out);
  const pw = (s1 - s0) / panes;
  for (let i = 0; i < panes; i++) {
    const bl = w.blind ?? (r.chance(0.15) ? 0.4 : 0);
    k.pane(f, s0 + i * pw, h0, s0 + (i + 1) * pw, h1, d, bl ? { ...w, blind: bl } : w);
  }
  k.use(L.FRAME);
  for (let i = 1; i < panes; i++) k.box(f, s0 + i * pw - 0.035, h0, d, s0 + i * pw + 0.035, h1, d + 0.1, 13);
  k.box(f, s0, h0, d, s1, h0 + 0.06, d + 0.05, 17); k.box(f, s0, h1 - 0.06, d, s1, h1, d + 0.05, 33);
  k.rect(f, s0, h0, s0 + 0.06, h1, d + 0.02); k.rect(f, s1 - 0.06, h0, s1, h1, d + 0.02);
  // slim projecting sill
  k.use(L.BRONZE).mould(f, s0 - 0.03, s1 + 0.03, [[0, h0 - 0.1], [out + 0.1, h0 - 0.1], [out + 0.1, h0 - 0.05], [0, h0]]);
  if (panes > 1 && r.chance(0.6)) {
    // the louvred vent panel that sits in one light of many windows
    const i = r.chance(0.5) ? 0 : panes - 1, a = s0 + i * pw + 0.1, b = a + Math.min(1.2, pw - 0.2);
    k.use(L.paint('#7e8184', { rough: 0.5, metal: 0.3 })).box(f, a, h0 + 0.1, d, b, h0 + 0.8, d + 0.05);
    k.use(L.LOUVRE).rect(f, a + 0.08, h0 + 0.18, b - 0.08, h0 + 0.72, d + 0.06);
    k.use(L.FRAME).box(f, s0 + i * pw, h0 + 0.88, d, s0 + (i + 1) * pw, h0 + 0.94, d + 0.06, 49);
  }
}

/** Shallow modelled ribs over the textured cladding, dropped by the renderer once too fine to draw. */
function ribs(k: Kit, f: HeroFrame, prof: Prof, s0: number, n: number, p: number, sh: (h: number) => number, off: number) {
  if (TUNE.rib <= 0) return;
  k.use(L.RIB);
  for (let i = 0; i <= n; i++) {
    const c = s0 + i * p;
    k.rib(f, prof, (j) => { const g = (p * (1 - sh(prof[j][1]))) / 2; return [i ? c - g : c, i < n ? c + g : c]; }, off + TUNE.rib, true, 0, L.RIB_FLANK, off);
  }
}

export interface BayLight { lit?: number[]; kelvin?: number; seed: number }
const OFF = 0.05;

/** Rolled skirt, slatted field, taper and upper field of one run of cladding. */
export function cladding(k: Kit, f: HeroFrame, s0: number, s1: number, sof: number, r: number, back: number, [a, e]: [number, number], holes: Hole[], glow = TUNE.clad) {
  const n = Math.max(1, Math.round((s1 - s0) / PITCH)), p = (s1 - s0) / n, two = holes.length > 1;
  const seen = FULL * TUNE.seen, dim = TUNE.far;
  const stop = two ? holes[0][1] : a, from = two ? holes[0][3] : a;
  const low = L.clad(sof, TUNE.fall, glow), up = two ? L.clad(from, TUNE.fall * 0.85, glow * TUNE.upper) : low;
  const far = (S: Stripes, m = 1, cross?: [number, number]): Stripes => ({ ...S, cross, base: { ...S.base, glow: Math.round((S.base.glow ?? 0) * dim * m * 1000) / 1000 } });
  const prof = roll(sof, r, -back, stop, k.near ? 7 : 3), V = arcV(prof);
  // light pools unevenly across the bay
  const G = k.near && n >= 8 ? 4 : 1, lv = G > 1 ? [-1, 1, -0.35, 0.55].map((q) => 1 + q * TUNE.pool) : [1];
  const sh = (h: number) => spike(h, a, e);
  for (let g = 0; g < G; g++) {
    const i0 = Math.round((g * n) / G), i1 = Math.round(((g + 1) * n) / G), x0 = s0 + i0 * p, x1 = s0 + i1 * p;
    even(k, f, far(low, lv[g], SLAT), seen, prof, s0, x0, x1, p, OFF, V);
    if (from < a) even(k, f, far(up, lv[g], SLAT), seen, [[0, from], [0, a]], s0, x0, x1, p, OFF, [from, a]);
    tapered(k, f, far(up, lv[g]), s0, x0, x1, a, e, p, (h) => sh(h) * TUNE.seen, k.near ? 16 : 4, OFF, L.fade);
  }
  // the ribs carry on above the taper as fine seams in step with the channels below
  const UK = 0.45, seam: Stripes = { base: { ...L.GREEN, tint: scale(L.GREENC, 1 / (1 - UK * (1 - TUNE.seam))) }, k: UK };
  const R = (l: number, lo: number, r2: number, hi: number) => { if (hi - lo > 1e-3) even(k, f, seam, TUNE.seam, [[0, lo], [0, hi]], s0, l, r2, p, OFF, [lo, hi]); };
  if (two) { const [l, lo, r2, hi] = holes[0]; R(s0, lo, l, hi); R(r2, lo, s1, hi); }
  let y = e;
  for (const [l, lo, r2, hi] of holes) { if (hi <= e) continue; R(s0, y, s1, lo); R(s0, lo, l, hi); R(r2, lo, s1, hi); y = hi; }
  R(s0, y, s1, TOP);
}

const PANELS: HeroSurface = { mat: 'paint', tint: L.GREENC, sculpt: 'panels', bounce: 0.2 };

/** Textured cladding: slatted timber between fine ribs, lit in soft pools from a few fixtures. */
function skinned(k: Kit, f: HeroFrame, s0: number, s1: number, skin: Skin, holes: Hole[], glow: number, shift: number) {
  const B = LAY.BAYS[skin], tile = `bay_${skin}` as const, v1 = LAY.TILES[tile][2];
  const n = Math.max(2, Math.round((s1 - s0) / TUNE.pitch / 2) * 2), p = (s1 - s0) / n, rep = p * LAY.CELLS;
  const M = repOf(tile, s0 - shift * p, rep), two = holes.length > 1;
  const prof = roll(B.sof, B.r, -B.back, two ? holes[0][1] : v1, 8), V = arcV(prof);
  k.use(lit(tile, glow, TUNE.wash, { mat: 'timber', tint: L.WOODC }));
  sweep(k, f, prof, s0, s1, M, V, OFF);
  if (two) twall(k, f, s0, holes[0][1], s1, v1, OFF, M, holes);
  const P: Map1 = { u: (s) => ((s - s0) / rep) * LAY.TILES.panels[0], v: (h) => h };
  k.use(PANELS); twall(k, f, s0, v1, s1, TOP, OFF, P, holes);
  const sh = (h: number) => Math.max(0.08, spike(h, B.a, B.b, LAY.FULL, 0));
  const stop = B.a + (B.b - B.a) * 0.7;
  if (two) {
    ribs(k, f, prof.slice(1), s0, n, p, () => LAY.FULL, OFF);
    ribs(k, f, [holes[0][3] + 0.04, ...steps(B.a, stop, 3)].map((h): [number, number] => [0, h]), s0, n, p, sh, OFF);
  } else ribs(k, f, roll(B.sof, B.r, -B.back, stop, 8, steps(B.a, stop, 3)).slice(1), s0, n, p, sh, OFF);
}

function buildBay(k: Kit, f: HeroFrame, b: Bay, seed: number) {
  const S = SPEC[b.kind], s0 = PIER, s1 = b.w - PIER, holes = holesOf(b, 0);
  if (b.skin) skinned(k, f, s0, s1, b.skin, holes, TUNE.skin * (b.kind === 'high' ? 0.8 : 1), (seed % 4) * 2);
  else cladding(k, f, s0, s1, S.sof, S.r, b.back, b.taper ?? S.taper, holes, b.kind === 'high' ? TUNE.clad * 0.8 : TUNE.clad);
  if (!b.lite) {
    k.use(L.LAMP);
    const rows = b.back > 5 ? 2 : 1;
    for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) {
      const s = s0 + ((i + 0.5 + j * 0.3) * (s1 - s0)) / 4.2, d = -(S.r + ((b.back - S.r) * (j + 0.5)) / rows);
      k.flat(f, s - 0.07, s + 0.07, d - 0.25, d + 0.25, S.sof - OFF - 0.02, true);
    }
  }
  holes.forEach((o, i) => windowAt(k, f, o, b.slot ? 1 : b.panes ?? 4, L.glass(seed + i), seed * 3 + i, OFF));
  if (b.slot) k.use(L.FRAME).box(f, holes[0][0], holes[0][1] + 1.0, -TUNE.recess, holes[0][2], holes[0][1] + 1.06, -TUNE.recess + 0.08, 49);
}

export function bay(k: Kit, f: HeroFrame, s: number, b: Bay, o: BayLight) {
  const lv = (i: number) => (o.lit?.[i] ?? 0) * TUNE.win, S = SPEC[b.kind], panes = b.slot ? 1 : b.panes ?? 4;
  const T: [number, number] = b.skin ? [LAY.BAYS[b.skin].a, LAY.BAYS[b.skin].b] : b.taper ?? S.taper;
  if (k.near) {
    const v = o.seed % 3, key = `bay-${b.kind}-${b.w.toFixed(2)}-${b.back}-${panes}-${T.join('-')}-${b.skin ?? ''}-${b.lite ? 1 : 0}-${b.slot ? 1 : 0}-${v}`;
    k.inst(key, f, s, 0, 0, (q) => buildBay(q, LOCAL, b, 11 + v * 5), {
      win: (_w, i) => {
        const row = Math.floor(i / panes), l = lv(row);
        // one tenant's run of panes is lit
        const on = l > 0 && (panes < 3 || ((i % panes) + o.seed) % 5 < 3);
        return { lit: on ? l * (i % 2 ? 1 : 0.8) : 0, seed: o.seed * 2 + row, kelvin: o.kelvin ?? 3200 };
      },
    });
    return;
  }
  const holes = holesOf(b, s);
  if (k.far) {
    const mid = T[0] + (T[1] - T[0]) * 0.45;
    k.use(L.MIX_FAR).rect(f, s, S.sof, s + b.w, mid);
    k.use(L.GREEN_FAR).wall(f, s, mid, s + b.w, TOP, 0, holes);
  } else cladding(k, f, s + PIER, s + b.w - PIER, S.sof, S.r, b.back, T, holes);
  holes.forEach((h, i) => {
    const w = L.glass(o.seed * 2 + i, lv(i), { kelvin: o.kelvin ?? 3200, bars: [panes, 1], frameColor: '#2f3233', grade: { gain: 1.1, chroma: 0.3, bar: 0.08 } });
    const d = k.far ? 0 : OFF;
    if (lv(i) > 0 && panes > 2) {
      // keep the lit share of the near model
      const m = h[0] + ((h[2] - h[0]) * 3) / panes;
      k.pane(f, h[0], h[1], m, h[3], d, { ...w, bars: [3, 1] }); k.pane(f, m, h[1], h[2], h[3], d, { ...w, lit: 0, bars: [panes - 3, 1] });
    } else k.pane(f, h[0], h[1], h[2], h[3], d, w);
  });
}

const INLAY = lit('inlay', TUNE.inlay, '#ffa860', { mat: 'timber', tint: L.WOODC });

export interface PierOpts { hw?: number; rake?: number; side?: -1 | 0 | 1; flare?: [number, number]; foot?: number }

/** Green pier on a column line: two cheeks either side of a timber inlay that flares at its foot, traced in amber light. */
export function pier(k: Kit, f: HeroFrame, s: number, sof: number, back: number, o: PierOpts = {}) {
  const hw = o.hw ?? PIER, side = o.side ?? 0, a = side > 0 ? s : s - hw, c = side < 0 ? s : s + hw, d = TUNE.pier;
  const rake = o.rake ?? 0; // how far the foot stands back
  if (k.far) { k.use(L.GREEN_FAR).rect(f, a, 0, c, sof, 0); k.use({ ...L.LED, glow: TUNE.led * 0.5 }).rect(f, (a + c) / 2 - 0.15, 0, (a + c) / 2 + 0.15, TOP, 0.08); return; }
  const mid = (a + c) / 2, deep = Math.max(back, 1.2);
  const knee = sof - 0.4, foot = -rake;
  const P: Prof = !rake ? [[d, -0.2], [d, sof]] : [[foot, -0.2], ...steps(0, 1, k.near ? 8 : 3).map((t): [number, number] => [foot + (d - foot) * ease(t), knee * (0.2 + 0.8 * t)]), [d, sof]];
  const th = rake ? 0.7 : Math.min(deep, TUNE.shaft);
  const dAt = (h: number) => { for (let i = 1; i < P.length; i++) if (h <= P[i][1]) return P[i - 1][0] + ((P[i][0] - P[i - 1][0]) * (h - P[i - 1][1])) / (P[i][1] - P[i - 1][1]); return d; };
  const flare = Math.min((c - a) * 0.42, (o.foot ?? TUNE.foot) * (side ? 0.6 : 1)), thin = 0.08, [f0, f1] = o.flare ?? [3.4, 6.8];
  // a long concave sweep, like the neck of a bottle
  const wid = (h: number) => thin + (flare - thin) * (1 - clamp01((h - f0) / (f1 - f0))) ** 1.5;

  // deep stone web behind a raking blade
  const web = foot - 1.9;
  if (rake) {
    k.use(L.STONE_IN);
    for (const [x, dir] of [[a + 0.08, -1], [c - 0.08, 1]] as const) for (let i = 0; i + 1 < P.length; i++)
      k.quadT(k.p(f, x, P[i][1], P[i][0] - 0.7), k.p(f, x, P[i][1], web), k.p(f, x, P[i + 1][1], web), k.p(f, x, P[i + 1][1], P[i + 1][0] - 0.7), [f.t[0] * dir, 0, f.t[1] * dir]);
    k.quadT(k.p(f, a + 0.08, -0.2, web), k.p(f, c - 0.08, -0.2, web), k.p(f, c - 0.08, sof, web), k.p(f, a + 0.08, sof, web), [-f.n[0], 0, -f.n[1]]);
  }
  if (deep > th) { k.use(L.GREEN_IN); k.jamb(f, a, sof - 0.1, sof + 2.0, -deep, 0.02, -1); k.jamb(f, c, sof - 0.1, sof + 2.0, -deep, 0.02, 1); }

  const bev = k.near ? 0.05 : 0;
  for (const [x, dir] of [[a, -1], [c, 1]] as const) {
    k.use(L.GREEN_SIDE);
    for (let i = 0; i + 1 < P.length; i++)
      k.quadT(k.p(f, x, P[i][1], P[i][0] - bev), k.p(f, x, P[i][1], P[i][0] - th), k.p(f, x, P[i + 1][1], P[i + 1][0] - th), k.p(f, x, P[i + 1][1], P[i + 1][0] - bev), [f.t[0] * dir, 0, f.t[1] * dir]);
    k.use(L.GREEN_J).jamb(f, x, sof, TOP, -0.3, d - bev, dir);
  }
  if (!rake) k.quad(k.p(f, c, -0.2, d - th), k.p(f, a, -0.2, d - th), k.p(f, a, sof, d - th), k.p(f, c, sof, d - th));

  const low = [0.1, ...steps(f0, f1, k.near ? 10 : 3)], nLow = low.length;
  const hs = [...low, ...P.map((q) => q[1]).filter((h) => h > f1 + 0.05 && h < sof), TOP], Qp: Prof = hs.map((h) => [dAt(h), h]);
  const W = hs.map(wid), Lq = Qp.slice(0, nLow), up = hs.slice(nLow - 1);

  k.use(INLAY); stretch(k, f, Lq, (i) => [mid - W[i], mid + W[i]], (i) => low[i] / f1, 0.01);
  // a raised core keeps the stem unbroken from along the street
  k.use(L.LED).rib(f, up.map((h): [number, number] => [dAt(h), h]), () => [mid - thin, mid + thin], 0.04, true, 0, undefined, 0);
  if (!k.near) { k.use(L.GREEN_J).band(f, Qp, () => [a, c]); return; }

  k.use(L.GREEN).flat(f, a, c, -0.3, d, TOP);
  k.use(L.GREEN_J).band(f, Qp, () => [a + bev, c - bev], 0, 0.1);
  for (const sd of [-1, 1] as const) {
    const outer = sd < 0 ? a : c, inner = outer - sd * bev;
    const A = Qp.map(([q, h]) => k.p(f, outer, h, q - bev)), B = Qp.map(([q, h]) => k.p(f, inner, h, q));
    const n: Vec3 = [(f.n[0] + f.t[0] * sd) * 0.707, 0, (f.n[1] + f.t[1] * sd) * 0.707];
    k.use(L.GREEN); k.strip(A, B, Qp.map(() => n), hs.map((h) => [0, h]), hs.map((h) => [0.1, h]));
    k.use(L.LED).band(f, Lq, (i) => { const x = mid + sd * W[i]; return sd < 0 ? [x - 0.01, x + 0.06] : [x - 0.06, x + 0.01]; }, 0.025);
  }
  k.contact(f, mid, foot - th / 2, 0.2, hw + 0.8, th / 2 + 0.8, 0.5);
}

/** Coping and inner parapet along a run. */
export function coping(k: Kit, f: HeroFrame, s0: number, s1: number) {
  if (k.far) return;
  k.use(L.GREEN).flat(f, s0, s1, -0.5, OFF + 0.04, TOP);
  k.use(L.PLANT).quad(k.p(f, s1, DECK, -0.5), k.p(f, s0, DECK, -0.5), k.p(f, s0, TOP, -0.5), k.p(f, s1, TOP, -0.5));
}

/** Closes the end of a run where the soffit height changes: glazing on both levels under the canopy, facing +t. */
export function cheek(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, back: number, look: string) {
  // frame on the cheek itself, running from the street inward
  const g: HeroFrame = { o: Q(f, s, OFF), t: [-f.n[0], -f.n[1]], n: [f.t[0], f.t[1]], len: back + OFF };
  const L0 = g.len, beam = h0 + 0.7;
  k.use(L.GREEN_IN).rect(g, 0, h0, L0 + 1.6, h1 + 1.6);
  if (!k.near) { k.pane(g, 1.0, 0, L0, h0, 0, L.shopGlass(71, 0.5, { room: 'shop', bars: [3, 1], frameColor: '#2f3233' })); return; }
  k.use(L.GREEN_SIDE).rect(g, 0, 0, 0.9, h0);
  const o: Hole = [1.1, 0.2, L0 - 0.2, h0 - 0.05];
  k.use(L.STONE_IN).wall(g, 0.9, 0, L0, h0, 0, [o]);
  // glazed return of the neighbouring unit
  photoRoom(k, g, o, 0, 0.6, room(look, 1.0, '#fff0e0'), false, 0.5);
  k.use(L.CLEAR).rect(g, ...o, 0.03);
  k.use(L.FRAME);
  for (let i = 0; i <= 3; i++) { const x = o[0] + ((o[2] - o[0]) * i) / 3; k.box(g, x - 0.03, o[1], 0.03, x + 0.03, o[3], 0.1, 13); }
  k.box(g, o[0], 3.1, 0.03, o[2], 3.16, 0.1, 49);
  k.use(L.STONE).box(g, 0.5, h0, 0, L0, beam, 0.25, 61);
  k.use(L.LAMP); for (const x of [2.2, 3.8, 5.4]) k.flat(g, x - 0.25, x + 0.25, 0.1, 0.2, h0 - 0.02, true);
  // dim glazing of the mezzanine
  const u0 = 0.8, u1 = L0 - 0.2;
  k.use(room('office', TUNE.mezz, '#fff0dc')); trect(k, g, u0, beam, u1, h1, 0.04, uvMap(u0, beam, u1, h1, [0.1, 0.05, 0.85, 0.95]));
  k.use(L.CLEAR).rect(g, u0, beam, u1, h1, 0.08);
  k.use(L.FRAME); for (let i = 0; i <= 4; i++) { const x = u0 + ((u1 - u0) * i) / 4; k.box(g, x - 0.03, beam, 0.04, x + 0.03, h1, 0.16, 13); }
  k.use(L.STONE).box(g, 0.5, beam, 0, u0, h1, 0.25, 13);
}
