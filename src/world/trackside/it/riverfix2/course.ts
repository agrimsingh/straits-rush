// The float line that leads from the river course edge into the jetty shortcut, in the course edge's own floats.
import type { TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, add, len, lerp3, lin, norm, shade, sub, type V3 } from '../../geo';
import { contact, hash, mirror, trail } from '../../water/parts';
import { C, can, float, rope, squat } from '../riverfix/marks';
import { M, type Pen } from '../stunts/kit';
import type { Out } from '../stunts/ramp';

export const JETTY = 'jetty-cut';
const OUT = 0.45, FLARE = 18;
/** How far outside the jetty's railing its apron reaches. */
export const APRON = 1.5;

export const jettyOf = (ctx: Ctx): PathInfo | undefined => ctx.paths.find((p) => p?.p.id === JETTY && p.p.branch);

/** A sweep of the float line from the main edge out to a corner of the jetty. `at(0)` lies on the main edge. */
interface Flare { side: number; s0: number; s1: number; len: number; at: (t: number) => V3; end: boolean }

const flares = new WeakMap<Ctx, Flare[]>();
export function flaresOf(ctx: Ctx): Flare[] {
  let list = flares.get(ctx);
  if (list) return list;
  list = [];
  flares.set(ctx, list);
  const pi = jettyOf(ctx), main = ctx.paths[0];
  if (!pi || !main) return list;
  const br = pi.p.branch!, side = br.side, S = main.p.samples;
  const walled = (q: TrackSample) => (side > 0 ? q.wallL : q.wallR);
  const edge = (s: number) => { const q = ctx.frameAt(main, s); return Ctx.pt(q, side * (q.halfWidth + OUT)); };
  for (const end of [false, true]) {
    const near = S.filter((q) => q.s > br.mainSplitS - 20 && q.s < br.mainMergeS + 20 && !walled(q));
    const gap = end ? near[near.length - 1] : near[0];
    if (!gap) continue;
    const dir = end ? -1 : 1, s0 = gap.s - dir * FLARE;
    const q = pi.p.samples[end ? pi.p.samples.length - 1 : 0]!, q2 = ctx.frameAt(pi, end ? q.s - 4 : 4);
    const corner = (k: TrackSample) => Ctx.pt(k, side * (Ctx.edge(k, side) + APRON + 0.4));
    const A = edge(s0), B = corner(q), L = len(sub(B, A));
    const c1 = add(A, norm(sub(A, edge(s0 - dir * 4))), L * 0.45), c2 = add(B, norm(sub(B, corner(q2))), L * 0.35);
    const at = (t: number) => { const a = lerp3(A, c1, t), b = lerp3(c1, c2, t), c = lerp3(c2, B, t); return lerp3(lerp3(a, b, t), lerp3(b, c, t), t); };
    let l = 0;
    for (let i = 0; i < 12; i++) l += len(sub(at((i + 1) / 12), at(i / 12)));
    list.push({ side, s0: Math.min(s0, gap.s), s1: Math.max(s0, gap.s), len: l, at, end });
  }
  return list;
}

export function mark(o: Out, both: Pen[], c: V3, col: number, tall: boolean, k: number) {
  let h = 0;
  for (const p of both) h = tall ? can(p, c, col, k) : squat(p, c, col, k);
  mirror(o.decal, c, 0.45 * k, h, lin(col), 0.5, 0.2);
  contact(o.decal, Frame.at(c, 0), 0.5 * k, 0.5 * k, 0.8, 0.9);
}

/** Floats strung along `P` between two marks `U` metres apart. */
export function string(o: Out, both: Pen[], P: (t: number) => V3, U: number, col: number, bend: boolean, g0 = 1.2, g1 = 1.2) {
  const line = [0, 0.25, 0.5, 0.75, 1].map(P), tint = M.poly(col, 0.6), pale = M.poly(C.white, 0.6);
  for (const p of both) { p.use(); rope(p, line, 0.03); }
  const inner = U - g0 - g1;
  if (inner < 0.8) return;
  const m = Math.max(1, Math.round(inner / 2)), step = inner / m;
  for (let j = 0; j < m; j++) {
    const t = (g0 + (j + 0.5) * step) / U, c = P(t), r = hash(c[0], c[2]);
    const dir = sub(P(Math.min(1, t + 0.03)), P(Math.max(0, t - 0.03)));
    const body = shade(bend || j % 2 === 0 ? tint : pale, 0.9 + r * 0.15);
    for (const p of both) { p.use(0, 0, r * 9); float(p, c, dir, step * 0.42, bend ? 0.34 : 0.3, body, bend ? pale : undefined); }
  }
  trail(o.decal, line, 0.25, 0.5, 0.7);
}

/** Whether the lead-in to the jetty takes over this side of the main course edge at `s`. */
export const flaredAt = (ctx: Ctx) => {
  const fl = flaresOf(ctx);
  return (side: number, s: number) => fl.some((f) => f.side === side && s > f.s0 - (f.end ? 6 : 0) && s < f.s1 + (f.end ? 0 : 6));
};
