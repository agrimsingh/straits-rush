/** Sculpted cab fronts. Livery is cut into the shell itself, so every colour edge is crisp and nothing overlaps. */
import { P, type Surf, type V3 } from './mesh';
import { Geo, add, cross, lerp, mix3, norm, sub, decal } from './train-geo';
import { ROOF, SKIRT, glazing, litSurf, mat, outX } from './train-shell';
import { CAB, HALF_W } from './stock';
import type { StockStyle, TrainSigns } from './train';
import { SIX } from './train-types';

/** The front reaches this far ahead of the cab shaping plane. */
const NOSE_D = CAB + 0.9;

type F1 = (y: number) => number;
/** One piece of a horizontal strip of shell, ending at lateral coordinate `to`. */
interface Span { to: F1 | number; f: Surf; glass?: boolean }
interface Row { y0: number; y1: number; spans: Span[] }
const CROWN = ROOF - 0.012;
const PANE = 0.42, PANE_Y0 = 1.05, PANE_Y1 = 1.75;
const val = (v: F1 | number, y: number) => (typeof v === 'number' ? v : v(y));

/**
 * Each horizontal slice is a superelliptic bow. Lateral coordinate u runs from the centre line to `rim`,
 * measured in metres along the nominal mid-height slice so that livery edges stay put over all heights.
 */
class Shell {
  rim = 0;
  private tab: number[] = [];
  constructor(readonly depth: F1, readonly k: number) {
    const N = 400; let acc = 0, prev = this.unit(0);
    for (let i = 0; i <= N; i++) { const p = this.unit(i / N); acc += Math.hypot((p[0] - prev[0]) * HALF_W, (p[1] - prev[1]) * NOSE_D); this.tab.push(acc); prev = p; }
    this.rim = acc;
  }
  private unit(t: number): [number, number] { const a = (t * Math.PI) / 2, e = 2 / this.k; return [Math.pow(Math.sin(a), e), Math.pow(Math.max(0, Math.cos(a)), e)]; }
  private param(u: number) {
    if (u <= 0) return 0; if (u >= this.rim) return 1;
    let lo = 0, hi = this.tab.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.tab[m] < u) lo = m; else hi = m; }
    return (lo + (u - this.tab[lo]) / (this.tab[hi] - this.tab[lo] || 1)) / (this.tab.length - 1);
  }
  at(u: number, y: number): V3 {
    const [fx, fd] = this.unit(this.param(Math.abs(u)));
    // width is held constant over the upright part so the bow stays smooth
    return [Math.sign(u) * fx * outX(y), y, fd * this.depth(y)];
  }
  /** Inverse of `depthAt`: outer lateral coordinate for a given x. */
  uOf(x: number, y: number) { const f = Math.min(0.999, Math.abs(x) / outX(y)), t = (Math.asin(Math.pow(f, this.k / 2)) * 2) / Math.PI * (this.tab.length - 1), i = Math.floor(t); return lerp(this.tab[i], this.tab[i + 1] ?? this.rim, t - i); }
  /** Depth of the shell at lateral position x. */
  depthAt(x: number, y: number) { const f = Math.min(1, Math.abs(x) / outX(y)); return this.depth(y) * Math.pow(Math.max(0, 1 - Math.pow(f, this.k)), 1 / this.k); }
  n(u: number, y: number): V3 {
    const e = 0.02, yy = Math.min(Math.max(y, SKIRT + 0.02), ROOF - 0.04), uu = Math.max(-this.rim + e, Math.min(this.rim - e, u));
    return norm(cross(sub(this.at(uu + e, yy), this.at(uu - e, yy)), sub(this.at(uu, yy + e), this.at(uu, yy - e))));
  }
}

/** Monotone-ish smooth curve through [y, v] keys (Catmull-Rom on non-uniform keys). */
const curve = (k: [number, number][]): F1 => (y) => {
  const n = k.length - 1;
  if (y <= k[0][0]) return k[0][1];
  if (y >= k[n][0]) return k[n][1];
  let i = 0; while (y > k[i + 1][0]) i++;
  const tan = (j: number) => { const a = k[Math.max(0, j - 1)], b = k[Math.min(n, j + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
  const h = k[i + 1][0] - k[i][0], t = (y - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * tan(i) + (3 * t2 - 2 * t3) * k[i + 1][1] + (t3 - t2) * h * tan(i + 1);
};
const lin = (y0: number, v0: number, y1: number, v1: number): F1 => (y) => lerp(v0, v1, Math.max(0, Math.min(1, (y - y0) / (y1 - y0))));
const plus = (f: F1 | number, d: F1 | number): F1 => (y) => val(f, y) + val(d, y);
/** How far a rounded corner pulls inward near y0 or y1. */
const round = (y0: number, y1: number, r0: number, r1 = r0): F1 => (y) => {
  const q = (d: number, r: number) => (r > 0 && d < r ? r - Math.sqrt(Math.max(0, r * r - (r - Math.max(0, d)) ** 2)) : 0);
  return q(y - y0, r0) + q(y1 - y, r1);
};
const neg = (f: F1, k = 1): F1 => (y) => -f(y) * k;

export function buildNose(b: Geo, g: Geo, st: StockStyle, e: number, zE: number, sg: TrainSigns | null, lod: number) {
  const dt = st.id === 'c951';
  const W = (p: V3): V3 => [p[0], p[1], zE + e * p[2]];
  const N = (n: V3): V3 => [n[0], n[1], n[2] * e];
  const paint: Surf = { c: st.nose, r: 0.26 };
  const mask: Surf = { c: 0x121417, p: P.glassDark, r: 0.12, m: 0.1 };
  const band: Surf = { c: st.band, r: 0.28 };
  const chin: Surf = { c: 0x1e2023, r: 0.5 };
  const roof: Surf = { c: 0x777b80, r: 0.5, m: 0.2 };
  const clear = glazing(0x141c20, 0.3);
  const LO = SKIRT;

  let sh: Shell; const rows: Row[] = [];
  const sp = (to: F1 | number, f: Surf, glass = false): Span => ({ to, f, glass });
  const row = (y0: number, y1: number, ...spans: (Span | Surf)[]) => rows.push({ y0, y1, spans: spans.map((s) => ('to' in s ? s : { to: sh.rim, f: s })) });
  // Outer panes sit slightly inside the inner ones so the jambs cover any mismatch.
  const [py0, py1] = SIX[st.id]?.cabY ?? [PANE_Y0, PANE_Y1], c0 = py0 + 0.01, c1 = py1 - 0.01;
  const X = (x: number): F1 => (y) => sh.uOf(x, y);
  const six = SIX[st.id];
  const sidePane = (): Span[] => [sp(X(six.cabPane[0] + 0.01), mask), sp(X(six.cabPane[1] - 0.01), clear, true)];
  const grey: Surf = { c: 0x6c7074, r: 0.45 };

  if (st.id === 'r151') {
    // Upright front with a shield-shaped black mask, widest at the lamps.
    sh = new Shell(curve([[LO, NOSE_D - 0.3], [0.0, NOSE_D - 0.2], [0.6, NOSE_D - 0.18], [1.4, NOSE_D - 0.3], [2.05, NOSE_D - 0.45], [2.35, NOSE_D - 0.62], [ROOF, NOSE_D - 1.2]]), 4.2);
    const edge = curve([[0.05, 0.75], [0.3, 1.0], [0.85, 1.32], [1.5, 1.3], [2.2, 1.22]]);
    const trim = plus(edge, 0.06);
    row(LO, -0.12, sp(1.25, chin), grey);
    row(-0.12, 0.0, sp(1.25, chin), grey);
    row(0.0, 0.08, sp(edge, grey), paint);
    row(0.08, 0.6, sp(edge, mask), sp(trim, grey), paint);
    row(0.6, c0, sp(edge, mask), paint);
    row(c0, c1, sp(X(PANE - 0.01), clear, true), ...sidePane(), sp(edge, mask), paint);
    // white brow plate carrying the authority's name
    const brow = plus(0.74, neg(round(1.84, 2.1, 0.1, 0.02)));
    row(c1, 1.84, sp(edge, mask), paint);
    row(1.84, 2.1, sp(brow, paint), sp(edge, mask), paint);
    row(2.1, 2.2, sp(edge, mask), paint);
    row(2.2, 2.4, sp(1.5, mask), paint);
    row(2.4, ROOF, mask);
  } else if (st.id === 'c151b') {
    // Flat white face with a tall centre door between two trapezoid windows.
    sh = new Shell(curve([[LO, NOSE_D - 0.4], [0.0, NOSE_D - 0.3], [0.8, NOSE_D - 0.3], [1.8, NOSE_D - 0.42], [2.3, NOSE_D - 0.55], [ROOF, NOSE_D - 1.0]]), 6);
    const a = X(0.64), z = plus(lin(0.96, 1.5, 1.86, 1.38), neg(round(0.96, 1.86, 0.05)));
    const side = plus(sh.rim, -0.45);
    row(LO, 0.02, sp(1.3, chin), paint);
    row(0.02, 0.96, paint);
    row(0.96, c0, sp(a, paint), sp(z, mask), paint);
    row(c0, c1, sp(a, paint), ...sidePane(), sp(z, mask), paint);
    row(c1, 1.86, sp(a, paint), sp(z, mask), paint);
    row(1.86, 2.3, paint);
    row(2.3, ROOF, sp(side, paint), roof);
  } else if (st.id === 'c751a') {
    // Rounded white centre door flanked by wraparound black glazing.
    sh = new Shell(curve([[LO, NOSE_D - 0.16], [0.0, NOSE_D - 0.02], [0.3, NOSE_D], [0.8, NOSE_D - 0.12], [1.4, NOSE_D - 0.34], [2.0, NOSE_D - 0.6], [2.35, NOSE_D - 0.85], [ROOF, NOSE_D - 1.4]]), 3.4);
    const p = plus(curve([[0.5, 0.74], [1.2, 0.7], [2.0, 0.66], [2.6, 0.62]]), round(0.5, 4, 0.22));
    const orange: Surf = { c: 0xd8582a, r: 0.34 }, wrap = plus(sh.rim, -0.2);
    row(LO, 0.08, sp(0.62, chin), grey);
    row(0.08, 0.5, paint);
    row(0.5, 0.56, sp(p, paint), sp(wrap, mask), paint);
    row(0.56, 0.78, sp(p, paint), sp(wrap, mask), band);
    row(0.78, 0.89, sp(p, paint), sp(wrap, mask), orange);
    row(0.89, c0, sp(p, paint), mask);
    row(c0, c1, sp(p, paint), ...sidePane(), mask);
    row(c1, 2.4, sp(p, paint), mask);
    row(2.4, ROOF, sp(p, paint), roof);
  } else if (dt) {
    // Strongly raked screen; broad white A-pillars between the screen and the quarter lights.
    sh = new Shell(curve([[LO, NOSE_D - 0.14], [-0.05, NOSE_D - 0.02], [0.3, NOSE_D], [0.7, NOSE_D - 0.08], [1.4, NOSE_D - 0.33], [2.05, NOSE_D - 0.62], [2.3, NOSE_D - 0.8], [ROOF, NOSE_D - 1.35]]), 3.6);
    const m0 = 0.72, m1 = 2.16;
    const pil = plus(curve([[m0, 0.6], [0.95, 0.86], [1.5, 0.88], [m1, 0.76]]), neg(round(m0, m1, 0.1, 0.14)));
    const q0 = 0.9, q1 = 1.93;
    const qa = plus(lin(q0, 1.3, q1, 1.2), round(q0, q1, 0.16, 0.1));
    const grey: Surf = { c: 0x9a9fa4, p: P.brushed, r: 0.35, m: 0.6 };
    row(LO, -0.14, chin);
    row(-0.14, 0.46, sp(0.5, chin), paint);
    row(0.46, 0.6, sp(0.5, grey), paint);
    row(0.6, 0.66, sp(0.5, band), paint);
    row(0.66, m0, sp(0.5, mask), paint);
    row(m0, q0, sp(pil, mask), paint);
    row(q0, c0, sp(pil, mask), sp(qa, paint), mask);
    row(c0, c1, sp(X(PANE - 0.01), clear, true), sp(X(0.61), mask), sp(X(0.71), clear, true), sp(pil, mask), sp(qa, paint), mask);
    row(c1, q1, sp(pil, mask), sp(qa, paint), mask);
    row(q1, m1, sp(pil, mask), sp(lin(q1, 1.4, m1, 1.2), paint), mask);
    row(m1, 2.28, mask);
    row(2.28, ROOF, roof);
  } else {
    // Bulbous front: three black glazed bays split by two tapering white pillars above a red band.
    sh = new Shell(curve([[LO, NOSE_D - 0.16], [-0.05, NOSE_D - 0.02], [0.35, NOSE_D], [0.8, NOSE_D - 0.06], [1.5, NOSE_D - 0.25], [2.05, NOSE_D - 0.48], [2.35, NOSE_D - 0.75], [ROOF, NOSE_D - 1.4]]), 2.7);
    const p0 = lin(0.4, 0.7, 2.4, 0.5), p1 = plus(p0, lin(0.5, 0.05, 1.2, 0.17));
    const end: F1 = (y) => sh.rim - 0.12 - round(0.6, 2.1, 0.35, 0)(y) * 2.2;
    const cap = 2.4;
    row(LO, -0.16, chin);
    row(-0.16, 0.1, sp(lin(-0.16, 2.5, 0.1, 2.1), chin), band);
    row(0.1, 0.3, band);
    row(0.3, 0.5, sp(lin(0.3, 2.1, 0.5, 2.6), paint), band);
    row(0.5, 0.6, sp(plus(p0, neg(round(0.5, 3, 0.08), 2)), mask), paint);
    row(0.6, c0, sp(p0, mask), sp(plus(p1, round(0.6, 3, 0.25)), paint), sp(end, mask), paint);
    const s0 = X(0.99), s1 = X(1.19);
    row(c0, c1, sp(X(PANE - 0.01), clear, true), sp(p0, mask), sp(p1, paint), sp(s0, mask), sp(s1, clear, true), sp(end, mask), paint);
    row(c1, 2.0, sp(p0, mask), sp(p1, paint), sp(end, mask), paint);
    row(2.0, cap, sp(p0, mask), sp(p1, paint), mask);
    row(cap, ROOF, sp(p0, mask), sp(p1, paint), roof);
  }

  for (const r of rows) {
    const nv = Math.max(1, Math.ceil((r.y1 - r.y0) / (lod ? (r.y1 > 2.2 ? 0.08 : 0.25) : six ? 0.08 : 0.06)));
    const crown = r.y1 > 2.2;
    for (const s of [-1, 1]) {
      let from: F1 | number = 0;
      for (const span of r.spans) {
        const A = from, B = span.to; from = B;
        const ym = (r.y0 + r.y1) / 2, len = Math.max(val(B, ym) - val(A, ym), val(B, r.y0) - val(A, r.y0), val(B, r.y1) - val(A, r.y1));
        const nu = Math.max(1, Math.ceil(len / (lod ? (crown ? 0.3 : 0.45) : 0.13)));
        const U = (u: number, v: number): [number, number] => { const y = lerp(r.y0, Math.min(r.y1, CROWN), v); return [s * Math.max(0, lerp(val(A, y), val(B, y), u)), y]; };
        (span.glass ? g : b).patch(span.f, nu, nv, (u, v) => W(sh.at(...U(u, v))), [0, 0, e], { nfn: (u, v) => N(sh.n(...U(u, v))), scale: [len, r.y1 - r.y0] });
      }
    }
  }

  const on = (u: number, y: number, off = 0.006): V3 => W(add(sh.at(u, y), sh.n(u, y), off));
  const nrm = (u: number, y: number) => N(sh.n(u, y));
  /** Line laid on the shell. */
  const ribbon = (f: Surf, pts: [number, number][], w: number, off = 0.006) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [u0, y0] = pts[i], [u1, y1] = pts[i + 1], l = Math.hypot(u1 - u0, y1 - y0) || 1, du = (-(y1 - y0) / l) * w / 2, dy = ((u1 - u0) / l) * w / 2;
      b.q(f, on(u0 - du, y0 - dy, off), on(u1 - du, y1 - dy, off), on(u1 + du, y1 + dy, off), on(u0 + du, y0 + dy, off), nrm(u0, y0));
    }
  };
  const vline = (f: Surf, u: F1 | number, y0: number, y1: number, w = 0.014) => ribbon(f, Array.from({ length: 13 }, (_, i) => { const y = lerp(y0, y1, i / 12); return [val(u, y), y] as [number, number]; }), w);
  const head: Surf = e < 0 ? { c: 0xfff2dc, p: P.glow, e: 3.5 } : { c: 0xff2a14, p: P.glow, e: 5 };
  const housing: Surf = { c: 0x2a2d31, r: 0.2, m: 0.8 };
  /** Lamp housing on the shell: a raised rim around a sunken dark well. Outline in (u, y), u > 0. */
  const well = (s: number, rim: Surf, pts: [number, number][], depth = 0.035) => {
    const cu = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
    const ring = (k: number, off: number) => pts.map(([u, y]) => on(s * lerp(cu, u, k), lerp(cy, y, k), off));
    const C = on(s * cu, cy, 0.004), n = nrm(s * cu, cy);
    const out = ring(1.12, -0.005), lip = ring(1.04, depth), inn = ring(0.94, depth), floor = ring(0.86, 0.006);
    const away = (q: V3): V3 => add(sub(q, C), n, 0.1), toward = (q: V3): V3 => add(sub(C, q), n, 0.1);
    b.band(rim, out, lip, away, true, !!lod); b.band(rim, lip, inn, () => n, true, !!lod); b.band({ ...housing, ao: 0.6 }, inn, floor, toward, true, true);
    const c = b.vert(housing, ...on(s * cu, cy, 0.006), ...n, 0, 0), ids = floor.map((q) => b.vert(housing, ...q, ...n, 0, 0));
    ids.forEach((id, i) => b.triF(c, id, ids[(i + 1) % ids.length]));
  };
  const box2 = (u0: number, y0: number, u1: number, y1: number, r = 0.03): [number, number][] => [[u0 + r, y0], [(u0 + u1) / 2, y0], [u1 - r, y0], [u1, y0 + r], [u1, y1 - r], [u1 - r, y1], [(u0 + u1) / 2, y1], [u0 + r, y1], [u0, y1 - r], [u0, y0 + r]];
  const lens: Surf = { c: 0x9aa0a6, r: 0.15, m: 0.9 };

  for (const s of [-1, 1]) {
    if (st.id === 'r151') {
      // triangular cluster in the lower corner of the mask
      well(s, { c: 0x4a4e54, r: 0.3, m: 0.6 }, [[0.94, 0.46], [1.08, 0.52], [1.22, 0.68], [1.3, 0.86], [1.26, 1.0], [1.08, 0.98], [0.98, 0.88], [0.94, 0.68]], 0.03);
      ribbon(head, [[s * 1.02, 0.6], [s * 1.12, 0.7], [s * 1.2, 0.82], [s * 1.22, 0.92]], 0.04, 0.016);
      for (const [u, y] of [[1.03, 0.76], [1.1, 0.88]]) b.dot(e < 0 ? head : lens, on(s * u, y, 0.014), nrm(s * u, y), 0.04, lod ? 5 : 8);
      if (!lod) vline(mat.seam, s * 0.62, 0.08, 1.8, 0.01);
      for (let i = 0; i < 4; i++) ribbon(mat.under, [[s * 0.6, -0.3 + i * 0.06], [s * 0.9, -0.3 + i * 0.06], [s * 1.2, -0.3 + i * 0.06]], 0.025);
    } else if (st.id === 'c151b') {
      for (const [u, y, f] of [[1.16, 0.62, e < 0 ? { c: 0x8a2420, r: 0.2 } : head], [0.88, 0.52, e < 0 ? head : lens]] as [number, number, Surf][]) {
        const n = lod ? 8 : 12;
        well(s, { c: 0x8a8e92, r: 0.35, m: 0.6 }, Array.from({ length: n }, (_, i) => [u + 0.1 * Math.cos((i / n) * 6.2832), y + 0.1 * Math.sin((i / n) * 6.2832)] as [number, number]), 0.025);
        b.dot(f, on(s * u, y, 0.012), nrm(s * u, y), 0.062, lod ? 6 : 12);
      }
      vline(mat.seam, s * 0.6, 0.02, 2.12, 0.012);
      if (s > 0) ribbon(mat.seam, [[-0.6, 2.12], [0, 2.12], [0.6, 2.12]], 0.012);
    } else if (st.id === 'c751a') {
      // recessed lamp in the grey skirt above a vent
      well(s, { c: 0x5c6064, r: 0.45 }, box2(0.78, -0.1, 1.26, 0.05), 0.04);
      b.dot(head, on(s * 0.93, -0.025, 0.014), nrm(s * 0.93, -0.025), 0.045, lod ? 6 : 10, 1.5);
      b.dot(e < 0 ? lens : head, on(s * 1.12, -0.025, 0.014), nrm(s * 1.12, -0.025), 0.04, lod ? 6 : 10, 1.4);
      if (!lod) {
        well(s, { c: 0x5c6064, r: 0.45 }, box2(0.8, -0.3, 1.22, -0.15, 0.02), 0.02);
        for (let i = 0; i < 3; i++) ribbon(grey, [[s * 0.85, -0.26 + i * 0.035], [s * 1.01, -0.26 + i * 0.035], [s * 1.17, -0.26 + i * 0.035]], 0.012, 0.012);
        vline(mat.seam, s * 0.6, 0.1, 2.1, 0.01);
      }
    } else if (dt) {
      // Swept LED clusters curling up beside the centre door.
      const arc = Array.from({ length: 11 }, (_, i) => { const t = i / 10; return [s * (0.62 + 0.5 * t), 0.34 + 0.36 * t ** 2.2] as [number, number]; });
      ribbon(housing, arc, 0.11, 0.006);
      for (let i = 0; i < 7; i++) { const t = 0.06 + i * 0.145, u = s * (0.62 + 0.5 * t), y = 0.34 + 0.36 * t ** 2.2; b.dot(head, on(u, y, 0.012), nrm(u, y), 0.024, lod ? 5 : 8); }
      ribbon(head, arc.slice(1, 10), 0.018, 0.014);
      if (!lod) vline(mat.rubber, s * 0.55, -0.1, 1.0);
      // marker lamp in the upper screen corner
      const mu = s * 0.64; b.dot(e < 0 ? { c: 0xffc860, p: P.glow, e: 2 } : { c: 0x401008, r: 0.2 }, on(mu, 2.05, 0.01), nrm(mu, 2.05), 0.035, 8, 1.8);
    } else {
      const u = s * 0.98, y = -0.1;
      ribbon(housing, [[u - 0.16, y], [u - 0.05, y], [u + 0.1, y]], 0.14, 0.006);
      b.dot(head, on(u - s * 0.07, y, 0.014), nrm(u, y), 0.055, lod ? 6 : 12);
      b.dot({ c: 0x8a8f94, r: 0.1, m: 0.9 }, on(u + s * 0.05, y, 0.014), nrm(u, y), 0.035, 8);
      if (!lod) {
        for (let i = 0; i < 3; i++) ribbon(mat.rubber, [[s * 0.8, -0.22 - i * 0.035], [s * 1.0, -0.22 - i * 0.035], [s * 1.2, -0.22 - i * 0.035]], 0.016);
        vline(mat.rubber, s * 0.72, -0.3, 0.5);
      }
    }
  }
  if (!lod && six && st.id !== 'r151') {
    for (const s of [-1, 1]) b.tube(mat.rubber, on(s * sh.uOf(1.0, 1.08), 1.08, 0.02), on(s * sh.uOf(0.85, 1.5), 1.5, 0.02), 0.009, 4);
  } else if (!lod) {
    // wiper parked on the centre screen
    const w0 = on(-0.3, 1.03, 0.02), w1 = on(0.15, 1.45, 0.02);
    b.tube(mat.rubber, w0, w1, 0.009, 4);
    b.tube(mat.rubber, on(-0.05, 1.27, 0.015), on(0.36, 1.66, 0.015), 0.008, 4);
  }
  if (sg?.stickers && six && st.id !== 'r151') {
    const y = st.id === 'c751a' ? 0.95 : 1.95, up = norm(sub(on(0, y + 0.1), on(0, y - 0.1))), right: V3 = [e, 0, 0];
    decal(b, { c: st.nose, p: P.sign, r: 0.4 }, on(0, y, 0.012), right, up, st.id === 'c751a' ? 0.9 : 0.6, st.id === 'c751a' ? 0.225 : 0.15, norm(cross(right, up)), sg.stickers.mark);
  }
  if (sg && six && st.id !== 'r151') {
    // small train-number display over one side window
    const u = sh.uOf(0.98, 1.97) * e, y = 1.97, right: V3 = [e, 0, 0];
    const up = norm(sub(on(u, y + 0.1), on(u, y - 0.1))), n = norm(cross(right, up));
    decal(b, litSurf(1.3), on(u, y, 0.03), right, up, 0.42, 0.1, n, sg.dest);
  } else if (st.id === 'r151') {
    // emblem on the brow plate and a small number display beside it
    const ink: Surf = { c: 0x2c3a6a, r: 0.4 };
    ribbon(ink, [[-0.12, 1.9], [0, 1.97], [0.12, 2.04]], 0.025); ribbon(ink, [[-0.12, 2.04], [0, 1.97], [0.12, 1.9]], 0.025);
    if (!lod) for (const s of [-1, 1]) for (let i = 0; i < 9; i++) ribbon({ c: 0x7a9aa4, r: 0.4 }, [[s * (0.2 + i * 0.045), 1.97], [s * (0.23 + i * 0.045), 1.97]], 0.03);
    if (sg) {
      const u = sh.uOf(0.98, 1.9) * e, y = 1.9, right: V3 = [e, 0, 0];
      const up = norm(sub(on(u, y + 0.1), on(u, y - 0.1))), n = norm(cross(right, up));
      decal(b, litSurf(1.3), on(u, y, 0.03), right, up, 0.36, 0.08, n, sg.dest);
    }
  } else if (sg) {
    const y = 1.93, right: V3 = [e, 0, 0];
    const c = on(0, y, 0.02), up = norm(sub(on(0, y + 0.1), on(0, y - 0.1)));
    const n = norm(cross(right, up));
    decal(b, litSurf(1.3), c, right, up, 0.9, 0.127, n, sg.dest);
  }
  b.patch(roof, lod ? 12 : 24, 1, (u, v) => { const p = sh.at(lerp(-sh.rim, sh.rim, u), CROWN); return W([p[0], CROWN, p[2] * v]); }, [0, 1, 0]);
  b.rz(roof, zE, -outX(CROWN), outX(CROWN), CROWN, ROOF, e);
  // underside closure and coupler
  b.patch(chin, 16, 1, (u, v) => { const p = sh.at(lerp(-sh.rim, sh.rim, u), LO); return W([p[0], LO, p[2] * v]); }, [0, -1, 0]);
  const D = sh.depth(-0.3) - 0.05;
  const box = (f: Surf, x0: number, y0: number, d0: number, x1: number, y1: number, d1: number, r = 0.02) => b.bbox(f, x0, y0, zE + e * d0, x1, y1, zE + e * d1, lod ? 0 : r);
  b.tube(mat.under, W([0, -0.42, D - 0.6]), W([0, -0.42, D + 0.02]), 0.07, 8);
  box({ c: 0x4a4642, r: 0.6, m: 0.6 }, -0.17, -0.56, D - 0.08, 0.17, -0.28, D + 0.08);
  box(mat.black, -0.14, -0.7, D - 0.06, 0.14, -0.57, D + 0.04, 0.01);
  if (!lod) b.dot(mat.rubber, W([0.05, -0.42, D + 0.083]), [0, 0, e], 0.07);
  return (x: number, y: number) => zE + e * sh.depthAt(x, y);
}

/** Depth of the console fronts ahead of the cab shaping plane. */
export const CON_D = 0.3;

/** Interior face of the cab: emergency ramp door between two consoles. Returns the z of the header face. */
export function cabInterior(b: Geo, g: Geo, st: StockStyle, e: number, zE: number, front: (x: number, y: number) => number, wall: Surf, ceil: number, lod: number) {
  const dt = st.id === 'c951';
  const Z = (d: number) => zE + e * d, inn: V3 = [0, 0, -e];
  const box = (f: Surf, x0: number, y0: number, d0: number, x1: number, y1: number, d1: number, r = 0.03, skip = '') =>
    b.bbox(f, x0, y0, Z(d0), x1, y1, Z(d1), lod ? 0 : r, skip);
  const F = (x: number, y: number) => (front(x, y) - zE) * e;
  const cw = 0.53, conH = 0.94, n = lod ? 2 : 6, dF = CON_D - 0.1;
  const dLow = Math.min(F(0.6, 0.9), F(0.6, 0)) - 0.1;
  const door: Surf = dt ? { c: 0x2a2d31, r: 0.35 } : wall;
  const back: Surf = dt ? { c: 0x3a3e43, r: 0.35 } : { c: 0xc3c6c8, r: 0.35 };

  // Lining that follows the shell a hand's width inside it.
  const L = (x: number, y: number, off = 0): V3 => [x, y, Z(Math.max(dF + 0.1, F(x, y) - 0.09 - off))];
  const inX = 1.4;
  // Floor and consoles stop short of the outer skin.
  b.patch({ c: st.floor, p: P.vinyl, r: 0.45 }, 12, 1, (u, v) => { const x = lerp(-1.465, 1.465, u); return [x, 0, Z(v * Math.max(dF + 0.15, F(x, 0) - 0.08))]; }, [0, 1, 0]);
  b.ry({ c: 0x9a9ea2, p: P.tread, r: 0.4, m: 0.7 }, 0.003, -cw + 0.02, cw - 0.02, Z(dF + 0.05), Z(dLow), 1);
  b.rz(door, Z(dLow), -cw, cw, 0, conH, -e);
  b.rz({ c: 0x1a1c1f, r: 0.55 }, Z(dLow - 0.005), -cw + 0.04, cw - 0.04, 0.14, 0.64, -e);
  b.rz(mat.yellow, Z(dLow - 0.009), -cw + 0.06, cw - 0.06, 0.18, 0.215, -e);
  box(door, -cw, 0.1, dLow - 0.03, cw, 0.14, dLow + 0.01, 0.01);
  box(door, -cw, 0.64, dLow - 0.04, cw, 0.72, dLow + 0.01, 0.015);
  box(door, -cw, 0.76, dLow - 0.08, cw, conH, dLow + 0.01, 0.02);
  box(mat.green, -0.22, 0.81, dLow - 0.12, 0.22, 0.9, dLow - 0.07, 0.015);
  b.rz({ c: 0x0c3a20, r: 0.6 }, Z(dLow - 0.123), -0.17, 0.17, 0.845, 0.865, -e);
  b.ry(door, conH, -cw, cw, Z(dLow), Z(F(0, conH) - 0.1), 1);

  const hint = (p: V3): V3 => [-p[0] * 0.6, -0.2, -e];
  const pc = (f: Surf, x0: number, x1: number, y0: number, y1: number, m = b, off = 0) =>
    m.patch(f, Math.max(2, Math.round((n * Math.abs(x1 - x0)) / 0.8)), Math.max(2, Math.round((n * (y1 - y0)) / 0.8)), (u, v) => L(lerp(x0, x1, u), lerp(y0, y1, v), off), hint);
  const top = 1.9;
  const open = (f: Surf, x0: number, x1: number, w0: number, w1: number, y0: number, y1: number) => {
    pc(f, x0, w0, conH, top); pc(f, w1, x1, conH, top); pc(f, w0, w1, conH, y0); pc(f, w0, w1, y1, top);
    // dark jambs, with a second layer just behind so views from outside stay sealed
    const ed = (xa: number, ya: number, xb: number, yb: number, dir: V3) => {
      for (const k of [1, -1]) b.patch(mat.rubber, 1, 4, (u, v) => {
        const o = k > 0 ? 0 : -0.006, x = lerp(xa, xb, v) + dir[0] * o, y = lerp(ya, yb, v) + dir[1] * o;
        return mix3(L(x, y), [x, y, Z(F(x, y) - 0.004)], u);
      }, [dir[0] * k, dir[1] * k, 0]);
    };
    ed(w0, y0, w0, y1, [1, 0, 0]); ed(w1, y0, w1, y1, [-1, 0, 0]); ed(w0, y0, w1, y0, [0, 1, 0]); ed(w0, y1, w1, y1, [0, -1, 0]);
    pc(glazing(0x141c20, 0.1), w0, w1, y0, y1, g);
  };
  const six = SIX[st.id];
  if (six && st.id !== 'r151') pc(door, -cw, cw, conH, top); else open(door, -cw, cw, -PANE, PANE, PANE_Y0, PANE_Y1);
  const [w0, w1] = six?.cabPane ?? (dt ? [0.6, 0.72] : [0.98, 1.2]);
  const [y0, y1] = six?.cabY ?? [PANE_Y0, PANE_Y1];
  open(back, cw, inX, w0, w1, y0, y1); open(back, -inX, -cw, -w1, -w0, y0, y1);
  for (const s of [-1, 1]) {
    // console: front face, top and outer closure held inside the skin
    const xo = 1.3, dd = Math.max(dF + 0.1, Math.min(dLow, F(xo, 0.9) - 0.05));
    box(wall, s * cw, 0.1, dF, s * xo, conH, dd, 0.04, 'y');
    box(mat.steel, s * (cw + 0.012), 0, dF + 0.012, s * xo, 0.11, dd, 0, 'yY');
    box(wall, s * cw, 0, dd - 0.05, s * (cw + 0.1), conH, dLow + 0.02, 0, 'y');
    b.rz(wall, Z(dF + 0.1), s * (xo - 0.05), s * 1.47, 0, conH, -e);
    b.patch(wall, n, 1, (u, v) => { const x = s * lerp(cw, 1.47, u); return [x, conH - 0.004, Z(lerp(dF + 0.1, Math.max(dF + 0.1, F(Math.min(Math.abs(x), inX) * s, conH) - 0.07), v))]; }, [0, 1, 0]);
    b.patch(wall, 1, 6, (u, v) => { const y = lerp(conH, top, v); return mix3([s * inX, y, Z(dF + 0.1)], L(s * inX, y), u); }, [-s, 0, 0]);
    b.rx(wall, s * 1.465, 0, 1.96, Z(-0.02), Z(dF + 0.1), -s);
    b.rz(wall, Z(dF + 0.1), s * inX, s * 1.47, conH, 1.96, -e);
    if (!lod) {
      const x0 = cw + 0.14, x1 = xo - 0.12;
      b.rz(mat.seam, Z(dF - 0.002), s * x0, s * x1, 0.2, 0.76, -e);
      b.rz(wall, Z(dF - 0.004), s * (x0 + 0.008), s * (x1 - 0.008), 0.208, 0.752, -e);
      b.dot(mat.steel, [s * (x1 - 0.06), 0.7, Z(dF - 0.007)], inn, 0.014, 6);
      if (dd - dF > 0.4) {
        b.rx(mat.seam, s * (cw - 0.002), 0.2, 0.76, Z(dF + 0.1), Z(dd - 0.08), -s);
        b.rx(wall, s * (cw - 0.004), 0.208, 0.752, Z(dF + 0.108), Z(dd - 0.088), -s);
      }
    }
  }
  // header face closing the saloon ceiling, with a soffit running forward to the lining
  b.poly(wall, [[-1.47, top], [1.47, top], [1.47, 1.96], [st.id === 'c751a' ? 1.3 : 1.13, 2.24], [1.1, ceil + 0.04], [-1.1, ceil + 0.04], [st.id === 'c751a' ? -1.3 : -1.13, 2.24], [-1.47, 1.96]], (x, y) => [x, y, Z(dF + 0.1)], inn);
  b.patch(wall, 12, 1, (u, v) => { const x = lerp(-inX, inX, u); return [x, top, Z(lerp(dF + 0.1, Math.max(dF + 0.1, F(x, top) - 0.09), v))]; }, [0, -1, 0]);
  if (!lod && F(0.4, top) - dF > 0.4) b.ry({ c: 0xfff6ea, p: P.glow, e: 2.4 }, top - 0.004, -0.4, 0.4, Z(dF + 0.2), Z(dF + 0.25), -1);
  return Z(dF + 0.1);
}
