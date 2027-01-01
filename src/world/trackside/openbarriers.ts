// See-through barriers that leave the pavement and planting behind them in view.
import type { Station } from './barriers';
import type { LodCell } from './ctx';
import { E, Geo, P, extrude, lin, mat, rng, shade, type Mat, type V3 } from './geo';
import { bevelBox, blocks, find, frameOn, loft, timber, units, type Prof } from './hero';
import { fenceQuad } from './surface';
import type { Theme } from './themes';

const at = (s: Station, o: number, y: number): V3 => [s.o[0] + s.out[0] * o, s.o[1] + s.out[1] * o + y, s.o[2] + s.out[2] * o];
const span = (raw: Station[]) => [raw[0]!.v, raw[raw.length - 1]!.v] as const;
const steps = (raw: Station[], step: number) => {
  const [a, b] = span(raw), n = Math.max(1, Math.round((b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => find(raw, a + ((b - a) * i) / n));
};
const ring = (cx: number, cy: number, r: number, n = 6): Prof => Array.from({ length: n + 1 }, (_, i) => { const an = Math.PI * 1.5 - (i / n) * Math.PI * 2; return [cx + Math.cos(an) * r, cy + Math.sin(an) * r]; });
/** Cheap far version of a rail. */
const rail = (g: Geo, st: Station[], o: number, y: number, r: number, m: Mat) => extrude(g, st, [[o - r, y - r], [o - r, y + r], [o + r, y + r], [o + r, y - r]], m);
const sheet = (g: Geo, st: Station[], o: number, y0: number, y1: number, kind: number, c: V3, extra = 0) => {
  for (let i = 0; i < st.length - 1; i++) { const A = st[i]!, B = st[i + 1]!; fenceQuad(g, at(A, o, y0), at(B, o, y0), at(B, o, y1), at(A, o, y1), kind, c, extra, A.v); }
};
const last = (raw: Station[], b: number) => b >= raw[raw.length - 1]!.v - 0.01;

/** Painted steel of park railings: a mid grey-green that holds against both foliage and paving. */
const PARK = 0x5c6763;
export const RAILING = { o: 0.13, top: 1.08 };

/** Tubular park railing on a low grey kerb. */
export function railing(g: Geo, gf: Geo, cell: LodCell | null, raw: Station[], st: Station[], t: Theme) {
  const col = t.id === 'garden' ? PARK : t.metal, tube = mat(col, { pat: P.metal, metal: 0.35, rough: 0.5 }), kerb = mat(0x8c8a86, { pat: P.concrete, rough: 0.9 });
  const { o, top } = RAILING, y = top - 0.05;
  extrude(g, st, [[0, -0.4], [0, 0.16], [0.26, 0.16], [0.26, -0.3]], kerb, { caps: true });
  rail(g, st, o, y, 0.065, tube);
  rail(g, st, o, 0.62, 0.045, tube);
  rail(g, st, o, 0.3, 0.03, tube);
  for (const s of steps(raw, 2.4)) g.tube(at(s, o, 0.15), at(s, o, y), 0.05, 0.05, tube, 3);
  sheet(cell?.fence ?? gf, st, o, 0.3, y, 2, lin(col), 0.12);
  if (!cell) return;
  const rich = cell.tier >= 2, seg = rich ? 8 : 6, fit = mat(0x4a4f4e, { pat: P.metal, metal: 0.5, rough: 0.5 });
  blocks(cell, raw, rich ? 1.2 : 2.4, [[0, -0.4], [0, 0.13], [0.03, 0.16], [0.23, 0.16], [0.26, 0.13], [0.26, -0.3]], mat(0x8c8a86, { pat: P.ashlar, rough: 0.9 }), o);
  units(cell, raw, 2.4, (n, a, b, i, r) => {
    const A = find(raw, a), B = find(raw, b), m = shade(tube, 0.94 + r() * 0.1);
    loft(n, [A, B], ring(o, y, 0.055, seg), m, { crease: 70 });
    loft(n, [A, B], ring(o, 0.62, 0.036, seg), m, { crease: 70 });
    loft(n, [A, B], ring(o, 0.3, 0.026, seg), m, { crease: 70 });
    const post = (s: Station) => {
      n.tube(at(s, o, 0.16), at(s, o, y), 0.05, 0.05, m, seg);
      n.tube(at(s, o, 0.16), at(s, o, 0.19), 0.085, 0.08, fit, seg, true);
      if (rich) {
        for (const h of [0.3, 0.62, y - 0.06]) n.tube(at(s, o, h - 0.05), at(s, o, h + 0.05), 0.06, 0.06, fit, seg, true);
        const f = frameOn(s, o, 0.19);
        for (const x of [-0.06, 0.06]) n.tube(f.p(x, 0, 0), f.p(x, 0.02, 0), 0.012, 0.012, fit, 4, true);
      }
    };
    post(A);
    if (last(raw, b)) post(B);
    // Uprights below the middle rail; the spacing holds steady in motion.
    const k = Math.max(2, Math.round((b - a) / (rich ? 0.4 : 0.6)));
    for (let j = 1; j < k; j++) { const s = find(raw, a + ((b - a) * j) / k); n.tube(at(s, o, 0.3), at(s, o, 0.62), 0.026, 0.026, m, 4); }
    if (rich && i % 3 === 1) n.box(frameOn(find(raw, (a + b) / 2), 0, 0.08), 0, 0, 0.005, 0.14, 0.05, 0.015, mat(0xb08a48, { pat: P.paint, rough: 0.6 }));
  });
}

export const OPEN_STREET = { o: 0.2, top: 1.1 };

/** Street barrier of steel-framed modules: dark railings alternate with gapped timber slats over a precast kerb. */
export function openStreet(g: Geo, cell: LodCell | null, gf: Geo, raw: Station[], st: Station[], t: Theme, board?: (v0: number, v1: number, o: number, y0: number, y1: number, i: number) => void) {
  const { o, top } = OPEN_STREET;
  const kerb = shade(mat(t.concrete, { pat: P.concrete, rough: 0.9 }), 0.85), frame = mat(0x2c2e30, { pat: P.metal, metal: 0.4, rough: 0.55 });
  const bars = mat(0x3a4a42, { pat: P.metal, metal: 0.3, rough: 0.55 }), cap = mat(0x6a4c38, { pat: P.wood, rough: 0.8 });
  const slats = [0x8a6446, 0x8c4a3c, 0x4f7564];
  const lamp = mat(0xffb070, { glow: 1.6, mode: E.night });
  const K: Prof = [[0, -0.4], [0, 0.14], [0.05, 0.3], [0.38, 0.3], [0.42, -0.3]];
  extrude(g, st, K, kerb, { caps: true, ao: [0.5, 0.8, 1, 1, 0.6] });
  rail(g, st, o, top - 0.06, 0.05, cap);
  const [v0, v1] = span(raw), N = Math.max(1, Math.round((v1 - v0) / 3)), L = (v1 - v0) / N;
  const zone = (i: number) => Math.floor((v0 + (i + 0.5) * L + 1200) / 12);
  // 0 open railing, 1..3 slats. One module in eight carries a board.
  const kind = (i: number) => { const z = zone(i); return board && z % 2 === 1 && Math.floor((v0 + (i + 0.5) * L + 1200) / 3) % 4 === 1 && L > 2 ? -1 : z % 3 === 0 ? 0 : 1 + (z % 3); };
  const F = cell?.fence ?? gf;
  for (let i = 0; i < N; i++) {
    const a = v0 + i * L, b = a + L, A = find(raw, a), B = find(raw, b), k = kind(i);
    g.tube(at(A, o, 0.3), at(A, o, top - 0.05), 0.055, 0.055, frame, 3);
    if (k < 0) {
      extrude(g, [A, B], [[o - 0.03, 0.4], [o - 0.03, 1.0], [o + 0.03, 1.0], [o + 0.03, 0.4]], frame);
      board!(a + 0.12, b - 0.12, o - 0.04, 0.44, 0.96, zone(i));
    } else sheet(F, [A, B], o, 0.4, 1.0, k ? 3 : 2, lin(k ? slats[k - 1]! : 0x3a4a42), k ? 0 : 0.1);
  }
  if (!cell) return;
  const rich = cell.tier >= 2;
  blocks(cell, raw, 1.5, [[0, -0.4], [0, 0.14], [0.05, 0.28], [0.08, 0.3], [0.36, 0.3], [0.39, 0.27], [0.42, -0.3]], kerb, o);
  units(cell, raw, 3, (n, a, b, i) => {
    const r = rng(Math.floor(a * 13) + 3), A = find(raw, a), B = find(raw, b), k = kind(i), f = frameOn(A, o);
    bevelBox(n, f, 0, 0.67, 0, 0.09, 0.74, 0.1, frame, rich ? 0.014 : 0.005);
    if (last(raw, b)) n.box(frameOn(B, o), 0, 0.67, 0, 0.09, 0.74, 0.1, frame);
    n.box(f, 0, 0.31, 0, 0.2, 0.02, 0.2, frame);
    if (i % 2 === 0) n.box(f, 0, 0.82, 0.055, 0.05, 0.1, 0.015, lamp);
    loft(n, [A, B], [[o - 0.05, 1.0], [o - 0.05, 1.05], [o + 0.05, 1.05], [o + 0.05, 1.0]], frame);
    timber(n, at(A, o, 1.075), at(B, o, 1.075), A.out, 0.05, 0.12, shade(cap, 0.9 + r() * 0.2), r() * 9, 0.01);
    if (k < 0) { loft(n, [A, B], [[o - 0.03, 0.4], [o - 0.03, 1.0], [o + 0.03, 1.0], [o + 0.03, 0.4]], frame, { caps: true }); return; }
    if (k === 0) {
      loft(n, [A, B], [[o - 0.03, 0.4], [o - 0.03, 0.45], [o + 0.03, 0.45], [o + 0.03, 0.4]], bars);
      loft(n, [A, B], [[o - 0.025, 0.7], [o - 0.025, 0.74], [o + 0.025, 0.74], [o + 0.025, 0.7]], bars);
      const c = Math.max(2, Math.round((b - a) / (rich ? 0.18 : 0.26)));
      for (let j = 1; j < c; j++) { const s = find(raw, a + ((b - a) * j) / c); n.tube(at(s, o, 0.44), at(s, o, 1.0), 0.017, 0.017, bars, 4); }
      return;
    }
    const S = [find(raw, a + 0.06), find(raw, b - 0.06)];
    for (let j = 0; j < 4; j++) {
      const y0 = 0.4 + j * 0.15, m = shade(mat(slats[k - 1]!, { pat: k === 1 ? P.wood : P.paint, rough: 0.8 }), 0.85 + r() * 0.25), u = r() * 8;
      loft(n, S.map((s) => ({ ...s, v: s.v + u })), [[o - 0.02, y0], [o - 0.02, y0 + 0.1], [o + 0.02, y0 + 0.1], [o + 0.02, y0]], m, { ao: [0.8, 1, 1, 0.7], caps: rich });
    }
  });
}
