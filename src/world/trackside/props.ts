import { hiddenLate, later } from './it/circuit-b/record';
import { moreGantry } from './it/stunts-d2';
import { drawBarrier, sign, wallStations } from './barriers';
import { Ctx, type LodCell, type PathInfo } from './ctx';
import { E, Frame, Geo, P, UP, add, len, lin, mat, mul, norm, shade, sub, type Mat, type V3 } from './geo';
import { heroGantry, heroBoard, heroMarshal, heroMast, heroTyres } from './hero';
import { D, fenceQuad } from './surface';
import type { Cell } from './textures';
import { shrub } from './planting';
import { cable, isLocal, localGantry, localLamp } from './scenery';
import { SIGNALS, type Theme } from './themes';
import type { StreetCut } from './types';

/* Props take a Frame whose +z side faces the viewer. */

export interface Kit { ctx: Ctx; ms: number; t: Theme; g: Geo; d: Geo; s: Geo; fx: Geo }
export function kit(ctx: Ctx, ms: number, t = ctx.theme): Kit {
  return { ctx, ms, t, g: ctx.geo(ms, 'solid'), d: ctx.geo(ms, 'detail'), s: ctx.geo(ms, 'sign'), fx: ctx.geo(ms, 'fx') };
}
const Z4 = [0, 0, 0, 0];
/** On the detailed route, send a prop's plain geometry to the far level and return its LOD cell. */
function heroKit(k: Kit, p: V3): [Kit, LodCell | null] {
  const t = k.t.id === 'night-circuit' ? k.ctx.heroAt(p) : -1;
  if (t < 0) return [k, null];
  const c = k.ctx.lod(t);
  return [{ ...k, g: c.far, d: c.far }, c];
}
export const alu = mat(0xb4b8bc, { pat: P.metal, metal: 0.8, rough: 0.38 });
export const dark = mat(0x1c1f23, { pat: P.metal, metal: 0.3, rough: 0.5 });
const woodM = mat(0x5e402a, { pat: P.wood, rough: 0.85 });
export const rubber = mat(0x1c1c1d, { pat: P.rubber, rough: 0.85 });
export const white = mat(0xd8d6d0, { rough: 0.5 });
export const orange = mat(0xc0743c, { rough: 0.6 });
export const hazardM = mat(0xc09a3c, { pat: P.hazard, c2: 0x1c1c1c, rough: 0.65 });
export const lampM = (c: number, k = 4) => mat(c, { glow: k, mode: E.night, rough: 0.3 });

export function glow(g: Geo, p: V3, col: V3, size: number, k: number, dir?: V3) {
  const m = [2, k, size, dir ? 1 : 0], n: V3 = dir ?? UP;
  const i = g.raw(p, n, -1, -1, col, m, Z4);
  g.raw(p, n, 1, -1, col, m, Z4); g.raw(p, n, 1, 1, col, m, Z4); g.raw(p, n, -1, 1, col, m, Z4);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
export function pool(g: Geo, p: V3, r: number, col: V3, k: number, kind = 0) {
  const m = [kind, k, 0, 0];
  const i = g.raw(add(p, [-r, 0.08, -r]), UP, -1, -1, col, m, Z4);
  g.raw(add(p, [r, 0.08, -r]), UP, 1, -1, col, m, Z4); g.raw(add(p, [r, 0.08, r]), UP, 1, 1, col, m, Z4); g.raw(add(p, [-r, 0.08, r]), UP, -1, 1, col, m, Z4);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
export function blob(g: Geo, p: V3, rx: number, rz = rx, k = 1) {
  const m = [D.shadow, rx, rz, k], c: V3 = [0, 0, 0];
  const i = g.raw(add(p, [-rx, 0.04, rz]), UP, -rx, -rz, c, m, Z4);
  g.raw(add(p, [rx, 0.04, rz]), UP, rx, -rz, c, m, Z4); g.raw(add(p, [rx, 0.04, -rz]), UP, rx, rz, c, m, Z4); g.raw(add(p, [-rx, 0.04, -rz]), UP, -rx, rz, c, m, Z4);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
const shadowAt = (k: Kit, f: Frame, r: number) => blob(k.ctx.geo(k.ms, 'shade'), f.o, r * len(f.y));
/** Record where a fixture stands and ground it with soft contact shade. */
export function stand(k: Kit, f: Frame, r: number, kind: string) {
  k.ctx.mark(f.o, r, kind);
  if (k.ctx.hero) blob(k.ctx.geo(k.ms, 'shade'), f.o, r * 0.9 + 0.2, r * 0.9 + 0.2, 0.7);
}

/** Sign panel centred in frame, facing +z. */
export function board(k: Kit, f: Frame, x: number, y: number, z: number, w: number, h: number, cell: Cell, glowK = 0.2, retro = 0, twoSided = false) {
  k.g.box(f, x, y, z, w + 0.12, h + 0.12, 0.12, dark, true);
  sign(k.s, f.p(x - w / 2, y - h / 2, z + 0.075), f.p(x + w / 2, y - h / 2, z + 0.075), f.p(x + w / 2, y + h / 2, z + 0.075), f.p(x - w / 2, y + h / 2, z + 0.075), cell, glowK, retro);
  if (twoSided) sign(k.s, f.p(x + w / 2, y - h / 2, z - 0.075), f.p(x - w / 2, y - h / 2, z - 0.075), f.p(x - w / 2, y + h / 2, z - 0.075), f.p(x + w / 2, y + h / 2, z - 0.075), cell, glowK, retro);
}

/** Both legs of a spanning structure stand clear of buildings and other roads. */
const legsClear = (ctx: Ctx, pi: PathInfo, s: number, out: number) => { const q = ctx.frameAt(pi, s); return [1, -1].every((sd) => ctx.clear(Ctx.pt(q, sd * (Ctx.edge(q, sd) + out)), 0.8, q)); };

export function overheadHeight(pi: PathInfo, ctx: Ctx, s: number, want: number) {
  // Compiler default is 6 m of clearance; stay above it.
  const q = ctx.sample(pi, s);
  if (q.kind === 'interior' || !q.solid) return 0;
  const h = Math.max(want, q.headroom + 1.5);
  // Something overhead (an overpass).
  if (ctx.near(q.pos.x, q.pos.z, 30, (o) => o.solid && o.pos.y > q.pos.y + 3 && o.pos.y < q.pos.y + 30 && Math.hypot(o.pos.x - q.pos.x, o.pos.z - q.pos.z) < 25)) return 0;
  return h < 12 ? h : 0;
}

/** Light aluminium gantry: paired slim columns, one shallow truss and a small fascia. */
function slimGantry(k: Kit, f: Frame, x0: number, x1: number, cx: number, H: number, slope: number, kind: string, cell: Cell) {
  const [kk, near] = kind === 'banner' ? heroKit(k, f.p(cx, 0, 0)) : [k, null]; k = kk;
  const { ctx, t, g, d } = k, span = x1 - x0, big = kind !== 'banner';
  x0 += 0.3; x1 -= 0.3;
  const steel = mat(0xc3c6c8, { pat: P.metal, metal: 0.6, rough: 0.45 }), y = H + 0.3, tr = big ? 0.55 : 0.45;
  for (const x of [x0, x1]) {
    const foot = -x * slope;
    g.box(f, x, foot, 0, 0.8, 0.7, 1.3, mat(t.concrete, { pat: P.concrete }));
    for (const z of [-0.35, 0.35]) g.tube(f.p(x, foot, z), f.p(x, y + tr / 2, z * 0.7), 0.11, 0.08, steel, 6);
    for (let h = foot + 2; h < H; h += 2) d.beam(f, [x, h, -0.3], [x, h, 0.3], 0.04, steel, 3);
    const inward = x < cx ? 1 : -1;
    g.beam(f, [x, y - 1.6, 0], [x + inward * 1.6, y - tr / 2, 0], 0.045, steel, 4);
  }
  g.truss(f.p(x0, y, 0), f.p(x1, y, 0), tr, steel, 0.04);
  const w = Math.min(span * 0.7, big ? 12 : 8), h = w / cell.aspect, by = y + 0.1 + (big ? 0.35 : 0), z = tr / 2 + 0.06;
  near?.add((n) => heroGantry(n, f, x0, x1, cx, H, slope, w, h, t));
  g.box(f, cx, by, 0, w + 0.06, h + 0.06, z * 2, dark, true);
  const o = { age: big ? 0.2 : 0.5 }, glowK = big ? 0.3 : 0.12;
  sign(k.s, f.p(cx - w / 2, by - h / 2, z + 0.02), f.p(cx + w / 2, by - h / 2, z + 0.02), f.p(cx + w / 2, by + h / 2, z + 0.02), f.p(cx - w / 2, by + h / 2, z + 0.02), cell, glowK, 0, o);
  sign(k.s, f.p(cx + w / 2, by - h / 2, -z - 0.02), f.p(cx - w / 2, by - h / 2, -z - 0.02), f.p(cx - w / 2, by + h / 2, -z - 0.02), f.p(cx + w / 2, by + h / 2, -z - 0.02), cell, glowK, 0, o);
  if (big) {
    const ly = by - h / 2 - 0.5;
    g.box(f, cx, ly + 0.02, 0, 4.4, 0.06, 0.08, dark, true);
    for (let i = 0; i < 5; i++) {
      const x = cx + (i - 2) * 0.95;
      g.box(f, x, ly, 0, 0.5, 1.0, 0.3, dark, true);
      for (const dy of [0.23, -0.23]) {
        const c = f.p(x, ly + dy, 0.14);
        g.ext = [0, 0, 0, i];
        g.tube(c, add(c, f.d(0, 0, 1), 0.05), 0.19, 0.19, mat(0xff0800, { glow: 2.2, mode: kind === 'start' ? E.start : E.none }), 10, true);
        g.ext = [0, 0, 0, 0];
      }
    }
    for (const sd of [-1, 1]) for (let i = 1; i <= 2; i++) {
      const x = cx + sd * (w / 2 + ((span / 2 - w / 2) * i) / 3);
      g.box(f, x, y - tr / 2 - 0.06, 0, 0.9, 0.06, 0.25, lampM(t.light, 2), true);
    }
    ctx.lamp(f.p(cx, H + 2, 6), 36, 1.3);
    ctx.spot(f.p(cx, H + 2, 4), f.p(cx, 0, 12), (t.lux ?? 1) * 0.6, 36, 1.3, true);
  } else {
    for (let i = -1; i <= 1; i++) g.box(f, cx + i * 6, y - tr / 2 - 0.05, 0, 0.8, 0.05, 0.2, lampM(t.light, 2), true);
    ctx.lamp(f.p(cx, H, 0), 28, 0.6);
    ctx.fixture(f.p(cx, H, 0), f.p(cx, 0, 0.5), 1.2, 22, 1.3, t.light);
  }
}

/** Overhead truss spanning the track at s. */
export function gantry(k: Kit, pi: PathInfo, s: number, kind: 'start' | 'finish' | 'banner' | 'bridge', cell?: Cell, auto = false) {
  if (kind !== 'start' && kind !== 'finish') return stockGantry(k, pi, s, kind, cell, auto);
  return moreGantry(k.ctx, pi, s, kind, overheadHeight(pi, k.ctx, s, 6.6), () => stockGantry(k, pi, s, kind, cell, auto));
}
function stockGantry(k: Kit, pi: PathInfo, s: number, kind: 'start' | 'finish' | 'banner' | 'bridge', cell?: Cell, auto = false) {
  const { ctx, t, g, d } = k;
  const q = ctx.frameAt(pi, s);
  const L = Ctx.edge(q, 1) + 1.4, R = Ctx.edge(q, -1) + 1.4;
  const H = overheadHeight(pi, ctx, s, kind === 'bridge' ? 7 : 6.6);
  if (!H) return false;
  if (auto && !legsClear(ctx, pi, s, 1.4)) return false;
  if (kind === 'bridge' && !legsClear(ctx, pi, s, 7) && ctx.opts.inCity) kind = 'banner';
  const f = Frame.at([q.pos.x, q.pos.y, q.pos.z], q.heading);
  const x0 = -L, x1 = R, cx = (x0 + x1) / 2, span = x1 - x0;
  const big = kind === 'start' || kind === 'finish';
  const startLamps = (z: number) => {
    const y = H - 0.7;
    g.box(f, cx, y, z, 6.4, 1.6, 0.5, dark, true);
    for (let i = 0; i < 5; i++) for (const dy of [0.33, -0.33]) {
      const c = f.p(cx + (i - 2) * 1.2, y + dy, z + 0.25);
      g.ext = [0, 0, 0, i];
      g.tube(c, add(c, f.d(0, 0, 1), 0.08), 0.27, 0.27, mat(0xff0800, { glow: 2.2, mode: kind === 'start' ? E.start : E.none }), 10, true);
      g.ext = [0, 0, 0, 0];
      d.box(f, cx + (i - 2) * 1.2, y + dy + 0.3, z + 0.4, 0.7, 0.04, 0.3, dark, true);
    }
  };
  if (isLocal(t.id)) {
    const z = localGantry(k, f, x0, x1, H, q.crossSlope, big, ctx.atlas.title);
    if (big) { startLamps(z + 0.2); g.box(f, cx, H - 0.1, z, 0.3, 0.4, 0.3, dark); }
    ctx.lamp(f.p(cx, H, 4), 34, 1.1, big ? 'flood' : undefined);
    ctx.fixture(f.p(cx, H - 0.5, 1), f.p(cx, 0, 3), 1.5, 24, 1.3, t.light);
    ctx.claim(pi, 1, s - 5, s + 5); ctx.claim(pi, -1, s - 5, s + 5);
    ctx.count('gantries');
    return true;
  }
  if (t.id === 'night-circuit' && kind !== 'bridge') {
    slimGantry(k, f, x0, x1, cx, H, q.crossSlope, kind, cell ?? (big ? ctx.atlas.title : ctx.atlas.brand));
    ctx.claim(pi, 1, s - 2, s + 2); ctx.claim(pi, -1, s - 2, s + 2);
    ctx.count('gantries');
    return true;
  }
  const accent = mat(t.accent, { rough: 0.4 });
  const tr = big ? 1.2 : 0.8;
  for (const x of [x0, x1]) {
    const foot = -x * q.crossSlope;
    g.box(f, x, foot + 0.3, 0, 2, 1.2, 2.4, mat(t.concrete, { pat: P.concrete }));
    g.box(f, x, foot + 1.0, 0, 2.1, 0.3, 2.5, hazardM);
    g.truss(f.p(x, foot + 0.8, 0), f.p(x, H + tr, 0), tr, alu, 0.06, f.d(0, 0, 1));
    if (kind === 'start' || kind === 'finish' || ctx.rand() < 0.5) g.box(f, x, (H + foot) / 2 + 0.5, 0, tr + 0.15, H - foot - 1.5, tr + 0.15, big ? mat(0x12343d, { rough: 0.45 }) : accent);
  }
  if (kind === 'bridge') {
    // Temporary pedestrian bridge with a lighting comb, as on the real street circuit.
    g.box(f, cx, H, 0, span + 4, 0.35, 3, alu, true);
    for (const z of [-1.45, 1.45]) {
      g.truss(f.p(x0, H + 1.2, z), f.p(x1, H + 1.2, z), 0.3, alu, 0.05, UP, z > 0);
      g.box(f, cx, H + 2.5, z, span + 4, 0.12, 0.12, alu, true);
      fenceQuad(ctx.geo(k.ms, 'fence'), f.p(x0 - 2, H, z), f.p(x1 + 2, H, z), f.p(x1 + 2, H + 2.5, z), f.p(x0 - 2, H + 2.5, z), 2, [0.4, 0.4, 0.42], 0.1);
      for (let x = x0; x <= x1; x += 2.5) d.beam(f, [x, H, z], [x, H + 2.5, z], 0.04, alu, 3);
    }
    g.box(f, cx, H + 2.7, 0, span + 4, 0.12, 3.4, white, true);
    const n = Math.floor(span / 3.5);
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) / n) * span;
      d.box(f, x, H - 0.5, 1.9, 0.7, 0.5, 0.3, dark, true);
      g.box(f, x, H - 0.5, 2.07, 0.55, 0.38, 0.05, lampM(t.light, 5), true);
      glow(k.fx, f.p(x, H - 0.6, 2.2), lin(t.light), 2.2, 0.8, f.d(0, -0.5, 1));
    }
    board(k, f, cx, H + 1.1, 1.7, Math.min(span, 11), 1.7, cell ?? ctx.atlas.brand, 0.35);
    for (const x of [x0 - 5, x1 + 5]) {
      // Stair towers.
      g.box(f, x, H / 2, 0, 6, H, 3, mat(t.trim, { pat: P.cloth, rough: 0.9 }));
      for (const a of [-3, 3]) for (const b of [-1.6, 1.6]) g.beam(f, [x + a, 0, b], [x + a, H + 2.6, b], 0.08, alu);
    }
    ctx.lamp(f.p(cx, H, 6), 40, 1.0, 'flood');
    ctx.fixture(f.p(cx, H, 1), f.p(cx, 0, 4), 1.5, 26, 1.3, t.light);
  } else {
    g.truss(f.p(x0, H + 0.4, 0), f.p(x1, H + 0.4, 0), tr, alu, 0.06);
    const w = Math.min(span - 2, big ? 18 : 14), h = big ? w / 8 * 1.1 : w / 6.4;
    board(k, f, cx, H + 0.4 + (big ? 1.3 : 0.3), tr / 2 + 0.1, w, h, cell ?? (big ? ctx.atlas.title : ctx.atlas.brand), 0.45, 0, true);
    if (big) {
      startLamps(tr / 2);
      g.box(f, cx, H - 0.3, 0, span, 0.08, 0.3, lampM(t.light, 2.2), true);
      ctx.lamp(f.p(cx, H + 2, 6), 36, 1.3, 'flood');
      ctx.fixture(f.p(cx, H - 0.5, 0), f.p(cx, 0, 2), 1.6, 26, 1.3, t.light);
    } else {
      g.box(f, cx, H - 0.05, 0, span * 0.8, 0.06, 0.2, lampM(t.light, 2.5), true);
      ctx.lamp(f.p(cx, H, 0), 28, 0.6);
      ctx.fixture(f.p(cx, H - 0.3, 0), f.p(cx, 0, 0.5), 1.2, 22, 1.3, t.light);
    }
  }
  ctx.claim(pi, 1, s - 4, s + 4); ctx.claim(pi, -1, s - 4, s + 4);
  ctx.count(kind === 'bridge' ? 'trussBridges' : 'gantries');
  return true;
}

export function chevron(k: Kit, f: Frame, dir: number, w = 4, alt = false) {
  stand(k, f, 1.2, 'sign');
  for (let x = -(w / 2); x <= (w / 2) + 0.01; x += 0.8) { const p = f.p(x, 0, 0); k.ctx.edgeCover.posts!.push({ x: p[0], y: p[1], z: p[2], r: 0.6, sign: true }); }
  const a = k.ctx.atlas;
  const cell = alt ? (dir > 0 ? a.chevronL2 : a.chevronR2) : dir > 0 ? a.chevronL : a.chevronR;
  if (isLocal(k.t.id)) {
    // Arrows on a timber or painted board sized down for the street.
    const W = w * 0.85, h = W / 4, y = 2.2, post = k.t.id === 'river' ? dark : woodM;
    k.g.box(f, 0, y, 0, W + 0.4, h + 0.35, 0.14, mat(k.t.trim, { pat: P.wood }), true);
    sign(k.s, f.p(-W / 2, y - h / 2, 0.085), f.p(W / 2, y - h / 2, 0.085), f.p(W / 2, y + h / 2, 0.085), f.p(-W / 2, y + h / 2, 0.085), cell, 0.6, 0.7);
    for (const x of [-W * 0.4, W * 0.4]) k.g.beam(f, [x, -0.3, -0.15], [x, y + h / 2 + 0.3, -0.15], 0.1, post);
    k.ctx.count('chevrons');
    return;
  }
  const quiet = k.t.id === 'night-circuit', h = w / 4, y = quiet ? 1.85 : 2.75;
  // A broad dark surround and a clear gap lift the arrows off red and white barriers.
  if (!quiet) k.g.box(f, 0, y, -0.04, w + 0.7, h + 0.6, 0.1, mat(0x17191c, { rough: 0.8 }), true);
  const [kk, near] = heroKit(k, f.o); k = kk;
  near?.add((n) => heroBoard(n, f, y, w, h, [-w * 0.35, w * 0.35], k.t));
  board(k, f, 0, y, 0, w, h, cell, quiet ? 0.4 : 0.6, quiet ? 0.7 : 0.8);
  for (const x of [-w * 0.35, w * 0.35]) k.g.beam(f, [x, -0.5, -0.14], [x, y + h / 2, -0.14], 0.06, quiet ? alu : dark);
  k.ctx.count('chevrons');
}
export function distanceBoard(k: Kit, f: Frame, v: number) {
  stand(k, f, 0.8, 'sign');
  const keys = [150, 100, 50, 25]; const key = keys.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  if (k.t.id === 'night-circuit') {
    const [kk, near] = heroKit(k, f.o); k = kk;
    near?.add((n) => heroBoard(n, f, 1.75, 1.4, 0.9, [-0.45, 0.45], k.t));
    board(k, f, 0, 1.75, 0, 1.4, 0.9, k.ctx.atlas.dist[key]!, 0.25, 0.7);
    for (const x of [-0.45, 0.45]) k.d.beam(f, [x, 0, -0.12], [x, 2.1, -0.12], 0.04, dark);
    k.ctx.count('distanceBoards');
    return;
  }
  board(k, f, 0, 2.1, 0, 1.9, 1.2, k.ctx.atlas.dist[key]!, 0.5, 0.8);
  for (const x of [-0.6, 0.6]) k.d.beam(f, [x, 0, -0.12], [x, 2.6, -0.12], isLocal(k.t.id) ? 0.08 : 0.045, isLocal(k.t.id) ? woodM : alu);
  k.ctx.count('distanceBoards');
}
export function warnBoard(k: Kit, f: Frame) {
  stand(k, f, 0.6, 'sign');
  board(k, f, 0, 2.2, 0, 1.9, 1.2, k.ctx.atlas.turn[0]!, 0.6, 0.8);
  k.d.beam(f, [0, 0, -0.12], [0, 2.6, -0.12], 0.05, alu);
}

/** Floodlight tower: lattice or pole mast with a canted head of lamps. */
export function lightTower(k: Kit, f: Frame, H = 13, real = true) {
  stand(k, f, 1.2, 'lamp');
  const [kk, near] = heroKit(k, f.o); k = kk;
  const { g, d, t } = k;
  near?.add((n) => heroMast(n, f, H, t));
  const c = lin(t.light);
  g.box(f, 0, 0.4, 0, 1.4, 0.8, 1.4, mat(t.concrete, { pat: P.concrete }));
  g.tube(f.p(0, 0.8, 0), f.p(0, H, 0), 0.24, 0.12, alu, 6);
  const head = f.child(0, H, 0.3).pitch(0.45);
  g.box(head, 0, 0, 0, 4.2, 0.12, 0.12, alu, true); g.box(head, 0, 0.9, 0, 4.2, 0.12, 0.12, alu, true);
  for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const y of [0, 0.9]) {
    d.box(head, x, y, 0.1, 0.8, 0.65, 0.2, dark, true);
    g.quad(head.p(x - 0.34, y - 0.27, 0.22), head.p(x + 0.34, y - 0.27, 0.22), head.p(x + 0.34, y + 0.27, 0.22), head.p(x - 0.34, y + 0.27, 0.22), lampM(t.light, 6));
  }
  glow(k.fx, head.p(0, 0.4, 0.6), c, 4, 0.85, head.d(0, 0, 1));
  // Faint beam in the haze.
  const top = head.p(0, 0.3, 0.5);
  for (const ax of t.lux ? [] : [f.d(1, 0, 0)]) {
    const bot = f.p(0, 0, 16), w0 = 1.5, w1 = 9, m = [5, 0.035, 0, 0];
    const i = k.fx.raw(add(top, ax, -w0), UP, -1, 0, c, m, Z4);
    k.fx.raw(add(top, ax, w0), UP, 1, 0, c, m, Z4); k.fx.raw(add(bot, ax, w1), UP, 1, 1, c, m, Z4); k.fx.raw(add(bot, ax, -w1), UP, -1, 1, c, m, Z4);
    k.fx.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  if (t.lux) {
    k.ctx.lamp(f.p(0, Math.max(H * 0.85, 9), 8), 40, 1.7);
    if (H < 10) k.ctx.spot(f.p(0, 12, 3), f.p(0, 0, 11), t.lux * 1.0, 42, 1.15, true);
    else k.ctx.spot(head.p(0, 0.3, 1), f.p(0, 0, 11), t.lux * 1.25, 42, 1.15);
  } else {
    if (!k.ctx.local) pool(k.fx, f.p(0, 0, 8), 14, c, 0.06);
    k.ctx.fixture(head.p(0, 0.3, 1), f.p(0, 0, 11), 1.6, 38, 1.1, t.light);
    k.ctx.lamp(f.p(0, Math.max(H * 0.85, 9), 8), 40, 1.7, real ? 'flood' : undefined);
  }
  k.ctx.count('lightTowers');
}

export function lightPole(k: Kit, f: Frame, H = 8, real = true) {
  stand(k, f, 0.5, 'lamp');
  if (k.t.id === 'garden' || k.t.id === 'river') { localLamp(k, f, H, real); return; }
  const { g, t } = k; const pole = mat(t.metal, { pat: P.metal, metal: 0.6, rough: 0.45 });
  g.post(f, 0, 0, 0, H, 0.13, pole, 6, 0.07);
  g.beam(f, [0, H - 0.3, 0], [0, H + 0.2, 2.2], 0.06, pole);
  g.box(f, 0, H + 0.2, 2.5, 0.4, 0.14, 1.0, pole, true);
  g.box(f, 0, H + 0.1, 2.5, 0.3, 0.06, 0.8, lampM(t.light, 5), true);
  glow(k.fx, f.p(0, H, 2.5), lin(t.light), 3, 0.9);
  if (!k.ctx.local) pool(k.fx, f.p(0, 0, 4), 10, lin(t.light), 0.07);
  k.ctx.fixture(f.p(0, H, 2.5), f.p(0, 0, 6), 1.7, 24, 1.2, t.light);
  k.ctx.lamp(f.p(0, Math.max(H, 8), 5), 34, 1.4, real ? 'flood' : undefined);
  k.ctx.count('lightPoles');
}

export function lantern(g: Geo, c: V3, r: number, col = 0xc04a36) {
  const f = Frame.at(c, 0);
  g.lathe(f, 0, 0, 0, [[r * 0.45, -r], [r, -r * 0.35], [r, r * 0.35], [r * 0.45, r]], mat(col, { glow: 1.3, mode: E.paper, rough: 0.6 }), 7);
  g.tube(add(c, UP, -r * 1.6), add(c, UP, -r), r * 0.12, r * 0.25, tassel, 3);
}
export function smallLantern(g: Geo, c: V3, r: number, col = 0xb8483a) {
  g.lathe(Frame.at(c, 0.3), 0, 0, 0, [[r * 0.4, -r], [r, 0], [r * 0.4, r]], mat(col, { glow: 1.3, mode: E.paper, rough: 0.6 }), 5);
}
const tassel = mat(0xb09050);
export function lanternPole(k: Kit, f: Frame, H = 5.5, real = true) {
  stand(k, f, 0.4, 'lamp');
  const wood = mat(0x3a2a20, { pat: P.wood, rough: 0.7 });
  k.g.post(f, 0, 0, 0, H, 0.1, wood, 6);
  k.g.beam(f, [0, H - 0.3, 0], [0, H - 0.2, 1.3], 0.05, wood);
  lantern(k.g, f.p(0, H - 0.8, 1.2), 0.38);
  glow(k.fx, f.p(0, H - 0.8, 1.2), [1, 0.5, 0.3], 2.2, 0.7);
  if (!k.ctx.local) pool(k.fx, f.p(0, 0, 3), 8, lin(k.t.light), 0.07);
  k.ctx.fixture(f.p(0, H - 0.8, 1.6), f.p(0, 0, 6), 1.9, 26, 1.35, 0xffe2c8);
  k.ctx.lamp(f.p(0, 8, 6), 32, 1.3, real ? 'street' : undefined);
  k.ctx.count('lanterns');
}
/** String of lanterns across the road. */
export function festoon(k: Kit, pi: PathInfo, s: number) {
  const q = k.ctx.frameAt(pi, s);
  if (q.headroom > 6.5 || !overheadHeight(pi, k.ctx, s, 6)) return;
  const a = Ctx.pt(q, Ctx.edge(q, 1) + 0.6, 7.5), b = Ctx.pt(q, -Ctx.edge(q, -1) - 0.6, 7.5);
  const n = Math.max(4, Math.round(len(sub(b, a)) / 2));
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = add(a, sub(b, a), t); p[1] -= Math.sin(t * Math.PI) * 1.1; pts.push(p);
    if (i > 0 && i < n) { const l = add(p, UP, -0.35); smallLantern(k.ctx.geo(k.ms, 'feature'), l, 0.3, i % 3 === 0 ? 0xc89a50 : 0xc04a36); if (i % 2) glow(k.fx, l, [1, 0.55, 0.32], 1.4, 0.5); }
  }
  cable(k.d, a, b, 1.1);
  for (const p of [a, b]) k.g.tube(add(p, UP, -7.5), add(p, UP, 0.2), 0.09, 0.09, dark, 5);
  k.ctx.lamp(Ctx.pt(q, 0, 8), 28, 1.1);
  k.ctx.fixture(Ctx.pt(q, 0, 6.2), Ctx.pt(q, 0.3, 0), 1.0, 18, 1.3, 0xffe0c4);
}

export function bollard(k: Kit, f: Frame) {
  stand(k, f, 0.3, 'lamp');
  k.d.post(f, 0, 0, 0, 0.9, 0.12, dark, 6);
  k.g.tube(f.p(0, 0.75, 0), f.p(0, 0.88, 0), 0.13, 0.13, lampM(k.t.light, 4), 6);
  k.ctx.fixture(f.p(0, 2.2, 1.6), f.p(0, 0, 5), 1.6, 16, 1.4, k.t.light);
}

/** Teardrop feather flag with a waving cloth. */
export function flag(k: Kit, f: Frame, variant: number) {
  stand(k, f, 0.3, 'flag');
  const quiet = k.t.id === 'night-circuit';
  const r = k.ctx.rand, H = (quiet ? 3.6 : 4.2) + r() * 0.8, fm = [0.25, 0, quiet ? 0.6 : 0, 0];
  k.d.post(f, 0, 0, 0, H, 0.03, dark, 4);
  k.d.box(f, 0, 0.05, 0, 0.6, 0.1, 0.6, dark);
  const sp = k.ctx.atlas.sponsors; const cell = variant % 3 === 0 ? k.ctx.atlas.brand : sp[variant % sp.length]!;
  const ph = r() * 10, N = 6, base = k.s.count, n = f.d(0, 0, 1);
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = 1.2 + t * (H - 1.2), w = 0.75 + 0.35 * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.8) - (t > 0.8 ? (t - 0.8) * 4 : 0);
    const u = cell.u0 + (cell.u1 - cell.u0) * t;
    // Texture runs up the flag.
    k.s.raw(f.p(0.03, y, 0), n, u, cell.v1, [1, 1, 1], fm, [0.01, ph, t, 1]);
    k.s.raw(f.p(0.03 + Math.max(0.08, w), y - w * 0.15, 0), n, u, cell.v0, [1, 1, 1], fm, [0.22 * (0.4 + t), ph, t + 0.2, 1]);
  }
  for (let i = 0; i < N; i++) { const a = base + i * 2; k.s.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  k.ctx.count('flags');
}
export function banner(k: Kit, f: Frame, variant: number) {
  const sp = k.ctx.atlas.sponsors;
  board(k, f, 0, 3.6, 0, 9, 1.5, variant % 4 === 0 ? k.ctx.atlas.brand : sp[variant % sp.length]!, 0.35);
  for (const x of [-4, 0, 4]) { k.g.truss(f.p(x, 0, -0.3), f.p(x, 4.3, -0.3), 0.3, alu, 0.03, f.d(0, 0, 1), false); k.d.box(f, x, 0.2, -0.3, 0.8, 0.4, 0.8, dark); }
  k.ctx.count('banners');
}

/** Low marshal bay behind the barrier: a waist-high screen, a marshal and a small signal lamp. */
export function marshalBay(k: Kit, f: Frame, side: 1 | -1) {
  k.ctx.edgeCover.posts!.push({ x: f.o[0], y: f.o[1], z: f.o[2], r: 1.5 });
  const [kk, near] = heroKit(k, f.o); k = kk;
  near?.add((n) => heroMarshal(n, f, k.t));
  const { g, d, t, ctx } = k, conc = mat(t.concrete, { pat: P.concrete });
  g.box(f, 0, 0.5, 0.7, 3.2, 1.3, 0.3, conc);
  for (const x of [-1.45, 1.45]) g.box(f, x, 0.5, 0, 0.3, 1.3, 1.4, conc);
  g.box(f, 0, 1.18, 0.7, 3.3, 0.08, 0.36, mat(0x9c6a48, { pat: P.paint, rough: 0.7 }), true);
  d.beam(f, [1.45, 1.1, 0.6], [1.45, 2.1, 0.6], 0.04, dark);
  g.box(f, 1.45, 2.2, 0.6, 0.42, 0.42, 0.16, dark, true);
  g.quad(f.p(1.3, 2.05, 0.69), f.p(1.6, 2.05, 0.69), f.p(1.6, 2.35, 0.69), f.p(1.3, 2.35, 0.69), mat(0x4fbf78, { glow: 1.0 }));
  g.box(f, -0.8, 0.35, -0.3, 0.8, 0.7, 0.5, mat(0x4a4f55, { pat: P.metal, rough: 0.6 }));
  d.tube(f.p(0.9, 0, 0.3), f.p(0.9, 0.6, 0.3), 0.1, 0.1, mat(0x9a2a22), 6, true);
  const p = f.p(0.2, 0, -0.1), yaw = Math.atan2(-f.z[0], -f.z[2]);
  const area = ctx.area('marshal', '', k.ms, k.ms, side, [f.p(-1.6, 0, -0.7), f.p(1.6, 0, -0.7), f.p(1.6, 0, 0.8), f.p(-1.6, 0, 0.8)]);
  const row = { points: [{ x: p[0], y: p[1], z: p[2] }], heading: yaw, count: 1, pose: 'work' as const };
  area.rows.push(row);
  ctx.crowd.push({ x: p[0], y: p[1], z: p[2], yaw, seated: false, c: lin(0xd8782c), row });
  ctx.count('marshalBays');
}

/** A short row of spare tyres behind the barrier. */
export function tyreRow(k: Kit, f: Frame, n: number) {
  const cap = mat(k.t.foam[0], { pat: P.foam, rough: 0.7 });
  const [kk, near] = heroKit(k, f.o);
  for (let i = 0; i < n; i++) {
    const c = f.p((i - (n - 1) / 2) * 0.74, 0, 0), top = i % 3 === 1 ? cap : undefined;
    tyreStack(kk.d, c, 4, top, 6);
    near?.add((n) => heroTyres(n, c, 4, top));
  }
  k.ctx.count('tyreRows');
}

export function marshal(k: Kit, f: Frame) {
  k.ctx.edgeCover.posts!.push({ x: f.o[0], y: f.o[1], z: f.o[2], r: 0.8 });
  const { g, d } = k;
  g.box(f, 0, 1.1, -0.6, 3, 2.6, 0.1, orange);
  g.box(f, 0, 1.1, 0.6, 3, 2.2, 0.12, mat(k.t.concrete, { pat: P.concrete }));
  g.box(f, 0, 2.6, 0, 3.4, 0.1, 1.9, white, true);
  for (const x of [-1.5, 1.5]) g.box(f, x, 1.2, 0, 0.1, 2.8, 1.3, white);
  d.beam(f, [1.6, 0, 0.4], [1.6, 3.4, 0.4], 0.05, dark);
  g.box(f, 1.6, 3.4, 0.4, 0.6, 0.8, 0.25, dark, true);
  g.quad(f.p(1.35, 3.05, 0.54), f.p(1.85, 3.05, 0.54), f.p(1.85, 3.75, 0.54), f.p(1.35, 3.75, 0.54), mat(0x30ff60, { glow: 1.5 }));
  const p = f.p(0.3, 1.0, 0.1); g.box(f, 0.3, 0.5, 0.1, 1, 1, 0.6, dark);
  const yaw = Math.atan2(-f.z[0], -f.z[2]);
  const area = k.ctx.area('marshal', '', k.ms, k.ms, 1, [f.p(-1.5, 0, -0.7), f.p(1.5, 0, -0.7), f.p(1.5, 0, 0.7), f.p(-1.5, 0, 0.7)], true);
  const row = { points: [{ x: p[0], y: p[1], z: p[2] }], heading: yaw, count: 1, pose: 'work' as const };
  area.rows.push(row);
  k.ctx.crowd.push({ x: p[0], y: p[1], z: p[2], yaw, seated: false, c: lin(0xc8783c), row });
  k.ctx.count('marshalPosts');
}

/** Angled closure across a side street, deflecting traffic along the route. */
export function closure(k: Kit, pi: PathInfo, s: number, side: 1 | -1, width: number, angle = 90, cut?: StreetCut) {
  const q = k.ctx.frameAt(pi, s);
  const out = Ctx.outDir(q, side); const fwd: V3 = [-Math.sin(q.heading), 0, -Math.cos(q.heading)];
  const a = (angle * Math.PI) / 180;
  const dir: V3 = cut ? [cut.dx, 0, cut.dz] : norm(add(mul([out[0], 0, out[2]], Math.sin(a)), fwd, Math.cos(a)));
  const across: V3 = [-dir[2], 0, dir[0]];
  const c: V3 = cut ? [cut.x + cut.dx, cut.y, cut.z + cut.dz] : add(Ctx.pt(q, side * Ctx.edge(q, side)), dir, 3.5);
  c[1] = k.ctx.ground(c[0], c[2], c[1]);
  const A = add(add(c, across, -width / 2 - 1), dir, -1.5), B = add(add(c, across, width / 2 + 1), dir, 1);
  // Outer side of the barrier points down the closed street.
  const st = wallStations([A, add(add(A, sub(B, A), 0.5), dir, 0.6), B]).map((x) => ({ ...x, out: (x.out[0] * dir[0] + x.out[2] * dir[2] < 0 ? mul(x.out, -1) : x.out) as V3 }));
  drawBarrier(k.ctx, k.ms, st, 'foam', { ...k.t, foam: [0x9a4640, 0xcfcbc4] }, false, false);
  const f = Frame.along(add(c, dir, 3), dir);
  hiddenLate(k.ctx, pi.p.index === 0 && later(s), () => {
  board(k, f, 0, 2.3, 0, 6, 1.5, side > 0 ? k.ctx.atlas.chevronR : k.ctx.atlas.chevronL, 0.7, 0.8);
  for (const x of [-2.5, 2.5]) { k.d.beam(f, [x, 0, -0.1], [x, 3.2, -0.1], 0.06, alu); k.g.box(f, x, 3.3, 0, 0.3, 0.3, 0.2, mat(SIGNALS.caution, { glow: 4, mode: E.blink }), true); }
  });
  cones(k, Frame.along(add(c, dir, 8), dir), width);
  k.ctx.claim(pi, side, s - width / 2 - 4, s + width / 2 + 4); k.ctx.take(c[0], c[2], width / 2);
  k.ctx.edgeCover.closures.push({ x: c[0], z: c[2], r: width / 2 + 6 });
  k.ctx.count('closures');
}

export function tent(k: Kit, f: Frame) {
  const { g, d, t } = k; const W = 3;
  const cloth = mat(t.roof, { pat: P.cloth, rough: 0.9 }), val = mat(t.cloth[Math.floor(k.ctx.rand() * t.cloth.length)]!, { pat: P.cloth, rough: 0.8 });
  const cs: [number, number][] = [[-W, -W], [-W, W], [W, W], [W, -W]];
  const apex = f.p(0, 4.6, 0);
  cs.forEach(([x, z], i) => {
    const [x2, z2] = cs[(i + 1) % 4]!;
    d.post(f, x, 0, z, 2.6, 0.05, alu, 4);
    g.tri3(f.p(x, 2.8, z), f.p(x2, 2.8, z2), apex, cloth); g.tri3(f.p(x2, 2.8, z2), f.p(x, 2.8, z), apex, shade(cloth, 0.7));
    g.quad2(f.p(x, 2.4, z), f.p(x2, 2.4, z2), f.p(x2, 2.8, z2), f.p(x, 2.8, z), val);
  });
  g.quad2(f.p(W, 0, -W), f.p(-W, 0, -W), f.p(-W, 2.4, -W), f.p(W, 2.4, -W), cloth);
  g.box(f, 0, 0.5, 1.5, 4, 1, 0.7, val);
  g.box(f, 0, 2.5, 0, 1.5, 0.06, 0.2, lampM(0xffe0b0, 3), true);
  pool(k.fx, f.p(0, 0, 1), 5, [1, 0.8, 0.55], 0.1);
  shadowAt(k, f, 4);
  k.ctx.count('tents');
}
export function screen(k: Kit, f: Frame) {
  k.g.box(f, 0, 0.8, -0.5, 7, 1.6, 2.4, dark);
  for (const x of [-2.5, 2.5]) k.g.truss(f.p(x, 1.5, -0.5), f.p(x, 7, -0.5), 0.4, alu, 0.06, f.d(0, 0, 1), false);
  k.g.box(f, 0, 5.5, 0, 8.4, 4.8, 0.4, dark, true);
  k.g.quad(f.p(-4, 3.3, 0.21), f.p(4, 3.3, 0.21), f.p(4, 7.7, 0.21), f.p(-4, 7.7, 0.21), mat(0x0c1b21, { glow: 1.2 }));
  sign(k.s, f.p(-3.8, 4.8, 0.23), f.p(3.8, 4.8, 0.23), f.p(3.8, 6.22, 0.23), f.p(-3.8, 6.22, 0.23), k.ctx.rand() < 0.5 ? k.ctx.atlas.brand : k.ctx.atlas.finish, 0.9, 0);
  k.ctx.count('screens');
}
export function cones(k: Kit, f: Frame, w = 6) {
  const n = Math.max(2, Math.round(w / 2.4));
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + (w * i) / n;
    k.d.tube(f.p(x, 0, 0), f.p(x, 0.06, 0), 0.24, 0.24, rubber, 4, true, true);
    k.d.tube(f.p(x, 0.05, 0), f.p(x, 0.4, 0), 0.16, 0.1, orange, 6);
    k.d.tube(f.p(x, 0.4, 0), f.p(x, 0.55, 0), 0.1, 0.075, white, 6);
    k.d.tube(f.p(x, 0.55, 0), f.p(x, 0.72, 0), 0.075, 0.04, orange, 6, true);
  }
}
export function tyreStack(g: Geo, c: V3, n = 4, top?: Mat, seg = 7) {
  for (let i = 0; i < n; i++) {
    const m = top && i === n - 1 ? top : rubber;
    g.lathe(Frame.at(add(c, UP, i * 0.24), 0), 0, 0, 0, i === n - 1 ? [[0.3, 0.01], [0.35, 0.12], [0.3, 0.23], [0.2, 0.2]] : [[0.3, 0], [0.36, 0.12], [0.3, 0.24]], m, seg);
  }
  g.tube(c, add(c, UP, n * 0.24 - 0.05), 0.21, 0.21, shade(rubber, 0.4), 6, true);
}
export function planter(k: Kit, f: Frame) {
  const r = k.ctx.rand;
  k.g.box(f, 0, 0.35, 0, 4, 0.7, 1.4, mat(0x6e4a30, { pat: P.wood, rough: 0.8 }));
  const fl = [0xa86a80, 0xc0a868, 0xb07858][Math.floor(r() * 3)];
  if (k.ctx.opts.hostPlanting) { k.ctx.planting.push({ species: 'ixora', points: [f.p(-1.2, 0.65, 0), f.p(1.2, 0.65, 0)], flip: false }); k.ctx.count('planters'); return; }
  for (let i = 0; i < 3; i++) shrub(k.g, f.p(-1.25 + i * 1.25, 0.6, (r() - 0.5) * 0.3), 0.8, 0.8 + r() * 0.5, r, i === 1 || r() < 0.4 ? fl : undefined);
  k.ctx.count('planters');
}
export function crate(k: Kit, f: Frame) {
  const m = mat(k.t.cloth[Math.floor(k.ctx.rand() * 4)]!, { pat: P.planks, rough: 0.6, metal: 0.2 });
  k.g.box(f, 0, 1.3, 0, 6, 2.6, 2.4, m);
  shadowAt(k, f, 4);
}

/** Floating marker. */
export function buoy(g: Geo, c: V3, col: number, s = 1, lit = true, kind: 'buoy' | 'lane' | 'lantern' | 'drum' = 'buoy') {
  const f = Frame.at([c[0], c[1], c[2]], 0, s);
  const body = mat(col, { rough: 0.4 });
  if (kind === 'drum') { g.lathe(f, 0, -0.2, 0, [[0.55, 0], [0.62, 0.3], [0.55, 0.62], [0.3, 0.72], [0.01, 0.74]], body, 8); if (lit) g.tube(f.p(0, 0.5, 0), f.p(0, 0.75, 0), 0.16 * s, 0.14 * s, mat(col, { glow: 2.2, mode: E.paper }), 6, true); return; }
  if (kind === 'lane') { g.lathe(f, 0, -0.12, 0, [[0.28, 0], [0.34, 0.16], [0.2, 0.32], [0.01, 0.38]], lit ? mat(col, { rough: 0.4, glow: 1.0, mode: E.paper }) : body, 6); return; }
  g.lathe(f, 0, -0.2, 0, [[0.5, -0.2], [0.65, 0.3], [0.5, 0.6], [0.3, 1.5], [0.12, 1.9], [0.01, 1.95]], body, 8);
  g.lathe(f, 0, -0.2, 0, [[0.43, 0.95], [0.37, 1.22]], white, 8);
  if (kind === 'lantern') lantern(g, f.p(0, 2.2, 0), 0.35 * s, 0xc88a50);
  else if (lit) g.tube(f.p(0, 1.7, 0), f.p(0, 2.0, 0), 0.14 * s, 0.14 * s, mat(col, { glow: 2.2, mode: E.paper }), 6, true);
}

/** Half-sunk marker with a wet waterline, a contact shadow and ripples. */
export function seatedBuoy(ctx: Ctx, ms: number, g: Geo, c: V3, col: number, s: number, kind: 'buoy' | 'lane' | 'lantern' | 'drum', lit = true) {
  const y = c[1];
  const r = ((Math.sin(c[0] * 12.9898 + c[2] * 78.233) * 43758.5453) % 1 + 1) % 1;
  const f = Frame.at([c[0], y, c[2]], r * 6.28, s).pitch((r - 0.5) * 0.12);
  const body = shade(mat(col, { pat: P.hull, rough: 0.5 }), 0.85 + r * 0.15), band = mat(0xcfcac0, { pat: P.hull, rough: 0.5 });
  g.ext = [y, 0, 0, 0];
  let R = 0.6;
  if (kind === 'lane') {
    R = 0.33;
    g.lathe(f, 0, 0, 0, [[0.3, -0.15], [0.34, 0.05], [0.25, 0.19], [0.01, 0.25]], body, 7);
  } else if (kind === 'drum') {
    R = 0.58;
    g.lathe(f, 0, 0, 0, [[0.58, -0.2], [0.62, 0.1], [0.55, 0.4], [0.3, 0.5], [0.01, 0.52]], body, 10);
  } else {
    g.lathe(f, 0, 0, 0, [[0.6, -0.3], [0.64, 0.05], [0.52, 0.4], [0.42, 0.75]], body, 10);
    g.lathe(f, 0, 0, 0, [[0.42, 0.75], [0.36, 1.02]], band, 10);
    g.lathe(f, 0, 0, 0, [[0.36, 1.02], [0.3, 1.3], [0.12, 1.7], [0.01, 1.75]], body, 10);
  }
  g.ext = [0, 0, 0, 0];
  if (kind === 'lantern') lantern(g, f.p(0, 2.0, 0), 0.35 * s, 0xc88a50);
  else if (lit) { const h = kind === 'lane' ? 0.22 : kind === 'drum' ? 0.48 : 1.68, k = kind === 'lane' ? 0.07 : 0.13; g.tube(f.p(0, h, 0), f.p(0, h + k * 1.6, 0), k * s, k * s * 0.9, mat(col, { glow: 1.6, mode: E.paper }), 6, true); }
  const p: V3 = [c[0], y + 0.03, c[2]], rr = R * s, out = rr * (kind === 'lane' ? 2.6 : 3);
  blob(ctx.geo(ms, 'shade'), p, rr * 1.9, rr * 1.9, 0.9);
  const d = ctx.geo(ms, 'decal'), m = [D.ripple, out, rr, 0.8], cc: V3 = [0.75, 0.78, 0.76];
  const i = d.raw(add(p, [-out, 0.02, out]), UP, -out, out, cc, m, Z4);
  d.raw(add(p, [out, 0.02, out]), UP, out, out, cc, m, Z4); d.raw(add(p, [out, 0.02, -out]), UP, out, -out, cc, m, Z4); d.raw(add(p, [-out, 0.02, -out]), UP, -out, -out, cc, m, Z4);
  d.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/** Crowd-control railing along a line. */
export function railing(k: Kit, pts: V3[]) {
  const gf = k.ctx.geo(k.ms, 'fence');
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    k.d.tube(a, add(a, UP, 1.1), 0.03, 0.03, alu, 3);
    if (isLocal(k.t.id)) k.d.quad2(add(a, UP, 0.75), add(b, UP, 0.75), add(b, UP, 1.0), add(a, UP, 1.0), mat(k.t.trim, { pat: P.wood }));
    else fenceQuad(gf, add(a, UP, 0.15), add(b, UP, 0.15), add(b, UP, 1.1), add(a, UP, 1.1), 2, [0.5, 0.5, 0.5], 0.05);
  }
  if (!isLocal(k.t.id)) k.d.sweepTube(pts.map((p) => add(p, UP, 1.1)), 0.03, alu, 3);
}
