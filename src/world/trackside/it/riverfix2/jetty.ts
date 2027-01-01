// The jetty shortcut across the Boat Quay basin, finished as a floating landing: a decked surface over the
// plain slab, a fendered apron outside its railings, guide piles and a float line that leads into its mouth.
import type { TrackSample } from '../../contract';
import { Ctx, lateral, type PathInfo } from '../../ctx';
import { Frame, UP, add, lerp, lin, mul, norm, shade, sub, type Mat, type V3 } from '../../geo';
import { contact, hash, mirror, trail } from '../../water/parts';
import { APRON, flaresOf, jettyOf, mark, string } from './course';
import { Footprint, built } from '../rivercombo/ground';
import { C } from '../riverfix/marks';
import { M, Pen } from '../stunts/kit';
import type { Out } from '../stunts/ramp';
import type { Look } from './flag';
import { K, bollard, level } from './kit';

const LIFT = 0.055;
const LIP: [number, number][] = [[-0.4, -0.05], [-0.2, LIFT + 0.012], [0.2, LIFT + 0.012], [0.4, -0.05]];
/** Matte threshold strip; the deck surface keeps it from catching the sky. */
const LIP_MAT = K.deck(0x5a5854, true);
const deckOf = (look: Look) => (look === 'timber' ? K.deck(0x76604c, false) : K.deck(0x7c7972, true));

/** Pieces of the jetty, each about 40 m long. */
export function jettyJobs(ctx: Ctx): ((look: Look, o: Out) => void)[] {
  const pi = jettyOf(ctx), main = ctx.paths[0];
  if (!pi || !main) return [];
  const L = pi.p.length, n = Math.max(1, Math.round(L / 40));
  const jobs = Array.from({ length: n }, (_, i) => (look: Look, o: Out) => deckRun(ctx, pi, main, (L * i) / n, (L * (i + 1)) / n, look, o));
  jobs.push((_l, o) => leadIn(ctx, pi, main, o));
  // The moored fleet keeps off the apron and the lead-in.
  return jobs.map((job, i) => (look: Look, o: Out) => {
    job(look, o);
    if (!i || !built.afloat) built.afloat = new Footprint();
    built.afloat.add(o.near.pos.a, o.near.idx);
  });
}

/** How far a point lies outside the main lane. */
function offLane(ctx: Ctx, main: PathInfo, s: number, p: V3) {
  const c = ctx.frameAt(main, s);
  return Math.abs(lateral(c, p)) - c.halfWidth;
}

function deckRun(ctx: Ctx, pi: PathInfo, main: PathInfo, s0: number, s1: number, look: Look, o: Out) {
  const br = pi.p.branch!, L = pi.p.length, inner = -br.side, wy = pi.p.samples[0]!.pos.y;
  const timber = look === 'timber';
  const walled = (q: TrackSample, sg: number) => (sg > 0 ? q.wallL : q.wallR);
  const off = (q: TrackSample, d: number) => offLane(ctx, main, q.mainS, Ctx.pt(q, d));
  const pads = (ctx.track.pads ?? []).filter((p) => p.path === pi.p.index).map((p) => ({ a: p.s - p.length / 2 - 1.4, b: p.s + p.length / 2 + 0.9, hw: p.width / 2 + 0.1, d: p.offset }));

  /** Reach of the deck from the centre toward the inner side, clipped at the main lane. */
  const reach = (q: TrackSample) => {
    const e = Ctx.edge(q, inner);
    if (walled(q, inner) || off(q, inner * e) > -0.15) return e;
    let a = -Ctx.edge(q, -inner), b = e;
    if (off(q, inner * a) < -0.15) return a;
    for (let i = 0; i < 12; i++) { const h = (a + b) / 2; if (off(q, inner * h) < -0.15) b = h; else a = h; }
    return a;
  };

  const cuts: number[] = [];
  const steps = Math.ceil((s1 - s0) / 1.25);
  for (let i = 0; i <= steps; i++) cuts.push(lerp(s0, s1, i / steps));
  for (const p of pads) for (const s of [p.a, p.b]) if (s > s0 && s < s1) cuts.push(s);
  cuts.sort((a, b) => a - b);
  const rows = cuts.map((s) => { const q = ctx.frameAt(pi, s), r = reach(q), e = Ctx.edge(q, -inner); return { q, lo: inner > 0 ? -e : -r, hi: inner > 0 ? r : e }; });

  const deck = deckOf(look);
  const kerb = timber ? M.beam(0x5a4432) : K.granite(0x8c8880, 0.3);
  const hull = M.poly(0x33373b, 0.6), apron = timber ? M.wood(0x6e5440) : K.granite(0x6c6a66, 0.5);
  const both = [new Pen(o.near, wy, 2, true), new Pen(o.far, wy, 2, false)];

  for (const p of both) {
    const g = p.g;
    const vert = (r: (typeof rows)[number], d: number) => {
      const mouth = walled(r.q, inner) ? 9 : Math.max(0, off(r.q, d));
      g.ext = [r.q.halfWidth, Math.min(9, mouth, r.q.s + 0.3, L - r.q.s + 0.3), wy, 2];
      return g.vert(Ctx.pt(r.q, d, LIFT), UP, d, r.q.s, deck);
    };
    const strip = (A: (typeof rows)[number], B: (typeof rows)[number], a0: number, a1: number, b0: number, b1: number) => {
      if (a1 - a0 < 0.02 && b1 - b0 < 0.02) return;
      const n = Math.max(1, Math.ceil(Math.max(a1 - a0, b1 - b0) / 2));
      for (let k = 0; k < n; k++) {
        const i0 = vert(A, lerp(a0, a1, k / n)), i1 = vert(A, lerp(a0, a1, (k + 1) / n)), i2 = vert(B, lerp(b0, b1, (k + 1) / n)), i3 = vert(B, lerp(b0, b1, k / n));
        // +d is to the left of travel, so this winding faces up.
        g.idx.push(i0, i3, i2, i0, i2, i1);
      }
    };
    for (let i = 0; i + 1 < rows.length; i++) {
      const A = rows[i]!, B = rows[i + 1]!, mid = (A.q.s + B.q.s) / 2, pad = pads.find((q) => mid > q.a && mid < q.b);
      if (pad) { strip(A, B, A.lo, pad.d - pad.hw, B.lo, pad.d - pad.hw); strip(A, B, pad.d + pad.hw, A.hi, pad.d + pad.hw, B.hi); }
      else strip(A, B, A.lo, A.hi, B.lo, B.hi);
    }
    p.use(0, 0, 2);
  }

  // Threshold plate where the deck meets the river.
  const lip = rows.filter((r) => !walled(r.q, inner) && r.hi - r.lo > 0.05).map((r) => Ctx.pt(r.q, inner > 0 ? r.hi : r.lo));
  if (lip.length > 1) {
    for (const p of both) p.sweep(lip, LIP, LIP_MAT, { ao: [0.7, 1, 1, 0.7] });
  }

  // Apron, kerb and fenders outside each walled side.
  const boats = ((ctx.track.meta?.river ?? {}) as { boats?: [number, number, number][] }).boats ?? [];
  const room = (q: TrackSample, sg: number, w: number) => {
    const c = Ctx.pt(q, sg * (Ctx.edge(q, sg) + w));
    if (off(q, sg * (Ctx.edge(q, sg) + w)) < 1.3) return false;
    if (ctx.onTrack(c[0], c[1], c[2], 1.0, q)) return false;
    const wet = ctx.opts.site?.waterAt;
    if (wet && wet(c[0], c[2]) === null) return false;
    return !boats.some(([x, z, h]) => { const dx = c[0] - x, dz = c[2] - z, al = Math.max(-7, Math.min(7, dx * Math.sin(h) + dz * Math.cos(h))); return Math.hypot(dx - Math.sin(h) * al, dz - Math.cos(h) * al) < 2.6; });
  };
  for (const sg of [1, -1]) {
    const W = sg === inner ? 1.1 : APRON, top = 0.16;
    const E = (s: number, w: number, h = 0) => { const q = ctx.frameAt(pi, s); return Ctx.pt(q, sg * (Ctx.edge(q, sg) + w), h); };
    const seg = 2.5, n = Math.max(1, Math.round((s1 - s0) / seg)), U = (s1 - s0) / n;
    const has = (s: number) => { const q = ctx.frameAt(pi, s); return walled(q, sg) && walled(ctx.frameAt(pi, Math.min(L, s + 0.5)), sg); };
    let line: V3[] = [];
    const flush = () => { trail(o.decal, line, 0.2, 0.6, 0.6); line = []; };
    for (let i = 0; i < n; i++) {
      const a = s0 + i * U, b = a + U, m = a + U / 2, gi = Math.floor(m / seg);
      if (!has(a) || !has(b)) { flush(); continue; }
      const wide = room(ctx.frameAt(pi, a), sg, W + 0.3) && room(ctx.frameAt(pi, b), sg, W + 0.3);
      const w = wide ? W : 0.7, k = 0.9 + hash(gi, sg) * 0.16;
      const out = Ctx.outDir(ctx.frameAt(pi, m), sg), fwd = norm(sub(E(b, 0), E(a, 0)));
      const before = a < 0.1 || !has(a - 0.6) || (wide && !room(ctx.frameAt(pi, a - 0.6), sg, W + 0.3));
      const after = b > L - 0.1 || !has(b + 0.6) || (wide && !room(ctx.frameAt(pi, b + 0.6), sg, W + 0.3));
      if (!line.length) line.push(E(a, w));
      line.push(E(b, w));
      for (const p of both) {
        p.use(0, 0, gi % 7);
        // Kerb wrapping the foot of the railing.
        const H = 0.24;
        p.quad(E(a, -0.04, 0), E(b, -0.04, 0), E(b, -0.04, H), E(a, -0.04, H), mul(out, -1), kerb, [a, 0, b, 0, b, H, a, H], 0.8, 1);
        p.quad(E(a, -0.04, H), E(b, -0.04, H), E(b, 0.56, H), E(a, 0.56, H), UP, kerb, [a, 0, b, 0, b, 0.6, a, 0.6]);
        p.quad(E(a, 0.56, top), E(b, 0.56, top), E(b, 0.56, H), E(a, 0.56, H), out, kerb, [a, 0, b, 0, b, 0.08, a, 0.08]);
        p.quad(E(a, 0.56, top), E(b, 0.56, top), E(b, w, top), E(a, w, top), UP, shade(apron, k), [a, 0.56, b, 0.56, b, w, a, w]);
        p.quad(E(a, w, -0.3), E(b, w, -0.3), E(b, w, top), E(a, w, top), out, hull, [a, 0, b, 0, b, 0.46, a, 0.46], 0.7, 1);
        for (const [on, s, d] of [[before, a, -1], [after, b, 1]] as const) if (on) {
          p.quad(E(s, -0.04, -0.3), E(s, w, -0.3), E(s, w, top), E(s, -0.04, top), mul(fwd, d), hull);
          p.quad(E(s, -0.04, top), E(s, 0.56, top), E(s, 0.56, H), E(s, -0.04, H), mul(fwd, d), kerb);
        }
        p.bar(E(a, w + 0.05, top - 0.06), E(b, w + 0.05, top - 0.06), 0.12, 0.16, K.rubber);
        if (!wide) continue;
        const f = level(E(m, w + 0.16, 0.12), fwd);
        if (gi % 2 === 0) p.ring(f, 0.27, 0.1, K.rubber);
        if (gi % 4 === 1) bollard(p, level(E(m, w - 0.3, top), fwd));
        if (gi % 7 === 3) pile(p, E(m, w + 0.35), fwd, out, timber ? M.beam(0x4e4034) : M.coat(0x6a6e70), 1.9);
      }
      if (wide && gi % 7 === 3) { const c = E(m, w + 0.35); contact(o.decal, Frame.at(c, 0), 0.3, 0.3, 0.7, 1); mirror(o.decal, c, 0.25, 2.2, lin(0x4e4034), 0.8, 0.1, 0.8); }
    }
    flush();
  }
}

/** Guide pile holding the floating deck, with a pale cap. */
export function pile(p: Pen, c: V3, fwd: V3, out: V3, m: Mat, h = 2.3) {
  const f = level(c, fwd);
  p.rod(add(c, UP, -0.5), add(c, UP, h), 0.22, m, 10);
  p.turn(f.child(0, h, 0), [[0.235, -0.35, 0.235, 0, M.coat(0xc8c4b8, 0.6)], [0.235, 0, 0.01, 0.16, M.coat(0xc8c4b8, 0.6)]], 10);
  if (p.fine) {
    p.bar(add(add(c, out, -0.5), UP, 0.1), add(add(c, out, -0.1), UP, 0.1), 0.7, 0.14, K.iron);
    p.rod(add(c, UP, 0.02), add(c, UP, 0.2), 0.27, K.iron, 10);
  }
}

/** Sweeps the float line out from the main edge to each outer corner of the jetty. */
function leadIn(ctx: Ctx, pi: PathInfo, main: PathInfo, o: Out) {
  const br = pi.p.branch!, wy = pi.p.samples[0]!.pos.y;
  const both = [new Pen(o.near, wy, 1, true), new Pen(o.far, wy, 1, false)];
  const col = br.side > 0 ? C.red : C.ochre;
  for (const f of flaresOf(ctx)) {
    const n = Math.max(1, Math.round(f.len / 12)), U = f.len / n;
    for (let i = 0; i < n; i++) {
      mark(o, both, f.at(i / n), col, false, 1);
      string(o, both, (t) => f.at((i + t) / n), U, col, true);
    }
    mark(o, both, f.at(1), col, true, 1.1);

    // Threshold across the square end of the deck.
    const q = pi.p.samples[f.end ? pi.p.samples.length - 1 : 0]!, e = Ctx.edge(q, f.side);
    let lo = -e, hi = e;
    for (let i = 0; i < 14; i++) { const h = (lo + hi) / 2; if (offLane(ctx, main, q.mainS, Ctx.pt(q, f.side * h)) < -0.15) lo = h; else hi = h; }
    if (e - hi < 0.5) continue;
    const lip = [0, 0.5, 1].map((t) => Ctx.pt(q, f.side * lerp(hi, e, t)));
    for (const p of both) p.sweep(lip, LIP, LIP_MAT, { ao: [0.7, 1, 1, 0.7] });
  }
}
