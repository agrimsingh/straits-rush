// Storefront layer: shopfronts, lobbies and signage for every planned frontage.
import { clamp, mixHex, pointInPoly } from '../../core/geom';
import { groundRing } from '../../core/shapes';
import type { BuildCtx, StorefrontLayer } from '../../core/kit';
import type { Frame } from '../../core/sink';
import type { Frontage, Part, Vec2 } from '../../core/types';
import { backdrop, backdropPane, backdropSlot } from './backdrop';
import { onRoute, tierOf } from './budget';
import { drawCity, dressCity, farCity } from './city';
import { Pen } from './draw';
import { drawFront, lanterns, spill } from './fronts';
import { HostIndex } from './host';
import type { Probe } from './host';
import { apron } from './props';
import { relief } from './relief';
import { awning, fascia, flag } from './signs';
import { KNOBS, emit, isUrban, lookFor, schemeFor } from './style';
import type { Look, Scheme } from './style';
import { dressWalls } from './walls';

export { KNOBS, SCHEMES, FRONTS } from './style';
/** Hard ceiling per frontage in the base mesh. */
export const MAX_TRIS = 4800;
/** Per tier (low, medium, high, ultra): triangles per frontage, floor, ceiling and per-building cap. */
const ALLOW = [[480, 300, 520, 6000], [900, 420, 950, 10000], [2200, 1400, 2500, 26000], [2900, 1900, 3300, 34000]];
/** Triangle allowance for one frontage. Crowded tiles and long rows get less each; frontages beside a race route get more. */
function allowance(ctx: BuildCtx, route: boolean) {
  const n = Math.max(1, ctx.frontages.length), t = tierOf(ctx), [per, lo, hi, cap] = ALLOW[t];
  const crowd = clamp(ctx.detail / [0.5, 0.8, 1, 1.2][t], 0.45, 1), k = route ? 1.25 : t < 2 ? 0.8 : 1;
  // ground parts of one building are built in turn and share its cap
  let spent = spending.get(ctx.g);
  if (!spent || spent.id !== ctx.b.id) spending.set(ctx.g, (spent = { id: ctx.b.id, tris: 0 }));
  return Math.min(Math.max(lo * (route ? 1.35 : 1), per * k * (0.3 + 0.7 * crowd)), hi * (route ? 1.2 : 1), Math.max(t ? 340 : 260, (cap * k - spent.tris) / n));
}
const spending = new WeakMap<BuildCtx['g'], { id: string; tris: number }>();

interface Prep { schemes: Map<number, Scheme>; rings: Map<number, Vec2[]>; budget: number; route: boolean; looks: Map<string, Look>; host: Map<string, Probe> }
const prep = new WeakMap<BuildCtx, Prep>();

function prepare(ctx: BuildCtx): Prep {
  let p = prep.get(ctx);
  if (!p) {
    const route = ctx.lod === 0 && ctx.frontages.some((f) => onRoute(f.center[0], f.center[2]));
    p = { schemes: new Map(), rings: new Map(), looks: new Map(), host: new Map(), budget: allowance(ctx, route), route };
    prep.set(ctx, p);
  }
  return p;
}
function schemeOf(ctx: BuildCtx, part: Part) {
  const m = prepare(ctx).schemes; let s = m.get(part.index);
  if (!s) m.set(part.index, (s = schemeFor(ctx, part)));
  return s;
}
/** Whether another ground part of the same building stands in front of this opening. */
function buried(ctx: BuildCtx, f: Frontage, part: Part) {
  if (ctx.parts.length < 2) return false;
  return [0.2, 0.5, 0.8].filter((k) => {
    const x = f.a[0] + f.t[0] * f.width * k + f.normal[0] * 0.7, z = f.a[2] + f.t[1] * f.width * k + f.normal[1] * 0.7;
    return ctx.parts.some((q) => q !== part && q.onGround && q.top > 2.5 && pointInPoly(x, z, q.poly, q.holes));
  }).length > 1;
}

/** Keep arcade openings on the wall that remains where two set-back edges meet. */
function onWall(ctx: BuildCtx, f: Frontage, part: Part): Frontage {
  if (f.recess < 0.05 || Math.abs(ctx.plan.recess - f.recess) > 0.01 || !part.edges[f.edge]) return f;
  const rings = prepare(ctx).rings; let ring = rings.get(part.index);
  if (!ring) rings.set(part.index, (ring = groundRing(ctx, part)));
  const u = (q: Vec2) => (q[0] - f.a[0]) * f.t[0] + (q[1] - f.a[2]) * f.t[1];
  const a = u(ring[f.edge]), c = u(ring[(f.edge + 1) % ring.length]), o = f.opening;
  const from = a > 0.05 ? Math.max(o.from, a + 0.3) : o.from, to = c < f.width - 0.05 ? Math.min(o.to, c - 0.3) : o.to;
  if (from === o.from && to === o.to) return f;
  const d = f.doors[0], hw = Math.min((d?.width ?? 1.8) / 2, (to - from) / 2);
  return { ...f, opening: { ...o, from, to }, doors: d ? [{ ...d, along: clamp(d.along, from + hw, to - hw) }] : [] };
}

export const describeFront = (ctx: BuildCtx, f: Frontage, part: Part) => prepare(ctx).looks.get(f.id) ?? lookFor(ctx, f, part, schemeOf(ctx, part));

/** Survey the host geometry, then dress blind walls. */
function begin(ctx: BuildCtx) {
  survey(ctx);
  dressWalls(ctx);
}
/** Settle every tenant in one order, so LODs agree. */
function survey(ctx: BuildCtx) {
  if (!ctx.frontages.length) return;
  const p = prepare(ctx);
  const urban = ctx.parts.some((q) => isUrban(ctx, q));
  const parts = new Map(ctx.parts.map((q) => [q.index, q])), taken = new Set<string>();
  let prev: Look | undefined, last: Frontage | undefined;
  for (const f of ctx.frontages) {
    const part = parts.get(f.part); if (!part) continue;
    const L = lookFor(ctx, f, part, schemeOf(ctx, part), taken, last && last.part === f.part ? prev : undefined);
    if (L.copy) taken.add(L.copy.main);
    p.looks.set(f.id, L); prev = L; last = f;
  }
  if (!urban && ctx.lod > 0) return;
  const host = new HostIndex(ctx);
  for (const f of ctx.frontages) { const q = host.probe(f, ctx.plan.height - (f.floorY - ctx.b.groundY)); if (q) p.host.set(f.id, q); }
}

function far(ctx: BuildCtx, f: Frontage, fr: Frame, part: Part, L: Look) {
  const g = ctx.g, o = f.opening;
  if (L.type === 'shutter' || L.type === 'service') { g.surf('louvre', '#86888a'); g.rect(fr, o.from, o.sill, o.to, o.top, 0.05); return; }
  if (L.type === 'house' && !L.on) { g.surf('shutter', L.frame); g.rect(fr, o.from + 0.3, o.sill + 0.6, o.to - 0.3, o.top - 0.4, 0.05); return; }
  backdropPane(g, fr, backdrop(ctx, part, L, o.from, o.sill, o.to, o.top), o.from, o.sill, o.to, o.top, 0.05);
  if (L.copy && (f.kind === 'shop' || f.kind === 'food')) {
    const hi = Math.max(Math.min(f.sign.top, o.top + 0.9), o.top + 0.5);
    const col = mixHex(L.bg, L.fg, 0.25);
    g.surf({ mat: 'paint', color: L.scheme === 'podium' ? mixHex(L.bg, part.p.wall, 0.3) : col, glow: L.glow ? emit(col, 0.3 * L.glow) : 0 });
    g.rect(fr, o.from, Math.min(o.top + 0.06, hi - 0.6), o.to, hi, f.recess > 1.2 ? f.recess - 0.6 : 0.12);
  }
}

function dress(P: Pen, outer: Frontage) {
  const { f, L, r, ctx } = P;
  const arcade = f.recess > 1.2;
  const head = ctx.plan.height - (f.floorY - ctx.b.groundY);
  const edge = P.part.edges[f.edge], room = edge && edge.ctx.roadClass >= 3 ? edge.ctx.road + 0.5 : 2.5;
  const upper = P.part.y1 - f.floorY - head - (P.p.roofH || 0);
  let proj = L.awning && P.can(60) ? Math.min(room, r.range(1.1, 1.8)) : 0;
  const H = P.host;
  if (proj && H && (H.canopy || H.blocked(P.s0, 2.4, f.recess + 0.3, P.s1, head, f.recess + proj))) proj = 0;
  const tall = arcade && proj > 0.7 && head > 3;
  const span = fascia(P, tall && upper > 2.5);
  if (proj) {
    // fixed under the sign band on the outer plane
    const z = f.recess, top = arcade ? head - 0.08 : Math.min(P.h1, span ? span[0] - 0.05 : P.h1);
    proj = Math.min(proj, (top - 2.5) / 0.38);
    if (proj > 0.7 && L.awning) awning(P, outer.opening.from + (arcade ? 0.1 : 0), outer.opening.to - (arcade ? 0.1 : 0), top, z, proj, L.awning);
    else proj = 0;
  }

  if (L.type !== 'shutter') spill(P, false);
  // walkway lights; shophouses hang their own
  if (arcade && f.recess > 1.5 && P.q && L.type !== 'shutter' && P.p.kit !== 'shophouse') {
    if (L.on) P.g.light('#ffe0b4', 1.3 * L.spill); else P.surf('paint', '#b8b4aa');
    const n = P.w > 6 ? 3 : 2;
    for (let i = 0; i < n; i++) { const s = f.opening.from + (P.w * (i + 0.5)) / n, z = (f.recess - 0.7) / 2; P.g.quad(P.at(s - 0.4, head - 0.03, z - 0.07), P.at(s + 0.4, head - 0.03, z - 0.07), P.at(s + 0.4, head - 0.03, z + 0.07), P.at(s - 0.4, head - 0.03, z + 0.07)); }
  }
  if (L.type === 'shutter') return;
  flag(P, span && span[2] > 0 && span[2] < f.recess ? span[2] : 0, proj > 0);
  lanterns(P);
  apron(P);
}

const layer: StorefrontLayer = {
  knobs: KNOBS,
  begin,
  keepMid: (ctx, part) => isUrban(ctx, part) || ctx.frontages.some((f) => onRoute(f.center[0], f.center[2])),
  build(ctx, outer, fr, part) {
    const t0 = ctx.g.triCount;
    build(ctx, outer, fr, part);
    const s = spending.get(ctx.g); if (s) s.tris += ctx.g.triCount - t0;
  },
};

function build(ctx: BuildCtx, outer: Frontage, fr: Frame, part: Part) {
  if (buried(ctx, outer, part)) return;
  const f = onWall(ctx, outer, part), o = f.opening;
  if (o.to - o.from < 0.6 || o.top - o.sill < 1) {
    if (ctx.lod === 0) { ctx.g.surf(o.to - o.from > 0.6 ? 'louvre' : 'concrete', o.to - o.from > 0.6 ? '#6e7072' : part.p.wall); ctx.g.beginInfill(f.id, 'door'); ctx.g.rect(fr, o.from, o.sill, o.to, o.top); ctx.g.endInfill(); }
    return;
  }
  const L = describeFront(ctx, f, part);
  const slot = L.type === 'house' && ctx.lod === 0 ? backdropSlot(ctx, part, L) : 0;
  const pr = prepare(ctx), host = pr.host.get(f.id) ?? null, tier = tierOf(ctx);
  // Modelled relief near the player spends the close tier, leaving most of the building's share to the host's own relief.
  const near = (P: Pen) => {
    const base = clamp(pr.budget * 0.5, 200, tier > 1 ? 1200 : 500);
    if (!P.deep) return base;
    return Math.max(base, Math.min(clamp(pr.budget * 0.8, 500, tier > 1 ? 1800 : 800), (tier > 1 ? 12000 : 6000) / Math.max(1, ctx.frontages.length)));
  };
  if (L.urban && L.type !== 'shutter' && L.type !== 'service' && L.type !== 'house' && L.type !== 'timber') {
    if (ctx.lod > 0) { const P = new Pen(ctx, f, fr, part, L, 8); P.host = host; farCity(P, fr); return; }
    // wide downtown bays and lobbies get extra
    const share = Math.min(tier > 1 ? 4000 : 1500, pr.budget * clamp(f.width / 8, 1, 1.5));
    const P = new Pen(ctx, f, fr, part, L, f.kind === 'lobby' || f.kind === 'residence' || L.type === 'office' ? Math.max(share, Math.min(tier ? 1300 : 800, pr.budget * 2)) : share);
    P.route = pr.route; P.host = host; if (host?.wall) P.wall = host.wall;
    if (!drawCity(P)) { drawFront(P, slot); dressCity(P); }
    relief(P); P.flush(near(P));
    return;
  }
  if (ctx.lod > 0) { far(ctx, f, fr, part, L); return; }
  const P = new Pen(ctx, f, fr, part, L, Math.min(MAX_TRIS - 600, f.name ? pr.budget * 1.15 : pr.budget));
  P.route = pr.route; P.host = host; if (host?.wall) P.wall = host.wall;
  const shop = (f.kind === 'shop' || f.kind === 'food') && /timber|glazing|kopitiam|goldsmith|minimart|shutter/.test(L.type);
  drawFront(P, slot);
  if (shop) dress(P, outer);
  else if (L.type === 'entrance' || L.type === 'office') spill(P, true);
  relief(P); P.flush(near(P));
}
export default layer;
