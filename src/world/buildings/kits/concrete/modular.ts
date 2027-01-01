// Ground floors and lower storeys assembled from the shared baked module library.
// A recipe describes one address; `modularGround` and `modularWall` lay it out on any footprint.
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, offsetEdges, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { RoomSet } from '../../core/scans';
import { isSetBack } from '../../core/shapes';
import { at, frameBetween, frameOf } from '../../core/sink';
import type { FontFace, Frame } from '../../core/sink';
import type { Edge, Hex, Interior, Part, Vec2 } from '../../core/types';
import { fitRun, glaze, letter, moduleInfo, modulesOn, placeModule, placeRun } from '../../modules/place';
import type { ModuleId, PlaceOpts } from '../../modules/place';
import { glazing } from './character';
import { RECIPES } from './modular-sites';

export type RoomKind = 'lobby' | 'hotel' | 'cafe' | 'dining' | 'shop' | 'office' | 'dim';
export interface Bay { m: ModuleId; room?: RoomKind; sign?: string; fg?: Hex; board?: Hex; face?: FontFace; flip?: boolean; tint?: Hex; light?: number;
  /** share of the wall relative to an ordinary bay */
  span?: number }
export type BaySpec = ModuleId | Bay;
export interface Upper {
  m: ModuleId; tint: Hex; tint2?: Hex;
  /** storeys covered; all when unset */
  rows?: number;
  /** module height and width to aim for */
  h?: number; w?: number;
  /** share of rooms lit */
  lit?: number; light?: number;
  /** a stretch of another module, as fractions of the wall */
  inset?: { m: ModuleId; from: number; to: number; /** share this module's width */ same?: boolean };
}
export interface Side {
  /** recess of the ground floor behind the footprint; defaults to the plan's */
  back?: number;
  /** bays left to right, repeated to fill the wall */
  bays: BaySpec[];
  /** stretch `bays` once across the wall instead of repeating them */
  once?: boolean;
  /** floor module of this side's arcade */
  pave?: ModuleId; floor?: Hex;
  /** 0..1 shade under the arcade; follows its depth when unset */
  shade?: number;
  /** bay placed at `entryAt` (0..1 along the wall) */
  entry?: BaySpec; entryAt?: number;
  upper?: Upper | null;
  canopy?: { m: ModuleId; from: number; to: number; y: number; out: number; tint: Hex; tint2: Hex; sign?: string; fg?: Hex };
  steps?: { from: number; to: number; tint: Hex };
  bollards?: { from: number; to: number; every: number };
  board?: { text: string; sub?: string; from: number; to: number; y: number; h: number; fg: Hex; bg?: Hex; out?: number };
  /** close the ends of the arcade with a return wall; by default convex corners stay open */
  ends?: 'closed';
  /** a sign module hung on the footprint line */
  hung?: { m: ModuleId; at: number; w: number; y: number; text: string; fg: Hex; board: Hex };
  /** band over the ground bays, on the footprint line */
  fascia?: { h: number; tint: Hex; m?: ModuleId };
  emblem?: { at: number; y: number; size: number; color: Hex };
}
export interface Recipe {
  tint: Hex; tint2: Hex; bay?: number;
  col?: ModuleId; colW?: number; colTint?: Hex; colEvery?: number;
  soffit?: ModuleId; soffitTint?: Hex; floor?: Hex; pave?: ModuleId;
  /** module that closes short stretches and arcade ends */
  fill?: ModuleId;
  /** leave out the surveyed name board */
  ownSign?: boolean;
  /** raise the underside of the body this far above the plan's ground storey */
  lift?: number;
  /** height of the ground bays; the rest up to the soffit is `over` */
  bayH?: number; over?: Upper;
  warm?: number; light?: number; glass?: Hex; f0?: number; emit?: number;
  /** sides by compass bearing, within 35 degrees */
  sides: ({ at: number } & Side)[];
  rest: Side;
  upper?: Upper;
  /** colour of the roof coping */
  cap?: Hex;
}

const ROOMS: Record<RoomKind, { interior: Interior; rooms: RoomSet; warm: number; depth: number; emit: number }> = {
  lobby: { interior: 'lobby', rooms: 'lobby', warm: 0.5, depth: 14, emit: 0.6 },
  hotel: { interior: 'lobby', rooms: 'lobby', warm: 0.85, depth: 12, emit: 0.6 },
  cafe: { interior: 'food', rooms: 'cafe', warm: 0.8, depth: 8, emit: 0.55 },
  dining: { interior: 'food', rooms: 'restaurant', warm: 0.85, depth: 8, emit: 0.55 },
  shop: { interior: 'shop', rooms: 'shop', warm: 0.55, depth: 8, emit: 0.55 },
  office: { interior: 'lobby', rooms: 'office-open', warm: 0.35, depth: 8, emit: 0.5 },
  dim: { interior: 'lobby', rooms: 'lobby', warm: 0.6, depth: 10, emit: 0.25 },
};

export interface Modular { R: Recipe; ctx: BuildCtx; part: Part; H: number }
const live = new WeakMap<BuildCtx, Modular>();

/** The module layout for this part, or null when the kit should draw its own. */
export function modularFor(ctx: BuildCtx, part: Part): Modular | null {
  const R = RECIPES[ctx.b.id];
  if (!R || !modulesOn(ctx) || !part.onGround || part.index !== ctx.b.main || ctx.plan.walkable) return null;
  const M = { R, ctx, part, H: ctx.plan.height + (R.lift ?? 0) };
  live.set(ctx, M); return M;
}
export const modularCap = (ctx: BuildCtx, part: Part) => (live.get(ctx)?.part === part ? live.get(ctx)!.R.cap : undefined);
/** Whether this building's ground floor comes from modules. */
export const usesModules = (ctx: BuildCtx) => !!RECIPES[ctx.b.id] && modulesOn(ctx);

const sideOf = (R: Recipe, e: Edge): Side => R.sides.find((s) => Math.abs(((e.bearing - s.at + 540) % 360) - 180) < 35) ?? R.rest;
const shadeOf = (S: Side, back: number) => (back > 1 ? S.shade ?? clamp(0.3 + back * 0.12, 0, 1) : 0);
const bayOf = (b: BaySpec): Bay => (typeof b === 'string' ? { m: b } : b);

function roomSlot(M: Modular, k: RoomKind) {
  const { R, ctx, part } = M, q = ROOMS[k];
  const o: Partial<FacadeSpec> = { ...q, ...glazing(R.glass ?? '#46525a', R.f0 ?? 0.14, false), emit: q.emit * (R.emit ?? 1) * 0.8, lit: 1, blinds: 0, split: [1, 1], glowMode: 'none', wobble: 0.3 };
  if (R.warm !== undefined && (k === 'lobby' || k === 'dim')) o.warm = R.warm;
  return ctx.spec(part.p, o);
}

/** Ground storey from modules. Returns the absolute Y where the body starts. */
export function modularGround(M: Modular): number {
  const { R, ctx, part, H } = M, { g, b } = ctx, n = part.edges.length;
  for (const f of ctx.frontages) if (f.part === part.index) ctx.ownFrontage(f);
  const backs = part.edges.map((e) => (e.ctx.abut >= H ? 0 : sideOf(R, e).back ?? (isSetBack(ctx, e) ? ctx.plan.recess : 0)));
  const inner = backs.some((d) => d > 0) ? offsetEdges(part.poly, backs) : part.poly;
  const light = R.light ?? 1, warm = R.warm ?? 0.5, top = b.groundY + H, skirt = ctx.skirtY - b.groundY;
  g.baseSlot = ctx.spec(part.p, { glowMode: 'none' });
  for (const e of part.edges) {
    if (e.ctx.abut >= H) continue;
    const S = sideOf(R, e), back = backs[e.i], f = frameOf(e, b.groundY);
    const proj = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
    const s0 = proj(inner[e.i]), s1 = proj(inner[(e.i + 1) % n]), len = s1 - s0;
    if (len < 0.2) continue;
    g.surf('concrete', shadeHex(R.tint2, 0.7)); g.rect(f, s0, skirt, s1, 0, -back);
    const bh = Math.min(H - (back > 0.05 ? 0 : S.fascia?.h ?? 0), R.bayH ?? H);
    if (S.fascia) wall(M, e, f, 0, e.len, H - S.fascia.h, H, 0.02, { m: S.fascia.m ?? 'clad-band', h: S.fascia.h, w: R.colEvery ?? R.bay, tint: S.fascia.tint, lit: 0.3, light: 0 });
    const base: PlaceOpts = { tint: R.tint, tint2: R.tint2, h: bh, light, warm, shelter: shadeOf(S, back) };
    if (len < 2.5) placeModule(ctx, R.fill ?? 'wall-plain', f, s0, 0, -back, { ...base, w: len, h: H });
    else {
      const rng = new Rng(b.seed + e.i * 131), row = S.bays.map(bayOf);
      const n = S.once ? row.length : fitRun('lobby-glass', len, R.bay ?? 6).n;
      const door = S.entry ? clamp(Math.floor((S.entryAt ?? 0.5) * n), 0, n - 1) : -1;
      const list = Array.from({ length: n }, (_, i) => (i === door ? bayOf(S.entry!) : row[i % row.length]));
      const unit = len / list.reduce((t, B) => t + (B.span ?? 1), 0);
      const fronts = ctx.frontages.filter((q) => q.part === part.index && q.edge === e.i);
      let s = s0;
      for (let i = 0; i < n; s += unit * (list[i].span ?? 1), i++) {
        const B = list[i], r = { w: unit * (B.span ?? 1) };
        const P = placeModule(ctx, B.m, f, s, 0, -back, { ...base, w: r.w, flip: B.flip, tint: B.tint ?? R.tint, tint2: B.board ?? R.tint2, light: light * (B.light ?? 1) });
        // backing behind the module closes hairline seams
        g.surf('concrete', shadeHex(R.tint, 0.5), 0.4); g.rect(f, Math.max(s0, s - 0.05), 0, Math.min(s1, s + r.w + 0.05), bh, -back - moduleInfo(B.m).back - 0.1);
        const kind = B.room ?? 'lobby', fr = fronts.find((q) => s + r.w / 2 >= q.s && s + r.w / 2 < q.s + q.width);
        if (P.panes.length) {
          if (fr) g.beginInfill(fr.id, i === door ? 'door' : 'glass');
          glaze(g, f, P, roomSlot(M, kind), { seed: rng.int(0, 250) });
          if (fr) g.endInfill();
          if (kind !== 'dim' && (i === door || i % 3 === 1)) g.spill.push({ pos: at(f, s + r.w / 2, 2.6, -back + 1.8), dir: [f.nx * 0.45, -1, f.nz * 0.45], color: ROOMS[kind].warm > 0.7 ? '#ffcf9a' : '#ffe6c8', intensity: 5 * light, range: 10 });
        }
        if (B.sign) letter(g, f, P, { text: B.sign, fg: B.fg ?? '#e8e4dc', glow: 0.7, face: B.face ?? 'sans' });
      }
      if (H - bh > 0.3 && (back > 0.05 || !S.fascia)) {
        const U = R.over;
        const deep = moduleInfo(U?.m ?? R.fill ?? 'wall-plain').back;
        g.surf('concrete', shadeHex(U?.tint ?? R.tint, 0.5), 0.4); g.rect(f, s0, bh, s1, H + 0.05, -back - deep - 0.1);
        if (U) wall(M, e, f, s0, s1, bh, H, -back, U, base.shelter!);
        else placeRun(ctx, f, s0, s1, bh, -back, R.fill ?? 'wall-plain', { ...base, h: H - bh });
      }
    }
    if (back > 0.05) arcade(M, e, f, back, inner[e.i], inner[(e.i + 1) % n], backs);
    if (S.canopy) {
      const c = S.canopy, a = c.from * e.len, z = c.to * e.len, info = moduleInfo(c.m);
      placeRun(ctx, f, a, z, c.y, -back, c.m, { tint: c.tint, tint2: c.tint2, depth: (c.out + back) / info.out, light, warm });
      g.surf('paint', c.tint2, 0.8); g.box(f, a, c.y, c.out - 0.4, z, c.y + 0.45, c.out, 4 | 8); g.box(f, a, c.y + 0.05, -back, a + 0.2, c.y + 0.3, c.out - 0.4, 4 | 8 | 32); g.box(f, z - 0.2, c.y + 0.05, -back, z, c.y + 0.3, c.out - 0.4, 4 | 8 | 32);
      if (c.sign) { const mid = (a + z) / 2, w = Math.min(z - a - 1, c.sign.length * 0.3); g.sign(f, mid - w / 2, c.y + 0.08, mid + w / 2, c.y + info.h - 0.08, c.out + 0.03, { text: c.sign, fg: c.fg ?? '#e0d8c8', cutout: true, glow: 0.7 }); }
    }
    if (S.steps) placeRun(ctx, f, S.steps.from * e.len, S.steps.to * e.len, 0, -back, 'steps', { tint: S.steps.tint, tint2: S.steps.tint, light, warm });
    if (S.bollards) for (let s = S.bollards.from * e.len; s <= S.bollards.to * e.len; s += S.bollards.every) placeModule(ctx, 'bollard', f, s, 0, -0.4);
    if (S.hung) {
      const q = S.hung, P = placeModule(ctx, q.m, f, clamp(q.at * e.len - q.w / 2, 0, e.len - q.w), q.y, 0.12, { w: q.w, tint2: q.board, light, warm });
      letter(g, f, P, { text: q.text, fg: q.fg, glow: 0.7, face: 'sans' });
    }
    if (S.board) {
      const q = S.board, a = q.from * e.len, z = q.to * e.len, d = q.out ?? 0.08;
      if (q.bg) { g.surf('paint', q.bg); g.box(f, a, q.y, d - 0.1, z, q.y + q.h, d, 1 | 4 | 8 | 16 | 32); }
      g.sign(f, a + 0.2, q.y + 0.1, z - 0.2, q.y + q.h - 0.1, d + 0.02, { text: q.text, sub: q.sub, fg: q.fg, cutout: true, glow: 0.7, face: 'bold' });
    }
  }
  return top;
}

function arcade(M: Modular, e: Edge, f: Frame, back: number, a: Vec2, c: Vec2, backs: number[]) {
  const { R, ctx, part, H } = M, { g, b } = ctx, n = part.edges.length, light = R.light ?? 1, warm = R.warm ?? 0.5;
  const S = sideOf(R, e), st = R.soffitTint ?? '#c4c4c0', fl = S.floor ?? R.floor ?? '#8e8c88', sh = shadeOf(S, back);
  // backing closes the mitred corners
  g.surf('plaster', shadeHex(st, 0.75), 0.5); g.quad(at(f, 0, H + 0.03), [a[0], f.y + H + 0.03, a[1]], [c[0], f.y + H + 0.03, c[1]], at(f, e.len, H + 0.03));
  g.surf('paving', shadeHex(fl, 0.8), 0.7); g.quad(at(f, 0, 0.03), at(f, e.len, 0.03), [c[0], f.y + 0.03, c[1]], [a[0], f.y + 0.03, a[1]]);
  const proj = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
  const s0 = Math.max(0, proj(a)), s1 = Math.min(e.len, proj(c));
  placeRun(ctx, f, s0, s1, H, 0, R.soffit ?? 'soffit', { h: back, tint: st, tint2: R.colTint ?? st, light, warm, shelter: sh * 0.7 }, undefined, R.bay ?? 6);
  placeRun(ctx, f, s0, s1, 0.05, 0, S.pave ?? R.pave ?? 'floor', { h: back, tint: fl, light: light * 0.35, warm, shelter: sh * 0.7 }, undefined, R.bay ?? 6);
  if (R.col && back >= 1.2) {
    const w = R.colW ?? 0.8, k = Math.max(1, Math.round(e.len / (R.colEvery ?? R.bay ?? 7)));
    const next = (e.i + 1) % n, shared = backs[next] > 0.05;
    for (let i = 0; i <= k; i++) {
      if (i === k && shared) continue;
      placeModule(ctx, R.col, f, clamp((i * e.len) / k, w / 2 + 0.02, e.len - w / 2 - 0.02), 0, -w / 2 - 0.05, { w, h: H, depth: w / moduleInfo(R.col).w, tint: R.colTint ?? R.tint, tint2: R.colTint ?? R.tint2, light, warm });
    }
  }
  for (const [j, q, r, end] of [[(e.i + n - 1) % n, e.a, a, false], [(e.i + 1) % n, e.b, c, true]] as [number, Vec2, Vec2, boolean][]) {
    const nb = part.edges[j]; if (backs[j] > 0.05) continue;
    const convex = end ? e.t[0] * nb.n[0] + e.t[1] * nb.n[1] > 0.3 : nb.t[0] * e.n[0] + nb.t[1] * e.n[1] > 0.3;
    const open = convex && nb.ctx.abut < 2;
    if (open && S.ends !== 'closed') continue;
    const sf = end ? frameBetween(r, q, f.y) : frameBetween(q, r, f.y), bf = end ? frameBetween(q, r, f.y) : frameBetween(r, q, f.y);
    const fill = R.fill ?? 'wall-plain', o: PlaceOpts = { h: H, tint: R.tint, tint2: R.tint2, light, warm, shelter: sh };
    // a return wall on an open corner has thickness and shows on both sides
    const th = open ? 0.4 : 0;
    placeRun(ctx, sf, 0, sf.len, 0, th, fill, o);
    if (open) {
      placeRun(ctx, bf, 0, bf.len, 0, 0, fill, { ...o, shelter: 0 });
      g.surf('plaster', R.tint, 0.8); g.box(bf, 0, ctx.skirtY - b.groundY, -th, bf.len, 0, 0, 1 | 2);
      g.box(bf, 0, 0, -th, bf.len, H, 0, end ? 4 : 8);
    } else {
      // backing on both sides of the return and a post in the inner corner
      g.surf('concrete', shadeHex(R.tint, 0.6), 0.5);
      g.box(bf, 0, -2, 0.1, sf.len, H + 0.05, 0.3, 15);
      const u = end ? sf.len : 0;
      g.box(sf, u - 0.08, 0, -0.3, u + 0.08, H, 0.06, 15);
    }
  }
}

function wall(M: Modular, e: Edge, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, U: Upper, shelter = 0) {
  const { R, ctx, part } = M, g = ctx.g, rng = new Rng(ctx.b.seed + e.i * 71 + Math.round(h0));
  const o: PlaceOpts = { tint: U.tint, tint2: U.tint2 ?? U.tint, light: U.light ?? 0.5, warm: R.warm ?? 0.5, shelter };
  let slot = -1;
  const run = (m: ModuleId, a: number, z: number, y0: number, y1: number) => {
    if (z - a < 0.3) return;
    const info = moduleInfo(m), rows = Math.max(1, Math.round((y1 - y0) / (m === U.m && U.h ? U.h : info.h))), rh = (y1 - y0) / rows;
    if (info.panes.length && slot < 0) slot = ctx.spec(part.p, { ...glazing(R.glass ?? '#46525a', (R.f0 ?? 0.14) * 1.2, false), lit: U.lit ?? 0.3, emit: 0.6 * (R.emit ?? 1), glowMode: 'none', recess: 0, wobble: 0.35 });
    for (let k = 0; k < rows; k++) placeRun(ctx, f, a, z, y0 + k * rh, d, m, { ...o, h: rh, flip: !info.panes.length && e.i % 2 === 1 }, () => ({ done: (P) => { if (P.panes.length) glaze(g, f, P, slot, { seed: rng.int(0, 250) }); } }), m === U.m || U.inset?.same ? U.w : undefined);
  };
  const y = h0;
  if (U.inset) {
    const a = s0 + (s1 - s0) * U.inset.from, z = s0 + (s1 - s0) * U.inset.to;
    run(U.m, s0, a, y, h1); run(U.inset.m, a, z, y, h1); run(U.m, z, s1, y, h1);
  } else run(U.m, s0, s1, y, h1);
}

/**
 * Lower storeys of one wall from modules. `f` sits at the foot of the body. Returns the height covered,
 * or 0 when the kit should draw the whole wall.
 */
export function modularWall(ctx: BuildCtx, e: Edge, f: Frame, lo: number, F: number, nf: number, capTop: number, full = true): number {
  const M = live.get(ctx); if (!M || lo > 0.05 || e.hole || e.curved || e.len < 2.5) return 0;
  const S = sideOf(M.R, e), U = S.upper === undefined ? M.R.upper : S.upper; if (!U) return 0;
  const rows = Math.min(nf, U.rows ?? nf), whole = full && rows === nf, h = whole ? capTop : rows * F;
  wall(M, e, f, 0, e.len, 0, h, 0, U);
  const g = ctx.g, keep = g.baseSlot; g.baseSlot = ctx.spec(M.part.p, { glowMode: 'none' });
  if (!whole) { g.surf('paint', shadeHex(U.tint2 ?? U.tint, 0.9)); g.box(f, 0, h - 0.15, 0, e.len, h + 0.15, 0.2, 1 | 16 | 32); }
  if (S.emblem) emblem(M, f, S.emblem);
  g.baseSlot = keep;
  return whole ? Math.max(h, capTop) : h;
}

/** Two interlocking waves, as on the station front. */
function emblem(M: Modular, f: Frame, q: NonNullable<Side['emblem']>) {
  const g = M.ctx.g, c = q.at * f.len, k = q.size / 2;
  g.surf({ mat: 'paint', color: q.color, glow: 0.1 });
  const stroke = (pts: Vec2[], w: number) => {
    for (const sgn of [1, -1]) {
      const P = pts.map(([x, y]): Vec2 => [c + sgn * x * k, q.y + sgn * y * k]), L: Vec2[] = [], Rr: Vec2[] = [];
      P.forEach((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), t = (w * k) / 2 * (i === 0 || i === P.length - 1 ? 0.6 : 1);
        L.push([p[0] - (dy / l) * t, p[1] + (dx / l) * t]); Rr.push([p[0] + (dy / l) * t, p[1] - (dx / l) * t]);
      });
      for (let i = 0; i + 1 < P.length; i++) g.extrude(f, [Rr[i], Rr[i + 1], L[i + 1], L[i]], -0.85, -0.6);
    }
  };
  stroke([[-0.95, -0.02], [-0.75, 0.08], [-0.55, 0.28], [-0.35, 0.45], [-0.12, 0.5], [0.1, 0.42], [0.3, 0.25], [0.5, 0.12], [0.72, 0.1]], 0.2);
  stroke([[-0.5, -0.08], [-0.3, 0.06], [-0.1, 0.2], [0.1, 0.2]], 0.17);
}
