// The river course edge and the grind rail beside it, kept low so the quays and open water stay in view.
import type { Rail, TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, add, cross, len, lerp, lerp3, lin, mul, norm, shade, sub, v3, type Geo, type V3 } from '../../geo';
import { glow } from '../../props';
import { contact, hash, mirror, trail } from '../../water/parts';
import { M, Pen } from '../stunts/kit';
import type { Out } from '../stunts/ramp';
import type { Lane } from '../stunts/water';
import type { Fix } from './flag';
import { C, can, float, rope, squat, turned } from './marks';

function afloatAt(ctx: Ctx, q: TrackSample, p: V3) {
  if (ctx.onTrack(p[0], p[1], p[2], -0.3, q)) return false;
  const w = ctx.opts.site?.waterAt;
  return !w || w(p[0], p[2]) !== null;
}

/** One stretch of both course edges. `gap` names stretches another line takes over. */
export function lowLane(ctx: Ctx, { pi, run }: Lane, fix: Fix, o: Out, fx: Geo, gap?: (side: number, s: number) => boolean) {
  const q0 = pi.p.samples[run[0]!]!, L = (run.length - 1) * pi.p.spacing, wy = q0.pos.y;
  const both = [new Pen(o.near, wy, 1, true), new Pen(o.far, wy, 1, false)];
  const corners = (ctx.track.corners ?? []).filter((c) => (c.path ?? 0) === pi.p.index && c.turnDeg > 20);
  const strung = fix === 'floats', span = strung ? 12 : 6;
  const n = Math.max(1, Math.round(L / span)), U = L / n;
  // Full-width ramps carry their own marks beside the lip.
  const lips = (ctx.track.ramps ?? []).filter((r) => (r.path ?? 0) === pi.p.index && r.width >= ctx.frameAt(pi, r.s - 0.5).halfWidth * 2 - 0.5).map((r) => r.s);

  for (const side of [1, -1]) {
    const col = side > 0 ? C.red : C.ochre, tint = M.poly(col, 0.6), pale = M.poly(C.white, 0.6);
    const at = (s: number, e = 0) => { const q = ctx.frameAt(pi, q0.s + s); return { q, p: Ctx.pt(q, side * (q.halfWidth + 0.45 + e)) }; };
    const open = (s: number) => { const a = at(s); return !gap?.(side, q0.s + s) && afloatAt(ctx, a.q, a.p); };
    const bendAt = (s: number) => corners.some((c) => c.dir === -side && q0.s + s > c.s0 - 8 && q0.s + s < c.apex + 12);
    const mark = (s: number, tall: boolean, k: number) => {
      if (!open(s) || lips.some((l) => Math.abs(q0.s + s - l) < 3.5)) return;
      const c = at(s).p;
      let h = 0;
      for (const p of both) h = tall ? can(p, c, col, k) : squat(p, c, col, k);
      mirror(o.decal, c, 0.45 * k, h, lin(col), 0.5, 0.2);
      contact(o.decal, Frame.at(c, 0), 0.5 * k, 0.5 * k, 0.8, 0.9);
      if (tall) glow(fx, add(c, UP, h), lin(0xe8d8b0), 0.9, 0.35);
    };

    for (let i = 0; i < n; i++) {
      const a = i * U, b = a + U, gi = Math.round((q0.s + a) / span), bend = bendAt(a + U / 2);
      if (strung) mark(a, bend || gi % 3 === 0, 1.05);
      else mark(a, bend ? gi % 2 === 0 : gi % 3 === 0, 1.1);
      // The line bows a little outward between marks.
      const bow = (t: number) => Math.sin(t * Math.PI) * (strung ? 0.35 : 0.2);
      const P = (t: number) => at(lerp(a, b, t), bow(t)).p;
      const ok = [0.1, 0.5, 0.9].every((t) => open(lerp(a, b, t)));
      if (!ok) continue;
      const line = [0, 0.25, 0.5, 0.75, 1].map(P);
      for (const p of both) { p.use(); rope(p, line, strung ? 0.03 : 0.025); }
      if (strung) {
        const m = Math.max(3, Math.round((U - 2.6) / 2)), step = (U - 2.6) / m;
        for (let j = 0; j < m; j++) {
          const t = (1.3 + (j + 0.5) * step) / U, c = P(t), r = hash(c[0], c[2]);
          const dir = sub(P(t + 0.03), P(t - 0.03)), body = shade(bend || j % 2 === 0 ? tint : pale, 0.9 + r * 0.15);
          for (const p of both) { p.use(0, 0, r * 9); float(p, c, dir, step * 0.42, bend ? 0.34 : 0.3, body, bend ? pale : undefined); }
        }
        trail(o.decal, line, 0.25, 0.5, 0.7);
      } else {
        const c = P(0.5), dir = sub(P(0.55), P(0.45));
        for (const p of both) { p.use(0, 0, gi % 7); float(p, c, dir, 0.7, 0.26, bend ? tint : pale); }
        trail(o.decal, line, 0.08, 0.3, 0.45);
      }
    }
  }
}

/** Grind rail over the water: brushed steel on low grey floats, with the ride colour kept to short collars. */
export function quietRail(ctx: Ctx, pi: PathInfo, r: Rail, i0: number, i1: number, o: Out) {
  const pts = r.points.slice(i0, i1 + 1).map((p) => add(v3(p), UP, -0.08)), wy = ctx.frameAt(pi, r.s0).pos.y;
  const foot = pts.map((p) => [p[0], wy, p[2]] as V3);
  const steel = M.steel(0xb4b8bc, 0.55, 0.38), iron = M.coat(0x3a3d42), galv = M.steel(0x8c9094, 0.45, 0.5);
  const hull = M.poly(0x4a4e52, 0.6), deck = M.sheet(0x8a8c88, 0.8), cue = M.mark(C.ride, 0.25), lamp = M.lamp(0x9a8ed0, 0.6), stripe = M.mark(C.ride, 0.1);
  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, wy, 3, fine);
    p.use();
    p.g.sweepTube(pts, 0.1, steel, fine ? 10 : 6);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = foot[i]!, b = foot[i + 1]!, dir = norm(sub(b, a)), rt = cross(dir, UP), L = len(sub(b, a));
      const f = new Frame(lerp3(a, b, 0.5), rt, UP, mul(dir, -1)), h = lerp(pts[i]![1], pts[i + 1]![1], 0.5) - wy;
      const top = Math.min(0.16, h - 0.16), k = 0.92 + hash(a[0], a[2]) * 0.14;
      p.use(0, 0, i % 6);
      p.box(f, 0, top - 0.3, 0, 1.1, 0.4, L - 0.2, hull);
      p.box(f, 0, top - 0.06, 0, 1.24, 0.12, L - 0.12, shade(deck, k), 0.02);
      if (fine) for (const sg of [-1, 1]) p.box(f, sg * 0.64, top - 0.07, 0, 0.06, 0.07, L - 0.4, M.rubber(C.dark));
      // Trestle under the rail.
      if (h - top > 0.14) {
        p.box(f, 0, top + 0.012, 0, 0.7, 0.025, 0.3, iron);
        if (fine) {
          for (const sg of [-1, 1]) { p.bar(f.p(sg * 0.28, top, 0), f.p(sg * 0.05, h - 0.08, 0), 0.14, 0.06, galv, f.z); p.bolt(f.p(sg * 0.3, top + 0.025, 0.11), UP, 0.02); }
        } else p.bar(f.p(0, top, 0), f.p(0, h - 0.08, 0), 0.12, 0.12, galv);
      }
      // A painted collar and a short lamp on every float, with a thin stripe down the deck.
      const c0 = lerp3(pts[i]!, pts[i + 1]!, 0.5);
      p.rod(add(c0, dir, -0.5), add(c0, dir, 0.5), 0.107, cue, 10);
      for (const sg of [-1, 1]) {
        const x = sg * 0.48, e = L * 0.4;
        p.quad(f.p(x - 0.05, top + 0.012, e), f.p(x + 0.05, top + 0.012, e), f.p(x + 0.05, top + 0.012, -e), f.p(x - 0.05, top + 0.012, -e), UP, stripe);
        if (i % 2) p.box(f, x, top + 0.025, 0, 0.12, 0.03, 0.5, lamp);
      }
      if (fine) p.rod(add(pts[i]!, dir, -0.05), add(pts[i]!, dir, 0.05), 0.11, iron, 8);
    }
    if (i0 === 0) {
      // Lead-in float with a low beacon.
      const dir = norm(sub(foot[1]!, foot[0]!)), f = new Frame(foot[0]!, cross(dir, UP), UP, mul(dir, -1));
      p.use();
      p.box(f, 0, -0.05, 0.6, 1.2, 0.4, 1.1, hull, 0.08);
      turned(p, f.child(0, 0.15, 0.7), [[0.36, 0, cue], [0.34, 0.08, cue], [0.18, 0.24, lamp], [0.16, 0.42, iron], [0.18, 0.44, iron], [0.001, 0.52]], 12);
    }
  }
  trail(o.decal, foot, 0.65, 0.8, 0.9);
}
