// Kerbs, footways, railings and the lighting truss of the Raffles Avenue stretch, drawn into the
// trackside kit's own batches so they share its materials, detail levels and baked light.
import * as K from '../../../../tracks/marina-night/models';
import { LAMP, M, blk, face, lit, type Level } from '../../../../tracks/marina-night/models';
import { sign } from '../../../trackside/barriers';
import { Ctx } from '../../../trackside/ctx';
import { Frame, UP, add, cross, extrude, len, lerp3, lin, mat, mul, norm, rng, shade, sub, type Geo, type V3 } from '../../../trackside/geo';
import { fitStand, stand } from '../../../trackside/crowd';
import { blob, chevron, distanceBoard, flag, glow, kit } from '../../../trackside/props';
import { fenceQuad } from '../../../trackside/surface';
import { brakeCell, chevronCell, notedCue, recordOf } from '../../../trackside/it/circuit-b/record';
import type { CrowdSpot } from '../../../crowds/api';
import type { PlantSpec } from '../../../vegetation/core/api';
import { EDGE0, GUARD0, S1 } from './plan';

type Side = 1 | -1;
type Draw = (g: Geo, l: Level) => void;

export interface Around {
  rich: boolean;
  tree?(x: number, z: number, r: number): boolean;
}
export interface Fixture { p: V3; to: V3 }
export interface Built {
  plants: PlantSpec[];
  people: CrowdSpot[];
  staff: CrowdSpot[];
  /** Footway outlines to clear of city undergrowth and furniture. */
  walks: [number, number][][];
  fixtures: Fixture[];
  /** Seated spectators handed to the kit. */
  seats: number;
  triangles: number;
  ms: number;
}

/** Own patterns in the kit's prop shader. */
export const PAT = { paving: 26, kerb: 27, lawn: 28, rail: 29, truss: 30, block: 31 } as const;
const PAVE = mat(0x8d8a84, { pat: PAT.paving, rough: 0.85 });
const KERB = mat(0xa9a69f, { pat: PAT.kerb, rough: 0.8 });
const LAWN = mat(0x4d6a2c, { pat: PAT.lawn, rough: 0.95 });
const RAIL = mat(0xb4b8bb, { pat: PAT.rail, metal: 0.25, rough: 0.5 });
const BLOCK = mat(0xb9b6ae, { pat: PAT.block, rough: 0.8 });

const TRUSS = mat(0x9a9ea2, { pat: PAT.truss, metal: 0.2, rough: 0.55 });
const TOP = 0.16, TRUSS_H = 8.5, ARM = 2.2;
/** Pedestrian crossing, metres along the route. */
export const CROSSING = 60;

export function dressRaffles(ctx: Ctx, env: Around): Built {
  const t0 = performance.now();
  const pi = ctx.paths[0]!, near: Level = env.rich ? 2 : 1, rand = rng(745);
  const R = (a: number, b: number) => a + (b - a) * rand();
  const out: Built = { plants: [], people: [], staff: [], walks: [], fixtures: [], seats: 0, triangles: 0, ms: 0 };
  const fx = ctx.geo(0, 'fx'), shadeG = ctx.geo(0, 'shade');
  const put = (s: number, draw: Draw, far = true) => {
    const t = ctx.heroT(s);
    if (t < 0) { draw(ctx.geo(s, 'solid'), 1); return; }
    const c = ctx.lod(t);
    if (far) { const n = c.far.idx.length; draw(c.far, 0); out.triangles += (c.far.idx.length - n) / 3; }
    c.add((g) => draw(g, near));
  };
  const at = (s: number, side: Side, e: number, h = 0): V3 => { const q = ctx.frameAt(pi, s); return Ctx.pt(q, side * (Ctx.edge(q, side) + e), h); };
  /** Frame with +z toward the road. */
  const beside = (s: number, side: Side, e: number, h = TOP, turn = 0) => Frame.at(at(s, side, e, h), ctx.frameAt(pi, s).heading + (side * Math.PI) / 2 + turn);
  const stations = (a: number, b: number, side: Side, step: number, h = 0) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    return Array.from({ length: n + 1 }, (_, i) => { const s = a + ((b - a) * i) / n, q = ctx.frameAt(pi, s); return { o: Ctx.pt(q, side * Ctx.edge(q, side), h), out: Ctx.outDir(q, side), v: s }; });
  };

  // ---------- footways ----------
  // Width available behind each kerb, sampled every 5 m.
  const STEP = 5, N = Math.ceil((S1 - EDGE0) / STEP);
  const sOf = (i: number) => EDGE0 + ((S1 - EDGE0) * i) / N;
  const width: Record<number, number[]> = { 1: [], [-1]: [] };
  for (const side of [1, -1] as Side[]) {
    const raw: number[] = [];
    for (let i = 0; i <= N; i++) {
      const s = sOf(i), q = ctx.sample(pi, s), want = side > 0 ? 6.5 : 5.5;
      let w = 1.2;
      for (let e = 1.6; e <= want + 0.01; e += 0.4) { if (!ctx.clear(at(s, side, e + 0.3), 0.3, q)) break; w = e; }
      raw.push(w);
    }
    // Narrow ahead of obstacles so the outline stays smooth.
    width[side] = raw.map((_, i) => Math.min(...[-2, -1, 0, 1, 2].map((k) => raw[Math.max(0, Math.min(N, i + k))]! + Math.abs(k) * 0.8)));
  }
  const widthAt = (s: number, side: Side) => { const f = Math.max(0, Math.min(N - 1e-6, ((s - EDGE0) / (S1 - EDGE0)) * N)), i = Math.floor(f), w = width[side]!; return w[i]! + (w[i + 1]! - w[i]!) * (f - i); };

  for (const side of [1, -1] as Side[]) {
    const g = ctx.geo(EDGE0, 'feature');
    extrude(g, stations(EDGE0, S1, side, 3), [[0, -0.3], [0, TOP - 0.03], [0.03, TOP], [0.25, TOP]], KERB, { ao: [0.5, 0.85, 1, 1] });
    for (let i = 0; i < N; i++) {
      const a = sOf(i), b = sOf(i + 1), wa = width[side]![i]!, wb = width[side]![i + 1]!;
      const cuts = [0.25, 1.2, 2.6, 4.2, 99];
      const base = g.count;
      for (const [s, w] of [[a, wa], [b, wb]] as const) for (const c of cuts) {
        const e = Math.min(c, w);
        g.vert(at(s, side, e, TOP), UP, s, e, PAVE, c < 1 ? 0.92 : 1);
      }
      const m = cuts.length;
      for (let k = 0; k < m - 1; k++) {
        const i0 = base + k, i1 = base + m + k;
        if (side > 0) g.idx.push(i0, i1, i1 + 1, i0, i1 + 1, i0 + 1); else g.idx.push(i1, i0, i0 + 1, i1, i0 + 1, i1 + 1);
      }
      // Skirt down to the city ground.
      const A = at(a, side, wa, TOP), B = at(b, side, wb, TOP);
      face(g, [A, B, add(B, UP, -0.5), add(A, UP, -0.5)], Ctx.outDir(ctx.frameAt(pi, a), side), shade(KERB, 0.8), 0.7);
    }
    for (const s of [EDGE0, S1]) {
      const w = widthAt(s, side), q = ctx.frameAt(pi, s), f: V3 = [-Math.sin(q.heading), 0, -Math.cos(q.heading)];
      face(g, [at(s, side, 0, TOP), at(s, side, w, TOP), at(s, side, w, -0.3), at(s, side, 0, -0.3)], s === S1 ? f : mul(f, -1), KERB, 0.8);
    }
    const ring: [number, number][] = [];
    for (let i = 0; i <= N; i++) { const p = at(sOf(i), side, 0); ring.push([p[0], p[2]]); }
    for (let i = N; i >= 0; i--) { const p = at(sOf(i), side, width[side]![i]!); ring.push([p[0], p[2]]); }
    out.walks.push(ring);
  }

  // ---------- grandstands ----------
  // Roofless, so nothing crosses the canopy in the view from the start.
  const stands: { a: number; b: number; side: Side }[] = [];
  for (const [s, sd, L, rows] of [[114, -1, 60, 12], [198, 1, 40, 8]] as [number, Side, number, number][]) {
    const f = fitStand(ctx, pi, s, sd, L, rows, 5.5);
    if (!f) continue;
    stand(kit(ctx, f.s), pi, f.s, sd, f.length, f.rows, f.setback, false);
    const area = ctx.spectators[ctx.spectators.length - 1]!;
    out.seats += Math.min(400, area.rows.reduce((n, r) => n + r.count, 0));
    stands.push({ a: f.s - f.length / 2, b: f.s + f.length / 2, side: sd });
    // Keep crowns off the seating and trunks out of the gap in front.
    const mid = f.setback + f.rows * 0.4;
    ctx.clearings.push({ corridor: [at(f.s - f.length / 2 - 5, sd, mid), at(f.s + f.length / 2 + 5, sd, mid)], halfWidth: f.rows * 0.4 + 5, headroom: 20 });
    // Wash the seating from the truss side.
    for (let x = f.s - f.length / 2 + 10; x < f.s + f.length / 2; x += 20) ctx.spot(at(x, sd, -1, 11), at(x, sd, f.setback + 5, 3), 0.35, 28, 1.1, true, LAMP);
  }
  const byStand = (s: number, sd: Side, m = 2) => stands.some((t) => t.side === sd && s > t.a - m && s < t.b + m);

  // ---------- track edge ----------
  // Low precast event barrier with sponsor boards, broken by runs of open railing.
  const E_RAIL = 0.5;
  const cells = ctx.atlas.sponsors;
  const barrier = (a: number, b: number, side: Side) => {
    const prof: [number, number][] = [[0, 0], [0, 0.25], [0.1, 0.36], [0.1, 1.05], [0.36, 1.05], [0.36, 0.36], [0.46, 0.25], [0.46, 0]];
    extrude(ctx.geo(a, 'solid'), stations(a, b, side, 3), prof, BLOCK, { caps: true, ao: [0.5, 0.7, 0.9, 1, 1, 0.9, 0.7, 0.5] });
    const n = Math.max(1, Math.floor((b - a) / 6)), L = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const run = Math.floor((a + i * L) / 36) + (side > 0 ? 0 : 3);
      const cell = run % 4 === 0 ? ctx.atlas.brand : cells[(run * 5) % cells.length]!;
      const w = Math.min(L - 0.3, 0.64 * cell.aspect), h = w / cell.aspect, y = 0.7 - h / 2, f = beside(a + (i + 0.5) * L, side, 0.085, 0);
      sign(ctx.geo(a, 'sign'), f.p(-w / 2, y, 0), f.p(w / 2, y, 0), f.p(w / 2, y + h, 0), f.p(-w / 2, y + h, 0), cell, 0.35, 0.3, { age: 0.15 + 0.1 * (i % 3) });
    }
  };
  const railing = (a: number, b: number, side: Side) => {
    for (let c = a; c < b - 0.5; c += 30) {
      const e = Math.min(b, c + 30), n = Math.max(1, Math.round((e - c) / 2.5)), L = (e - c) / n;
      const pts = Array.from({ length: n + 1 }, (_, i) => at(c + i * L, side, E_RAIL, TOP));
      for (let i = 0; i < n; i++) {
        const A = pts[i]!, B = pts[i + 1]!;
        // The infill bars are a filtered grille.
        fenceQuad(ctx.hero ? ctx.lod(ctx.heroT(c + 1)).fence : ctx.geo(c, 'fence'), add(A, UP, 0.14), add(B, UP, 0.14), add(B, UP, 1.0), add(A, UP, 1.0), 2, [0.5, 0.51, 0.52], 0.04, c + i * L);
      }
      put(c + 1, (g, l) => {
        const seg = l === 2 ? 8 : l === 1 ? 5 : 3;
        for (let i = 0; i <= n; i++) {
          const A = pts[i]!;
          g.tube(A, add(A, UP, 1.08), 0.045, 0.045, RAIL, seg, l > 0);
          if (l === 2) g.tube(A, add(A, UP, 0.02), 0.08, 0.08, M.steel, 8, true);
          if (i === n) break;
          const B = pts[i + 1]!;
          g.tube(add(A, UP, 1.05), add(B, UP, 1.05), 0.04, 0.04, RAIL, seg);
          g.tube(add(A, UP, 0.14), add(B, UP, 0.14), 0.025, 0.025, RAIL, l ? 4 : 3);
          if (l === 0) continue;
          g.tube(add(A, UP, 0.92), add(B, UP, 0.92), 0.022, 0.022, RAIL, 4);
          // Retro-reflector on every other post.
          if (i % 2 === 0) g.box(beside(c + i * L, side, E_RAIL - 0.05, TOP + 0.8), 0, 0, 0, 0.07, 0.1, 0.02, lit(0xffe2b0, 1.6));
        }
      });
    }
  };
  const edges: [number, number, Side, boolean][] = [
    [EDGE0, 150, 1, true], [150, 176, 1, false], [176, GUARD0, 1, true],
    [EDGE0, 40, -1, true], [40, 78, -1, false], [78, 160, -1, true], [160, 200, -1, false], [200, S1, -1, true],
  ];
  const rec = recordOf(ctx);
  const swap = (a: number, b: number, sd: Side, draw: () => void) => (rec ? rec.take({ kind: 'raffles', side: sd, st: stations(a, b, sd, 2), fenced: true, signs: true }, draw) : draw());
  for (const [a, b, sd, wall] of edges) swap(a, b, sd, () => (wall ? barrier : railing)(a, b, sd));

  // ---------- guarded outside of the bend ----------
  {
    const side: Side = 1, a = GUARD0, b = S1;
    const prof: [number, number][] = [[0, TOP - 0.05], [0, 0.3], [0.14, 0.55], [0.2, 1.1], [0.42, 1.1], [0.48, 0.55], [0.6, 0.3], [0.6, TOP - 0.05]];
    swap(a, b, side, () => {
    extrude(ctx.geo(a, 'solid'), stations(a, b, side, 2), prof, BLOCK, { caps: true, ao: [0.5, 0.7, 0.9, 1, 1, 0.9, 0.7, 0.5] });
    const st = stations(a, b, side, 4);
    for (let i = 0; i < st.length - 1; i++) {
      const A = add(st[i]!.o, st[i]!.out, 0.31), B = add(st[i + 1]!.o, st[i + 1]!.out, 0.31);
      fenceQuad(ctx.geo(a, 'fence'), add(A, UP, 1.1), add(B, UP, 1.1), add(B, UP, 3.8), add(A, UP, 3.8), 0, [0.2, 0.21, 0.22], 0, st[i]!.v);
    }
    put(a + 20, (g, l) => {
      for (let i = 0; i < st.length; i++) {
        const A = add(st[i]!.o, st[i]!.out, 0.31);
        g.tube(add(A, UP, 1.1), add(A, UP, 3.9), 0.05, 0.05, M.iron, l ? 6 : 3);
        if (i + 1 < st.length) for (const h of l ? [1.6, 2.3, 3.0, 3.8] : [3.8]) g.tube(add(A, UP, h), add(add(st[i + 1]!.o, st[i + 1]!.out, 0.31), UP, h), 0.012, 0.012, M.steel, 3);
      }
    });
    });
    for (const s of [256, 266, 276, 286]) {
      const p = at(s, side, 1.6, TOP), eye = ctx.pt(pi, s - 50, 0);
      notedCue(ctx, s, side, chevronCell(-1), () => chevron(kit(ctx, s), Frame.at(p, Math.atan2(eye[0] - p[0], eye[2] - p[2])), -1, 4.2));
    }
  }

  // ---------- race cues ----------
  // Red and white kerb on the inside of the bend.
  {
    const red = mat(0xb23a34, { pat: PAT.block, rough: 0.6 }), white = mat(0xd6d3cc, { pat: PAT.block, rough: 0.6 }), g = ctx.geo(GUARD0, 'solid');
    for (let s = GUARD0 + 2, i = 0; s < S1 - 2; s += 2, i++) {
      extrude(g, stations(s, s + 2, -1, 1, ctx.lift), [[-1.4, 0], [-0.5, 0.08], [-0.3, 0.11], [-0.1, 0]], i % 2 ? white : red, { caps: true });
    }
    for (let s = GUARD0 + 10; s < S1; s += 16) ctx.lamp(at(s, -1, -2, 6), 20, 1.2);
  }
  // Braking boards on the outside of the approach.
  const boards = [150, 100, 50].map((v) => ({ v, s: 250 - v + 4 }));
  for (const { v, s } of boards) notedCue(ctx, s, 1, brakeCell(v), () => distanceBoard(kit(ctx, s), ctx.frame(pi, s, Ctx.edge(ctx.frameAt(pi, s), 1) + 1.4, -0.3, TOP), v));
  // Event flags behind the crowd.
  for (const sd of [1, -1] as Side[]) for (let s = 16 + (sd > 0 ? 0 : 9), i = 0; s < 240; s += 22, i++) {
    const e = Math.min(3.4, widthAt(s, sd) - 0.4), f = beside(s, sd, e, TOP, sd * 0.9);
    if (e < 2.2 || env.tree?.(f.o[0], f.o[2], 1.5) || boards.some((b) => sd > 0 && Math.abs(b.s - s) < 3)) continue;
    flag(kit(ctx, s), f, i + (sd > 0 ? 0 : 1));
  }
  // Banner bridge before the braking zone.
  const BRIDGE = 164;
  {
    const q = ctx.frameAt(pi, BRIDGE), f = ctx.frame(pi, BRIDGE), hw = Ctx.edge(q, 1) + 1.6, H = 7.2;
    const cell = ctx.atlas.title, w = Math.min(13, 1.6 * cell.aspect), h = w / cell.aspect;
    put(BRIDGE, (g, l) => {
      for (const x of [-hw, hw]) {
        blk(g, l, f, x, -0.2, 0, 1.3, 0.9, 1.3, M.conc, 0.04);
        K.truss(g, l, f.p(x, 0.7, 0), f.p(x, H + 0.3, 0), 0.5, TRUSS);
      }
      K.truss(g, l, f.p(-hw, H, 0), f.p(hw, H, 0), 0.6, TRUSS);
      blk(g, l, f, 0, H - h / 2 - 0.06, 0.36, w + 0.12, h + 0.12, 0.1, M.iron, 0.01, true);
    });
    sign(ctx.geo(BRIDGE, 'sign'), f.p(-w / 2, H - h / 2, 0.43), f.p(w / 2, H - h / 2, 0.43), f.p(w / 2, H + h / 2, 0.43), f.p(-w / 2, H + h / 2, 0.43), cell, 0.45, 0.2);
    for (const x of [-hw, hw]) ctx.clearings.push({ corridor: [f.p(x, 0, -0.5), f.p(x, 0, 0.5)], halfWidth: 1.5, headroom: 12 });
  }

  // ---------- lighting truss ----------
  // One continuous run on the south side, as the circuit's lighting is hung from a single side.
  const lux = ctx.theme.lux ?? 1, side: Side = 1, A0 = 10, B0 = 290, spans = 10;
  type Post = { s: number; f: Frame; head: V3 };
  const posts: Post[] = [];
  for (let i = 0; i <= spans; i++) {
    let s = A0 + ((B0 - A0) * i) / spans;
    for (const ds of [0, 3, -3, 6, -6]) { const p = at(s + ds, side, 1.5); if (!env.tree?.(p[0], p[2], 1.5) && Math.abs(s + ds - CROSSING) > 4 && Math.abs(s + ds - BRIDGE) > 5 && boards.every((b) => Math.abs(b.s - s - ds) > 3)) { s += ds; break; } }
    const f = beside(s, side, 1.5, TOP);
    posts.push({ s, f, head: f.p(0, TRUSS_H, ARM) });
  }
  posts.forEach((p, i) => {
    put(p.s, (g, l) => {
      K.pylon(g, l, p.f, TRUSS_H); K.pylonKit(g, l, p.f, TRUSS_H - 3.6, i % 2 === 1);
      // Cantilever carrying the truss out over the kerb.
      K.truss(g, l, p.f.p(0, TRUSS_H, 0), p.f.p(0, TRUSS_H, ARM), 0.4, TRUSS);
      g.tube(p.f.p(0, TRUSS_H - 2.4, 0), p.f.p(0, TRUSS_H - 0.2, ARM - 0.3), 0.05, 0.05, TRUSS, 4);
      g.tube(p.f.p(0, TRUSS_H + 2.1, 0), p.f.p(0, TRUSS_H + 0.2, ARM), 0.02, 0.02, TRUSS, 3);
    });
    blob(shadeG, p.f.o, 1.5, 1.5, 0.8);
    ctx.clearings.push({ corridor: [p.f.p(-0.5, 0, 0), p.f.p(0.5, 0, 0)], halfWidth: 1.2, headroom: 14 });
    const o = posts[i + 1];
    if (!o) return;
    const L = len(sub(o.head, p.head)), cnt = Math.round(L / 3.5), mid = (p.s + o.s) / 2;
    let x = norm([o.head[0] - p.head[0], 0, o.head[2] - p.head[2]]), z = cross(x, UP);
    if (z[0] * p.f.z[0] + z[2] * p.f.z[2] < 0) { x = mul(x, -1); z = cross(x, UP); }
    const lean = (x[0] * (o.head[0] - p.head[0]) + x[2] * (o.head[2] - p.head[2])) > 0 ? -0.45 : 0.45;
    ctx.clearings.push({ corridor: [add(p.head, UP, -TRUSS_H), add(o.head, UP, -TRUSS_H)], halfWidth: 1.5, headroom: 13 });
    put(mid, (g, l) => {
      K.truss(g, l, p.head, o.head, 0.8, TRUSS);
      if (l > 0) for (const [u, v] of [[p, o], [o, p]] as const) g.tube(u.f.p(0, TRUSS_H + 2.1, 0), add(lerp3(u.head, v.head, 0.3), UP, 0.27), 0.015, 0.015, M.steel, 3);
      for (let k = 0; k < cnt; k++) {
        // Turned a little up the road, so drivers see the lenses.
        const f = new Frame(add(lerp3(p.head, o.head, (k + 0.5) / cnt), UP, -0.36), x, UP, z).child(0, 0, 0, lean);
        K.flood(g, l, f, k % 2 ? 0.45 : 0.7, 8);
      }
    });
    for (let k = 0; k < cnt; k++) glow(fx, add(add(lerp3(p.head, o.head, (k + 0.5) / cnt), UP, -0.85), z, 0.3), lin(LAMP), 1.5, 0.6);
    // Two banks a span, thrown across and down the road, so the wash keeps some rhythm.
    [[0.3, 0.1], [0.7, -0.6]].forEach(([u, d], k) => {
      const s = p.s + (o.s - p.s) * u!, q = ctx.frameAt(pi, s + 4), from = add(lerp3(p.head, o.head, u!), UP, -0.7), to = Ctx.pt(q, d! * q.halfWidth);
      ctx.fixtures.push({ p: from, to, lux: lux * (k ? 0.3 : 0.25), r: 36, cone: 1.1, c: LAMP });
      out.fixtures.push({ p: from, to });
    });
    // One live source a span for karts, people and trees.
    const from = add(lerp3(p.head, o.head, 0.5), UP, -0.8);
    ctx.spot(add(from, UP, -0.6), ctx.pt(pi, mid + 3, -3), lux * 0.5, 40, 1.2, true, LAMP);
    ctx.pools.pop();
    ctx.lamp(ctx.pt(pi, mid, 2, 8), 34, 1.2);
    ctx.lamp(at(mid, -1, 4, 7), 22, 0.8);
  });

  // ---------- planted beds on the north footway ----------
  const beds: [number, number][] = [[8, 52], [150, 236]];
  for (const [a, b] of beds) {
    const sd: Side = -1;
    let e0 = 3.8, e1 = 5.3;
    for (let s = a; s <= b; s += 5) e1 = Math.min(e1, widthAt(s, sd) - 0.15);
    if (e1 - e0 < 1) { e0 = e1 - 1.2; if (e0 < 3) continue; }
    const g = ctx.geo(a, 'feature'), st = stations(a, b, sd, 4);
    extrude(g, st, [[e0, TOP], [e0, TOP + 0.08], [e0 + 0.12, TOP + 0.08]], KERB);
    extrude(g, st, [[e0 + 0.12, TOP + 0.06], [e1 - 0.12, TOP + 0.06]], LAWN);
    extrude(g, st, [[e1 - 0.12, TOP + 0.08], [e1, TOP + 0.08], [e1, TOP]], KERB);
    const kinds = ['ixora', 'broadleaf-cluster', 'groundcover', 'ti-plant', 'fern-clump'];
    for (let s = a + 0.6; s < b - 0.4; s += near === 2 ? 0.9 : 1.4) {
      const run = Math.floor(s / 9), e = R(e0 + 0.4, e1 - 0.4);
      out.plants.push({ species: kinds[(run + (rand() < 0.25 ? 1 : 0)) % kinds.length]!, position: at(s, sd, e, TOP + 0.05), height: R(0.45, 0.8) });
    }
  }
  // Clipped hedge behind the south footway.
  for (const [a, b] of [[12, 54], [68, 170]] as [number, number][]) {
    const pts: V3[] = [];
    for (let s = a; s <= b; s += 6) if (widthAt(s, 1) > 5) pts.push(at(s, 1, widthAt(s, 1) - 0.6, TOP));
    if (pts.length > 2) ctx.planting.push({ species: 'hedge-low', points: pts, flip: false });
  }

  // ---------- marshal posts ----------
  const facing = (f: Frame, turn = 0) => Math.atan2(-f.z[0], -f.z[2]) + turn;
  const V = (p: V3) => ({ x: p[0], y: p[1], z: p[2] });
  const marshals: [number, Side][] = [[84, 1], [176, -1], [232, 1]];
  for (const [s, sd] of marshals) {
    const f = beside(s, sd, 2.2);
    put(s, (g, l) => {
      blk(g, l, f, 0, 0, 0.5, 1.6, 1.0, 0.12, M.white, 0.02);
      g.box(f, 0, 0.75, 0.565, 1.6, 0.25, 0.01, M.orange);
      for (const x of [-0.9, 0.9]) g.tube(f.p(x, 0, -0.6), f.p(x, 2.5, -0.6), 0.03, 0.03, M.galv, 4);
      blk(g, l, f, 0, 2.5, 0, 2.2, 0.06, 1.6, M.orange, 0.01, true);
      blk(g, l, f, 1.3, 1.3, 0.6, 0.5, 0.6, 0.12, M.iron, 0.01, true);
      g.tube(f.p(1.3, 0, 0.6), f.p(1.3, 1.3, 0.6), 0.03, 0.03, M.galv, 4);
      g.quad(f.p(1.1, 1.35, 0.67), f.p(1.5, 1.35, 0.67), f.p(1.5, 1.85, 0.67), f.p(1.1, 1.85, 0.67), lit(0x30d060, 1.5));
      K.extinguisherRack(g, l, f.child(-1.8, 0, 0.2), 3);
      K.flagStand(g, l, f.child(0.5, 0, -0.4));
    });
    out.staff.push({ pos: V(f.p(-0.2, 0, 0)), heading: facing(f, 0.3), pose: 'watch', style: 'staff', pinned: true });
  }
  // Power feed for the truss.
  for (const i of [2, 6]) {
    const p = posts[i]!;
    if (widthAt(p.s + 4, 1) < 4.5 || byStand(p.s + 4, 1, 6)) continue;
    const f = beside(p.s + 4, 1, 4.2);
    put(p.s, (g, l) => { K.distro(g, l, f); K.cables(g, l, [f.p(0, 0.02, 0.3), f.p(-1.5, 0.02, 1.2), add(p.f.p(0, 0, -0.8), UP, 0.02)], 3); }, false);
  }

  // ---------- spectators in loose groups behind the edge ----------
  const poses = ['cheer', 'cheer', 'clap', 'clap', 'watch', 'photo', 'cheer', 'look'];
  const taken = (s: number, sd: Side) => marshals.some(([m, d]) => d === sd && Math.abs(m - s) < 3.5) || Math.abs(s - BRIDGE) < 2
    || (sd > 0 && (posts.some((p) => Math.abs(p.s - s) < 1.6) || boards.some((b) => Math.abs(b.s - s) < 1.5)));
  for (const sd of [1, -1] as Side[]) {
    const end = sd > 0 ? GUARD0 - 2 : S1 - 4;
    for (let s = EDGE0 + R(1, 4); s < end; s += s < 110 ? R(0.6, 2.5) : R(1.2, 5)) {
      // Busiest off the start and at the bend.
      const hot = s < 110 || s > 215;
      const n = (hot ? 6 : 4) + Math.floor(rand() * 8), rows = byStand(s, sd) ? 1 : hot ? 3 : 2;
      for (let k = 0; k < n; k++, s += R(0.55, 0.8)) {
        if (s > end || taken(s, sd)) continue;
        for (let r = 0; r < rows; r++) {
          if (r && rand() < (s < 110 ? 0.1 : 0.25) * r) continue;
          const ss = s + r * 0.3 + R(-0.1, 0.1), e = 1.15 + r * 0.75 + R(0, 0.25);
          if (e > widthAt(ss, sd) - 0.2) continue;
          const f = beside(ss, sd, e);
          if (env.tree?.(f.o[0], f.o[2], 1.2)) continue;
          out.people.push({ pos: V(f.o), heading: facing(f, -sd * 0.35 + R(-0.4, 0.4)), pose: poses[Math.floor(rand() * poses.length)]! });
        }
      }
    }
  }
  out.ms = performance.now() - t0;
  return out;
}
