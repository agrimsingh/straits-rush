// Route-specific dressing for Under the Lights, modelled on the temporary hardware of the Marina Bay
// night race. Everything goes into the trackside kit's batches, LOD cells and light bake.
import type { TrackSample } from '../../sim/track';
import { sign } from '../../world/trackside/barriers';
import { Ctx, on } from '../../world/trackside/ctx';
import { E, Frame, P, UP, add, cross, extrude, len, lerp3, lin, mat, mul, norm, rng, sub, type Geo, type Mat, type V3 } from '../../world/trackside/geo';
import { glow, pool } from '../../world/trackside/props';
import { D, fenceQuad } from '../../world/trackside/surface';
import type { Cell } from '../../world/trackside/textures';
import type { DressingMeta, TracksideLight } from '../../world/trackside/types';
import { BOARDS, boardTints, paintArt } from './art';
import { FENCED, LIT, buildCues, buildFence, buildPaint, buildSignals, buildTruss, hostSpot, type Draw, type Side, type Site } from './circuit';
import * as K from './models';
import { LAMP, M, MARQUEE, STAGE, TENT, WARM, type Level } from './models';

/** What the surrounding city offers; every part is optional. */
export interface Surroundings {
  /** Full detail, for high tiers and up. */
  rich?: boolean;
  /** Surface under a point. */
  surface?(x: number, z: number, y: number): { y: number; kind: string; grade?: string; edge?: number } | null;
  /** True when a tree trunk stands within r. */
  tree?(x: number, z: number, r: number): boolean;
  /** True when street furniture or an overhead sign stands within r. */
  furniture?(x: number, z: number, r: number): boolean;
  junction?(x: number, z: number, r: number): boolean;
  overhead?(x: number, z: number, r: number): boolean;
  /** Main-route spans [from, to] where an authored stretch brings its own truss and lighting. */
  yieldLight?: [number, number][];
}

/** Footprints the host should keep clear, and planting it should add. */
export interface Dressed {
  triangles: number;
  keepClear: { ring: [number, number][]; y: number }[];
  plants: { species: string; position: V3; height: number }[];
  /** Light spilling onto trees behind the walls, for the host renderer only. */
  spill: TracksideLight[];
}

export function dressingFor(base: DressingMeta | undefined): DressingMeta {
  return {
    spans: [...(base?.spans ?? []), ...LIT.map(([from, to]) => ({ from, to, lights: 'none' as const })), ...FENCED.map(([from, to]) => ({ from, to, suppress: ['fence' as const] }))],
    sponsors: BOARDS,
    // This track places its own clutter.
    auto: { ...base?.auto, clutter: false },
  };
}

/** Soft shaft of light in haze. */
function beam(g: Geo, a: V3, b: V3, ax: V3, w0: number, w1: number, col: V3, k: number) {
  const m = [5, k, 0, 0], Z = [0, 0, 0, 0];
  const i = g.raw(add(a, ax, -w0), UP, -1, 0, col, m, Z);
  g.raw(add(a, ax, w0), UP, 1, 0, col, m, Z); g.raw(add(b, ax, w1), UP, 1, 1, col, m, Z); g.raw(add(b, ax, -w1), UP, -1, 1, col, m, Z);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

const V = (p: V3) => ({ x: p[0], y: p[1], z: p[2] });
const flat = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const yawOf = (f: Frame) => Math.atan2(-f.z[0], -f.z[2]);
const ACCENTS = [0x9a2e2c, 0x2a4a86, 0x2c6a48, 0xb8862a, 0x2a2a2c].map((c) => mat(c, { pat: P.cloth, rough: 0.9 }));

export function dressMarina(ctx: Ctx, env: Surroundings = {}): Dressed {
  const pi = ctx.paths[0]!, A = pi.p.anchors, q0 = ctx.opts.quality;
  const near: Level = (env.rich ?? (q0 === 'high' || q0 === 'ultra')) ? 2 : q0 === 'low' ? 0 : 1;
  const rand = rng(2024), out: Dressed = { triangles: 0, keepClear: [], plants: [], spill: [] }, art = paintArt(ctx.atlas);
  const fx = ctx.geo(0, 'fx'), shadeG = ctx.geo(0, 'shade');

  /** Queue a model: a plain version far away and a detailed one close by. */
  const put = (s: number, draw: Draw, o: { far?: boolean } = {}) => {
    const t = ctx.heroT(s);
    if (t < 0 || near === 0) {
      const g = ctx.geo(ctx.wrap(pi, s), 'solid'), n = g.idx.length;
      draw(g, 0); out.triangles += (g.idx.length - n) / 3;
      return;
    }
    const c = ctx.lod(t);
    if (o.far !== false) { const n = c.far.idx.length; draw(c.far, 0); out.triangles += (c.far.idx.length - n) / 3; }
    c.add((g) => draw(g, near));
  };

  const board = (s: number, f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, k: number) =>
    sign(ctx.geo(ctx.wrap(pi, s), 'sign'), f.p(x - w / 2, y - h / 2, z), f.p(x + w / 2, y - h / 2, z), f.p(x + w / 2, y + h / 2, z), f.p(x - w / 2, y + h / 2, z), cell, k, 0, { age: 0.01 });

  const shadow = (f: Frame, rx: number, rz: number, k = 0.9, x = 0, z = 0) => {
    const m = [D.shadow, rx, rz, k], c: V3 = [0, 0, 0], Z = [0, 0, 0, 0];
    const i = shadeG.raw(f.p(x - rx, 0.05, z + rz), UP, -rx, -rz, c, m, Z);
    shadeG.raw(f.p(x + rx, 0.05, z + rz), UP, rx, -rz, c, m, Z); shadeG.raw(f.p(x + rx, 0.05, z - rz), UP, rx, rz, c, m, Z); shadeG.raw(f.p(x - rx, 0.05, z - rz), UP, -rx, rz, c, m, Z);
    shadeG.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };

  const groundAt = (x: number, z: number, ref: number) => {
    const h = env.surface?.(x, z, ref);
    return h && h.kind !== 'water' && Math.abs(h.y - ref) < 1 ? h.y : ctx.ground(x, z, ref, 'deck');
  };
  const seat = (p: V3): V3 => [p[0], groundAt(p[0], p[2], ctx.ground(p[0], p[2], p[1], 'deck')), p[2]];
  /** Frame behind the barrier with +z toward the track. */
  const beside = (s: number, side: Side, back: number, turn = 0) => {
    const q = ctx.frameAt(pi, s);
    return Frame.at(seat(Ctx.pt(q, side * (Ctx.edge(q, side) + back))), q.heading + (side * Math.PI) / 2 + turn);
  };
  const walled = (s: number, side: Side) => {
    const i = ctx.idx(pi, s), q = pi.p.samples[i]!, st = pi.styles[i]!;
    return q.solid && (side > 0 ? q.wallL && !q.rideL && !pi.openL[i] : q.wallR && !q.rideR && !pi.openR[i]) && on(st, 'barriers', side);
  };
  const crowdAt = (p: V3, r: number) => ctx.spectators.some((a) => a.rows.some((row) => {
    const a0 = row.points[0]!, b0 = row.points[row.points.length - 1]!, dx = b0.x - a0.x, dz = b0.z - a0.z, l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a0.x) * dx + (p[2] - a0.z) * dz) / l2)) : 0;
    return Math.hypot(p[0] - a0.x - dx * t, p[2] - a0.z - dz * t) < r;
  }));
  /** Room on open, level ground for a footprint. */
  const room = (f: Frame, hw: number, hd: number, o: { own?: TrackSample; road?: boolean } = {}) => {
    const c = f.o, r = Math.max(hw, hd);
    if (env.tree?.(c[0], c[2], r + 0.6)) return false;
    if (env.furniture?.(c[0], c[2], r + 0.3)) return false;
    if (crowdAt(c, Math.min(hw, hd) + 0.8)) return false;
    const nx = Math.max(1, Math.ceil(hw / 3)), nz = Math.max(1, Math.ceil(hd / 3));
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const p = f.p((i / nx) * hw, 0, (j / nz) * hd);
      if (!ctx.free(p[0], p[1], p[2], 0.4, o.own)) return false;
      const h = env.surface?.(p[0], p[2], p[1]);
      if (h && (h.kind === 'water' || (h.grade && h.grade !== 'ground') || (!o.road && (h.kind === 'road' || h.kind === 'junction')))) return false;
      if (Math.abs(groundAt(p[0], p[2], p[1]) - f.o[1]) > 0.6) return false;
    }
    return true;
  };
  const claim = (f: Frame, hw: number, hd: number, z = 0) => {
    const r = Math.min(hw, hd), n = Math.max(1, Math.ceil(hw / r));
    for (let i = 0; i <= n; i++) { const p = f.p(-hw + r + ((2 * (hw - r)) * i) / n, 0, z); ctx.take(p[0], p[2], r); }
    out.keepClear.push({ ring: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = f.p(a! * (hw + 0.5), 0, z + b! * (hd + 0.5)); return [p[0], p[2]] as [number, number]; }), y: f.o[1] });
  };
  /** First free spot near s. */
  const find = (s: number, side: Side, back: number, hw: number, hd: number, o: { own?: boolean; road?: boolean; turn?: number; reach?: number } = {}) => {
    for (const ds of [0, 6, -6, 12, -12, 20, -20]) for (const db of [0, 3, 6]) {
      if (Math.abs(ds) > (o.reach ?? 20)) continue;
      const f = beside(s + ds, side, back + db, o.turn ?? 0);
      if (room(f, hw, hd, { own: o.own ? ctx.sample(pi, s + ds) : undefined, road: o.road })) return { f, s: s + ds };
    }
    return null;
  };
  const people = (f: Frame, s: number, side: Side, rows: number, w: number, z0: number, gap: number, per: number) => {
    const area = ctx.area('line', pi.p.id, s, s, side, [f.p(-w / 2, 0, z0), f.p(w / 2, 0, z0), f.p(w / 2, 0, z0 + rows * gap), f.p(-w / 2, 0, z0 + rows * gap)]);
    for (let i = 0; i < rows; i++) {
      const z = z0 + i * gap, k = 1 - (i / rows) * 0.4;
      ctx.addRow(area, { points: [V(seat(f.p((-w / 2) * k, 0, z))), V(seat(f.p((w / 2) * k, 0, z)))], heading: yawOf(f) + Math.PI, count: Math.max(1, Math.round(per * k)), pose: 'stand' }, 0.8);
    }
  };
  const fenceRun = (s: number, a: V3, b: V3) => {
    const L = flat(a, b), n = Math.max(1, Math.round(L / 2)), d = norm([b[0] - a[0], 0, b[2] - a[2]]);
    const gf = ctx.geo(ctx.wrap(pi, s), 'fence');
    const A0 = seat(a), B0 = seat(b);
    const t = ctx.heroT(s);
    fenceQuad(t >= 0 && near > 0 ? ctx.lod(t).fence : gf, add(A0, UP, 0.25), add(B0, UP, 0.25), add(B0, UP, 1.18), add(A0, UP, 1.18), 2, [0.45, 0.45, 0.45], 0.04);
    put(s, (g, l) => {
      for (let i = 0; i < n; i++) {
        const c = seat(lerp3(a, b, (i + 0.5) / n)), z = cross(d, UP);
        K.barricade(g, l, new Frame(c, d, UP, z), L / n);
      }
    });
  };

  const panel = (s: number, p: K.Panel) => {
    const cell = { race: art.screens[0]!, lights: art.screens[1]!, backdrop: art.screens[2]!, fascia: art.fascia, banner: art.banner }[p.art];
    board(s, p.f, p.x, p.y, p.z, p.w, p.h, cell, p.art === 'fascia' || p.art === 'banner' ? 0.7 : p.art === 'lights' ? 2.4 : 1.5);
  };

  // ---------- concert stage in the carousel infield ----------
  const car = pi.corners.find((c) => c.id === 'carousel');
  if (car) {
    const q = ctx.frameAt(pi, (car.s0 + car.s1) / 2), c = seat(Ctx.pt(q, car.dir * 34));
    // The stage backs onto the apex, turned toward drivers coming in.
    const f = Frame.at(c, q.heading - (car.dir * Math.PI) / 2 + car.dir * 0.55);
    put(q.s, (g, l) => K.stage(g, l, f));
    for (const p of K.stagePanels(f)) panel(q.s, p);
    claim(f, STAGE.w / 2 + 1.5, STAGE.d / 2, -STAGE.d / 2);
    shadow(f, STAGE.w / 2 + 3, STAGE.d / 2 + 3, 1, 0, -STAGE.d / 2);
    for (const x of [-8, 8]) glow(fx, f.p(x, 10.5, -0.2), lin(WARM), 1.8, 0.8);
    // Beams from the rig down onto the stage.
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 2.4, col = lin(K.RIG[i % K.RIG.length]!);
      beam(fx, f.p(x, 10.6, -5.5), f.p(x * 1.3 + (i % 2 ? 1.5 : -1.5), STAGE.deck, -2.5), f.x, 0.15, 1.3, col, 0.16);
      if (i % 2 === 0) glow(fx, f.p(x, 10.7, -1.7), col, 1.2, 0.7);
    }
    pool(fx, f.p(0, 0.05, 7), 13, [0.55, 0.65, 1], 0.07);
    ctx.lamp(f.p(0, 9, 6), 30, 1.1);
    ctx.lamp(f.p(0, 8, -4), 14, 1.2);
    for (const [x, z] of [[-20, -5], [20, -5], [0, -17]] as const) ctx.lamp(f.p(x, 8, z), 18, 0.5);
    ctx.spot(f.p(0, 10.5, 1.5), f.p(0, 0, 10), 0.5, 26, 1.2, true, 0xb8c8f0);
    fenceRun(q.s, f.p(-12, 0, 3), f.p(12, 0, 3));
    people(f, q.s, car.dir as Side, near === 2 ? 7 : 5, 16, 4.5, 1.5, 14);
    ctx.count('marina:stage');
  }

  // ---------- lighting truss, debris fence, boards and paint ----------
  const lux = ctx.theme.lux ?? 1;
  const site: Site = { ctx, pi, near, fx, put, shadow, groundAt, walled, tree: env.tree, overhead: env.overhead, spill: out.spill, tints: boardTints(ctx.atlas), yieldLight: env.yieldLight ?? [] };
  const feeds = buildTruss(site);
  buildFence(site);
  buildPaint(site);
  buildCues(site);
  buildSignals(site);

  // ---------- lighting portals at the event ground and before the deck drop ----------
  const portal = (s: number) => {
    const q = ctx.frameAt(pi, s), f = ctx.frame(pi, s), hw = Math.max(Ctx.edge(q, 1), Ctx.edge(q, -1)) + 2.6, H = 11.5, low = 8.6;
    const legs = [-1, 1].map((k) => f.child(k * hw, 0, 0, (-k * Math.PI) / 2));
    if (!legs.every((l) => ctx.clear(l.o, 0.6, q))) return;
    const a = legs[0]!.p(0, H, 0), b = legs[1]!.p(0, H, 0), a2 = legs[0]!.p(0, low, 0), b2 = legs[1]!.p(0, low, 0), cnt = Math.round((hw * 2) / 2.6);
    put(s, (g, l) => {
      for (const leg of legs) {
        K.pylon(g, l, leg, H, -0.6, false, M.litAlu);
        // Bracket back under the deck.
        g.tube(leg.p(0, -1, 0), leg.p(0, -1.2, 5), 0.18, 0.18, M.steel, 4);
        g.tube(leg.p(0, -1, 0), leg.p(0, -4, 4.5), 0.14, 0.14, M.steel, 4);
      }
      // Carrying truss above, lamp truss hung below it.
      K.truss(g, l, a, b, 0.7, M.litAlu);
      K.truss(g, l, a2, b2, 0.45, M.litAlu);
      if (l > 0) {
        for (const [u, v, w] of [[legs[0]!, a, b], [legs[1]!, b, a]] as const) g.tube(u.p(0, H + 2.1, 0), add(lerp3(v, w, 0.3), UP, 0.35), 0.015, 0.015, M.steel, 3);
        for (const t of [0.25, 0.5, 0.75]) g.tube(lerp3(a, b, t), lerp3(a2, b2, t), 0.03, 0.03, M.steel, 4);
        // Knee braces and collars at the corners.
        for (const [u, v, w] of [[legs[0]!, a, b], [legs[1]!, b, a]] as const) {
          g.tube(u.p(0, H - 1.8, 0), lerp3(v, w, 0.12), 0.07, 0.07, M.litAlu, 5);
          g.box(u, 0, low, 0, 0.5, 0.6, 0.5, M.steel, true);
          g.box(u, 0, H, 0, 0.6, 0.8, 0.6, M.steel, true);
        }
      }
      // Lamps lean forward, away from the drivers' eyes.
      for (let k = 0; k < cnt; k++) K.flood(g, l, new Frame(add(lerp3(a2, b2, (k + 0.5) / cnt), UP, -0.25), mul(f.x, -1), UP, mul(f.z, -1)), 0.85);
    });
    for (let k = 0; k < cnt; k += 2) glow(fx, add(lerp3(a2, b2, (k + 0.5) / cnt), UP, -0.8), lin(LAMP), 0.9, 1.4);
    for (const x of [-0.5, 0.5]) ctx.lamp(f.p(x * hw, low - 1, 3), 16, 1.4);
    ctx.count('marina:portals');
  };
  if (A['shore'] !== undefined) portal(A['shore'] + 35);
  if (A['drop'] !== undefined) portal(A['drop'] - 22);

  // ---------- edge of the open skill ledge ----------
  const ledge = ctx.paths.find((p) => p?.p.branch?.kind === 'skill');
  if (ledge) {
    const g = ctx.geo(0, 'feature'), S = ledge.p.samples.filter((q) => !q.overlap);
    const edge = mat(0xff5a3c, { glow: 3, mode: E.always, rough: 0.5 });
    for (const side of [1, -1]) {
      const st = S.map((q) => ({ o: Ctx.pt(q, side * Ctx.edge(q, side)), out: Ctx.outDir(q, side), v: q.s }));
      extrude(g, st, [[-0.36, 0.035], [-0.04, 0.035], [0.06, -0.02], [0.06, -0.4]], M.steel);
      // A close run of lamps set in the steel nosing.
      for (let i = 0; i + 1 < S.length; i++) {
        const q = S[i]!, r = S[i + 1]!;
        for (const t of [0, 0.5]) {
          const e = (k: TrackSample) => Ctx.pt(k, side * (Ctx.edge(k, side) - 0.2), 0.06);
          const p = lerp3(e(q), e(r), t), f = Frame.along(p, sub(e(r), e(q)));
          g.box(f, 0, 0, 0, 0.2, 0.06, 0.9, edge);
          g.box(f, 0, -0.01, 0.62, 0.3, 0.08, 0.3, M.iron);
          if (t === 0 && i % 2 === 0) glow(fx, add(p, UP, 0.15), lin(0xff5a3c), 0.7, 0.6);
        }
      }
    }
  }

  // ---------- towers marking the glide launch ----------
  if (A['launch'] !== undefined) {
    const s = A['launch'] - 4, q = ctx.frameAt(pi, s), H = 13;
    for (const side of [1, -1] as Side[]) {
      const p = Ctx.pt(q, side * (Ctx.edge(q, side) + 2.2));
      if (!ctx.clear(p, 0.8, q)) continue;
      // Turned to face drivers on the approach.
      const eye = ctx.pt(pi, s - 45, 0), f = Frame.at(p, Math.atan2(eye[0] - p[0], eye[2] - p[2]));
      put(s, (g, l) => K.launchTower(g, l, f, H));
      glow(fx, f.p(0, H + 0.6, 0.6), lin(LAMP), 4, 1.2);
      for (const y of [4.5, 8.5]) glow(fx, f.p(0, y, 1), lin(0xffb030), 2.5, 0.8);
      ctx.lamp(f.p(0, H, 4), 30, 1.2);
      ctx.count('marina:launchTowers');
    }
    ctx.spot(Ctx.pt(q, 0, 12), ctx.pt(pi, s - 6, 0), lux * 0.6, 36, 1.2, true, LAMP); ctx.pools.pop();
  }

  // ---------- event village on the open ground ----------
  let stall = 0;
  const village = (s: number, side: Side, back: number, n: number) => {
    const hw = n * 2.7, hit = find(s, side, back, hw, 5.5, { reach: 20 });
    if (!hit) return;
    const { f } = hit, seed = Math.floor(s);
    claim(f, hw, 5.5);
    for (let i = 0; i < n; i++) {
      const id = stall++, kind = id % 4, t = f.child((i - (n - 1) / 2) * 5.4, 0, -2.5 - (kind === 2 ? 0.5 : 0), (rand() - 0.5) * 0.06), acc: Mat = ACCENTS[id % ACCENTS.length]!;
      // The open-sided tent sells merchandise.
      const name = art.stalls[kind === 3 ? 6 : [0, 1, 2, 3, 4, 5, 7][(id - Math.floor(id / 4)) % 7]!]!;
      put(hit.s, (g, l) => K.pagoda(g, l, t, acc, seed + i, kind));
      board(hit.s, t, 0, TENT.eave - TENT.valance / 2, TENT.half + 0.02, TENT.half * 2, TENT.valance, name, 0.6);
      shadow(t, 3.6, 3.6);
      pool(fx, t.p(0, 0.02, 3.6), 5, lin(WARM), 0.14);
      const tb = t.child(0.8, 0, 5.6);
      if (i % 2 === 0) { put(hit.s, (g, l) => K.table(g, l, tb), { far: false }); shadow(tb, 0.6, 0.6, 0.7); }
    }
    const poles = [-hw, hw].map((x) => f.p(x, 0, 5));
    put(hit.s, (g, l) => {
      for (const p of poles) g.tube(p, add(p, UP, 4), 0.06, 0.05, M.wood, 6, true);
      K.festoon(g, l, add(poles[0]!, UP, 3.9), add(poles[1]!, UP, 3.9));
      K.festoon(g, l, add(poles[0]!, UP, 3.9), f.p(0, 3.2, 0));
      K.festoon(g, l, add(poles[1]!, UP, 3.9), f.p(0, 3.2, 0));
      for (let i = 0; i < 3; i++) K.bin(g, l, f.child(hw + 0.8, 0, 1 + i * 0.6, Math.PI / 2));
    });
    people(f, hit.s, side, 2, hw * 1.6, 1.4, 1.6, n * 4);
    ctx.lamp(f.p(0, 5, 4), 18, 0.8);
    ctx.spot(f.p(0, 5, 3), f.p(0, 0, 6), 0.45, 16, 1.3, true, WARM);
    ctx.count('marina:stalls', n);
  };
  village(2050, 1, 13, 4);
  village(2475, 1, 16, 3);
  village(2170, -1, 16, 3);
  village(2440, -1, 13, 3);
  village(2410, 1, 16, 2);

  // Larger hospitality marquees.
  for (const [s, side, back] of [[2250, -1, 34], [2500, 1, 34], [2370, 1, 30], [2080, 1, 34]] as [number, Side, number][]) {
    const hw = MARQUEE.w / 2, hd = MARQUEE.d / 2, hit = find(s, side, back, hw, hd);
    if (!hit) continue;
    claim(hit.f, hw, hd);
    put(hit.s, (g, l) => K.marquee(g, l, hit.f));
    for (const x of [-4, 0, 4]) board(hit.s, hit.f, x, MARQUEE.eave - 0.22, hd + 0.02, 3.8, 0.42, x ? art.chequer : art.banner, 0.5);
    shadow(hit.f, hw + 2, hd + 2);
    pool(fx, hit.f.p(0, 0.02, hd + 2), 8, lin(WARM), 0.12);
    ctx.lamp(hit.f.p(0, 5, hd + 3), 20, 0.8);
    ctx.count('marina:marquees');
  }

  for (const [s, side, back, turn] of [[2180, -1, 12, -0.5], [2300, -1, 12, 0.4], [2420, 1, 16, -0.3]] as [number, Side, number, number][]) {
    const hit = find(s, side, back, 4.5, 2, { turn });
    if (!hit) continue;
    claim(hit.f, 4.5, 2);
    put(hit.s, (g, l) => K.bigScreen(g, l, hit.f));
    panel(hit.s, K.screenPanel(hit.f));
    shadow(hit.f, 5.5, 3);
    pool(fx, hit.f.p(0, 0.02, 6), 8, [0.5, 0.6, 1], 0.05);
    ctx.count('marina:screens');
  }

  // Generator compounds feeding the truss.
  for (const want of [2030, 2330, 2520]) {
    const fd = feeds.find((x) => x.s >= want && x.s < want + 60);
    if (!fd) continue;
    const hit = find(fd.s, fd.side, 14, 5, 4.5, { reach: 12 });
    if (!hit) continue;
    const { f } = hit;
    claim(f, 5, 4.5);
    const from = f.p(4, 0, 0.3), L = flat(from, fd.p), dir = norm([fd.p[0] - from[0], 0, fd.p[2] - from[2]]), across = cross(dir, UP);
    const run = Array.from({ length: 9 }, (_, i) => seat(add(lerp3(from, fd.p, i / 8), across, i % 8 ? Math.sin(i * 1.7 + want) * 0.5 : 0)));
    // A protector where the cables cross the walkway behind the wall.
    const ramp = new Frame(seat(add(fd.p, dir, -Math.min(3, L / 3))), dir, UP, across);
    const mast = f.child(2.8, 0, 2.68, -0.5), H = 3.9;
    put(hit.s, (g, l) => {
      for (const z of [-2.2, 1.4]) K.genset(g, l, f.child(0, 0, z));
      K.distro(g, l, f.child(4, 0, 0)); K.extinguisherRack(g, l, f.child(-4, 0, 0, Math.PI / 2), 2);
      K.workLight(g, l, mast, H);
      K.cables(g, l, run, 4, 0.15);
      K.cableRamp(g, l, ramp, 2);
    });
    shadow(f, 4.5, 4.5);
    // One visible work light on the front set, throwing a tight pool over the yard.
    for (const x of [-0.4, 0.4]) { const h = mast.child(x, H - 0.42, 0.1).pitch(0.6); glow(fx, h.p(0, 0, 0.2), lin(LAMP), 0.6, 1.6, h.z); }
    ctx.lamp(mast.p(0, 3.2, 1.5), 11, 1.3);
    pool(fx, mast.p(0, 0.02, 2.2), 4, lin(LAMP), 0.14);
    out.spill.push(hostSpot(mast.p(0, H - 0.5, 0.6), mast.p(0, 0, 3.5), 0.4, 10, 0.8));
    fenceRun(hit.s, f.p(-5, 0, 4.5), f.p(5, 0, 4.5)); fenceRun(hit.s, f.p(-5, 0, -4.5), f.p(-5, 0, 4.5)); fenceRun(hit.s, f.p(5, 0, -4.5), f.p(5, 0, 4.5));
    ctx.count('marina:generators');
  }

  // ---------- kit beside every marshal post ----------
  for (const a of ctx.spectators.filter((x) => x.kind === 'marshal' && x.footprint.length === 4)) {
    const [p0, p1] = a.footprint as [number, number][], r0 = a.rows[0]?.points[0];
    if (!r0) continue;
    const x = norm([p1![0] - p0![0], 0, p1![1] - p0![1]]), z = cross(x, UP);
    const c: V3 = [(p0![0] + p1![0]) / 2 + z[0] * 0.7, r0.y, (p0![1] + p1![1]) / 2 + z[2] * 0.7];
    const f = new Frame(c, x, UP, z), rack = f.child(-2.7, 0, 0.1), ice = f.child(2.3, 0, -0.2, 0.2), fl = f.child(-0.6, 0, -1.3);
    const s = ctx.loc(pi, [c[0], c[2]]);
    put(s, (g, l) => { K.extinguisherRack(g, l, rack, 4); K.icebox(g, l, ice); K.flagStand(g, l, fl); });
    shadow(rack, 1, 0.5, 0.8); shadow(ice, 0.6, 0.45, 0.8);
    ctx.take(rack.o[0], rack.o[2], 0.8);
    ctx.count('marina:marshalKit');
  }

  // ---------- clutter behind the street barriers ----------
  const groups: ((g: Geo, l: Level, f: Frame, r: () => number) => void)[] = [
    // Power feed crossing the footway.
    (g, l, f) => {
      // Sockets face along the walkway.
      const box = f.child(-1.4, 0, 0.3, Math.PI + 0.7);
      K.distro(g, l, box);
      // The protector crosses the footway, which runs along the wall.
      K.cableRamp(g, l, f.child(1.0, 0, 0.2, Math.PI / 2), 3, M.yellow);
      // Feeds run out from under the wall into the back of the box.
      K.cables(g, l, [f.p(-2.4, 0, 2.0), f.p(-2.3, 0, 1.2), box.p(0.2, 0, -0.6), box.p(0, 0, -0.1), box.p(0, 0.4, -0.05)], 3, 0.05);
      K.cables(g, l, [box.p(0, 0, 0.55), f.p(-0.6, 0, -1.0), f.p(0.3, 0, -1.75), f.p(0.95, 0, -1.6), f.p(1.0, 0, -1.2)], 3, 0.04);
      K.sandbag(g, l, f.p(-2.3, 0, 1.2), yawOf(f) + 1.57);
      K.sandbag(g, l, box.p(-0.75, 0, 0), yawOf(box) + 1.4, 0.9);
    },
    // Cable drum and sandbags.
    (g, l, f, r) => {
      K.drum(g, l, f.child(-0.8, 0, 0, 0.5));
      for (let i = 0; i < 5; i++) K.sandbag(g, l, f.p(0.6 + (i % 3) * 0.55 + (i > 2 ? 0.27 : 0), i > 2 ? 0.1 : 0, 0), yawOf(f) + (r() - 0.5) * 0.3, 0.85 + r() * 0.25);
      K.cone(g, l, f.child(-2, 0, 0.2));
    },
    // Notice board and cones.
    (g, l, f, r) => {
      K.aFrame(g, l, f.child(-0.8, 0, 0, 0.7));
      for (let i = 0; i < 3; i++) K.cone(g, l, f.child(0.6 + i * 0.7, 0, (r() - 0.5) * 0.5, r()));
    },
    // Bins and a stacked set of cones.
    (g, l, f) => {
      for (let i = 0; i < 3; i++) K.bin(g, l, f.child(-0.6 + i * 0.6, 0, 0, i * 0.1));
      for (let i = 0; i < (l ? 3 : 1); i++) K.cone(g, l, f.child(1.5, i * 0.09, 0));
    },
  ];
  let n = 0;
  for (let s0 = 20; s0 < pi.p.length - 10; s0 += 32) {
    for (let k = 0; k < 6; k++) {
      const s = s0 + (k >> 1) * 7, side: Side = (n + k) % 2 ? 1 : -1, q = ctx.sample(pi, s), st = ctx.style(pi, s);
      if (q.kind !== 'road' || ctx.raised(q) || !walled(s, side) || !on(st, 'signs', side) || q.style === 'underpass') continue;
      if (ctx.busy(pi, side, s - 4, s + 4)) continue;
      const f = beside(s, side, 2.3 + rand() * 0.6, (rand() - 0.5) * 0.12);
      if (Math.abs(f.o[1] - q.pos.y) > 0.8 || env.junction?.(f.o[0], f.o[2], 14)) continue;
      // Stay off junctions and the carriageway next door.
      const under = env.surface?.(f.o[0], f.o[2], f.o[1]);
      if (under?.kind === 'junction' || (under?.kind === 'road' && under.edge !== env.surface?.(q.pos.x, q.pos.z, q.pos.y)?.edge)) continue;
      if (!room(f, 2.6, 0.7, { own: q, road: true })) continue;
      const draw = groups[n % groups.length]!, seed = Math.floor(s * 7);
      // Medium keeps two groups in three, in the same places as high.
      if (near === 2 || n % 3 !== 2) {
        put(s, (g, l) => draw(g, l, f, rng(seed)));
        shadow(f, 3, 1.2, 0.7);
        ctx.count('marina:clutter');
        claim(f, 2.8, 0.9);
      } else ctx.take(f.o[0], f.o[2], 2.5);
      n++;
      break;
    }
  }

  // Bins at the ends of each grandstand.
  for (const a of ctx.spectators.filter((x) => x.kind === 'stand')) {
    const [p0, p1, p2] = a.footprint as [number, number][];
    const x = norm([p1![0] - p0![0], 0, p1![1] - p0![1]]), back = norm([p2![0] - p1![0], 0, p2![1] - p1![1]]);
    out.keepClear.push({ ring: a.footprint.map(([px, pz], i) => { const p = add(add([px, 0, pz], x, i === 1 || i === 2 ? 2.5 : -2.5), back, i >= 2 ? 2.5 : -1.5); return [p[0], p[2]] as [number, number]; }), y: a.rows[0]!.points[0]!.y - 1.6 });
    const y = a.rows[0]!.points[0]!.y - 1.6, s = (a.s0 + a.s1) / 2;
    for (const [p, d] of [[p0!, -1], [p1!, 1]] as const) {
      const c = seat(add(add([p[0], y, p[1]], x, d * 4), back, 2)), z = mul(back, -1), f = new Frame(c, cross(UP, z), UP, z);
      if (!room(f, 1.2, 0.5, { road: true })) continue;
      put(s, (g, l) => { for (let i = 0; i < 4; i++) K.bin(g, l, f.child((i - 1.5) * 0.58, 0, 0)); });
      shadow(f, 1.6, 0.6, 0.8);
    }
  }

  // ---------- planting on the bare verges of the event ground ----------
  if (near === 2) for (const [a, b, side] of [[2000, 2085, 1], [2380, 2540, 1], [2300, 2345, 1], [2395, 2540, -1]] as [number, number, Side][]) {
    for (let s = a; s < b; s += 1.6) {
      if (Math.sin(s * 0.11) < -0.3) continue;
      const q = ctx.frameAt(pi, s), p = seat(Ctx.pt(q, side * (Ctx.edge(q, side) + (side > 0 && s > 2300 ? 10 : 6) + Math.sin(s * 0.2) * 1.2 + rand())));
      if (!ctx.free(p[0], p[1], p[2], 1) || crowdAt(p, 2)) continue;
      const k = env.surface?.(p[0], p[2], p[1])?.kind;
      if (k && k !== 'plaza' && k !== 'grass') continue;
      out.plants.push({ species: rand() < 0.6 ? 'mix-shrub' : 'mix-flowering', position: p, height: 0.7 + rand() * 0.6 });
    }
  }
  return out;
}
