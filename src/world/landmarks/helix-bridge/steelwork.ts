// Steelwork of the Helix, laid out as in photographs from Bayfront Bridge and from the air.
// The helix tubes lead; the struts between the two helices stand in the plane of each frame, so in elevation
// they read as an even comb. Under the deck a sparse truss leaves the curves of the tubes open.
import { rng } from '../_kit/kit';
import { clearOfRoute } from './corridor';
import { canopyLights, LAMPS, LAMP_H, LED_PITCH, MAGENTA, RIBBON_U, sailP, VIOLET } from './fixtures';
import { arcRuns, at, CHORD_E, CHORD_H, DECK, FRAME, HALF, range, type V2, type V3 } from './layout';
import { CANOPIES, CANOPY_W, END, fit, IN_H, innerAt, innerH, liftAt, lowBlocked, nodeAt, OPENINGS, OUT_C, point, section, spans, TUBE_R, type Node, type Span } from './lattice';
import { len3, mix3, strip, up, type G } from './parts';

export const P = (s: number, q: V2 | Node): V3 => (Array.isArray(q) ? at(s, q[0], q[1]) : at(s, (q as Node).e, (q as Node).h));
export const outer = spans.filter((s) => s.arc.kind === 'outer'), inner = spans.filter((s) => s.arc.kind === 'inner'), lower = spans.filter((s) => s.arc.kind === 'lower');
export const nodesAt = (list: Span[], f: number) => list.map((s) => nodeAt(s, f)).filter((n): n is Node => !!n).sort((a, b) => a.t - b.t);
const hoopAt = (s: number, q: number): V2 => fit(s, innerAt(q), CHORD_H + IN_H);

/** Radius of the outer and lower tubes, drawn heavier than built so the spirals read from the road. */
export const tubeR = (lod: number) => TUBE_R * [1.4, 1.61, 2.6][lod];
const INNER_R = TUBE_R * 1.1;
/** Depth and outward offset of the steel edge beam. */
const EDGE = 0.5, EDGE_OUT = 0.16;

/** Frames to sample, denser where the section bends over an opening. */
function samples(sp: Span, step: number, fine: number): number[] {
  const out = [sp.a];
  let f = sp.a;
  while (f < sp.b - 1e-6) {
    const bent = sp.arc.kind !== 'lower' && OPENINGS.some((o) => f * FRAME > o.a - o.taper - 2 && f * FRAME < o.b + o.taper + 2);
    f = Math.min(sp.b, f + (bent ? fine : step));
    if (sp.b - f < 0.2) f = sp.b;
    out.push(f);
  }
  return out;
}

/** One LED point on the outside of each node of an outer tube. */
export function ledsOn(sp: Span, r: number) {
  const out: { f: number; p: V3; n: V3 }[] = [];
  for (let f = Math.ceil(sp.a + 0.5); f <= sp.b - 0.5; f++) {
    const [e, h] = section(sp.arc, f);
    if (h < 0.5) continue;
    const k = (r + 0.02) / (Math.hypot(e, h - OUT_C) || 1);
    const p = at(f * FRAME, e * (1 + k), h + (h - OUT_C) * k), c = at(f * FRAME, e, h);
    out.push({ f, p, n: [p[0] - c[0], p[1] - c[1], p[2] - c[2]] });
  }
  return out;
}

export function helices({ b, m, M, lod, glare }: G) {
  const R = rng('helix-geo-leds');
  const sides = b.pick(10, 6, 3), r = tubeR(lod), ri = lod === 2 ? r * 0.92 : lod ? TUBE_R * 1.265 : INNER_R;
  spans.forEach((sp, i) => {
    const { arc } = sp;
    if (lod === 2 && arc.kind === 'lower' && arc.id) return;
    const fs = lod === 2 ? range(sp.a, sp.b, { outer: 2, inner: 2, lower: 4 }[arc.kind]) : samples(sp, b.pick(0.5, 1), b.pick(0.25, 0.5));
    const pts = fs.map((f) => point(arc, f));
    const mat = arc.kind === 'inner' ? M.inner : arc.kind === 'lower' ? M.lower : M.outer;
    // u counts one LED pitch per frame, so the halo in the shader sits on each node.
    b.shade({ phase: i * 0.37 }, () => m.tube(mat, pts, arc.kind === 'inner' ? ri : r, sides, arc.kind === 'outer' ? fs.map((f) => (f + 60) * LED_PITCH) : 0));
    if (arc.kind !== 'outer') return;
    for (const { f, p, n } of ledsOn(sp, r)) {
      const roll = R(), pw = 0.8 + 0.4 * R();
      if ((lod === 2 && f % 3) || (lod === 1 && f % 2)) continue;
      const white = roll > 0.94, violet = !white && Math.sin(f * FRAME * 0.045 + 1) + (roll - 0.5) > 0.6;
      if (!lod) m.disc(white ? M.white : violet ? M.led2 : M.led, p, n, 0.05, 5);
      glare.add(p, white ? 0xfff0e0 : violet ? VIOLET : MAGENTA, 0.32, (white ? 0.8 : 1.0) * pw * b.pick(1.0, 1.5, 2.0));
    }
  });
}

/** Collar where members meet a tube. */
function collar({ m, M }: G, sp: Span, f: number, r: number) {
  const a = point(sp.arc, Math.max(sp.a, f - 0.06)), c = point(sp.arc, Math.min(sp.b, f + 0.06));
  m.tube(M.node, [a, mix3(a, c, 0.2), mix3(a, c, 0.8), c], (i) => (i % 3 ? r * 1.16 : r), 8);
}

/** Member that follows the inner arch between two nodes. */
function alongArch(A: Node, B: Node, n = 5): V3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, s = (A.f + (B.f - A.f) * t) * FRAME;
    return P(s, hoopAt(s, 1 - (A.t + (B.t - A.t) * t)));
  });
}
const pathClear = (pts: V3[], r: number) => pts.every((p, i) => !i || clearOfRoute(pts[i - 1], p, r));

function nearest(list: Node[], e: number, h: number, max: number) {
  let best: Node | undefined, d = max;
  for (const n of list) { const k = Math.hypot(n.e - e, n.h - h); if (k < d) { d = k; best = n; } }
  return best;
}

/** Parameter on the inner arch radially inside an outer node. */
const archQ = (o: Node) => Math.atan2(Math.max(0.05, (o.h - CHORD_H) / IN_H), o.e / CHORD_E) / Math.PI;

/** Struts of one frame between the outer and inner helices: a vee from each outer node, or a single tie. */
export function frameStruts(f: number, vee = true): [Node, V2][] {
  const s = f * FRAME, I = nodesAt(inner, f), out: [Node, V2][] = [];
  const land = (p: V2, max: number): V2 => { const n = nearest(I, p[0], p[1], max); return n ? [n.e, n.h] : p; };
  const onHoop = (q: number) => land(hoopAt(s, Math.min(1, Math.max(0, q))), 0.9);
  for (const n of nodesAt(outer, f)) {
    if (n.h <= 0.2) continue;
    if (vee) {
      const q = archQ(n);
      out.push([n, onHoop(q - 0.1)], [n, onHoop(q + 0.1)]);
    } else {
      const e = Math.max(-CHORD_E, Math.min(CHORD_E, n.e * 0.86));
      out.push([n, land(fit(s, [e, innerH(e)], CHORD_H + IN_H), 1.6)]);
    }
  }
  return out;
}

export function bracing(g: G) {
  const { b, m, M, lod } = g;
  if (lod === 2) return;
  const near = lod === 0, rr = near ? 0.06 : 0.081, sd = near ? 5 : 3, R = tubeR(lod);
  const rod = (s0: number, A: V2 | Node, s1: number, B: V2 | Node, r = rr) => {
    const p = P(s0, A), q = P(s1, B);
    if (len3(p, q) <= 0.3 || !clearOfRoute(p, q, r)) return false;
    // Offset each member's texture so neighbouring struts differ.
    m.tube(M.strut, [p, q], r, sd, Math.abs(s0 * 7.31 + p[1] * 3.7) % 11);
    return true;
  };

  // Edge chords, rising over each opening as its header.
  for (const side of [1, -1]) {
    const ss: number[] = [];
    for (let s = -END * FRAME; s < END * FRAME;) {
      ss.push(s);
      s += OPENINGS.some((o) => o.side === side && s > o.a - o.taper - 3 && s < o.b + o.taper + 1) ? (near ? 0.8 : 2) : near ? 5.4 : 11;
    }
    ss.push(END * FRAME);
    m.tube(M.lower, ss.map((s) => at(s, side * CHORD_E, liftAt(s, side)[0])), R * 0.9, near ? 8 : 4);
  }
  const chord = (s: number, side: number): V2 => [side * CHORD_E, liftAt(s, side)[0]];

  // Steel edge beam along the walkway, stopping at the pod gates and the forks. glow 2 marks it for the shader.
  for (const side of [1, -1] as const) for (const [a, z] of arcRuns(side)) {
    const ss = range(a, z, near ? 5.4 : 12), e = side * (HALF + EDGE_OUT);
    const top = ss.map((s) => at(s, e, 0.06)), bot = ss.map((s) => at(s, e, -EDGE)), cap = ss.map((s) => at(s, side * (HALF + 0.05), 0.06));
    b.shade({ glow: 2 }, () => (side > 0 ? strip(g, M.fascia, top, bot, EDGE, true) : strip(g, M.fascia, bot, top, EDGE, true)));
    if (side > 0) strip(g, M.trim, cap, top, 0.1, true); else strip(g, M.trim, top, cap, 0.1, true);
  }

  for (let f = -END; f <= END; f++) {
    const s = f * FRAME, I = nodesAt(inner, f), even = f % 2 === 0;
    const lifted = liftAt(s, 1)[1] > 0 || liftAt(s, -1)[1] > 0;

    if (near || even) for (const [n, to] of frameStruts(f, near)) {
      if (!rod(s, n, s, to) && n.t > 0.06 && n.t < 0.94) rod(s, n, s, chord(s, n.e > 0 ? 1 : -1));
    }
    if (near) {
      const I2 = even ? nodesAt(inner, f - 1) : [];
      for (const n of nodesAt(outer, f)) {
        if (n.h < 0.2) continue;
        // A diagonal to the frame before, every other frame.
        const n2 = nearest(I2, n.e * 0.75, (n.h - OUT_C) * 0.8 + OUT_C - 0.6, 3.5);
        if (n2) rod(s, n, (f - 1) * FRAME, n2, rr * 0.8);
        collar(g, n.span, f, R);
      }
    }

    // Hoops on the inner arch.
    if (I.length && (near || (even && !lifted))) {
      const q0 = I[I.length - 1].t > 0.65 ? 0 : 1 - I[I.length - 1].t, q1 = I[0].t < 0.35 ? 1 : 1 - I[0].t;
      if (q1 - q0 > 0.1) m.tube(M.strut, range(q0, q1, near ? 1 / 16 : 1 / 8).map((q) => P(s, hoopAt(s, q))), rr * 0.9, sd);
    }
    if (near) {
      I.forEach((n, j) => {
        if (n.h > 0.2) collar(g, n.span, f, INNER_R);
        // Diagonal between inner tubes, bent to follow the arch.
        const nx = I[j + 1], ahead = even && nx && nodeAt(nx.span, f + 1);
        if (ahead && nx.t - n.t < 0.5) {
          const pts = alongArch(n, ahead);
          if (pathClear(pts, 0.03)) m.tube(M.strut, pts, rr * 0.6, 4);
        }
      });
      // Zigzag outriggers between the deck edge and the chords.
      if (f < END) for (const d of [1, -1]) if (!lowBlocked(s, d * CHORD_E) && !lowBlocked(s + FRAME, d * CHORD_E))
        rod(even ? s : s + FRAME, [d * HALF, -0.3], even ? s + FRAME : s, [d * CHORD_E, CHORD_H], rr * 0.9);
      // Cross beams carry the deck out to the chords.
      b.beam(M.trim, at(s, lowBlocked(s, -CHORD_E) ? HALF : -CHORD_E, -0.44), at(s, CHORD_E, -0.44), 0.16, 0.24);
    }
    if (!near && !even) continue;
    // Vees from the lower tubes up to the cross beam.
    const low = nodesAt(lower, f).filter((n) => n.h < -0.8).sort((x, y) => x.e - y.e);
    const top = (x: number): V2 => [Math.max(-CHORD_E, Math.min(CHORD_E, x)), Math.abs(x) > HALF ? CHORD_H : -0.5];
    low.forEach((n, i) => {
      if (i && Math.abs(n.e - low[i - 1].e) < 0.4) return;
      const e = Math.max(-HALF, Math.min(HALF, n.e)), w = Math.min(1.6, 0.5 - n.h * 0.4);
      rod(s, n, s, top(e - w));
      if (near) rod(s, n, s, top(e + w));
    });
  }
}

export function canopies({ b, m, M, lod, glare }: G) {
  const nq = b.pick(0.05, 0.06, 0.3), nf = lod === 2 ? 1 : lod ? 2 : 4;
  CANOPIES.forEach((c, idx) => {
    if (lod === 2 && c.mesh) return;
    const qs = range(c.q0, c.q1, nq), ts = range(0, 1, 1 / nf);
    const vs = [0];
    for (let i = 1; i < qs.length; i++) { const A = innerAt(qs[i - 1]), B = innerAt(qs[i]); vs.push(vs[i - 1] + Math.hypot(A[0] - B[0], A[1] - B[1])); }
    const len = vs[vs.length - 1];
    const rows = qs.map((q) => ts.map((t) => sailP(c, q, t)));
    // u spans the full bay so the shader frames the edges, and carries the ribbon's number.
    const mat = c.mesh ? M.mesh : M.canopy, uv = (i: number, j: number) => [ts[j] * CANOPY_W * FRAME + RIBBON_U * (idx + 1), vs[i]] as const;
    b.shade({ phase: len, glow: c.mesh ? 0.8 : 1 }, () => {
      m.sheet(mat, rows, uv, true);
      if (lod) m.sheet(mat, rows, uv, false);
    });
    if (!lod) {
      for (const i of [0, rows.length - 1]) m.tube(M.trim, rows[i], 0.05, 4);
      for (const j of [0, nf]) m.tube(M.trim, rows.map((r) => r[j]), 0.05, 4);
    }
    // Uplights at the lower ends.
    for (const [q, aim, t] of canopyLights(c)) {
      const p = sailP(c, q, t, 0.16), to = sailP(c, aim, t, 0.1);
      const tip = mix3(p, to, 0.22 / len3(p, to));
      if (!lod) m.can(M.node, M.led, p, tip, 0.07, 6);
      if (!c.mesh || lod === 0) glare.add(tip, MAGENTA, 0.5, b.pick(0.45, 0.6, 0.7));
    }
  });
}

/** White downlights clamped under the hoops, in step with the pools in the shader. */
export function lamps({ b, m, M, lod, glare }: G) {
  for (const { s, side, e } of LAMPS) {
    const p = at(s, e, LAMP_H), tip = at(s - 0.05, e - side * 0.1, LAMP_H - 0.2);
    if (lod === 0) {
      const top = at(s, e, innerH(e) - 0.03);
      m.rod(M.node, top, p, 0.025, 4);
      m.can(M.node, M.white, up(p, 0.04), tip, 0.085, 8);
    }
    if (lod < 2 || Math.round(s) % 2 === 0) glare.add([tip[0], DECK + LAMP_H - 0.25, tip[2]], 0xfff0e0, 0.36, b.pick(0.8, 1.0, 1.2));
  }
}
