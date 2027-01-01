// Modelled pieces of the roadside behind the race kit: planters, terraces, linkways, stalls and street furniture.
import { M, S, Xf, add, lerp, mixHex, scaleHex, up, type G, type V } from '../../../lookdev/stretch/dress/geo';
import { UP, face, type Edge, type Out } from './edge';

export interface Style {
  /** Wall of the raised beds. */
  wall: number; wallHex: number; capHex: number;
  rail: number;
  post: number; roof: number; soffit: number; trim: number;
  /** Longest single roof, where the ground behind should stay in view. */
  bay?: number;
  cloth: number[];
  /** Planting scheme: bed variants and accent shrubs. */
  beds: number[]; accents: string[];
}

const GALV = 0x8e9296;

/** Split a run into modules near `len` metres. */
export function each(a: number, b: number, len: number, fn: (u: number, v: number, i: number, n: number) => void) {
  const n = Math.max(1, Math.round((b - a) / len)), L = (b - a) / n;
  for (let i = 0; i < n; i++) fn(a + i * L, a + (i + 1) * L, i, n);
}

/** Thin upright bar seen from both sides. */
function picket(g: G, x: number, y0: number, y1: number, z = 0, w = 0.016) {
  g.quad([x - w, y0, z], [x + w, y0, z + w], [x + w, y1, z + w], [x - w, y1, z]);
  g.quad([x + w, y0, z - w], [x - w, y0, z], [x - w, y1, z], [x + w, y1, z - w]);
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** End faces of a swept block. */
function ends(E: Edge, g: G, a: number, b: number, e0: number, e1: number, y0: number, y1: number) {
  for (const [s, sg] of [[a, -1], [b, 1]] as const) { const f = E.fwd(s); face(g, E.at(s, e0, y0), E.at(s, e1, y0), E.at(s, e1, y1), E.at(s, e0, y1), [f[0] * sg, 0, f[2] * sg], 0.6, 0.95); }
}

/** Painted steel pedestrian railing standing at `e`, its foot at `y`. */
export function railing(E: Edge, a: number, b: number, e: number, y: number, hex: number, h = 1.0) {
  const g = E.o.pen();
  each(a, b, 2.4, (u, v, i, n) => {
    const [f, w] = E.mod(u, v, e, y); g.f = f; const x = w / 2;
    g.m(M.paint, hex, 0, 0.55);
    g.bx(-x, h - 0.05, -0.025, x, h, 0.025, 3); g.bx(-x, 0.12, -0.018, x, 0.16, 0.018, 3);
    g.bx(-x - 0.03, 0, -0.03, -x + 0.03, h + 0.03, 0.03, 8);
    if (i === n - 1) g.bx(x - 0.03, 0, -0.03, x + 0.03, h + 0.03, 0.03, 8);
    for (let q = -x + 0.2; q < x - 0.1; q += E.o.hi ? 0.14 : 0.22) picket(g, q, 0.16, h - 0.05);
  });
}

/** Railing across the edge, from e0 to e1 at station s. */
function crossRail(E: Edge, s: number, e0: number, e1: number, y: number, hex: number, h = 1.0) {
  const g = E.o.pen(); g.m(M.paint, hex, 0, 0.55);
  g.barW(E.at(s, e0, y + h), E.at(s, e1, y + h), 0.05); g.barW(E.at(s, e0, y + 0.5), E.at(s, e1, y + 0.5), 0.03);
  for (let e = e0; e <= e1 + 0.01; e += (e1 - e0) / Math.max(1, Math.round((e1 - e0) / 1.2))) g.barW(E.at(s, e, y), E.at(s, e, y + h), 0.05);
}

/** Two-rail guard along the front of a raised step. */
function guard(E: Edge, a: number, b: number, e: number, y: number, hex: number) {
  const g = E.o.pen(); g.m(M.paint, hex, 0, 0.55);
  each(a, b, 2.4, (u, v, i, n) => {
    g.barW(E.at(u, e, y + 0.95), E.at(v, e, y + 0.95), 0.05); g.barW(E.at(u, e, y + 0.5), E.at(v, e, y + 0.5), 0.03);
    for (const s of i === n - 1 ? [u, v] : [u]) g.barW(E.at(s, e, y), E.at(s, e, y + 0.95), 0.05);
  });
}

// ------------------------------------------------------------------ beds

export interface BedOpts { h?: number; hedge?: number; kind?: 'hedge' | 'mixed' | 'bloom' | 'tiered'; timber?: boolean; v?: number }

/** Raised planter with a jointed wall, an overhanging coping and clipped or mixed planting. */
export function planter(E: Edge, a: number, b: number, e0: number, e1: number, st: Style, o: BedOpts = {}) {
  const g = E.o.pen(), r = E.o.rng, h = o.h ?? 0.6, W = e1 - e0;
  if (W < 0.7 || b - a < 1.8) return;
  if (o.kind === 'tiered') {
    // Two steps of planting, the rear one higher.
    if (W < 2.2) return planter(E, a, b, e0, e1, st, { ...o, kind: 'bloom' });
    const m = e0 + W * 0.5, hh = o.hedge ?? 0.9;
    planter(E, a, b, e0, m, st, { ...o, h: h - 0.1, hedge: hh, kind: 'bloom' });
    planter(E, a + 0.3, b - 0.3, m + 0.02, e1, st, { ...o, h: h + 0.35, hedge: hh * 1.1, kind: 'bloom', v: (o.v ?? 0) + 1 });
    return;
  }
  const t = 0.15, wm = o.timber ? S.planks : st.wall, wc = o.timber ? 0x7a5a40 : st.wallHex, cc = o.timber ? 0x8e6e50 : st.capHex, cm = o.timber ? M.timber : M.concrete;
  E.sweep(g.m(M.concrete, 0x4e4c48), a + 0.04, b - 0.04, [[e0 + 0.05, -0.4], [e0 + 0.05, 0.1]], 3, [0.4, 0.5]);
  each(a, b, o.timber ? 2.4 : 3, (u, v) => {
    g.m(wm, scaleHex(wc, r.r(0.92, 1.05)));
    E.sweep(g, u + 0.012, v - 0.012, [[e0, 0.08], [e0, h - 0.06]], 3.1, [0.6, 0.9]);
    g.m(cm, scaleHex(cc, r.r(0.94, 1.04)));
    E.sweep(g, u + 0.008, v - 0.008, [[e0, h - 0.07], [e0 - 0.04, h - 0.07], [e0 - 0.04, h - 0.015], [e0 - 0.025, h], [e0 + t, h], [e0 + t, h - 0.1]], 3.1, [0.5, 0.85, 1, 1, 0.9, 0.6]);
  });
  g.flat(0x2a2a28, 0.9); E.sweep(g, a, b, [[e0 + 0.02, 0.08], [e0 + 0.02, h - 0.06]], 4);
  g.m(wm, scaleHex(wc, 0.95));
  E.sweep(g, a, b, [[e1 - t, h - 0.1], [e1 - t, h], [e1, h], [e1, -0.4]], 4, [0.6, 1, 1, 0.6]);
  ends(E, g, a, b, e0, e1, -0.4, h - 0.06);
  g.m(cm, cc); ends(E, g, a, b, e0 - 0.04, e1, h - 0.07, h);
  for (const [s, sg] of [[a, 1], [b, -1]] as const) face(g, E.at(s, e0, h), E.at(s + sg * t, e0, h), E.at(s + sg * t, e1, h), E.at(s, e1, h), UP);
  g.m(M.soil, 0x3e3228); E.sweep(g, a, b, [[e0 + t, h - 0.08], [e1 - t, h - 0.08]], 4, [0.6, 0.6]);
  E.foot(a, b, e0 - 0.5, e0 + 0.1, 0.35);
  sow(E, a + t, b - t, e0 + t, e1 - t, h - 0.12, st, o);
}

/** Planting inside a bed. */
export function sow(E: Edge, a: number, b: number, i0: number, i1: number, y: number, st: Style, o: BedOpts = {}) {
  const r = E.o.rng, W = i1 - i0, hh = o.hedge ?? 0.8, kind = o.kind ?? 'hedge', mid = (i0 + i1) / 2;
  if (kind === 'bloom' && W < 1.2 && W > 0.75) {
    let k = o.v ?? 0, left = 0;
    for (let s = a + 0.35; s < b - 0.3; s += r.r(0.6, 0.75)) {
      if (left-- <= 0) { k++; left = 4 + r.i(4); }
      E.o.plant(st.accents[k % st.accents.length]!, E.at(s, mid + r.r(-0.1, 0.1), y), hh * r.r(0.85, 1.1), 1.15);
    }
    return;
  }
  if (kind === 'hedge' || W < 1.2) {
    const d = Math.min(1.1, Math.max(0.6, W));
    E.row('hedge-low', a, b, W > 1.6 ? i0 + d / 2 : mid, y, hh, d, o.v ?? 0);
    if (W > 1.6) E.row('bed-layered', a + 0.2, b - 0.2, mix(i0 + d, i1, 0.5), y, hh * 1.35, Math.min(1.8, W - d + 0.3), st.beds[(o.v ?? 0) % st.beds.length]);
    return;
  }
  if (kind === 'mixed') {
    const v = st.beds[(o.v ?? r.i(4)) % st.beds.length]!;
    if (W > 2.6) {
      E.row('bed-layered', a, b, i0 + 0.8, y, hh, 1.6, v);
      E.row('bed-layered', a + 0.3, b - 0.3, i1 - 0.8, y + 0.05, hh * 1.2, 1.7, 4);
    } else E.row('bed-layered', a, b, mid, y, hh, Math.min(2, W + 0.2), v);
    return;
  }
  // Drifts of flowering shrubs over a low green front.
  E.row('hedge-low', a, b, i0 + 0.3, y, hh * 0.6, 0.6, 1);
  let k = o.v ?? r.i(st.accents.length), left = 0;
  for (let s = a + 0.4; s < b - 0.3; s += r.r(0.6, 0.8)) {
    if (left-- <= 0) { k++; left = 4 + r.i(4); }
    const sp = st.accents[k % st.accents.length]!;
    for (let e = i0 + 0.85; e < i1 - 0.05; e += 0.7) E.o.plant(sp, E.at(s + r.r(-0.2, 0.2), e + r.r(-0.12, 0.12), y), hh * r.r(0.9, 1.15) + (e - i0) * 0.1, 1.25);
  }
}

/** Raised footway slab. */
export function deck(E: Edge, a: number, b: number, e0: number, e1: number, h = 0.2, hex = 0x8e8a82, mat: number = M.paving) {
  const g = E.o.pen();
  g.m(mat, hex, 0, mat === S.slabs ? 2.4 : 0);
  E.sweep(g, a, b, [[e0, h], [e1, h]], 3, [0.85, 0.95]);
  g.m(M.concrete, 0x7e7c76);
  E.sweep(g, a, b, [[e0, -0.5], [e0, h]], 3, [0.6, 0.9]);
  E.sweep(g, a, b, [[e1, h], [e1, -0.5]], 3, [0.9, 0.6]);
  ends(E, g, a, b, e0, e1, -0.5, h);
}

/** Places to watch from behind the barrier. `fill` is the share this layer fills itself. */
export function crowd(E: Edge, a: number, b: number, e: number, h: number, rows = 2, fill = 0.5, gap = 0.75) {
  const r = E.o.rng, ph = r.r(0, 6);
  for (let k = 0; k < rows; k++) for (let s = a + 0.4 + k * 0.3; s < b - 0.35; s += r.r(0.62, 0.9)) {
    const wave = 0.85 + 0.4 * Math.sin(s * 0.5 + ph + k);
    E.slot(s, e + k * gap + r.r(-0.1, 0.15), h, r.p(fill * wave * (1 - k * 0.2)));
  }
}

/** Stepped viewing terrace: stone steps, or a timber deck on scaffold. Returns its outer edge. */
export function terrace(E: Edge, a: number, b: number, e: number, tiers: number, st: Style, o: { timber?: boolean; y?: number; fill?: number; board?: number; tread?: number; hedge?: boolean; screen?: boolean } = {}) {
  const g = E.o.pen(), y = o.y ?? 0.45, rise = 0.45, d = o.tread ?? 0.95, end = e + tiers * d, top = y + (tiers - 1) * rise;
  for (let k = 0; k < tiers; k++) {
    const e0 = e + k * d, t = y + k * rise, lo = k ? t - rise : -0.5;
    if (o.timber) {
      g.m(S.planks, 0x5e4a3a); E.sweep(g, a, b, [[e0 + 0.03, lo], [e0 + 0.03, t - 0.06]], 3, [0.55, 0.85]);
      g.m(M.timber, 0x8e7256); E.sweep(g, a, b, [[e0 + 0.03, t - 0.06], [e0, t - 0.06], [e0, t], [e0 + d + 0.03, t]], 3, [0.7, 0.9, 1, 0.9]);
      ends(E, g, a, b, e0, e0 + d, -0.5, t);
    } else {
      g.m(st.wall, scaleHex(st.wallHex, 0.95)); E.sweep(g, a, b, [[e0 + 0.03, lo], [e0 + 0.03, t - 0.08]], 3, [0.6, 0.85]);
      g.m(M.concrete, st.capHex); E.sweep(g, a, b, [[e0 + 0.03, t - 0.08], [e0, t - 0.08], [e0, t], [e0 + 0.3, t]], 3);
      g.m(M.paving, 0x8a867e); E.sweep(g, a, b, [[e0 + 0.3, t], [e0 + d + 0.03, t]], 3, [1, 0.85]);
      g.m(st.wall, st.wallHex); ends(E, g, a, b, e0, e0 + d, -0.5, t);
    }
    crowd(E, a + 0.2, b - 0.2, e0 + d * 0.5, t, 1, o.fill ?? 0.55);
  }
  if (o.timber) {
    g.m(S.planks, 0x4e3e32); E.sweep(g, a, b, [[end, top], [end, -0.5]], 3);
    // Scaffold standards and a printed skirt.
    each(a, b, 2.5, (u, v, i) => {
      const [f, w] = E.mod(u, v, e); g.f = f;
      if (o.board !== undefined && y > 0.5) g.img(E.o.img('board', o.board + Math.floor(i / 3)), 0.1, S.atlas, 0xc8c8c8).panel(-w / 2 + 0.03, 0.06, w / 2 - 0.03, y - 0.1, 0.01, 0.8, 1);
      g.metal(GALV, 0.5).bx(-w / 2 - 0.03, 0, -0.02, -w / 2 + 0.03, y + 1.0, 0.04, 12);
    });
  } else { g.m(st.wall, st.wallHex); E.sweep(g, a, b, [[end, top], [end, -0.5]], 3); }
  const rail = o.timber ? GALV : st.rail;
  railing(E, a, b, end - 0.06, top, rail);
  crossRail(E, a + 0.05, e + (tiers - 1) * d, end - 0.06, top, rail); crossRail(E, b - 0.05, e + (tiers - 1) * d, end - 0.06, top, rail);
  if (o.timber) {
    g.f = new Xf(); g.metal(GALV, 0.5);
    each(a, b, 2.5, (u, v) => { g.barW(E.at(u, e - 0.01, y + 1.0), E.at(v, e - 0.01, y + 1.0), 0.05); g.barW(E.at(u, e - 0.01, y + 0.5), E.at(v, e - 0.01, y + 0.5), 0.03); });
  }
  E.foot(a, b, e - 0.5, e + 0.1, 0.35);
  if (!o.timber && y > 0.4) guard(E, a + 0.1, b - 0.1, e + 0.08, y, st.rail);
  if (o.screen) {
    // Slatted timber screen behind the top step.
    g.f = new Xf(); g.m(M.timber, 0x7a5c44);
    for (let k = 0; k < 6; k++) { const u = top + 0.15 + k * 0.24; E.sweep(g, a + 0.2, b - 0.2, [[end + 0.02, u], [end + 0.02, u + 0.17]], 3, [0.75, 0.95]); E.sweep(g, a + 0.2, b - 0.2, [[end + 0.06, u + 0.17], [end + 0.06, u]], 3); }
  }
  if (o.hedge) {
    // A clipped hedge on the back wall closes the terrace off.
    g.f = new Xf(); g.m(st.wall, st.wallHex); E.sweep(g, a, b, [[end, top], [end, top + 0.3], [end + 0.9, top + 0.3], [end + 0.9, -0.5]], 3, [0.7, 0.9, 0.9, 0.6]);
    ends(E, g, a, b, end, end + 0.9, -0.5, top + 0.3);
    E.row('hedge-low', a + 0.1, b - 0.1, end + 0.45, top + 0.25, 1.0, 0.85, 0);
    E.strip(a, b, e, end + 0.9);
    return end;
  }
  E.strip(a, b, e, end);
  return end;
}

/** Pitched tensile canopy over a run, on a steel frame with a printed valance. */
export function sails(E: Edge, a: number, b: number, e0: number, e1: number, y: number, hex: number, board = 0, trim = 0x7a2a20) {
  const g = E.o.pen(), H = y + 2.9, m = (e0 + e1) / 2, f0 = e0 - 0.4, f1 = e1 + 0.3;
  each(a, b, 5, (u, v, i, n) => {
    g.m(S.cloth, scaleHex(hex, i % 2 ? 0.97 : 1));
    E.sweep(g, u, v, [[f0, H], [m, H + 0.7], [f1, H]], 2.5);
    E.sweep(g, u, v, [[f1, H - 0.02], [m, H + 0.68], [f0, H - 0.02]], 2.5, [0.85, 0.8, 0.85]);
    g.m(S.cloth, trim);
    E.sweep(g, u, v, [[f0, H - 0.4], [f0, H]], 2.5); E.sweep(g, u, v, [[f0 + 0.01, H], [f0 + 0.01, H - 0.4]], 2.5);
    E.sweep(g, u, v, [[f1, H], [f1, H - 0.3]], 2.5);
    const [f, w] = E.mod(u, v, f0 - 0.01, H); g.f = f;
    if (w > 3) g.img(E.o.img('board', board + i), 0.2, S.atlas, 0xd0d0d0).panel(-0.8, -0.38, 0.8, -0.02, 0.01);
    g.f = new Xf();
    for (const [s, sg] of [[u, -1], [v, 1]] as const) if ((sg < 0 && i === 0) || (sg > 0 && i === n - 1)) {
      g.m(S.cloth, hex); const A = E.at(s, f0, H), B = E.at(s, f1, H), C = E.at(s, m, H + 0.7); g.triW(A, B, C); g.triW(B, A, C);
    }
    g.metal(0xa0a4a8, 0.5);
    for (const s of i === n - 1 ? [u + 0.1, v - 0.1] : [u + 0.1]) {
      for (const e of [e0, e1]) g.barW(E.at(s, e, y - 0.6), E.at(s, e, H + 0.1), 0.09);
      g.barW(E.at(s, f0, H - 0.04), E.at(s, m, H + 0.64), 0.06); g.barW(E.at(s, f1, H - 0.04), E.at(s, m, H + 0.64), 0.06);
      g.barW(E.at(s, e0, H), E.at(s, e1, H), 0.05);
    }
  });
}

/** Open timber pergola on steel posts. */
export function pergola(E: Edge, a: number, b: number, e0: number, e1: number, y: number, st: Style, H = 3.0) {
  const g = E.o.pen(), top = y + H;
  g.m(M.paint, st.post, 0, 0.55);
  each(a + 0.2, b - 0.2, 4, (u, v, i, n) => {
    for (const s of i === n - 1 ? [u, v] : [u]) {
      for (const e of [e0 + 0.15, e1 - 0.15]) g.barW(E.at(s, e, y - 0.3), E.at(s, e, top), 0.12);
      g.barW(E.at(s, e0 - 0.3, top), E.at(s, e1 + 0.3, top), 0.1, 0.2);
    }
  });
  for (const e of [e0 + 0.15, e1 - 0.15]) E.sweep(g, a, b, [[e + 0.05, top], [e + 0.05, top - 0.2], [e - 0.05, top - 0.2], [e - 0.05, top]], 3, [0.7, 0.7, 0.7, 0.7]);
  g.m(M.timber, 0x8a6446);
  for (let s = a + 0.1; s < b; s += E.o.hi ? 0.3 : 0.45) g.barW(E.at(s, e0 - 0.35, top + 0.18), E.at(s, e1 + 0.35, top + 0.18), 0.07, 0.16);
}

// ------------------------------------------------------------------ cover

/** Covered linkway along the route: posts on plinths, beams, purlins, a fascia and a gutter. */
export function linkway(E: Edge, a: number, b: number, e0: number, w: number, y: number, st: Style, o: { benches?: boolean; fill?: number; H?: number; rail?: boolean; guard?: boolean } = {}) {
  const g = E.o.pen(), r = E.o.rng, H = y + (o.H ?? 3.1), e1 = e0 + w;
  deck(E, a, b, e0 - 0.1, e1 + 0.1, y, 0x9a968e, S.slabs);
  const ov = 0.5, f0 = e0 - ov, f1 = e1 + ov, th = 0.2, fall = 0.3;
  // Roof slab, fascia and soffit.
  g.m(M.paint, st.trim, 0, 0.6);
  E.sweep(g, a - 0.4, b + 0.4, [[f0, H], [f0, H + th]], 3);
  E.sweep(g, a - 0.4, b + 0.4, [[f1, H + th - fall], [f1, H - fall]], 3);
  g.m(M.corrugated, st.roof); E.sweep(g, a - 0.4, b + 0.4, [[f0, H + th], [f1, H + th - fall]], 3);
  g.m(M.panel, st.soffit); g.ao = 0.9;
  E.sweep(g, a - 0.4, b + 0.4, [[f1, H - fall], [f0, H]], 3);
  g.ao = 1;
  for (const [s, sg] of [[a - 0.4, -1], [b + 0.4, 1]] as const) {
    const f = E.fwd(s); g.m(M.paint, st.trim, 0, 0.6);
    face(g, E.at(s, f0, H), E.at(s, f1, H - fall), E.at(s, f1, H + th - fall), E.at(s, f0, H + th), [f[0] * sg, 0, f[2] * sg]);
  }
  const under = (e: number) => H - (fall * (e - f0)) / (f1 - f0);
  const p0 = e0 + 0.2, p1 = e1 - 0.2;
  // Longitudinal beams and purlins.
  g.m(M.paint, st.post, 0, 0.55);
  for (const e of [p0, p1]) { const u = under(e); E.sweep(g, a, b, [[e + 0.06, u], [e + 0.06, u - 0.22], [e - 0.06, u - 0.22], [e - 0.06, u]], 3, [0.6, 0.6, 0.6, 0.6]); }
  g.ao = 0.65;
  for (let k = 1; k < 4; k++) { const e = mix(p0, p1, k / 4), u = under(e); E.sweep(g, a, b, [[e + 0.03, u], [e + 0.03, u - 0.08], [e - 0.03, u - 0.08], [e - 0.03, u]], 4); }
  g.ao = 1;
  const n = Math.max(1, Math.round((b - a) / 4.5));
  for (let i = 0; i <= n; i++) {
    const s = a + 0.3 + ((b - a - 0.6) * i) / n;
    for (const e of [p0, p1]) {
      const u = under(e) - 0.2;
      g.f = E.frame(s, e, y, false);
      g.m(M.concrete, 0x8e8c86).box(0, 0, 0, 0.3, 0.25, 0.3, 8, 0.7);
      g.m(M.paint, st.post, 0, 0.55);
      g.box(0, 0.25, 0, 0.13, u - y - 0.25, 0.13, 12, 0.8);
      for (const d of [-1, 1]) if ((d * E.back > 0 ? i > 0 : i < n)) g.bar([0, u - y - 0.6, 0], [d * 0.6, u - y, 0], 0.06);
      if (e === p1 && i % 2 === 0) g.m(M.paint, 0x5a5e60).cyl(0.14, 0, -0.05, 0.045, u - y + 0.2, 6, 0.045, false);
    }
    g.f = new Xf();
    g.m(M.paint, st.post, 0, 0.55).barW(E.at(s, f0 + 0.1, under(f0) - 0.1), E.at(s, f1 - 0.1, under(f1) - 0.1), 0.1, 0.18);
    if (i < n) {
      const m = s + (b - a - 0.6) / n / 2, c = (e0 + e1) / 2;
      g.f = E.frame(m, c, under(c), false);
      g.glow(0xfff0dc, 3).bx(-0.6, -0.12, -0.07, 0.6, -0.06, 0.07, 4);
      if (o.benches && i % 2 === 1 && o.fill === undefined) {
        const q = E.frame(m, e1 - 0.6, y, false); g.f = q; bench(g);
        if (r.p(0.6)) E.o.person(q, r.r(-0.5, 0.5), 0.05, 0, r.pick(['sit', 'sitphone']), { seat: 0.45, style: 'visitor' });
      }
    }
  }
  // Wayfinding board under the near end.
  const fw = E.fwd(a); g.f = Xf.facing(E.at(a + 0.1, (e0 + e1) / 2), -fw[0], -fw[2]);
  const sw = Math.min(1.2, w / 2 - 0.3);
  g.flat(0x2a3a34).bx(-sw, H - 0.62, -0.03, sw, H - 0.3, 0.03);
  g.img(E.o.img('link'), 0.3, S.atlas, 0xd8d8d8).panel(-sw + 0.02, H - 0.6, sw - 0.02, H - 0.32, 0.035);
  if (o.rail) railing(E, a + 0.3, b - 0.3, e1 - 0.2, y, st.rail);
  if (o.guard) guard(E, a + 0.3, b - 0.3, e0 + 0.2, y, st.rail);
  if (o.fill !== undefined) crowd(E, a + 0.5, b - 0.5, e0 + 0.6, y, w > 2.6 ? 2 : 1, o.fill);
  E.strip(a, b, e0 - 0.1, e1 + 0.1);
}

// ------------------------------------------------------------------ stalls

/** Tensioned canopy panel from an eave to the apex. */
function canopy(g: G, a: V, b: V, top: V, sag: number) {
  const fn = (u: number, v: number): V => {
    const p = lerp(lerp(a, b, u), top, v * 0.999), k = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * sag + Math.sin(v * Math.PI) * sag * 0.5;
    return [p[0], p[1] - k, p[2]];
  };
  g.grid(4, 3, fn, 3, 2, true);
}

/** Event stall under a peaked marquee, facing +z. Footprint about 3.4 m square. */
export function stall(o: Out, f: Xf, i: number, st: Style) {
  const g = o.pen(f), r = o.rng, W = 1.6, H = 2.6, col = st.cloth[i % st.cloth.length]!, kind = i % 6;
  const roof = i % 3 === 2 ? mixHex(col, 0xc0bdb4, 0.3) : i % 3 === 1 ? 0xb8b2a4 : 0xc2c0b8;
  g.m(M.timber, 0x6e5a48).bx(-W - 0.1, -0.3, -W - 0.1, W + 0.1, 0.08, W + 0.1, 8, 0.7);
  for (const x of [-W, W]) for (const z of [-W, W]) {
    g.metal(0xa0a4a8, 0.5).bx(x - 0.025, 0, z - 0.025, x + 0.025, H, z + 0.025, 12);
    g.m(M.concrete, 0x7a7a76).box(x, 0.08, z, 0.3, 0.2, 0.3);
  }
  g.metal(0xa0a4a8, 0.5);
  const C: V[] = [[-W, H, W], [W, H, W], [W, H, -W], [-W, H, -W]];
  for (let k = 0; k < 4; k++) g.bar(C[k]!, C[(k + 1) % 4]!, 0.04);
  const R: V[] = C.map((c) => [c[0] * 1.06, H + 0.05, c[2] * 1.06]);
  for (let k = 0; k < 4; k++) {
    const a = R[k]!, b = R[(k + 1) % 4]!;
    g.m(S.cloth, scaleHex(roof, 0.97 + (k % 2) * 0.04)); canopy(g, a, b, [0, H + 1.5, 0], 0.18);
    g.m(S.cloth, col).quad2(up(a, -0.4), up(b, -0.4), b, a);
  }
  g.img(o.img('stall', kind), 0.15, S.atlas, 0xd0d0d0).panel(-1.1, H - 0.34, 1.1, H + 0.04, W * 1.06 + 0.01);
  for (const sd of [-1, 1]) g.in(f.at(sd * (W * 1.06 + 0.01), 0, 0, (sd * Math.PI) / 2), () => g.panel(-1.0, H - 0.33, 1.0, H + 0.03, 0));
  // Back wall and half side walls, shaded inside.
  g.ao = 0.85;
  g.m(S.cloth, 0xb8b6ae).quad2([-W, 0.1, -W], [W, 0.1, -W], [W, H, -W], [-W, H, -W]);
  g.quad2([-W, 0.1, -W], [-W, 0.1, -0.2], [-W, H, -0.2], [-W, H, -W]);
  g.img(o.img(kind === 3 || kind === 5 ? 'poster' : 'menu', i), 0.2, S.atlas, 0xd0d0d0).panel(-1.3, 1.1, -0.6, 2.15, -W + 0.02);
  if (kind === 3) {
    g.img(o.img('goods', 1), 0.1).panel(-0.3, 1.0, 1.4, 1.4, -W + 0.3); g.img(o.img('goods', 3), 0.1).panel(-0.3, 1.5, 1.4, 1.9, -W + 0.3);
    g.m(M.timber, 0x6a4a30).bx(-0.35, 0.1, -W, 1.45, 2.0, -W + 0.28, 8);
  } else if (kind !== 5) {
    g.metal(0x9a9c9e, 0.5).bx(-0.4, 0.08, -W + 0.05, 1.4, 0.95, -W + 0.65, 8, 0.7);
    g.flat(0x303234).bx(0.6, 0.95, -W + 0.1, 1.35, 2.0, -W + 0.6, 8);
    g.img(o.img('fridge'), 0.6, S.screen, 0xd8d8d8).panel(0.65, 1.0, 1.3, 1.95, -W + 0.61);
  } else g.img(o.img('map'), 0.2, S.atlas, 0xd0d0d0).panel(0.2, 1.0, 1.2, 2.2, -W + 0.02);
  g.ao = 1;
  // Counter with a printed skirt.
  g.m(S.cloth, col).bx(-1.35, 0.08, 0.75, 1.35, 0.95, 1.35, 8, 0.65);
  g.m(M.timber, 0x9a7a58).bx(-1.42, 0.95, 0.7, 1.42, 1.0, 1.42);
  g.img(o.img('stall', kind), 0.1, S.atlas, 0xc8c8c8).panel(-1.2, 0.4, 1.2, 0.85, 1.355);
  // Goods on the counter.
  for (let k = 0; k < 5; k++) {
    const x = -1.1 + k * 0.5 + r.r(-0.05, 0.05);
    if (kind === 1 || kind === 2) { g.gloss(r.pick([0x8a5a30, 0xb8c070, 0xd8c8a0, 0xc86a30])).cyl(x, 1.0, 1.05, 0.11, 0.38, 8); g.metal(0xaaaaaa).cyl(x, 1.38, 1.05, 0.12, 0.04, 8); }
    else if (kind === 3) for (let j = 0; j < 3; j++) g.m(S.cloth, scaleHex(st.cloth[(k + i) % st.cloth.length]!, 0.9 + j * 0.08)).box(x, 1.0 + j * 0.07, 1.05, 0.34, 0.065, 0.3);
    else if (kind === 5) g.flat(r.pick([0xc8c8c0, 0x3a5a8a, 0xc8a040])).box(x, 1.0, 1.05, 0.25, 0.05, 0.3);
    else { g.metal(0xa8aaac, 0.45).box(x, 1.0, 1.05, 0.42, 0.1, 0.36); g.img(o.img('dish', k + i), 0.1).top(x - 0.19, 0.89, x + 0.19, 1.21, 1.105); }
  }
  g.glow(0xffe8c8, 3).bx(-0.5, H - 0.1, 0.3, 0.5, H - 0.05, 0.4, 4);
  o.person(f, r.r(-0.6, 0.6), 0.2, r.r(-0.3, 0.3), 'work', { style: 'staff', y: 0.08 });
  if (r.p(0.75)) o.person(f, r.r(-1, 1), W + 0.55, Math.PI + r.r(-0.5, 0.5), r.pick(['browse', 'queue', 'hold']), { style: r.pick(['visitor', 'tourist', 'family']) });
  o.blob(f, 0, 0, 3.6, 3.6, 0.4);
}

/** Converted container kiosk with a serving hatch and awning. */
export function kiosk(o: Out, f: Xf, i: number, st: Style) {
  const g = o.pen(f), col = st.cloth[(i + 1) % st.cloth.length]!, W = 2.6, D = 1.2, H = 2.8;
  g.m(M.corrugated, col);
  g.bx(-W, -0.2, -D, W, 1.0, D, 8, 0.7); g.bx(-W, 2.2, -D, W, H, D, 0); g.bx(-W, 1.0, -D, W, 2.2, -D + 0.1, 12);
  g.bx(-W, 1.0, -D, -W + 0.5, 2.2, D, 12); g.bx(W - 0.5, 1.0, -D, W, 2.2, D, 12);
  g.ao = 0.6; g.flat(0x3a3632, 0.9).panel(-W + 0.5, 1.0, W - 0.5, 2.2, -D + 0.12); g.under(-W + 0.5, -D, W - 0.5, D, 2.19); g.ao = 1;
  for (let k = 0; k < 3; k++) g.img(o.img('menu', k + i), 0.4, S.screen, 0xd0d0d0).panel(-1.6 + k * 1.1, 1.25, -0.95 + k * 1.1, 2.1, -D + 0.14);
  g.m(M.timber, 0x8a6a4a).bx(-W + 0.4, 1.0, D - 0.3, W - 0.4, 1.06, D + 0.35);
  g.m(S.stripe, col).grid(4, 2, (u, v) => [-W + 0.3 + u * (2 * W - 0.6), 2.25 + v * 0.35, D + 1.3 * (1 - v)], 4.6, 1.3, true);
  g.metal(0x888888, 0.5); for (const x of [-W + 0.4, W - 0.4]) g.rod([x, 1.8, D], [x, 2.25, D + 1.3], 0.015, 4);
  g.flat(0x222222).bx(-2, H, D - 0.1, 2, H + 0.8, D);
  g.img(o.img('stall', i), 0.3, S.atlas, 0xd8d8d8).panel(-1.95, H + 0.04, 1.95, H + 0.76, D + 0.01);
  g.glow(0xffe0b0, 3).bx(-1.5, 2.12, 0.5, 1.5, 2.18, 0.6, 4);
  o.person(f, 0.5, 0.5, 0, 'work', { style: 'staff' });
  o.person(f, -0.8, D + 0.9, Math.PI - 0.3, 'queue', { style: 'visitor' });
  o.person(f, 1.2, D + 1.2, Math.PI + 0.4, 'phone', { style: 'tourist' });
  o.blob(f, 0, 0, 5.4, 2.6, 0.4);
}

/** Café table under a canvas parasol. */
export function parasol(o: Out, f: Xf, hex: number) {
  const g = o.pen(f), r = o.rng;
  g.m(M.concrete, 0x6a6a66).cyl(0, 0, 0, 0.25, 0.1, 8);
  g.m(M.timber, 0x7a5a40).rod([0, 0, 0], [0, 2.6, 0], 0.03, 5);
  g.m(M.timber, 0x8a6a4c).lathe(0, 0.72, 0, [[0, 0], [0.5, 0], [0.5, 0.04], [0, 0.04]], 10);
  g.m(S.cloth, hex).lathe(0, 2.15, 0, [[1.5, 0], [0.8, 0.25], [0, 0.6]], 8, { flat: true });
  g.ao = 0.7; g.lathe(0, 2.15, 0, [[0, 0.58], [0.8, 0.23], [1.5, -0.02]], 8, { flat: true }); g.ao = 1;
  g.lathe(0, 2.0, 0, [[1.5, 0], [1.5, 0.15]], 8, { flat: true });
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + r.r(0, 0.6), x = Math.sin(a) * 0.85, z = Math.cos(a) * 0.85;
    g.m(M['steel-dark'], 0x3a3a3a).cyl(x, 0, z, 0.03, 0.43, 4, 0.03, false);
    g.m(M.timber, 0x7a5a40).cyl(x, 0.42, z, 0.19, 0.04, 8);
    if (r.p(0.6)) o.person(f, x, z, a + Math.PI, r.pick(['eat', 'drink', 'sit']), { seat: 0.45, style: r.pick(['visitor', 'tourist', 'family']) });
  }
  o.blob(f, 0, 0, 2, 2, 0.3);
}

// ------------------------------------------------------------------ furniture

export function bench(g: G) {
  g.m(M['steel-dark'], 0x3a3c3e);
  for (const x of [-0.7, 0.7]) { g.box(x, 0, 0, 0.05, 0.42, 0.4); g.bar([x, 0.42, -0.2], [x, 0.85, -0.28], 0.04); }
  g.m(M.timber, 0x8a6446);
  for (let k = 0; k < 3; k++) g.bx(-0.9, 0.42, -0.2 + k * 0.14, 0.9, 0.46, -0.09 + k * 0.14, 8);
  for (let k = 0; k < 2; k++) g.bx(-0.9, 0.56 + k * 0.15, -0.27 - k * 0.02, 0.9, 0.68 + k * 0.15, -0.23 - k * 0.02);
}

export function litterBin(g: G, x: number, z: number, hex = 0x3a5a44) {
  g.m(M.paint, hex, 0, 0.55).cbox(x, 0, z, 0.55, 0.95, 0.5, 0.04, 0.6);
  g.flat(0x1a1a1a, 0.8).panel(x - 0.18, 0.62, x + 0.18, 0.8, z + 0.255);
  g.m(M['steel-dark'], 0x4a4c4e).box(x, 0.95, z, 0.6, 0.05, 0.55, 0);
}

export function hydrant(g: G, x: number, z: number) {
  g.m(M.paint, 0xa02a20, 0, 0.5).lathe(x, 0, z, [[0.14, 0], [0.11, 0.1], [0.11, 0.6], [0.14, 0.62], [0.1, 0.75], [0, 0.8]], 8);
  g.rod([x - 0.2, 0.5, z], [x + 0.2, 0.5, z], 0.05, 6);
}

export function cabinet(o: Out, g: G, x: number, z: number) {
  g.m(M.concrete, 0x8a8882).box(x, -0.2, z, 1.4, 0.35, 0.6);
  g.m(M.paint, 0x8a8e86, 0, 0.6).box(x, 0.15, z, 1.2, 1.25, 0.45, 8, 0.7);
  g.box(x, 1.4, z, 1.3, 0.06, 0.55, 0);
  g.img(o.img('cabinet'), 0, S.atlas, 0xd0d0d0).panel(x - 0.58, 0.17, x + 0.58, 1.38, z + 0.23);
}

/** Wayfinding totem facing +z. */
export function totem(o: Out, f: Xf) {
  const g = o.pen(f);
  g.m(M['steel-dark'], 0x34383c).cbox(0, -0.2, 0, 0.9, 2.9, 0.22, 0.03, 0.7);
  g.m(M.paint, 0xc8a030).bx(-0.45, 2.5, 0.1, 0.45, 2.62, 0.115);
  g.img(o.img('totem'), 0.3, S.atlas, 0xd8d8d8).panel(-0.4, 2.2, 0.4, 2.42, 0.115);
  g.img(o.img('map'), 0.3, S.atlas, 0xc8c8c8).panel(-0.38, 1.0, 0.38, 2.05, 0.115);
}

/** Round concrete tub with a shrub. */
export function tub(o: Out, p: V, sp = 'ixora') {
  const g = o.pen(new Xf([1, 0, 0], [0, 1, 0], [0, 0, 1], p));
  g.m(M.concrete, 0x8e8a82).lathe(0, -0.2, 0, [[0.45, 0], [0.55, 0.75], [0.58, 0.8], [0.5, 0.8], [0.5, 0.72]], 12, { ao: (t) => 0.6 + 0.4 * t });
  g.m(M.soil, 0x3a2e24).cyl(0, 0.5, 0, 0.5, 0.03, 10);
  o.plant(sp, add(p, UP, 0.5), 0.9, 1.2);
}

/** A small group of furniture on the footway. */
export function furniture(E: Edge, s: number, e: number, y: number, i: number) {
  const f = E.frame(s, e, y, false), g = E.o.pen(f), k = i % 4;
  if (k === 0) { bench(g); litterBin(g, 1.5, 0); if (E.o.rng.p(0.6)) E.o.person(f, -0.3, 0.05, 0, 'sitphone', { seat: 0.45, style: 'visitor' }); }
  else if (k === 1) { cabinet(E.o, g, 0, 0); hydrant(g, 1.6, 0.3); }
  else if (k === 2) { totem(E.o, f.at(0, 0, 0, (E.back * Math.PI) / 2.6)); litterBin(E.o.pen(f), 1.2, 0, 0x4a5a6a); }
  else { litterBin(g, -0.35, 0); litterBin(g, 0.35, 0, 0x3a4e6e); tub(E.o, f.p(1.6, 0, 0), 'ti-plant'); }
  E.o.blob(f, 0.3, 0, 2.4, 0.8, 0.35);
}


// ------------------------------------------------------------------ event pieces

/** Goods along a counter. */
function goods(o: Out, g: G, kind: number, x0: number, x1: number, y: number, z: number, st: Style) {
  const r = o.rng;
  for (let x = x0 + 0.25, k = 0; x < x1 - 0.2; x += 0.55, k++) {
    if (kind === 1 || kind === 2) { g.gloss(r.pick([0x8a5a30, 0xb8c070, 0xd8c8a0, 0xc86a30])).cyl(x, y, z, 0.11, 0.36, 8); g.metal(0xaaaaaa).cyl(x, y + 0.36, z, 0.12, 0.04, 8); }
    else if (kind === 3) for (let j = 0; j < 3; j++) g.m(S.cloth, scaleHex(st.cloth[(k + kind) % st.cloth.length]!, 0.9 + j * 0.08)).box(x, y + j * 0.07, z, 0.34, 0.065, 0.3);
    else if (kind === 5) g.flat(r.pick([0xc8c8c0, 0x3a5a8a, 0xc8a040])).box(x, y, z, 0.25, 0.05, 0.3);
    else { g.metal(0xa8aaac, 0.45).box(x, y, z, 0.44, 0.1, 0.36); g.img(o.img('dish', k + kind), 0.1).top(x - 0.2, z - 0.16, x + 0.2, z + 0.16, y + 0.105); }
  }
}

/** Timber market hut with a gabled roof and a propped hatch. Footprint 3.6 by 2.6 m. */
export function hut(o: Out, f: Xf, i: number, st: Style) {
  const g = o.pen(f), r = o.rng, W = 1.8, D = 1.3, H = 3.0, kind = i % 6, col = st.cloth[kind]!;
  const wood = [0x9a7654, 0x84664c, 0xa88866][i % 3]!;
  g.m(M.concrete, 0x6e6c66).bx(-W, -0.4, -D, W, 0.1, D, 8, 0.7);
  g.m(S.planks, wood);
  g.bx(-W, 0.1, D - 0.08, W, 1.0, D, 12, 0.65); g.bx(-W, 0.1, -D, W, H, -D + 0.08, 12, 0.65);
  for (const s of [-1, 1]) {
    g.bx(s * W - 0.04, 0.1, -D, s * W + 0.04, H, D, 12, 0.65);
    g.in(f.at(s * W, 0, 0, Math.PI / 2), () => { g.tri([-D, H, 0.04], [D, H, 0.04], [0, H + 0.9, 0.04]); g.tri([D, H, -0.04], [-D, H, -0.04], [0, H + 0.9, -0.04]); });
    g.m(M.timber, 0x4e3a2a).box(s * (W - 0.06), 0.1, D - 0.04, 0.14, H - 0.1, 0.14, 12);
    g.m(S.planks, wood);
  }
  g.m(M.timber, 0x4e3a2a).bx(-W, H - 0.45, D - 0.1, W, H, D, 0);
  // Gabled roof.
  g.m(i % 2 ? M['clay-roof'] : M.corrugated, i % 2 ? 0x8a4a34 : mixHex(col, 0x70706c, 0.35));
  g.quad2([-W - 0.25, H - 0.15, D + 0.3], [W + 0.25, H - 0.15, D + 0.3], [W + 0.25, H + 0.95, 0], [-W - 0.25, H + 0.95, 0]);
  g.quad2([W + 0.25, H - 0.15, -D - 0.3], [-W - 0.25, H - 0.15, -D - 0.3], [-W - 0.25, H + 0.95, 0], [W + 0.25, H + 0.95, 0]);
  g.m(M.timber, 0x4e3a2a).bx(-W - 0.27, H + 0.9, -0.06, W + 0.27, H + 1.02, 0.06);
  // Propped hatch.
  g.m(S.stripe, col).grid(4, 2, (u, v) => [-W + 0.1 + u * (2 * W - 0.2), H - 0.75 + v * 0.3 - Math.sin(u * Math.PI) * 0.03, D + 1.1 * (1 - v)], 3.4, 1.2, true);
  g.m(S.cloth, col).quad2([-W + 0.1, H - 0.97, D + 1.1], [W - 0.1, H - 0.97, D + 1.1], [W - 0.1, H - 0.75, D + 1.1], [-W + 0.1, H - 0.75, D + 1.1]);
  g.metal(0x888888, 0.5); for (const x of [-W + 0.15, W - 0.15]) g.rod([x, H - 1.3, D], [x, H - 0.76, D + 1.08], 0.015, 4);
  // Sign over the eave.
  g.flat(0x262422).bx(-1.7, H - 0.05, D + 0.3, 1.7, H + 0.65, D + 0.38);
  g.img(o.img('stall', kind), 0.3, S.atlas, 0xd8d8d8).panel(-1.66, H - 0.01, 1.66, H + 0.61, D + 0.385);
  // Inside.
  g.ao = 0.7; g.m(M.timber, 0x6a5440).panel(-W + 0.05, 0.1, W - 0.05, H, -D + 0.1); g.under(-W, -D, W, D, H - 0.05); g.ao = 1;
  g.fill = [0.5, 0.4, 0.3]; g.enc = 0.3;
  for (let k = 0; k < 2; k++) g.img(o.img(kind === 3 || kind === 5 ? 'poster' : 'menu', k + i), 0.4, S.screen, 0xd0d0d0).panel(-1.4 + k * 0.8, 1.3, -0.75 + k * 0.8, 2.2, -D + 0.12);
  g.img(o.img('goods', i), 0.1).panel(0.3, 1.3, 1.6, 1.65, -D + 0.12); g.img(o.img('goods', i + 2), 0.1).panel(0.3, 1.8, 1.6, 2.15, -D + 0.12);
  g.fill = [0, 0, 0]; g.enc = 0;
  g.m(M.timber, 0xa08060).bx(-W - 0.05, 1.0, D - 0.35, W + 0.05, 1.06, D + 0.25);
  goods(o, g, kind, -W + 0.2, W - 0.2, 1.06, D - 0.05, st);
  o.person(f, r.r(-0.8, 0.8), 0.3, r.r(-0.3, 0.3), 'work', { style: 'staff', y: 0.1 });
  if (r.p(0.8)) o.person(f, r.r(-1.2, 1.2), D + 0.9, Math.PI + r.r(-0.5, 0.5), r.pick(['browse', 'queue', 'hold']), { style: r.pick(['visitor', 'tourist', 'family']) });
  o.blob(f, 0, 0, 3.8, 2.8, 0.4);
}

/** Food truck with its hatch toward +z. About 6.4 by 2.3 m. */
export function truck(o: Out, f: Xf, i: number, st: Style) {
  const g = o.pen(f), kind = [0, 1, 2, 4][i % 4]!, col = [0x3e6a6a, 0xb08a3a, 0x8a3a30, 0x4a5a7a][i % 4]!, D = 1.15, x0 = -3.2, x1 = 1.6, H = 3.0;
  g.m(M.paint, col, 0, 0.45);
  g.bx(x0, 0.55, -D, x1, 1.35, D, 0, 0.7); g.bx(x0, 2.45, -D, x1, H, D); g.bx(x0, 1.35, -D, x1, 2.45, -D + 0.1, 12);
  g.bx(x0, 1.35, -D, x0 + 0.5, 2.45, D, 12); g.bx(x1 - 0.5, 1.35, -D, x1, 2.45, D, 12);
  g.m(M.paint, 0xc4c2ba, 0, 0.45).bx(x0 - 0.01, 0.75, D, x1 + 0.01, 0.95, D + 0.01, 32);
  g.bx(x0 + 0.05, H, -D + 0.05, x1 - 0.05, H + 0.08, D - 0.05, 8);
  // Cab.
  g.m(M.paint, 0xc0beb6, 0, 0.45).cbox(x1 + 0.8, 0.5, 0, 1.6, 1.0, 2.1, 0.12, 0.7);
  g.bx(x1, 1.5, -1.0, x1 + 1.1, 2.4, 1.0, 8);
  g.m(S.room, 0x808080, 0.5, 9.3).panel(x1 + 0.15, 1.6, x1 + 1.0, 2.25, 1.01); g.back(x1 + 0.15, 1.6, x1 + 1.0, 2.25, -1.01);
  g.flat(0x1e2428, 0.2).bx(x1 + 1.1, 1.6, -0.9, x1 + 1.12, 2.25, 0.9, 2);
  g.flat(0x2a2a2a).bx(x1 + 1.55, 0.4, -1.05, x1 + 1.7, 0.7, 1.05);
  g.m(S.rubber, 0x1c1c1c).bx(x0 + 0.2, 0.35, -0.9, x1, 0.55, 0.9, 4);
  for (const x of [x0 + 1.1, x1 + 0.8]) for (const s of [-1, 1]) g.in(f.tilt(x, 0.42, s * 0.95, (s * Math.PI) / 2), () => { g.m(S.rubber, 0x1c1c1c).cyl(0, -0.1, 0, 0.42, 0.28, 12); g.metal(0x9a9a9a).cyl(0, 0.18, 0, 0.22, 0.02, 8); });
  // Hatch.
  g.ao = 0.65; g.metal(0x8a8a88, 0.5).panel(x0 + 0.5, 1.35, x1 - 0.5, 2.45, -D + 0.12); g.under(x0 + 0.5, -D, x1 - 0.5, D, 2.44); g.ao = 1;
  for (let k = 0; k < 3; k++) g.img(o.img('menu', k + i), 0.5, S.screen, 0xd0d0d0).panel(x0 + 0.9 + k * 1.1, 1.55, x0 + 1.5 + k * 1.1, 2.35, -D + 0.14);
  g.m(M.timber, 0x9a7a58).bx(x0 + 0.45, 1.33, D - 0.3, x1 - 0.45, 1.39, D + 0.35);
  g.m(M.paint, col, 0, 0.45).quad2([x0 + 0.5, 2.3, D + 1.2], [x1 - 0.5, 2.3, D + 1.2], [x1 - 0.5, 2.5, D], [x0 + 0.5, 2.5, D]);
  g.metal(0x888888, 0.5); for (const x of [x0 + 0.6, x1 - 0.6]) g.rod([x, 1.8, D], [x, 2.3, D + 1.15], 0.015, 4);
  g.flat(0x222222).bx(x0 + 0.7, H + 0.05, D - 0.2, x1 - 0.7, H + 0.75, D - 0.1);
  g.img(o.img('stall', kind), 0.3, S.atlas, 0xd8d8d8).panel(x0 + 0.74, H + 0.09, x1 - 0.74, H + 0.71, D - 0.09);
  g.metal(0x8a8c8e, 0.5).box(x0 + 1.2, H + 0.08, -0.4, 0.9, 0.35, 0.7);
  goods(o, g, kind, x0 + 0.8, x1 - 0.8, 1.39, D + 0.05, st);
  o.person(f, -0.8, 0.4, 0, 'work', { style: 'staff', y: 0.45 });
  o.person(f, -1.6, D + 1.0, Math.PI - 0.3, 'queue', { style: 'visitor' });
  o.person(f, -0.2, D + 1.3, Math.PI + 0.4, 'phone', { style: 'tourist' });
  o.blob(f, 0, 0, 6.4, 2.4, 0.5);
}

/** Two-level hospitality unit: a container bar below and a railed viewing deck under a canopy. 7 by 3.2 m. */
export function gallery(E: Edge, f: Xf, i: number, st: Style, fill = 0.6) {
  const o = E.o, g = o.pen(f), r = o.rng, W = 3.5, D = 1.6, H = 3.0, col = st.cloth[i % st.cloth.length]!;
  g.m(M.corrugated, mixHex(col, 0x6a6e72, 0.4));
  g.bx(-W, -0.3, -D, W, H - 0.2, D - 0.9, 8, 0.7);
  g.m(S.room, 0xc8c0b0, 1.2, 5.6).panel(-W + 0.4, 0.3, W - 0.4, H - 0.5, D - 0.89);
  g.m(M['steel-dark'], 0x2e3032); for (let x = -W + 0.4; x <= W - 0.39; x += (2 * W - 0.8) / 4) g.bx(x - 0.05, 0.3, D - 0.92, x + 0.05, H - 0.5, D - 0.84, 12);
  g.m(M.timber, 0x8a6c50).bx(-W - 0.15, H - 0.2, -D - 0.1, W + 0.15, H, D + 0.1);
  g.m(M['steel-dark'], 0x34373a);
  for (const x of [-W, 0, W]) for (const z of [-D, D]) g.box(x, -0.3, z, 0.16, H + 3.0 + (z > 0 ? 0.3 : 0), 0.16, 12, 0.8);
  // Rail and fascia.
  g.flat(0x26282a).bx(-W, H - 0.55, D + 0.08, W, H + 0.1, D + 0.14);
  for (let k = 0; k < 3; k++) g.img(o.img('board', i + (k === 1 ? 1 : 0)), 0.2, S.atlas, 0xd0d0d0).panel(-W + 0.05 + k * 2.32, H - 0.5, -W + 2.31 + k * 2.32, H + 0.05, D + 0.15);
  g.m(M['steel-dark'], 0x34373a);
  g.bx(-W, H + 1.0, D - 0.03, W, H + 1.06, D + 0.03); g.bx(-W, H + 1.0, -D - 0.03, W, H + 1.06, -D + 0.03);
  for (const x of [-W, W]) g.bx(x - 0.03, H + 1.0, -D, x + 0.03, H + 1.06, D);
  for (let x = -W + 0.25; x < W; x += 0.25) picket(g, x, H, H + 1.0, D);
  for (let y = H + 0.3; y < H + 1; y += 0.25) for (const x of [-W, W]) g.bx(x - 0.01, y, -D, x + 0.01, y + 0.02, D, 3);
  // Back screen and canopy.
  g.m(S.planks, 0x7a5c44).bx(-W, H, -D - 0.05, W, H + 2.6, -D + 0.03, 12, 0.8);
  g.m(S.cloth, i % 2 ? 0xc0bcb2 : mixHex(col, 0xb8b4aa, 0.45)).grid(6, 3, (u, v) => [-W - 0.2 + u * (2 * W + 0.4), H + 3.05 - v * 0.4 - Math.sin(u * Math.PI * 2) ** 2 * 0.1, D + 0.5 - v * (2 * D + 0.7)], 7, 4, true);
  g.m(S.cloth, col).quad2([-W - 0.2, H + 2.75, D + 0.5], [W + 0.2, H + 2.75, D + 0.5], [W + 0.2, H + 3.05, D + 0.5], [-W - 0.2, H + 3.05, D + 0.5]);
  // Stair at the far end.
  const sx = -E.back * (W + 0.6);
  g.m(M['steel-dark'], 0x3a3c3e);
  for (let k = 0; k < 12; k++) g.bx(sx - 0.5, (k + 1) * 0.25 - 0.04, D + 1.4 - k * 0.27 - 0.14, sx + 0.5, (k + 1) * 0.25, D + 1.4 - k * 0.27 + 0.14);
  for (const d of [-0.5, 0.5]) { g.bar([sx + d, 0, D + 1.6], [sx + d, H, D - 1.7], 0.05, 0.2); g.bar([sx + d, 1, D + 1.6], [sx + d, H + 1, D - 1.7], 0.04); }
  for (let k = 0; k < 2; k++) for (let x = -W + 0.5; x < W - 0.4; x += r.r(0.65, 0.95)) {
    const p = f.p(x, H, D - 0.45 - k * 0.8);
    o.slots.push({ x: p[0], y: p[1], z: p[2], h: f.heading(E.back * 0.3 + r.r(-0.3, 0.3)), own: r.p(fill - k * 0.1) });
  }
  o.blob(f, 0, 0, 7.2, 3.4, 0.45);
}

/** String of pennants between two points. */
export function bunting(o: Out, a: V, b: V, st: Style, sag = 0.5) {
  const g = o.pen(), n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.45));
  const at = (t: number): V => up(lerp(a, b, t), -Math.sin(t * Math.PI) * sag);
  for (let i = 0; i < n; i++) {
    const p = at(i / n), q = at((i + 0.8) / n), m = up(lerp(p, q, 0.5), -0.4);
    g.m(S.cloth, i % 2 ? 0xc8c4ba : st.cloth[(i >> 1) % st.cloth.length]!);
    g.triW(p, m, q); g.triW(q, m, p);
  }
}

/** Row of shared bicycles in a rack, about 4 m long. */
export function bikes(o: Out, f: Xf, i: number) {
  const g = o.pen(f), col = [0xc8a030, 0x5a8a4a, 0xb04a3a][i % 3]!;
  g.metal(GALV, 0.5).bx(-2, 0, -0.5, 2, 0.06, -0.4, 8);
  for (let k = 0; k < 6; k++) {
    if ((k + i) % 5 === 3) continue;
    g.in(f.at(-1.7 + k * 0.68, 0, 0, Math.PI / 2 + 0.08 * ((k % 3) - 1)), () => {
      for (const x of [-0.52, 0.52]) g.in(g.f.tilt(x, 0.33, 0, Math.PI / 2), () => g.m(S.rubber, 0x1e1e1e).lathe(0, -0.02, 0, [[0.33, 0], [0.33, 0.04], [0.28, 0.04], [0.28, 0]], 10));
      g.m(M.paint, col, 0, 0.5);
      g.bar([-0.52, 0.33, 0], [-0.05, 0.35, 0], 0.04); g.bar([-0.05, 0.35, 0], [0.4, 0.8, 0], 0.05); g.bar([-0.05, 0.35, 0], [-0.2, 0.85, 0], 0.05); g.bar([0.52, 0.33, 0], [0.38, 1.0, 0], 0.04);
      g.flat(0x222222).box(-0.22, 0.85, 0, 0.24, 0.06, 0.14, 0); g.bar([0.38, 1.0, -0.28], [0.38, 1.0, 0.28], 0.03);
      g.flat(0x3a3a3a).box(0.6, 0.75, 0, 0.28, 0.2, 0.32);
    });
  }
  o.blob(f, 0, 0, 4, 1.5, 0.3);
}

/** Cantilevered roof over a terrace, carried on posts along its back. */
export function canopyOver(E: Edge, a: number, b: number, e0: number, e1: number, y1: number, st: Style) {
  const g = E.o.pen(), H = y1 + 2.6, f0 = e0 - 0.35, f1 = e1 + 0.3, th = st.bay ? 0.16 : 0.22, rise = 0.32;
  g.m(M.paint, st.trim, 0, 0.6);
  E.sweep(g, a - 0.3, b + 0.3, [[f0, H + rise], [f0, H + rise + th]], 3);
  E.sweep(g, a - 0.3, b + 0.3, [[f1, H + th], [f1, H]], 3);
  for (const [s, sg] of [[a - 0.3, -1], [b + 0.3, 1]] as const) {
    const f = E.fwd(s);
    face(g, E.at(s, f0, H + rise), E.at(s, f1, H), E.at(s, f1, H + th), E.at(s, f0, H + rise + th), [f[0] * sg, 0, f[2] * sg]);
  }
  g.m(M.corrugated, st.roof); E.sweep(g, a - 0.3, b + 0.3, [[f0, H + rise + th], [f1, H + th]], 3);
  g.m(M.panel, st.soffit); E.sweep(g, a - 0.3, b + 0.3, [[f1, H], [f0, H + rise]], 3, [1, 1]);
  // Purlins under the sheet.
  g.m(M.paint, st.post, 0, 0.55);
  for (const k of [0.35, 0.7]) { const e = mix(e1 - 0.15, f0, k), u = H + (rise * (f1 - e)) / (f1 - f0); E.sweep(g, a - 0.2, b + 0.2, [[e + 0.04, u], [e + 0.04, u - 0.1], [e - 0.04, u - 0.1], [e - 0.04, u]], 3, [0.7, 0.7, 0.7, 0.7]); }
  g.m(M.paint, st.post, 0, 0.55);
  const p = e1 - 0.15;
  E.sweep(g, a, b, [[p + 0.07, H + 0.05], [p + 0.07, H - 0.2], [p - 0.07, H - 0.2], [p - 0.07, H + 0.05]], 3, [0.7, 0.7, 0.7, 0.7]);
  each(a + 0.4, b - 0.4, 4.5, (u, v, i, n) => {
    for (const s of i === n - 1 ? [u, v] : [u]) {
      g.barW(E.at(s, p, y1 - 0.2), E.at(s, p, H + 0.05), 0.14);
      g.barW(E.at(s, f1 - 0.1, H - 0.06), E.at(s, f0 + 0.1, H + rise - 0.06), 0.08, 0.14);
      g.barW(E.at(s, p, H - 1.0), E.at(s, mix(p, f0, 0.45), H + rise * 0.45 - 0.1), 0.07);
    }
  });
}
