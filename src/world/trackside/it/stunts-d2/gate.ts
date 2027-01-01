// Shortcut entrances: a gate over the mouth of the cut, a marker at the fork and low bollards leading in. The kit's guide arrows stay.
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, hashStr, type V3 } from '../../geo';
import type { Art } from './art';
import { K, both, facing, type Look, type Out, type Rig } from './kit';

export interface GateSite {
  pi: PathInfo; s: number; f: Frame;
  /** Half spans to the left and right legs. */
  l: number; r: number;
  /** Where each leg stands below the deck. */
  foot: [number, number];
  /** Marker at the fork, and posts along the outer edge. */
  nose: Frame | null; posts: Frame[];
  boost: boolean;
}
export interface GateOpts { at?: number; out?: number }

const free = (ctx: Ctx, p: V3, q: ReturnType<Ctx['frameAt']>, r: number) => !ctx.onTrack(p[0], p[1], p[2], r, q, 5) && !ctx.opts.site?.inBuilding?.(p[0], p[2], r * 0.5);

/** Finds where a gate can stand over a branch. `at` fixes the place. */
export function gateSite(ctx: Ctx, pi: PathInfo, o: GateOpts = {}): GateSite | null {
  const B = pi.p.branch;
  if (!B || B.hidden || B.aiExclude) return null;
  const par = ctx.path(B.parent), out = o.out ?? 1.0, s0 = Math.max(6, B.commitS);
  const leg = (s: number, sd: number) => { const q = ctx.frameAt(pi, s); return Ctx.pt(q, sd * (Ctx.edge(q, sd) + out)); };
  let s = o.at ?? -1;
  if (s < 0) for (let t = s0; t < Math.min(pi.p.length * 0.6, s0 + 50); t += 1.5) {
    const q = ctx.frameAt(pi, t);
    if (q.solid && [1, -1].every((sd) => free(ctx, leg(t, sd), q, 0.7))) { s = t + 2; break; }
  }
  if (s < 0) return null;
  const q = ctx.frameAt(pi, s), f = Frame.at([q.pos.x, q.pos.y, q.pos.z], q.heading);
  const l = Ctx.edge(q, 1) + out, r = Ctx.edge(q, -1) + out;
  const L = leg(s, 1), R = leg(s, -1);
  if (q.kind === 'water' || (ctx.wet(L[0], L[2]) ?? ctx.wet(R[0], R[2])) !== null) return null;
  const drop = (p: V3) => ctx.opts.groundHeight ? Math.min(3, Math.max(0, q.pos.y - ctx.base(p[0], p[2], q.pos.y, q.kind))) : 0;
  const eye = ctx.pt(par, B.splitS - 25, 0);

  // The first ground between the two roads.
  let nose: Frame | null = null;
  for (let t = s0; t < s - 4; t += 1) {
    const g = ctx.frameAt(pi, t), p = Ctx.pt(g, -B.side * (Ctx.edge(g, -B.side) + 1.1));
    if (g.solid && free(ctx, p, g, 1.0)) { nose = facing(p, eye); break; }
  }
  const posts: Frame[] = [];
  for (let t = Math.max(4, s - 24); t < s - 4; t += 6) {
    const g = ctx.frameAt(pi, t), p = Ctx.pt(g, B.side * (Ctx.edge(g, B.side) + 0.9));
    if (g.solid && free(ctx, p, g, 0.4)) posts.push(facing(p, ctx.pt(pi, Math.max(0, t - 20), 0)));
  }
  return { pi, s, f, l, r, foot: [drop(L), drop(R)], nose, posts, boost: B.kind === 'boost' || B.needsBoost > 0 };
}

function portal(b: Rig, G: GateSite, H: number, cue: number) {
  const { f, l, r } = G, k = b.k, cx = (r - l) / 2, span = l + r;
  const bw = Math.min(span - 2.4, 6), bh = bw / b.art.cut.aspect, D = Math.max(0.8, bh + 0.1), by = H + D / 2;
  ([[-l, 1, G.foot[0]], [r, -1, G.foot[1]]] as const).forEach(([x, sg, d]) => {
    const top = H + D + 0.3, y0 = 0.45;
    b.ballast(f, x, -d, 0, 1.2, 0.45 + d, 1.5);
    b.shadow(f.p(x, -d, 0), 1.4);
    b.truss(f.p(x, y0, 0), f.p(x, top, 0), 0.6, k.alu, f.z, 0.6, 0.045);
    b.block(f, x, y0, 0, 0.9, 1.0, 0.9, k.accent);
    b.box(f, x, 3.0, 0.38, 0.6, 1.6, 0.06, k.iron, 0, true);
    b.climb(f, x, 3.0, 0.42, 0.54, 1.5, K.chase(cue, 0.6));
    b.t(f.p(x + sg * 0.3, H - 1.2, 0), f.p(x + sg * 1.5, H, 0), 0.04, k.alu, 5);
    b.box(f, x, top + 0.03, 0, 0.7, 0.06, 0.7, k.galv, 0, true);
    b.beacon(f.p(x, top + 0.06, 0), cue, false, 1.1);
  });
  b.truss(f.p(-l + 0.3, by, 0), f.p(r - 0.3, by, 0), 0.7, k.alu, UP, D + 0.1, 0.045);
  b.board(f, cx, by, 0.5, bw, bh, b.art.cut, 0.08, k.iron, 0.8);
  b.board(f.child(cx, 0, 0, Math.PI), 0, by, 0.5, Math.min(bw, bh * b.art.brand.aspect), bh, b.art.brand);
  for (const s of [-1, 1]) { const x = cx + s * Math.min(bw / 2 + 0.8, span / 2 - 1.8); b.t(f.p(x, by, 0), f.p(x, H - 0.3, 0), 0.03, k.iron, 3); b.flood(f, x, H - 0.6, 0, 0.8); }
}

export function buildGate(G: GateSite, k: Look, art: Art, o: Out) {
  const cue = G.boost ? k.cue : 0xc09848, H = 5.6, seed = hashStr(G.pi.p.id);
  o.lamps.push({ p: G.f.p(0, H, 6), r: 20, k: 1.0 });
  both(o, k, art, seed, (b) => {
    portal(b, G, H, cue);
    const n = G.nose;
    if (n) {
      // Crash cushion and a split board at the fork.
      for (let i = 0; i < 3; i++) b.block(n, 0, -0.1, -i * 1.25, 1.0 + i * 0.3, 1.0 + i * 0.1, 1.2, i % 2 ? k.pale : k.accent);
      b.face(n, 0, 0.45, 0.615, 0.9, 0.6, K.hazard(0xc89a28, 0.4));
      b.t(n.p(0, 0.8, -2.5), n.p(0, 2.2, -2.5), 0.06, k.galv, 6);
      b.box(n, 0, 2.5, -2.5, 1.8, 0.7, 0.1, k.iron, 0, true);
      const left = G.pi.p.branch!.side > 0;
      b.face(n, -0.44, 2.5, -2.44, 0.84, 0.6, K.board(left ? cue : 0xd8a020, 0.5), 0, true);
      b.face(n, 0.44, 2.5, -2.44, 0.84, 0.6, K.board(left ? 0xd8a020 : cue, 0.5), 0, false);
      b.beacon(n.p(0, 2.85, -2.5), 0xff9a20);
      b.shadow(n.p(0, 0, -1.2), 1.8);
    }
    // Low bollards, so the frontage behind stays open.
    for (const p of G.posts) {
      b.box(p, 0, 0.05, 0, 0.6, 0.3, 0.6, K.rubber(), 0.03);
      b.turn(p, [[0.12, 0.2, 0.11, 0.85, k.iron], [0.11, 0.85, 0.11, 1.1, K.paint(cue, 0.9)], [0.11, 1.1, 0.1, 1.25, k.iron], [0.1, 1.25, 0.01, 1.28, k.iron]], 10);
      b.shadow(p.o, 0.6);
    }
  });
}
