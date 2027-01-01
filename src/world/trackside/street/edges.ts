// Street edges chosen by place, standing on the unchanged collision line.
import { fencePlan, sign } from '../barriers';
import { recordOf } from '../it/circuit-b/record';
import { Ctx, on, type PathInfo } from '../ctx';
import { E, Frame, Geo, P, UP, cross, dot, extrude, hashStr, lerp3, mat, norm, rng, shade, sub, type Mat, type V3 } from '../geo';
import { blob } from '../props';
import { D, fenceQuad, runs, strip } from '../surface';
import type { BarrierStyle } from '../types';
import { bevelBox } from '../hero';
import { FINISH, encodeFinish } from './finish';
import { STEP, type Layout, type Row, type Run } from './layout';
import { segmentAt, type Fence } from './observed';

const REPLACE = new Set<BarrierStyle>(['fence', 'wall', 'quay', 'street']);
type Kind = Exclude<Fence, 'keep'>;

export const rowAt = (l: Layout, s: number): Row => l.rows[Math.max(0, Math.min(l.rows.length - 1, Math.round(s / STEP)))]!;

export interface EdgeRun { side: 1 | -1; kind: Kind; idx: number[]; striped: boolean; banners: boolean; hedge?: string; deck: boolean; dense: boolean }

function choose(r: Run, k: 0 | 1, deck: boolean, track: string, s: number): Fence {
  const o = { ...r.seen, ...segmentAt(track, s) };
  if (deck) return (k ? o.deckR : o.deckL) ?? (o.fence === 'keep' ? 'keep' : 'bridge');
  return (k ? o.fenceR : o.fenceL) ?? o.fence ?? (r.rank >= 4 ? 'twin' : r.rank >= 3 ? 'lta' : 'bollard');
}

/** Choose where solid kit barriers give way to street edges. Call after crowds are placed. */
export function planEdges(ctx: Ctx, l: Layout): EdgeRun[] {
  const pi = ctx.paths[0]!, S = pi.p.samples, out: EdgeRun[] = [];
  for (const side of [1, -1] as const) {
    const k = side > 0 ? 0 : 1, need = fencePlan(ctx, pi, side);
    const pick = (i: number): Kind | null => {
      const q = S[i]!, st = pi.styles[i]!, row = rowAt(l, q.s);
      if (!row.run || row.w < 0.5 || !q.solid || !(side > 0 ? q.wallL : q.wallR) || (side > 0 ? q.rideL : q.rideR) || !on(st, 'barriers', side)) return null;
      const b = side > 0 ? st.bL : st.bR;
      if (ctx.opts.walledSpans?.some(([a, e]) => ctx.inSpan(pi, q.s, a - 2, e + 2))) return null;
      if (ctx.insetAt(q.s, side)?.kind === 'tyre') return null;
      if (!REPLACE.has(b) || need[i] || (side > 0 ? pi.impactL[i] : pi.impactR[i]) || (side > 0 ? pi.openL[i] : pi.openR[i])) return null;
      // Authored catch fencing and the kit's shoreline barriers stay.
      if (b === 'fence' && !st.picky[k] && on(st, 'fence', side)) return null;
      if ((side > 0 ? q.edgeL : q.edgeR) === 'drop' || pi.raised[i] === 1) return null;
      if (!row.deck && ctx.opts.site?.waterAt) for (const o of [4, 12]) { const p = Ctx.pt(q, side * (Ctx.edge(q, side) + o)); if (ctx.wet(p[0], p[2]) !== null) return null; }
      // Red and white barriers guard the approaches to corners on the circuit.
      if (!row.deck && st.theme.id === 'night-circuit' && choose(row.run, k, false, ctx.track.id, q.s) !== 'keep' && pi.corners.some((c) => c.turnDeg > 40 && ((q.s > c.s0 - 45 && q.s < c.s0 + 5) || (q.s > c.s1 && q.s < c.s1 + 25)))) return 'event';
      const f = choose(row.run, k, row.deck, ctx.track.id, q.s);
      return f === 'keep' ? null : f;
    };
    runs<string>(ctx, pi, (_q, i) => pick(i), (kind, idx) => {
      if ((idx.length - 1) * pi.p.spacing < 12) return;
      const m = idx[idx.length >> 1]!, row = rowAt(l, S[m]!.s), st = pi.styles[m]!, b = side > 0 ? st.bL : st.bR;
      const seen = { ...row.run!.seen, ...segmentAt(ctx.track.id, S[m]!.s) }, hedge = (k ? seen.hedgeR : seen.hedgeL) ?? seen.hedge;
      out.push({ side, kind: kind as Kind, idx, striped: (seen.striped ?? row.run!.stripe[k]) && !row.deck, banners: (b === 'wall' || b === 'fence' || !!seen.banners) && on(st, 'signs', side), hedge: row.deck ? undefined : hedge ?? (row.run!.planted[k] ? 'hedge-low' : undefined), deck: row.deck, dense: !!seen.banners });
    }, 60);
  }
  return out;
}

interface St { o: V3; out: V3; v: number }
type Prof = [number, number][];
const at = (s: St, o: number, y: number): V3 => [s.o[0] + s.out[0] * o, s.o[1] + y, s.o[2] + s.out[2] * o];
/** The road-facing half of a round rail, smoothly shaded, for about the price of a square bar. */
function halfRound(g: Geo, S: St[], x: number, y: number, r: number, m: Mat, N = 3) {
  const base = g.count, lo = N < 3 ? -0.5 : -0.6, arc = N < 3 ? 1.25 : 1.3;
  const flip = dot(cross(sub(S[1]!.o, S[0]!.o), UP), S[0]!.out) > 0;
  for (const s of S) for (let i = 0; i <= N; i++) {
    const a = ((i / N) * arc + lo) * Math.PI, c = -Math.cos(a), u = Math.sin(a);
    g.vert(at(s, x + c * r, y + u * r), [s.out[0] * c, u, s.out[2] * c], s.v, i * r, m);
  }
  for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < N; i++) {
    const k = base + j * (N + 1) + i, n = k + N + 1;
    if (flip) g.idx.push(k, k + 1, n + 1, k, n + 1, n); else g.idx.push(k, n, n + 1, k, n + 1, k + 1);
  }
}
const mix = (a: St, b: St, f: number): St => ({ o: lerp3(a.o, b.o, f), out: a.out, v: a.v + (b.v - a.v) * f });

interface Spec { col: number; metal: number; x: number; h: number; foot: number; step: number; post: number; rails: [number, number][]; bars?: [number, number] }
const SPECS: Record<Kind, Spec> = {
  crowd: { col: 0x8e9396, metal: 0.75, x: 0.45, h: 1.25, foot: 0.15, step: 2.4, post: 0.03, rails: [[1.25, 0.04], [0.38, 0.028]], bars: [0.38, 1.25] },
  event: { col: 0xa8453a, metal: 0, x: 0.25, h: 0.9, foot: 0, step: 2, post: 0, rails: [] },
  lta: { col: 0x3d6a4b, metal: 0.15, x: 0.2, h: 1.05, foot: 0.15, step: 2, post: 0.04, rails: [[1.05, 0.038], [0.88, 0.02], [0.3, 0.02]], bars: [0.3, 0.88] },
  dark: { col: 0x33383a, metal: 0.25, x: 0.2, h: 1.05, foot: 0.15, step: 2.2, post: 0.04, rails: [[1.05, 0.038], [0.32, 0.022]], bars: [0.32, 1.05] },
  twin: { col: 0x7c8286, metal: 0.75, x: 0.2, h: 1.05, foot: 0.15, step: 2.4, post: 0.05, rails: [[1.03, 0.055], [0.62, 0.036], [0.3, 0.026]] },
  civic: { col: 0x8d9296, metal: 0.8, x: 0.2, h: 1.05, foot: 0.15, step: 1.8, post: 0.035, rails: [[1.05, 0.04], [0.8, 0.016], [0.6, 0.016], [0.4, 0.016]] },
  heritage: { col: 0x2c2e2c, metal: 0.3, x: 0.2, h: 1.0, foot: 0.15, step: 2.4, post: 0.05, rails: [[0.92, 0.03], [0.35, 0.022]], bars: [0.35, 0.92] },
  slat: { col: 0x2c2e30, metal: 0.3, x: 0.2, h: 1.1, foot: 0.15, step: 3, post: 0.045, rails: [[1.06, 0.045]] },
  bridge: { col: 0x8a8f93, metal: 0.75, x: 0.25, h: 1.15, foot: 0.45, step: 2.5, post: 0.035, rails: [[1.15, 0.04], [0.92, 0.025], [0.7, 0.025]] },
  guard: { col: 0x8e9295, metal: 0.75, x: 0.3, h: 0.75, foot: 0, step: 2, post: 0.05, rails: [] },
  bollard: { col: 0x3a3c3e, metal: 0.3, x: 0.2, h: 1.05, foot: 0.15, step: 1.5, post: 0.08, rails: [[0.82, 0.035], [0.45, 0.025]] },
};
// Kerb with a chamfered nose and a recessed joint line.
const PLINTH: Prof = [[0, -0.5], [0, 0.11], [0.015, 0.14], [0.045, 0.155], [0.4, 0.155], [0.42, -0.5]];
const PLINTH_AO = [0.35, 0.85, 1, 1, 0.95, 0.5];
const PLINTH_LEAN: Prof = [[0, -0.5], [0, 0.12], [0.035, 0.155], [0.4, 0.155], [0.42, -0.5]];
const PLINTH_LEAN_AO = [0.35, 0.85, 1, 0.95, 0.5];
// Footway behind a crowd barrier's kerb.
const WALK: Prof = [[0.4, 0.145], [0.9, 0.145], [0.92, -0.3]];
// Bridge upstand with an overhanging coping.
const UPSTAND: Prof = [[0, -1.4], [0.03, 0.14], [0.12, 0.3], [0.13, 0.37], [0.08, 0.38], [0.08, 0.45], [0.11, 0.47], [0.44, 0.47], [0.46, -1.4]];
const UPSTAND_AO = [0.45, 0.8, 0.9, 0.5, 0.6, 1, 1, 1, 0.5];
// Moulded water-filled barrier with a recessed panel.
const BLOCK: Prof = [[0, -0.5], [0.01, 0.22], [0.05, 0.27], [0.13, 0.38], [0.15, 0.84], [0.18, 0.9], [0.32, 0.9], [0.35, 0.84], [0.37, 0.38], [0.49, 0.22], [0.5, -0.5]];
const BLOCK_AO = [0.4, 0.8, 0.95, 0.7, 1, 1, 1, 1, 0.8, 0.7, 0.4];
const PANEL: Prof = [[0.16, 0], [0.16, 0.22], [0.16, 0.27], [0.17, 0.38], [0.185, 0.8], [0.19, 0.88], [0.31, 0.88], [0.33, 0.8], [0.35, 0.38], [0.47, 0.22], [0.48, 0]];
const BEAM: Prof = [[0.2, 0.44], [0.12, 0.48], [0.11, 0.54], [0.19, 0.6], [0.11, 0.66], [0.12, 0.72], [0.2, 0.76], [0.22, 0.76], [0.22, 0.44]];
const BEAM_AO = [0.6, 1, 1, 0.45, 1, 1, 0.9, 0.6, 0.5];
const SLATS = [0x8a6446, 0x8c4a3c, 0x4f7564];
const BOLLARD: Prof = [[0.12, 0], [0.12, 0.06], [0.085, 0.1], [0.075, 0.62], [0.1, 0.65], [0.1, 0.7], [0.07, 0.73], [0.07, 0.8], [0.1, 0.84], [0.08, 0.92], [0.0, 0.96]];
const CAST: Prof = [[0.1, 0], [0.1, 0.08], [0.06, 0.16], [0.05, 0.7], [0.075, 0.73], [0.075, 0.78], [0.05, 0.8], [0.06, 0.9]];

export function buildEdges(ctx: Ctx, list: EdgeRun[]) {
  const pi: PathInfo = ctx.paths[0]!, high = ctx.q > 1;
  const band = mat(ctx.theme.edgeLine, { pat: P.paint, rough: 0.4, glow: 0.35, mode: E.night });
  const white = mat(0xb4b2ac, { pat: P.concrete, rough: 0.9 }), black = mat(0x2e2e2e, { pat: P.concrete, rough: 0.85 }), grey = mat(0x8f8d87, { pat: P.concrete, rough: 0.9 });
  const red = mat(0xa04a3e, { pat: FINISH.block, rough: 0.7 }), pale = mat(0xc4c1ba, { pat: FINISH.block, rough: 0.75 }), brass = mat(0x9a8452, { pat: FINISH.steel, metal: 0.8, rough: 0.35 });
  const kick = [mat(0x9a4a42, { pat: FINISH.enamel, rough: 0.55 }), mat(0xc8c5be, { pat: FINISH.enamel, rough: 0.55 })];
  const walk = mat(0x7d7b76, { pat: P.concrete, rough: 0.9 }), amber = mat(0xb08a48, { pat: P.paint, rough: 0.5 }), lamp = mat(0xffb070, { glow: 1.6, mode: E.night });
  const woods = SLATS.map((c, i) => mat(c, { pat: i ? FINISH.enamel : P.wood, rough: 0.75 })), cap = mat(0x6a4c38, { pat: P.wood, rough: 0.75 });
  const zinc = mat(0x8f9396, { pat: FINISH.steel, metal: 0.8, rough: 0.38 }), rubber = mat(0x262626, { pat: P.rubber, rough: 0.9 }), back = mat(0x3a3c3e, { pat: P.metal, metal: 0.3, rough: 0.6 });
  const sponsors = [...ctx.atlas.sponsors, ctx.atlas.brand];

  for (const e of list) {
    const q0 = pi.p.samples[e.idx[0]!]!, L = (e.idx.length - 1) * pi.p.spacing, cell = ctx.lod(ctx.heroT(q0.s + L / 2));
    const sp = SPECS[e.kind], X = sp.x, seed = hashStr(`${ctx.track.id}:${Math.round(q0.s)}:${e.side}`);
    const station = (v: number): St => { const q = ctx.frameAt(pi, q0.s + v); return { o: Ctx.pt(q, e.side * Ctx.edge(q, e.side)), out: Ctx.outDir(q, e.side), v: q0.s + v }; };
    const line = (step: number) => { const n = Math.max(1, Math.round(L / step)); return Array.from({ length: n + 1 }, (_, i) => station((L * i) / n)); };
    const shiny = sp.metal > 0.5;
    const steel = mat(sp.col, { pat: shiny ? FINISH.steel : FINISH.enamel, rough: shiny ? 0.38 : 0.5, metal: sp.metal });
    const worn = { ...shade(steel, 0.7), rough: 0.6 }, trim = shiny ? { ...shade(steel, 1.12), rough: 0.3 } : { ...shade(steel, 1.25), rough: 0.42 };
    const crowd = e.kind === 'crowd', slat = e.kind === 'slat';
    // A low kick board firms up the inside of corners.
    const firm = (v: number) => e.kind !== 'event' && e.kind !== 'guard' && !bridge && pi.corners.some((c) => c.dir === e.side && c.turnDeg > 70 && v > c.s0 - 6 && v < c.s1 + 4);
    const KICK: Prof = [[X - 0.1, 0.2], [X - 0.1, 0.46], [X - 0.06, 0.46], [X - 0.06, 0.2]];
    const zone = (v: number) => Math.floor(v / 12) % 3;
    // Record each vertex's height above the foot for the finish shader.
    const grounded = (g: Geo, from: number) => {
      const A = coarse[0]!.o, B = coarse[coarse.length - 1]!.o, dx = B[0] - A[0], dz = B[2] - A[2], l2 = dx * dx + dz * dz || 1;
      for (let i = from; i < g.count; i++) {
        const P3 = g.pos.a, t = Math.max(0, Math.min(1, ((P3[i * 3]! - A[0]) * dx + (P3[i * 3 + 2]! - A[2]) * dz) / l2));
        g.e4.a[i * 4] = P3[i * 3 + 1]! - (A[1] + (B[1] - A[1]) * t);
        encodeFinish(g.m4.a, g.e4.a, i);
      }
    };
    const bridge = e.kind === 'bridge', coarse = line(6), posts = line(sp.step);
    const frameAt = (s: St, f0: V3, x = X, y = 0) => { const z = norm([f0[0], 0, f0[2]]); return new Frame(at(s, x, y), cross(UP, z), UP, z); };
    const frame = (i: number, y = 0) => frameAt(posts[i]!, sub(posts[Math.min(i + 1, posts.length - 1)]!.o, posts[Math.max(i - 1, 0)]!.o), X, y);
    // Sign of frame x that points toward the road.
    const inward = dot(frame(0).x, posts[0]!.out) > 0 ? -1 : 1;
    const plinth = bridge ? UPSTAND : high ? PLINTH : PLINTH_LEAN, plinthAo = bridge ? UPSTAND_AO : high ? PLINTH_AO : PLINTH_LEAN_AO;
    const sh = ctx.geo(q0.mainS, 'shade');

    const far = (g: Geo) => {
      if (e.kind === 'event') { for (let i = 0; i < posts.length - 1; i++) extrude(g, [posts[i]!, posts[i + 1]!], [[0, -0.5], [0.15, 0.9], [0.35, 0.9], [0.5, -0.5]], i % 2 ? pale : red, { caps: i === 0 || i === posts.length - 2 }); return; }
      if (crowd) extrude(g, coarse, WALK, walk);
      for (let i = 0; i < posts.length - 1; i++) {
        const S = [posts[i]!, posts[i + 1]!];
        if (firm(S[0]!.v)) extrude(g, S, KICK.slice(0, 2), kick[i % 2]!);
        else if (slat) extrude(g, S, [[X, 0.36], [X, 0.96], [X + 0.02, 0.96], [X + 0.02, 0.36]], shade(woods[zone(S[0]!.v)]!, 0.8));
      }
      if (sp.foot > 0) extrude(g, coarse, [[0, bridge ? -1.4 : -0.5], [0.02, sp.foot], [0.42, sp.foot], [0.44, bridge ? -1.4 : -0.5]], grey, { caps: true, ao: [0.6, 1, 1, 0.6] });
      if (e.kind === 'guard') extrude(g, coarse, [[0.14, 0.45], [0.14, 0.75], [0.2, 0.75]], steel);
      // The near budget can run out, so the distant rails are rounded as well.
      sp.rails.slice(0, 2).forEach(([y, r]) => halfRound(g, coarse, X, y, r * 1.2, steel, 2));
      posts.forEach((s, i) => {
        if (i % 2) return;
        const r = sp.post * 1.25;
        g.tube(at(s, X, sp.foot), at(s, X, sp.h), r, r, steel, 3);
        g.tube(at(s, X, sp.h - 0.3), at(s, X, sp.h - 0.14), r + 0.015, r + 0.015, band, 3);
      });
    };

    const blocks = (g: Geo, r: () => number) => {
      for (let i = 0; i < posts.length - 1; i++) {
        const A = posts[i]!, B = posts[i + 1]!, m = { ...shade(i % 2 ? pale : red, 0.88 + r() * 0.18), rough: 0.6 + r() * 0.25 };
        const u0 = Math.floor(r() * 6) * 4 + 0.5;
        const jog = (r() - 0.5) * 0.05, P0 = (f: number): St => { const s = mix(A, B, f); return { ...s, o: at(s, jog, 0), v: u0 + f * 2 }; };
        const a = P0(0.02), b = P0(0.98);
        if (high) {
          // Raised end ribs around a recessed body.
          const c = P0(0.14), d = P0(0.86), inner: Prof = BLOCK.map(([x, y], k) => (k === 3 || k === 4 ? [PANEL[k]![0], y] : [x, y]));
          extrude(g, [a, c], BLOCK, m, { caps: true, ao: BLOCK_AO });
          extrude(g, [c, d], inner, shade(m, 0.9), { ao: BLOCK_AO });
          extrude(g, [d, b], BLOCK, m, { caps: true, ao: BLOCK_AO });
          const f = frameAt(P0(0.5), sub(B.o, A.o), 0.25, 0.9);
          g.tube(f.p(0, 0, 0.4), f.p(0, 0.035, 0.4), 0.06, 0.055, rubber, 8, true);
          g.box(f, 0, 0.012, -0.3, 0.08, 0.025, 0.3, shade(m, 0.8));
          for (const z of [-0.45, 0.45]) g.box(f, inward * 0.075, -0.3, z, 0.03, 0.36, 0.05, m);
          g.box(f, inward * 0.24, -0.8, 0.6, 0.03, 0.07, 0.07, rubber);
        } else {
          extrude(g, [a, b], BLOCK, m, { caps: true, ao: BLOCK_AO });
          const f = frameAt(P0(0.5), sub(B.o, A.o), 0.25, 0.6);
          g.box(f, inward * 0.11, 0, 0, 0.03, 0.3, 1.3, shade(m, 0.85));
        }
        // Interlocking knuckle between units.
        if (high && i < posts.length - 2) g.tube(at(B, 0.25, 0.3), at(B, 0.25, 0.8), 0.06, 0.06, shade(m, 0.7), 5, true);
      }
    };

    const near = (g: Geo) => {
      const r = rng(seed), seg = high ? 6 : 5, fit = high ? 6 : 4;
      if (e.kind === 'event') { blocks(g, r); return; }
      if (sp.foot > 0) {
        // Individually laid stones with open joints and uneven tone.
        const stones = line(bridge ? 3 : high || e.striped ? 1 : 2);
        for (let i = 0; i < stones.length - 1; i++) {
          const A = stones[i]!, B = stones[i + 1]!, base = e.striped && !bridge ? (i % 2 ? black : white) : grey;
          const m = { ...shade(base, 0.86 + r() * 0.24), rough: 0.8 + r() * 0.18 }, gap = 0.008 / (B.v - A.v), lift = (r() - 0.5) * 0.012;
          const up = (s: St): St => ({ ...s, o: [s.o[0], s.o[1] + lift, s.o[2]] });
          extrude(g, [up(mix(A, B, gap)), up(mix(B, A, gap))], plinth, m, { caps: i === 0 || i === stones.length - 2, ao: plinthAo });
        }
        extrude(g, coarse, [[0.03, 0], [0.06, sp.foot - 0.02], [0.4, sp.foot - 0.02]], shade(grey, 0.4));
        if (crowd) extrude(g, line(3), WALK, walk);
      }
      for (let i = 0; i < posts.length - 1; i++) if (firm(posts[i]!.v)) extrude(g, [mix(posts[i]!, posts[i + 1]!, 0.015), mix(posts[i + 1]!, posts[i]!, 0.015)], KICK, { ...shade(kick[i % 2]!, 0.9 + r() * 0.15) }, { caps: true, ao: [0.7, 1, 1, 0.7] });
      if (e.kind === 'guard') {
        extrude(g, posts, BEAM, steel, { ao: BEAM_AO });
        for (let i = 2; i < posts.length - 1; i += 2) {
          const f = frame(i, 0.6);
          for (const y of [-0.09, 0.09]) g.box(f, inward * 0.19, y, 0.15, 0.03, 0.03, 0.03, zinc);
        }
      }
      const square = (y: number, h: number, x = X, m: Mat = steel) => extrude(g, posts, [[x - h, y - h], [x - h, y + h], [x + h, y + h], [x + h, y - h], [x - h, y - h]], m, { ao: [0.6, 1, 1, 0.6, 0.6] });
      sp.rails.forEach(([y, rr], i) => {
        if (crowd || slat) return;
        // Each length of rail has its own tone.
        for (let k = 0; k < posts.length - 1; k += 3) {
          const S = posts.slice(k, k + 4), m = { ...shade(i === 0 ? trim : steel, 0.94 + r() * 0.12), rough: (i === 0 ? trim : steel).rough + (r() - 0.4) * 0.08 };
          if (high && (i === 0 || rr > 0.02)) g.sweepTube(S.map((s) => at(s, X, y)), rr, m, 8, S[0]!.v);
          else if (i === 0) halfRound(g, S, X, y, rr, m, 5);
          else if (e.kind === 'civic' || bridge) extrude(g, S, [[X - rr * 0.9, y - rr * 0.9], [X - rr * 0.9, y + rr * 0.9], [X + rr * 0.9, y + rr * 0.9], [X + rr * 0.9, y - rr * 0.9]], m, { ao: [0.6, 1, 1, 0.6] });
          else halfRound(g, S, X, y, rr * 1.1, m);
        }
      });
      // A second, set-back member gives the rail depth.
      if (bridge || e.kind === 'civic') square(sp.rails[1]![0] - 0.02, 0.018, X + 0.1, worn);

      posts.forEach((s, i) => {
        const f = frame(i, sp.foot), pr = sp.post, H = sp.h - sp.foot, B = posts[i + 1];
        const m = { ...shade(steel, 0.93 + r() * 0.14), rough: steel.rough + (r() - 0.5) * 0.08 };
        switch (e.kind) {
          case 'bollard':
            g.lathe(f, 0, 0, 0, high ? BOLLARD : BOLLARD.filter((_, k) => k % 2 === 0 || k === 10), m, seg);
            g.tube(f.p(0, 0.5, 0), f.p(0, 0.6, 0), 0.084, 0.084, band, seg);
            if (B && high) g.tube(at(mix(s, B, 0.5), X, 0.45), at(mix(s, B, 0.5), X, 0.82), 0.018, 0.018, worn, 4);
            return;
          case 'slat': {
            bevelBox(g, f, 0, H / 2, 0, 0.09, H, 0.1, m, high ? 0.014 : 0.005);
            g.box(f, 0, 0.012, 0, 0.2, 0.024, 0.2, worn);
            if (i % 2 === 0) g.box(f, inward * 0.05, 0.6, 0, 0.02, 0.1, 0.05, lamp);
            if (!B) return;
            const S = [mix(s, B, 0.02), mix(B, s, 0.02)];
            extrude(g, [s, B], [[X - 0.06, 1.03], [X - 0.06, 1.1], [X + 0.06, 1.1], [X + 0.06, 1.03]], shade(cap, 0.9 + r() * 0.2));
            extrude(g, [s, B], [[X - 0.03, 0.98], [X - 0.03, 1.03], [X + 0.03, 1.03]], m);
            const w = woods[zone(s.v)]!;
            for (let k = 0; k < 4; k++) {
              const y0 = 0.34 + k * 0.16, u = r() * 8;
              extrude(g, S.map((q) => ({ ...q, v: q.v + u })), [[X - 0.02, y0], [X - 0.02, y0 + 0.11], [X + 0.02, y0 + 0.11], [X + 0.02, y0]], shade(w, 0.85 + r() * 0.25), { ao: [0.8, 1, 1, 0.7], caps: high });
            }
            return;
          }
          case 'heritage':
            g.lathe(f, 0, 0, 0, CAST, m, seg);
            g.lathe(f, 0, 0.9, 0, [[0.05, 0], [0.07, 0.05], [0.04, 0.11], [0, 0.16]], brass, seg);
            g.tube(f.p(0, 0.45, 0), f.p(0, 0.55, 0), 0.062, 0.062, band, seg);
            break;
          case 'crowd':
            // Separate panels, each with its own frame and bridge feet.
            if (B) {
              const a = mix(s, B, 0.03), b = mix(B, s, 0.03), top = sp.h - 0.02 * r();
              for (const q of [a, b]) {
                g.tube(at(q, X, 0.18), at(q, X, top), pr, pr, m, 4);
                const ff = frameAt(q, sub(B.o, s.o), X, 0.15);
                g.box(ff, 0, 0.03, 0, 0.6, 0.04, 0.06, worn);
                if (high) for (const k of [-1, 1]) g.box(ff, k * 0.28, 0.02, 0, 0.06, 0.04, 0.08, rubber);
              }
              g.tube(at(a, X, top), at(b, X, top), 0.04, 0.04, m, high ? 6 : 5);
              g.tube(at(a, X, 0.38), at(b, X, 0.38), pr * 0.9, pr * 0.9, m, 4);
              g.tube(at(a, X, top - 0.3), at(a, X, top - 0.16), pr + 0.012, pr + 0.012, band, 4);
              if (high) for (const y of [0.55, 1.05]) g.box(frame(i + 1, y), 0, 0, 0, 0.04, 0.05, 0.16, zinc);
            }
            break;
          case 'guard':
            g.box(f, 0, H / 2, 0, 0.1, H, 0.12, worn);
            g.box(f, inward * 0.08, 0.6, 0, 0.1, 0.26, 0.1, m);
            if (i % 2 === 0) g.box(f, inward * 0.14, 0.6, 0, 0.06, 0.08, 0.1, band);
            return;
          default: {
            const sq = e.kind === 'civic' || bridge;
            if (sq) g.box(f, 0, H / 2, 0, pr * 2.4, H, pr * 1.4, m);
            else g.tube(f.p(0, 0, 0), f.p(0, H, 0), pr, pr * 0.92, m, seg);
            // Base plate, collar and cap.
            if (high) g.box(f, 0, 0.012, 0, 0.18, 0.024, 0.18, worn);
            else g.quad(f.p(-0.09, 0.02, 0.09), f.p(0.09, 0.02, 0.09), f.p(0.09, 0.02, -0.09), f.p(-0.09, 0.02, -0.09), worn);
            g.tube(f.p(0, 0.02, 0), f.p(0, 0.14, 0), pr * 1.45, pr * 1.15, worn, fit);
            g.tube(f.p(0, H, 0), f.p(0, H + 0.05, 0), pr * 1.2, pr * 0.6, trim, fit);
            g.tube(f.p(0, H - 0.42, 0), f.p(0, H - 0.3, 0), pr * 1.3 + 0.005, pr * 1.3 + 0.005, band, seg);
            if (high) {
              for (const [x, z] of [[inward, 1], [inward, -1]]) g.box(f, x! * 0.065, 0.035, z! * 0.065, 0.025, 0.025, 0.025, zinc);
              for (const [y, rr] of sp.rails.slice(1)) g.box(f, 0, y - sp.foot, 0, pr * 2.6, rr * 2 + 0.04, pr * 2.6, trim);
            }
            if (bridge || e.kind === 'civic') g.box(f, -inward * 0.06, sp.rails[1]![0] - sp.foot - 0.02, 0, 0.12, 0.04, 0.04, worn);
          }
        }
        if (!B) return;
        if (e.kind === 'twin') {
          // Uprights below the middle rail.
          const n = Math.max(2, Math.round((B.v - s.v) / (high ? 0.4 : 0.6)));
          for (let k = 1; k < n; k++) { const q = mix(s, B, k / n); g.tube(at(q, X, 0.3), at(q, X, 0.62), 0.024, 0.024, m, high ? 4 : 3); }
          if (high && i % 3 === 1) g.box(frameAt(mix(s, B, 0.5), sub(B.o, s.o), 0, 0.07), inward * 0.005, 0, 0, 0.015, 0.05, 0.14, amber);
        }
        if (sp.bars) {
          // Modelled balusters up close.
          const [y0, y1] = sp.bars, n = Math.round((B.v - s.v) / (high ? 0.2 : 0.4));
          for (let k = 1; k < n; k++) {
            const q = mix(s, B, k / n), x = X + (e.kind === 'heritage' && k % 2 ? 0.025 : 0), rr = crowd ? 0.018 : 0.014;
            g.tube(at(q, x, y0), at(q, x, y1), rr, rr, k % 4 ? m : trim, 3);
          }
        }
      });
    };
    ctx.edgeCover.barriers.push({ points: coarse.map((s) => s.o), kind: e.kind === 'event' ? 'foam' : 'balustrade' });
    const emit = () => {
    const from = cell.far.count;
    far(cell.far); grounded(cell.far, from);
    cell.add((g) => { const n0 = g.count; near(g); grounded(g, n0); });
    if (sp.bars) for (let i = 0; i < coarse.length - 1; i++) {
      const A = coarse[i]!, B = coarse[i + 1]!, [y0, y1] = sp.bars;
      fenceQuad(cell.fence, at(A, X, y0), at(B, X, y0), at(B, X, y1), at(A, X, y1), 2, steel.c, 0.08, A.v);
    }
    // Sponsor banners on framed backing boards where the replaced wall carried boards.
    if (e.banners && e.kind !== 'guard' && !bridge && sponsors.length) {
      const r = rng(seed), gs = ctx.geo(q0.mainS, 'sign');
      const fwd = dot(cross(posts[0]!.out, UP), sub(posts[1]!.o, posts[0]!.o)) > 0, dir = fwd ? 1 : -1;
      const ev = e.kind === 'event', o = ev ? 0.06 : X - 0.12, bh = ev ? 0.48 : 0.66, y0 = ev ? 0.38 : 0.34;
      for (let v = 1.5 + r() * 4; v < L - 7;) {
        const c = sponsors[Math.floor(r() * sponsors.length)]!, bw = Math.min(6, bh * c.aspect), n = r() < 0.6 ? 2 : 1;
        for (let j = 0; j < n && v + bw < L - 1; j++, v += bw + 0.3) {
          const va = fwd ? v : v + bw, v0 = v;
          for (let k = 0; k < 2; k++) {
            const A = station(va + (dir * bw * k) / 2), B = station(va + (dir * bw * (k + 1)) / 2);
            sign(gs, at(A, o, y0), at(B, o, y0), at(B, o, y0 + bh), at(A, o, y0 + bh), c, 0.06, 0, { age: 0.35, tint: [0.92, 0.92, 0.9], u: [k / 2, k / 2 + 0.5] });
          }
          const run = [0, 0.5, 1].map((f) => station(v0 - 0.04 + (bw + 0.08) * f));
          const body: Prof = [[o + 0.06, y0 - 0.04], [o + 0.01, y0 - 0.04], [o + 0.01, y0 + bh + 0.04], [o + 0.06, y0 + bh + 0.04]];
          extrude(cell.far, run, body, back);
          cell.add((g) => {
            extrude(g, run, body, back, { caps: true });
            // Projecting lip above and below.
            const n0 = g.count;
            extrude(g, run, [[o + 0.01, y0 + bh], [o - 0.025, y0 + bh + 0.01], [o - 0.025, y0 + bh + 0.05], [o + 0.06, y0 + bh + 0.05]], zinc);
            extrude(g, run, [[o + 0.01, y0 - 0.05], [o - 0.02, y0 - 0.04], [o - 0.02, y0 - 0.01], [o + 0.01, y0]], zinc);
            grounded(g, n0);
            if (!ev && high) for (const f of [0.1, 0.9]) { const q = station(v0 + bw * f); g.tube(at(q, o + 0.05, y0 + bh / 2), at(q, X, y0 + bh / 2), 0.02, 0.02, back, 4); }
          });
          ctx.count('street:banners');
        }
        v += e.dense ? 6 + r() * 6 : 10 + r() * 12;
      }
    }
    };
    if (!recordOf(ctx)?.edge({ kind: e.kind, side: e.side, st: line(2.5), fenced: false, signs: e.banners, deck: e.deck }, emit)) emit();
    // Contact shade along the foot and around each post.
    const b = sh.count;
    for (const s of coarse) for (const x of e.side > 0 ? [0, 1.6] : [1.6, 0]) sh.raw(at(s, -x, ctx.lift + 0.004), UP, x, s.v, [0, 0, 0], [D.foot, 1.6, 1, 1.3], [0, 0, 0, 0]);
    strip(sh, b, coarse.length, 2);
    if (e.kind !== 'event') for (const s of posts) {
      if (sp.foot === 0) blob(sh, at(s, X, ctx.lift - 0.03), 0.45, 0.45, 1.2);
      else if (!bridge) blob(sh, at(s, X, sp.foot - 0.02), 0.24, 0.24, 1.1);
    }
    if (e.hedge && ctx.opts.hostPlanting && e.kind !== 'event') {
      // Planted beds behind the edge, with gaps to keep foliage cost down.
      const off = crowd ? 1.5 : 1.2, period = 48, len = high ? 32 : 16;
      let pts: V3[] = [], low: V3[] = [];
      const flush = () => {
        if (pts.length > 2) {
          ctx.planting.push({ species: e.hedge!, points: pts, flip: e.side < 0 });
          if (high && e.hedge !== 'groundcover') ctx.planting.push({ species: 'groundcover', points: low, flip: e.side < 0 });
          ctx.count('street:planting', (pts.length - 1) * 4);
        }
        pts = []; low = [];
      };
      for (const s of line(4)) {
        const p = at(s, off, 0), y = ctx.ground(p[0], p[2], p[1]);
        if (s.v % period < len && Math.abs(y - p[1]) < 0.6 && ctx.free(p[0], y, p[2], 0.4, q0) && !ctx.busy(pi, e.side, s.v - 2, s.v + 2)) {
          const l = at(s, off + 1, 0);
          pts.push([p[0], y - 0.05, p[2]]); low.push([l[0], y - 0.03, l[2]]);
        } else flush();
      }
      flush();
    }
    ctx.count(`street:${e.kind}`, Math.round(L));
  }
}

/** Strips just behind the edges where city railings would double them. */
export function behindEdges(ctx: Ctx, list: EdgeRun[]) {
  const pi = ctx.paths[0]!, H = 2.2;
  return list.filter((e) => !e.deck).map((e) => {
    const S = e.idx.map((i) => pi.p.samples[i]!), ys = S.map((q) => q.pos.y);
    const path = S.filter((_, i) => i % 3 === 0 || i === S.length - 1).map((q): [number, number] => { const p = Ctx.pt(q, e.side * (Ctx.edge(q, e.side) + H)); return [p[0], p[2]]; });
    return { corridor: { path, halfWidth: H }, minY: Math.min(...ys) - 1.5, maxY: Math.max(...ys) + 2.5 };
  });
}
