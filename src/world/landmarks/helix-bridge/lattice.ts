import { at, CHORD_E, CHORD_H, FORKS, FRAME, HALF, POD_GATE, PIERS, toSE, wayP, RAMPS, smooth01, type V2, type V3 } from './layout';

export type Kind = 'outer' | 'inner' | 'lower';
export const OUT_R = 5.4, OUT_C = 2.32, TUBE_R = 0.1365;
const DEG = Math.PI / 180;
/** Inner arch: apex 5.1 m above the deck, squarer than the real one to leave headroom over the rail. */
export const IN_H = 5.5;
const IN_P = 2 / 2.75;

/** Outer circle at angle theta (0 = west, 90 deg = crown). */
export const outerAt = (th: number): V2 => [OUT_R * Math.cos(th), OUT_C + OUT_R * Math.sin(th)];
/** Inner arch; q = 0 on the west chord, 1 on the east chord. */
export function innerAt(q: number): V2 {
  const a = q * Math.PI, c = Math.cos(a), s = Math.max(0, Math.sin(a));
  return [CHORD_E * Math.sign(c) * Math.abs(c) ** IN_P, CHORD_H + IN_H * s ** IN_P];
}
/** Height of the inner arch at offset e. */
export function innerH(e: number): number {
  return CHORD_H + IN_H * Math.max(0, 1 - (Math.abs(e) / CHORD_E) ** (2 / IN_P)) ** (IN_P / 2);
}
/** Inverse: offset from the axis at height h. */
export function innerE(h: number): number {
  return CHORD_E * Math.max(0, 1 - (Math.max(0, h - CHORD_H) / IN_H) ** (2 / IN_P)) ** (IN_P / 2);
}

// ---------- openings in the lattice ----------
interface Opening { side: 1 | -1; a: number; b: number; top: number; taper: number }

/** Span of each fork where steel on the east side has to rise over the drive link. */
function forkOpening(i: number): Opening {
  const r = RAMPS[i], o = -r.dir;
  let a = NaN, b = NaN;
  for (let d = 0; d < 50; d += 0.5) {
    const po = wayP(r, d, o * r.half(d)), pi = wayP(r, d, -o * r.half(d));
    const [so, eo] = toSE(po[0], po[2]), [si, ei] = toSE(pi[0], pi[2]);
    if (isNaN(a) && eo < -HALF - 1.3) a = so;
    if (ei < -5.9) { b = si; break; }
  }
  return { side: -1, a: Math.min(a, b), b: Math.max(a, b), top: 4.35, taper: 11 };
}
export const FORK_GAPS = FORKS.map((_, i) => forkOpening(i));
export const GATE_H = 2.9;
const POD_GAPS: Opening[] = PIERS.map((p) => ({ side: 1, a: p - POD_GATE - 0.4, b: p + POD_GATE + 0.4, top: GATE_H, taper: 3.2 }));
export const OPENINGS = [...POD_GAPS, ...FORK_GAPS];

/** 0..1 weight of the opening on `side` at s. */
const weight = (o: Opening, s: number) => smooth01(1 - Math.max(o.a - s, s - o.b, 0) / o.taper);

/** Lift of the lattice above an opening at s on one side: [height floor, weight]. */
export function liftAt(s: number, side: number): V2 {
  for (const o of OPENINGS) {
    if (o.side !== side || s < o.a - o.taper || s > o.b + o.taper) continue;
    const w = weight(o, s);
    return [CHORD_H + (o.top - CHORD_H) * w, w];
  }
  return [CHORD_H, 0];
}

/** Squeeze the lower part of one side of the section up over an opening, so every tube stays continuous. */
export function fit(s: number, p: V2, crown: number): V2 {
  const [e, h] = p;
  if (Math.abs(e) < 0.05) return p;
  const [floor, w] = liftAt(s, e > 0 ? 1 : -1);
  if (w <= 0) return p;
  const h2 = h >= crown ? h : crown - ((crown - h) * (crown - floor)) / (crown - CHORD_H);
  if (e < 0) {
    // Over the forks spread the squeeze across more of the section so the tubes keep apart.
    return [e, h + (h2 - h) * smooth01((Math.abs(e) - 0.1) / 1.8)];
  }
  // Keep the squeeze to the outer half of the section.
  return [e, h + (h2 - h) * smooth01((Math.abs(e) - 0.2) / 2.4)];
}

export interface Arc { kind: Kind; f0: number; span: number; id: number }

const TOP_OUT = OUT_C + OUT_R, TOP_IN = CHORD_H + IN_H;
/** Last frames of the upper and lower steelwork. */
export const END = 52, LOW_END = 46;

const overhang = (a: Arc) => Math.max(-a.f0 - END, a.f0 + a.span - END, 0);

/** Parameter 0..1 along an arc, with overhanging arcs squeezed to land at the end. */
export function arcT(a: Arc, f: number): number {
  let t = f - a.f0;
  const o = a.kind === 'lower' ? 0 : overhang(a);
  if (o > 0) {
    const k = a.span / (a.span - o);
    t = a.f0 >= 0 ? t * k : a.span - (a.span - t) * k;
  }
  return Math.min(1, Math.max(0, t / a.span));
}

export function raw(a: Arc, f: number): V2 {
  const t = arcT(a, f);
  switch (a.kind) {
    case 'outer': return outerAt((-30 + 240 * t) * DEG);
    case 'inner': return innerAt(1 - t);
    case 'lower': return outerAt((a.id % 2 ? 210 + 120 * t : -30 - 120 * t) * DEG);
  }
}
export function section(a: Arc, f: number): V2 {
  const p = raw(a, f);
  return a.kind === 'lower' ? p : fit(f * FRAME, p, a.kind === 'outer' ? (p[0] < 0 ? TOP_OUT - 0.4 : TOP_OUT - 1.2) : TOP_IN);
}
export const point = (a: Arc, f: number): V3 => { const [e, h] = section(a, f); return at(f * FRAME, e, h); };

export interface Span { arc: Arc; a: number; b: number }

/** Inner helix: five starts, one turn in 20 frames (54 m) against 24 for the outer. */
export const IN_STEP = 4, IN_SPAN = 10;

/** True where the drive links pass through the steel below the east edge. */
export const lowBlocked = (s: number, e: number) => e < -0.5 && FORK_GAPS.some((g) => s > g.a - 6 && s < g.b + 6);

/** Lay out every length of helix tube. */
export function layoutArcs(): Span[] {
  const out: Span[] = [];
  const add = (arc: Arc, maxO: number) => {
    const o = overhang(arc);
    if (o > maxO) return;
    out.push({ arc, a: Math.max(arc.f0, -END), b: Math.min(arc.f0 + arc.span, END) });
  };
  for (let f0 = -72; f0 <= 56; f0 += 4) {
    add({ kind: 'outer', f0, span: 16, id: ((f0 / 4) % 6 + 6) % 6 }, 8);
    add({ kind: 'inner', f0: f0 + 1, span: IN_SPAN, id: ((f0 / IN_STEP) % 5 + 5) % 5 }, 5);
    for (const id of [0, 1]) {
      const arc: Arc = { kind: 'lower', f0, span: 8, id };
      if (f0 < -LOW_END || f0 + 8 > LOW_END) continue;
      let st = NaN;
      for (let i = 0; i <= 17; i++) {
        const f = f0 + i / 2, ok = i <= 16 && !lowBlocked(f * FRAME, raw(arc, f)[0]);
        if (ok && isNaN(st)) st = f;
        if (!ok && !isNaN(st)) { if (f - 0.5 - st >= 2) out.push({ arc, a: st, b: f - 0.5 }); st = NaN; }
      }
    }
  }
  return out;
}

export const spans = layoutArcs();

export interface Node { span: Span; e: number; h: number; t: number; f: number }
/** Node of a span at frame f, or undefined outside it. */
export function nodeAt(span: Span, f: number): Node | undefined {
  if (f < span.a - 1e-6 || f > span.b + 1e-6) return undefined;
  const [e, h] = section(span.arc, f);
  return { span, e, h, t: arcT(span.arc, f), f };
}

/** Helix-skewed canopy ribbons between two neighbouring inner tubes, as in the aerial photos. */
export interface Canopy { f0: number; q0: number; q1: number; mesh: boolean; /** The slanted ends lean the other way. */ flip: boolean }
const c = (f0: number, mesh = false): Omit<Canopy, 'flip'> => ({ f0: f0 + 1, q0: 0.12, q1: 0.88, mesh });
export const CANOPIES: Canopy[] = [
  c(-48), c(-44, true),
  c(-28, true), c(-24), c(-20), c(-16),
  c(4), c(8), c(12), c(16, true),
  c(24),
].map((k, i) => ({ ...k, flip: i % 2 === 1 }));
export const canopyF = (k: Canopy, q: number) => k.f0 + (1 - q) * IN_SPAN;
export const CANOPY_W = IN_STEP;
