// Ground storey: tall glazed lobbies, colonnades, canopies and drop-offs.
import { towerRoom } from '../../rooms/kits';
import { bevelBox, closeOnly, louvres } from '../../core/detail';
import { Rng, clamp, mixHex, obbCorners, orient, pointInPoly, rayRing, shadeHex } from '../../core/geom';
import { frontageFrame } from '../../core/build';
import { groundRing, isSetBack, openingsOn, wallWithHoles } from '../../core/shapes';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_TOP, at, frameBetween, frameOf, subFrame } from '../../core/sink';
import type { Frame, Surf } from '../../core/sink';
import type { Building, Edge, Frontage, FrontageKind, GroundPlan, Hex, Part, Vec2 } from '../../core/types';
import { ALL5, GREEN, SHELL, SLAB, V, left, num, shrub } from './common';
import type { T } from './common';
import { cladSurf } from './massing';
import { CHARACTER } from './character';
import { arcadeDetail, pierFittings, wallServices } from './detail';
import { lobbyRoom, lobbyTone, lobbyWing, roomDepth, shopWindow } from './lobby';
import { bevPr, post, rail } from './relief';
import { arcadeHedges, facesRoute, hasTenants, tenantRun } from './tenants';
import { tuft } from './planting';
import { nearestRoute } from './tier';
import { trussEdge, trussPosts } from './trackside';
import { surveyOf } from './survey';
import type { Ground } from './survey';

const WARM = '#ffd9a6';
const lampOf = (t: T) => ((t.sv?.ground?.warm ?? 1) < 0.35 ? '#dce8ff' : WARM);
const groundSurf = (G: Ground, o: Surf = {}): Surf => ({ mat: G.mat ?? 'granite', scan: G.scan, color: G.clad, ...o });
/** Surveyed ground storey, unless a fitter set the base. */
const groundOf = (b: Building) => (b.override?.base ? undefined : surveyOf(b)?.ground);

export function glassPlan(b: Building, part: Part): GroundPlan {
  const p = part.p, seen = b.p.kit === 'glass' && b.override?.gf === undefined && !b.override?.parts?.[part.id] ? CHARACTER[b.id]?.gf : undefined;
  const G = groundOf(b), own = b.override?.gf === undefined && !b.override?.parts?.[part.id]?.gf ? G?.gf : undefined;
  const h = Math.min(own ?? seen ?? (b.p.kit === p.kit && !b.override?.parts?.[part.id] ? b.p.gf : p.gf), part.top);
  const fe = part.edges.find((e) => e.front) ?? part.edges[0];
  const height = part.top - h < 2 ? part.top : h;
  if (p.base === 'blank' || part.top < 3) return { height, recess: 0, edges: 'none', kind: 'lobby' };
  if (p.base === 'void') return { height, recess: 0, walkable: true, edges: 'none', kind: 'lobby' };
  const feat = b.p.kit === 'glass' && b.override?.arcade === undefined && !b.override?.base && b.override?.gf === undefined && !part.holes.length ? CHARACTER[b.id]?.feature : undefined;
  if (feat === 'diagrid' && part.top < 20 && part.obb.hv > 10 && trussEdge(fe)) {
    return { height: part.top, recess: 4, maxRecess: 4, step: 0.15, edges: trussEdge, kind: (e) => (e.front || e.len > 35 ? 'lobby' : null), unit: 0, edgeUnit: (e) => e.len, pier: 0.2, depth: 12, openingTop: Math.min(8.5, part.top * 0.6) - 0.6, posts: trussPosts(part) };
  }
  let recess = p.arcade;
  // lobbies sit well behind the facade line unless a fitter chose otherwise
  if (b.override?.arcade === undefined && p.base !== 'plain' && height >= 4.5 && fe.len >= 10 && !part.holes.length) recess = Math.max(recess, part.top > 60 ? 3.2 : 2.2);
  if (part.area < 350 || part.obb.hv < 7 || part.top - height < 2) recess = 0;
  // shopfronts sit back behind round columns all along the street
  const arcade = seen !== undefined && !!CHARACTER[b.id].shopfront && b.override?.arcade === undefined && part.index === b.main;
  if (arcade) recess = 2.6;
  recess = Math.min(recess, part.obb.hv * 0.35);
  const shops = p.base === 'shops' || p.base === 'arcade';
  const deep = recess >= 1.5;
  if (feat === 'strata' && deep) recess = 4;
  if (G?.recess !== undefined && b.override?.arcade === undefined && !part.holes.length && part.obb.hv >= 7) recess = Math.min(G.recess, part.obb.hv * 0.4);
  const wrap = !!G?.wrap && recess >= 1.5 && !part.holes.length;
  const wraps = deep && part.area > 700 && part.edges.length <= 40 && part.top > 30 && !part.holes.length;
  const facing = (e: Edge) => e.n[0] * fe.n[0] + e.n[1] * fe.n[1];
  const ok = (e: Edge) => !e.hole && e.ctx.abut < 2 && e.len >= (wraps ? 0.5 : 3);
  // The colonnade follows the main front around gentle curves.
  const onFront = (e: Edge) => wraps && facing(e) > 0.8 && Math.abs((e.a[0] - fe.a[0]) * fe.n[0] + (e.a[1] - fe.a[1]) * fe.n[1]) < 8;
  const edges = (e: Edge) => wrap ? !e.hole && e.ctx.abut < 2 : arcade ? !e.hole && e.ctx.abut < 2 && e.rank > 0.5 : feat === 'strata' && deep ? !e.hole && e.ctx.abut < 2 : ok(e) && (e.front || onFront(e) || (deep ? false : e.rank >= 0.5 && e.len > 6) || (wraps && e.len > 14 && e.rank >= 0.75));
  const rearEdge = rear(part, fe);
  const kind = (e: Edge): FrontageKind | null => {
    if (e.len < 4) return null;
    if (G) return e.front || (e.i === rearEdge && e.len > 20 && recess >= 1.5) ? 'lobby' : null;
    if (e.front) return shops && b.override?.base === 'shops' ? 'shop' : 'lobby';
    if (shops) return e.rank > 0.45 && e.len > 6 ? 'shop' : null;
    if (p.base !== 'plain' && e.len > 20 && e.rank >= 0.8 && e.n[0] * fe.n[0] + e.n[1] * fe.n[1] < -0.5 && e.i === rearEdge) return 'lobby';
    return null;
  };
  const step = 0.15, site = p.base === 'plain' ? null : siteOf(b, part, fe, height, recess, rearEdge);
  const plan: GroundPlan = { height, recess, step, edges, kind, unit: shops ? 9 : 0, pier: 0.2, depth: 14, openingTop: shops ? Math.min(4, height - 1.2) : Math.max(2.4, height - step - 0.6) };
  if (G?.beam) plan.openingTop = Math.max(2.4, height - step - G.beam);
  if (arcade || (G?.recess !== undefined && b.override?.arcade === undefined)) plan.maxRecess = recess;
  if (b.override?.base !== 'shops' && b.override?.base !== 'lobby') plan.edgeUnit = (e) => (kind(e) === 'lobby' ? (site?.split && e === fe && !b.override?.base ? e.len / 2 : e.len) : 9);
  if (site?.split && !b.override?.base) plan.unitKind = (e, i) => (e === fe ? (i === 0 ? 'lobby' : null) : kind(e));
  if (site && !b.override?.base && edges(fe) && kind(fe) === 'lobby') {
    const ring = (s0: number, s1: number, d0: number, d1: number, e = fe) => orient([[s0, d0], [s1, d0], [s1, d1], [s0, d1]].map(([s, d]) => [e.a[0] + e.t[0] * s + e.n[0] * d, e.a[1] + e.t[1] * s + e.n[1] * d] as Vec2));
    const posts: { ring: Vec2[]; top: number }[] = [];
    const c = site.canopy, m = site.sign;
    if (c?.posts) for (const s of c.cols) posts.push({ ring: ring(s - 2, s + 2, c.depth - 1.8, c.depth - 0.2), top: 0.45 }, { ring: ring(s - 0.25, s + 0.25, c.depth - 1.25, c.depth - 0.75), top: c.y });
    if (m) posts.push({ ring: ring(m.s0, m.s1, m.d - 0.5, m.d + 0.6, m.e), top: 1.4 });
    if (posts.length) plan.posts = posts;
  }
  return plan;
}

interface Canopy { drop: boolean; hung: boolean; s0: number; s1: number; y: number; d0: number; depth: number; posts: boolean; cols: number[] }
interface Site { canopy?: Canopy; split?: boolean; sign?: { e: Edge; s0: number; s1: number; d: number; text: string } }

/** Entrance furniture in front of the building. Shared by colliders and geometry, so independent of frontages. */
function siteOf(b: Building, part: Part, e: Edge, H: number, recess: number, back: number): Site | null {
  if (part.index !== b.main || CHARACTER[b.id]?.feature === 'diagrid') return null;
  const G = groundOf(b);
  if (G && !G.canopy && !G.monument) return null;
  const lim = Math.abs(e.n[0] * part.obb.u[0] + e.n[1] * part.obb.u[1]) > 0.7 ? part.obb.hu * 0.6 : part.obb.hv * 0.8;
  recess = clamp(recess, 0, Math.max(0, lim));
  const p = part.p, want = num(p, 'canopy', 0, 12), out: Site = {}, rc = e.ctx.roadClass, mid = e.len / 2;
  const probe = (s: number, d: number) => !b.parts.some((o) => o !== part && o.base < 8 && pointInPoly(e.a[0] + e.t[0] * s + e.n[0] * d, e.a[1] + e.t[1] * s + e.n[1] * d, o.poly, o.holes));
  if (rayRing(e.a[0] + e.t[0] * mid - e.n[0] * 0.05, e.a[1] + e.t[1] * mid - e.n[1] * 0.05, -e.n[0], -e.n[1], part.poly) < recess + 3) return null;
  if (want >= 0.8 && !CHARACTER[b.id]?.shopfront && (!G || G.canopy)) {
    // Canopies clear the footpath; only a high drop-off roof may reach over a driveway.
    const clear = rc >= 3 ? Math.max(0, e.ctx.road - 1) : rc === 1 ? e.ctx.road : rc ? Math.max(3.5, e.ctx.road) : 6;
    const drop = want >= 7 && H >= 6 && (rc === 1 || rc === 3 || clear >= 7);
    const depth = drop ? Math.min(want, rc >= 3 && e.ctx.road > 9 ? clear : want) : Math.min(want, 6, clamp(rc >= 4 ? clear : Math.max(clear, 2.5), 1.5, 6));
    const w = Math.min(e.len - 0.5, drop ? clamp(e.len * 0.5, 14, 24) : 11), hung = recess >= 2.5;
    const y = drop ? clamp(H - 0.8, 5.2, 6.2) : clamp(H - 0.5, 3.4, 4.6), s0 = mid - w / 2, s1 = mid + w / 2;
    if (w >= 3 && !(hung && !drop) && probe(s0, depth) && probe(s1, depth)) out.canopy = { drop, hung, s0, s1, y, d0: hung ? -0.6 : -recess, depth, posts: drop && clear >= depth - 2, cols: [s0 + 2.5, s1 - 2.5] };
  }
  // low monument wall carrying the building name, always on the entrance front
  const text = (b.src.name || p.label).trim();
  if ((!G || G.monument) && text && text.length <= 32 && H >= 5 && b.h >= 40 && e.len >= 10) {
    const len = clamp(text.length * 0.6 + 1.6, 5, 15), c = out.canopy, gap = (c ? (c.s1 - c.s0) / 2 : 3.2) + 0.6;
    const room = rc === 0 ? 6 : e.ctx.road - 2, w1 = Math.min(len, mid - gap - 0.4), d = recess >= 3.2 ? -1.8 : room >= 2.5 ? 2.4 : 1.2;
    if (w1 >= Math.min(len, 6.5)) out.sign = { e, s0: mid + gap, s1: mid + gap + w1, d, text };
    else if (!c && e.len >= 14) { out.split = true; out.sign = { e, s0: mid + 0.4, s1: Math.min(e.len - 0.8, mid + 0.4 + len), d, text }; } // door to one half
    else {
      const n = part.edges.length, nx = part.edges[(e.i + 1) % n], q = [nx, part.edges[(e.i + n - 1) % n]].find((q) => q.i !== back && q.len >= 9 && q.ctx.abut < 2);
      if (q) { const w = Math.min(len, q.len - 2), s0 = q === nx ? 1 : q.len - 1 - w; out.sign = { e: q, s0, s1: s0 + w, d: 1.2, text }; }
    }
    if (out.sign && out.sign.e === e && (!probe(out.sign.s0, 1.5) || !probe(out.sign.s1, 1.5))) { delete out.sign; out.split = false; }
  }
  return out;
}
function rear(part: Part, fe: Edge) {
  let bi = -1, bl = 0;
  for (const e of part.edges) if (!e.front && e.ctx.abut < 2 && e.rank >= 0.8 && e.len > bl && e.n[0] * fe.n[0] + e.n[1] * fe.n[1] < -0.5) { bl = e.len; bi = e.i; }
  return bi;
}

/** Distant ground glazing; dimmer than the shaft so bases don't flare. */
export const farLobby = (t: T) => t.ctx.spec(t.p, { pattern: 'grid', mat: 'metal', wall: t.stone, trim: t.stone, interior: 'office', lit: 0.55, emit: t.sv?.ground?.emit ?? 0.6, warm: t.sv?.ground?.warm ?? 0.6, blinds: 0, bay: 9, floor: Math.max(3, Math.ceil(t.ctx.plan.height) + 0.5), win: [0.75, 0.65], sill: 0.1, group: 1, split: [4, 1], recess: 0.1, glowMode: 'none' });

// Tall glazing on the main fronts opens onto modelled rooms; elsewhere one lobby image spans the full height.
const tallRooms = (t: T) => t.ctx.plan.height > 6.5;
const LOBBY_GLASS = '#6a665c', CALM_GLASS = '#5a5852';
/** Glazing around lobbies without a photograph of their own is dimmer and less reflective, as in street photos. */
const calm = (t: T) => !lobbyTone(t).seen && !t.ch?.shopfront;
const surveyedSlot = (t: T, G: Ground) => t.ctx.spec(t.p, { interior: 'lobby', lit: 1, emit: G.emit ?? 0.45, warm: lobbyTone(t).warm, blinds: 0, split: [1, 1], frame: G.frame ?? '#4a4c4e', glass: G.glass ?? LOBBY_GLASS, reflect: G.reflect ?? 1.2, depth: 12, glowMode: 'none', rooms: 'lobby' });
export const lobbySlot = (t: T) => t.sv?.ground ? surveyedSlot(t, t.sv.ground) : t.ctx.spec(t.p, { interior: 'lobby', lit: 1, emit: calm(t) ? 0.4 : 0.55 * Math.min(1.3, lobbyTone(t).gain), warm: lobbyTone(t).warm, blinds: 0, split: [1, 1], frame: '#4a4c4e', glass: calm(t) ? CALM_GLASS : LOBBY_GLASS, reflect: calm(t) ? 1.1 : 1.6, depth: 12, glowMode: 'none', rooms: 'lobby' });
/** Side glazing: cafes and shops beside the lobby. */
const sideSlot = (t: T) => t.sv?.ground ? surveyedSlot(t, t.sv.ground) : t.ctx.spec(t.p, { interior: 'lobby', lit: calm(t) ? 0.6 : 1, emit: calm(t) ? 0.38 : 0.5 * Math.min(1.3, lobbyTone(t).gain), warm: clamp(lobbyTone(t).warm + 0.15, 0, 1), blinds: 0, split: [1, 1], frame: '#4a4c4e', glass: calm(t) ? CALM_GLASS : LOBBY_GLASS, reflect: calm(t) ? 1.1 : 1.7, depth: 8, glowMode: 'none', rooms: tallRooms(t) ? 'lobby' : (['cafe', 'shop', 'restaurant', 'office'] as const)[(t.seed >>> 4) % 4] });

/** Deep mullions and transoms over a glazed span. */
function mullions(t: T, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, gap?: [number, number, number]) {
  const g = t.g, st = f.len / Math.max(1, Math.round(f.len / 1.8)), dep = 0.25;
  g.surf({ mat: 'paint', color: t.sv?.ground?.frame ?? (t.style === 'framed' ? '#4b4641' : '#50555a'), rough: -0.4 });
  for (let i = Math.ceil((s0 - 0.3) / st); i * st < s1 + 0.3; i++) { const s = clamp(i * st, s0 + 0.06, s1 - 0.06), lo = gap && s > gap[0] && s < gap[1] ? gap[2] : h0; g.box(f, s - 0.04, lo, d, s + 0.04, h1, d + dep, SHELL, 0.6); }
  for (let h = 3.5; h < h1 - 1; h += 3.5) if (h > h0 + 0.2) g.box(f, s0, h - 0.04, d, s1, h + 0.04, d + 0.15, SLAB, 0.6);
  if (s1 - s0 < 2 || (!t.high && g.inInfill)) return;
  // a head and sill channel and an extra transom; high quality adds clamp fittings at every node
  const extra = () => {
    g.surf({ scan: 'steel-brushed', color: '#a8acae' });
    if (t.high) for (let i = Math.ceil((s0 - 0.3) / st); i * st < s1 + 0.3; i++) {
      const s = clamp(i * st, s0 + 0.06, s1 - 0.06), lo = gap && s > gap[0] && s < gap[1] ? gap[2] : h0;
      for (let h = 1.2; h < h1 - 0.5; h += 2.3) if (h > lo + 0.2) g.box(f, s - 0.16, h - 0.08, d, s + 0.16, h + 0.08, d + 0.08, ALL5, 0.8);
    }
    g.surf({ scan: 'steel-dark', color: '#3c4044' });
    g.box(f, s0, h1 - 0.12, d, s1, h1, d + 0.12, SLAB, 0.8);
    if (!gap) { g.box(f, s0, h0, d, s1, h0 + 0.14, d + 0.12, SLAB, 0.8); if (h1 > 4.5 && h0 < 1) g.box(f, s0, 1.0, d, s1, 1.06, d + 0.1, SLAB, 0.8); }
  };
  if (g.inInfill) extra(); else closeOnly(t.ctx, extra);
}

/** Shared room boxes along a wall, so pieces around openings join without seams. */
function panes(t: T, slot: number, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, top: number, bars = false) {
  if (t.ch?.shopfront && !t.lod && t.tier > 0 && h0 < 0.3 && s1 - s0 > 0.3) { shopWindow(t, f, s0, s1, h1, d); return; }
  // one room over the full height of the glazing
  const full = Math.min(30, Math.max(top, h1));
  const n = Math.max(1, Math.ceil(f.len / 14)), w = f.len / n, R = full;
  for (let i = clamp(Math.floor(s0 / w), 0, n - 1); i < n && (i === 0 || i * w < s1 - 0.01); i++) {
    const a = i ? Math.max(s0, i * w) : s0, c = i === n - 1 ? s1 : Math.min(s1, (i + 1) * w);
    t.g.pane(f, slot, a, h0, c, Math.min(h1, R), d, { bars, room: [Math.min(a, i * w), -0.1, Math.max(c, (i + 1) * w), R], seed: 17 + (t.seed % 200) + i, pin: towerRoom(t.p.interior, t.seed, !t.lod && R < 7 && slot === sideSlot(t), i) });
  }
}

function glazing(t: T, slot: number, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, detail: boolean, top: number, rooms?: { n: number; clear: (W: Frame, a: number, c: number, d: number) => boolean }) {
  if (s1 - s0 < 0.3 || h1 - h0 < 0.3) return;
  const G = t.sv?.ground;
  if (rooms && h0 < 0.3 && s1 - s0 > (t.ch?.shopfront ? 4.5 : G?.hall ? 6 : lobbyTone(t).own ? 10 : 12)) {
    const W = subFrame(f, 0, 0, d), k = Math.ceil((s1 - s0) / 16), w = (s1 - s0) / k;
    for (let i = 0; i < k; i++) {
      const x0 = s0 + i * w, x1 = x0 + w, want = t.high ? 8 : 6, own = lobbyTone(t).own, fit = own ? roomDepth(t, W, x0, x1, want) : want, dd = fit && rooms.n < (t.ch?.shopfront ? 10 : G?.hall ? (t.high ? 10 : 6) : t.high ? 6 : own && t.part.index !== t.ctx.b.main ? 4 : 3) && rooms.clear(W, x0, x1, fit) ? (own ? fit : roomDepth(t, W, x0, x1, want)) : 0;
      if (!dd) { panes(t, slot, f, x0, h0, x1, h1, d, top); continue; }
      lobbyWing(t, W, x0, x1, h1, dd, rooms.n++);
      t.g.surf('paint', '#3a3c3e'); t.g.rect(f, x0, h0, x1, 0.3, d); t.g.box(f, x0 - 0.1, h0, d - 0.3, x0 + 0.1, h1, d + 0.1, SHELL);
    }
    mullions(t, f, s0, h0, s1, h1, d); return;
  }
  if (t.lod) { t.g.facade(slot); t.g.rect(f, s0, h0, s1, h1, d, [0, -0.3, (Math.max(1, Math.round(f.len / 9)) * 9) / f.len], 0.7, 0.6); return; }
  panes(t, slot, f, s0, h0, s1, h1, d, top, !detail);
  if (detail) mullions(t, f, s0, h0, s1, h1, d);
  // a few pieces before the rooms drawn behind arcade glazing
  if (detail && t.ctx.close && h0 < 0.3 && d < -1.5 && s1 - s0 > 10 && !t.ch?.shopfront) closeOnly(t.ctx, () => {
    const g = t.g, r = new Rng(t.seed + Math.round(s0)), n = Math.min(4, Math.floor((s1 - s0) / 10));
    for (let i = 0; i < n; i++) {
      const x = s0 + ((i + 0.5) * (s1 - s0)) / n;
      if (i % 2) { g.surf({ scan: 'timber', color: '#7a5a40' }); g.box(f, x - 1.2, 0, d + 0.4, x + 1.2, 0.45, d + 0.9, ALL5 | F_BACK, 0.8); continue; }
      g.surf({ scan: 'granite', color: '#5e5c58' }); g.box(f, x - 1, 0, d + 0.35, x + 1, 0.6, d + 0.95, ALL5 | F_BACK, 0.8);
      for (const o of [-0.5, 0.5]) { const q = at(f, x + o, 0.55, d + 0.65); tuft(g, q[0], q[1], q[2], 0.5, 1, r, t.high ? 6 : 4); }
    }
  }, { reach: 0.7 });
}

export function buildBase(t: T, slot: number): number {
  const { g, ctx, part, p, lod } = t, { b, plan } = ctx, gy = b.groundY, H = plan.height, top = gy + H;
  // Distant ground glazing uses the facade shader so it keeps a plausible average brightness.
  if (lod) slot = farLobby(t);
  const skirt = ctx.skirtY - gy, inner = groundRing(ctx, part), n = part.poly.length;
  const fronts = ctx.frontages.filter((f) => f.part === part.index);
  const G = t.sv?.ground;
  const stone = !!G || t.style === 'framed' || t.cladding !== 'metal';
  const clad = G ? G.mat ?? 'granite' : t.cladding === 'metal' ? 'granite' : t.cladding;
  const own = t.ch?.feature === 'strata', shop = !!t.ch?.shopfront;
  const soffit = G ? { mat: G.hall?.timber ? 'timber' as const : 'paint' as const, color: G.soffit ?? shadeHex(G.clad, 0.9) } : shop ? { mat: 'paint' as const, color: '#b8a888' } : own ? { mat: 'concrete' as const, color: '#a89c8c' } : t.style === 'sky-garden' || (t.style === 'fins' && t.seed % 2) ? { mat: 'timber' as const, color: '#8a6c50' } : { mat: 'metal' as const, color: stone ? '#8d8780' : '#a3a5a6' };
  if (plan.walkable) {
    g.surf({ ...soffit, ao: 0.6, glow: 0.3 }); g.cap(part.poly, top, part.holes, true);
    const core = obbCorners({ ...part.obb, hu: Math.min(3, part.obb.hu * 0.4), hv: Math.min(2.5, part.obb.hv * 0.5) });
    g.surf('granite', t.stone); g.walls(core, ctx.skirtY, top);
    for (const e of part.edges) column(t, frameOf(e, gy), e.len, undefined);
    return top;
  }
  const blank = p.base === 'blank';
  // budget: edges ranked so the important ones get mullions
  const rich = new Set<number>(); let used = 0;
  if (!lod && (shop || G)) for (const e of part.edges) if (isSetBack(ctx, e) || (G && e.ctx.abut < 1)) rich.add(e.i);
  if (!lod) for (const e of part.edges.slice().sort((a, c) => Number(c.front) - Number(a.front) || c.rank * c.len - a.rank * a.len)) {
    if (e.ctx.abut >= H) continue; used += e.len; if (used < Math.min(300, (left(t) * 0.3) / 4) || e.front) rich.add(e.i);
  }
  const solidLow = fronts.some((f) => f.kind !== 'lobby'), side = lod ? slot : sideSlot(t), site = siteFor(t);
  // modelled rooms also go on the street wall nearest a race route, clear of the entrance lobbies
  const reach = (q: Frontage) => (shop ? Math.max(q.maxDepth, 4) : q.maxDepth);
  const hall = !!G?.hall, mirror = !!G && !G.hall && G.gain === undefined && (G.reflect ?? 0) > 2;
  const halls = fronts.filter((q) => !hall || q.opening.top > 3).map((q) => ({ e: part.edges[q.edge], d: q.recess + Math.min(10, reach(q)) + 0.5 }));
  const taken: Vec2[][] = [], mine = lobbyTone(t).own;
  const rooms = { n: 0, clear: (W: Frame, a: number, c: number, d: number) => {
    const box = [[a + 0.2, 0], [c - 0.2, 0], [c - 0.2, -d], [a + 0.2, -d]].map(([s, z]) => { const q = at(W, s, 0, z); return [q[0], q[2]] as Vec2; });
    const hit = (A: Vec2[], B: Vec2[]) => A.some((q) => pointInPoly(q[0], q[1], B));
    if ((shop || t.high || mine) && taken.some((o) => hit(o, box) || hit(box, o))) return false;
    const ok = free(W, a, c, d); if (ok && (shop || t.high || mine)) taken.push(box); return ok;
  } };
  const free = (W: Frame, a: number, c: number, d: number) => [a, c].every((s) => [0, -d].every((z) => {
    const q = at(W, s, 0, z);
    return halls.every(({ e, d: hd }) => { const x = q[0] - e.a[0], y = q[2] - e.a[1], u = x * e.t[0] + y * e.t[1]; return u < -0.5 || u > e.len + 0.5 || -(x * e.n[0] + y * e.n[1]) > hd; });
  }));
  let roomEdge: Edge | undefined, best = fronts.length ? 60 : 1e9;
  const more = new Set<Edge>();
  if (hall && !lod && t.tier > 0) for (const e of part.edges) { if (!e.hole && e.ctx.abut < 1 && e.len >= 8 && !fronts.some((q) => q.edge === e.i) && (facesRoute(e, 220) || isSetBack(ctx, e))) more.add(e); }
  else if (!mirror && !lod && t.tier > 0 && H > 6.5 && !part.holes.length && b.parts.length <= 4) for (const e of part.edges) {
    if (mine && (t.high || t.part.index !== b.main) && !e.hole && e.ctx.abut < 1 && e.len >= 12 && rich.has(e.i) && !fronts.some((q) => q.edge === e.i)) more.add(e);
    if (e.hole || e.ctx.abut >= 1 || e.len < 16 || !rich.has(e.i) || fronts.some((q) => q.edge === e.i) || (fronts.length && (e.rank < 0.6 || !e.ctx.roadClass))) continue;
    const k = nearestRoute((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2).d - (e.front ? 30 : 0);
    if (t.high && k < 90) more.add(e);
    if (k < best) { best = k; roomEdge = e; }
  }
  // walls seen from the routes are let first, so they get the modelled rooms and signs
  const lets = hasTenants(t), seenFrom = new Map<Edge, number>();
  if (lets) for (const e of part.edges) seenFrom.set(e, nearestRoute((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2).d + (facesRoute(e) ? 0 : 500));
  if (hall) for (const e of part.edges) seenFrom.set(e, nearestRoute((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2).d + (facesRoute(e) ? 0 : 500));
  const order = lets || hall ? part.edges.slice().sort((a, c) => seenFrom.get(a)! - seenFrom.get(c)!) : part.edges;
  const depthAt = (W: Frame) => (a: number, c: number, want: number) => { const dd = roomDepth(t, W, a, c, want); return dd && free(W, a, c, dd) ? dd : 0; };
  for (const e of order) {
    if (e.ctx.abut >= H) continue;
    const f = frameOf(e, gy), back = isSetBack(ctx, e), d = back ? -plan.recess : 0;
    const a = inner[e.i], c = inner[(e.i + 1) % n], proj = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
    let s0 = proj(a), s1 = proj(c);
    const holes = openingsOn(ctx, part, e, gy);
    if (holes.length) { s0 = Math.min(s0, holes[0].s0); s1 = Math.max(s1, holes[holes.length - 1].s1); }
    if (s1 - s0 < 0.1) continue;
    const ao = back ? 0.7 : 0.95, detail = rich.has(e.i);
    const glazed = !blank && H >= 3 && (back || holes.length > 0 || !e.hole) && !(p.base === 'plain' && !e.front && !holes.length);
    const cut = lod === 0 ? holes : [];
    const tenancy = lets && glazed && !holes.length && !e.hole && e.ctx.abut < 1 && s1 - s0 >= 5;
    if (tenancy) {
      g.surf({ mat: clad, color: shadeHex(t.stone, 0.7), ao }); g.rect(f, s0, skirt, s1, 0.05, d);
      const W = subFrame(f, 0, 0, d - 0.25), seen = seenFrom.get(e)! < 500, open = e.ctx.road > 3 || !e.ctx.roadClass;
      tenantRun(t, { e, f: W, s0, s1, H, out: back ? Math.min(2, plan.recess - 0.6) : open ? 1.5 : 0.4, rich: (detail || seen) && t.tier > 0, depth: seen ? depthAt(W) : () => 0, quiet: !seen && !e.ctx.roadClass });
      g.surf('metal', '#3a3c3e');
      g.quad(at(f, s0, 0, d), at(f, s0, 0, d - 0.25), at(f, s0, H, d - 0.25), at(f, s0, H, d)); g.quad(at(f, s1, 0, d - 0.25), at(f, s1, 0, d), at(f, s1, H, d), at(f, s1, H, d - 0.25));
      g.quad(at(f, s0, H, d), at(f, s0, H, d - 0.25), at(f, s1, H, d - 0.25), at(f, s1, H, d));
      if (!back && e.len > 8) { g.surf('paint', shadeHex(t.cladding === 'metal' ? '#6a6c6e' : p.trim, 1)); g.box(f, 0, H - 0.6, d - 0.25, e.len, H, d + 0.4, SLAB, 0.9); }
    }
    const head = G?.beam && holes.length ? Math.max(0, H - holes[0].h1) : holes.some((o) => H - o.h1 < 1.5) ? Math.max(0, H - holes[0].h1) : G?.beam ?? Math.min(0.5, H * 0.08), margin = glazed && e.len > 8 && !holes.length && !t.ch?.shopfront ? (G ? (G.entry ? 1 : 0.2) : stone ? 1.2 : 0.3) : 0;
    if (!tenancy) wallWithHoles(ctx, f, s0, skirt, s1, H, cut, d, (x0, y0, x1, y1) => {
      const gA = Math.max(x0, s0 + (x0 <= s0 + 0.01 ? margin : 0)), gB = Math.min(x1, s1 - (x1 >= s1 - 0.01 ? margin : 0));
      const lo = Math.max(y0, 0.15), hi = Math.min(y1, H - head);
      const overShop = solidLow && y0 > 1 && fronts.some((q) => q.edge === e.i && q.kind !== 'lobby');
      if (!glazed || hi - lo < 1.2 || gB - gA < 1) {
        g.surf(G ? groundSurf(G, { ao }) : { mat: overShop || stone || !glazed ? clad : 'metal', color: glazed && !stone ? shadeHex(p.trim, 0.8) : t.stone, ao }); g.rect(f, x0, y0, x1, y1, d, undefined, 0.85, back ? 0.75 : 1); return;
      }
      g.surf({ mat: clad, color: shadeHex(t.stone, 0.7), ao });
      g.rect(f, x0, y0, x1, lo, d);
      if (!lod && y0 < 0 && detail) g.box(f, x0, 0, d, x1, lo, d + 0.05, F_FRONT | F_TOP);
      g.surf(G ? groundSurf(G, { ao }) : { mat: stone ? clad : 'metal', color: stone ? t.stone : shadeHex(p.frame, 0.6), ao });
      g.rect(f, x0, hi, x1, y1, d, undefined, 0.8, 0.7);
      g.color(t.stone); g.rect(f, x0, lo, gA, hi, d, undefined, 0.9, 0.75); g.rect(f, gB, lo, x1, hi, d, undefined, 0.9, 0.75);
      const inset = detail && !holes.length ? 0.3 : 0.14;
      glazing(t, holes.length || e.front ? slot : side, f, gA, lo, gB, hi, d - (detail ? inset : 0), detail, H - head, detail && (e === roomEdge || more.has(e) || (t.ch?.shopfront && t.tier > 0 && e.ctx.abut < 1 && back)) && !holes.length ? rooms : undefined);
      if (detail) { // close the thin return so no gap shows
        g.surf('metal', '#3a3c3e'); g.quad(at(f, gA, lo, d), at(f, gA, lo, d - inset), at(f, gA, hi, d - inset), at(f, gA, hi, d)); g.quad(at(f, gB, lo, d - inset), at(f, gB, lo, d), at(f, gB, hi, d), at(f, gB, hi, d - inset)); g.quad(at(f, gA, hi, d), at(f, gA, hi, d - inset), at(f, gB, hi, d - inset), at(f, gB, hi, d));
      }
    });
    if (!glazed && !lod && e.len > 6 && H > 4 && !holes.length && !e.hole) { // service bays on plain walls
      const k = Math.max(1, Math.round(e.len / 8)), bw = e.len / k;
      for (let i = 0; i < k; i++) {
        const s = i * bw; g.surf(clad, shadeHex(t.stone, 1.15)); g.box(f, s, skirt, d, s + 0.7, H, d + 0.35, SHELL);
        g.surf(i % 3 === 1 ? 'shutter' : 'louvre', i % 3 === 1 ? '#6a6c6c' : '#55585b'); g.rect(f, s + 2.2, i % 3 === 1 ? 0 : 2.2, s + bw - 1, 3.4, d + 0.04);
        if (i % 2 === 0 || t.high) wallServices(t, f, s + 0.9, H, d, t.stone, i + e.i);
      }
    } else if (G && glazed && !tenancy && !back && !e.hole && e.ctx.abut < 1 && e.len > 6) {
      // piers and a beam in the building's own cladding
      g.surf(groundSurf(G));
      const c = G.col;
      if (c) {
        const k = Math.max(1, Math.round(e.len / c.pitch)), w = Math.min(c.w, 1.6);
        for (let i = 0; i <= k; i++) { const s = clamp((i * e.len) / k, w / 2, e.len - w / 2); if (fronts.some((q) => q.edge === e.i && Math.abs(q.s + q.doors[0].along - s) < 3)) continue; g.box(f, s - w / 2, skirt, d - 0.3, s + w / 2, H, d + 0.4, lod ? F_FRONT : SHELL, 0.85); }
      }
      g.box(f, 0, H - (G.beam ?? 0.6), d - 0.3, e.len, H, d + 0.42, lod ? F_FRONT : SLAB, 0.9);
    } else if (!G && glazed && !tenancy && !lod && e.len > 6 && !back && !e.hole && e.ctx.abut < 1 && H > 4.5 && !t.ch?.shopfront) {
      // pilasters and a continuous awning on exposed lobby walls
      const k = Math.max(1, Math.round(e.len / 9)), bw = e.len / k;
      if (t.ch) g.surf(cladSurf(t)); else g.surf(stone ? clad : 'paint', stone ? p.wall : shadeHex(p.trim, 0.95));
      for (let i = 0; i <= k; i++) { const s = clamp(i * bw, 0.4, e.len - 0.4); if (holes.some((o) => Math.abs((o.s0 + o.s1) / 2 - s) < 3.2)) continue; post(g, f, skirt, H, bevPr(s - 0.45, s + 0.45, d + 0.5, 0.1)); if (detail && (t.high || i % 2)) { const st = g.save(); pierFittings(g, f, s, d + 0.5, i + e.i + t.seed); g.restore(st); } }
      if (!e.front && !holes.length && (e.ctx.road > 4 || !e.ctx.roadClass)) {
        g.surf('paint', '#3e4145'); g.box(f, 0.3, 3.6, d, e.len - 0.3, 3.9, d + 1.8, SLAB, 0.9);
        g.light(lobbyTone(t).warm < 0.1 ? '#dce8ff' : WARM, 1.6); g.box(f, 0.5, 3.58, d + 1.4, e.len - 0.5, 3.6, d + 1.6, F_BOTTOM | F_FRONT, 1);
      }
      g.surf('paint', shadeHex(p.trim, 1)); g.box(f, 0, H - 0.9, d, e.len, H, d + 0.5, SLAB, 0.9);
      if (detail && !holes.length) for (let i = 0; i < k; i += 3) closeOnly(ctx, () => {
        for (let j = i; j < Math.min(k, i + 3); j++) {
          const a = j * bw + 0.5, c = (j + 1) * bw - 0.5;
          g.surf({ scan: 'granite-polished', color: shadeHex(t.stone, 0.6) }); bevelBox(g, f, a, 0, d - 0.3, c, 0.45, d + 0.12, 0.04);
          if (H > 6) { g.surf({ scan: 'steel-dark', color: '#4a4c50' }); louvres(g, f, { s0: a, s1: c, h0: H - 1.7, h1: H - 0.95 }, d + 0.1, 0.15, 0.15); }
        }
      });
    }
    if (!back) continue;
    // soffit, downlights and columns
    const A = V(e.a, top), B = V(e.b, top), ia = V(a, top), ic = V(c, top);
    g.surf({ ...soffit, ao: 0.65, glow: plan.recess > 1 ? 0.25 : 0.1 }); g.quad(A, ia, ic, B);
    if (plan.recess < 1.5) { // seal shallow returns
      g.surf({ mat: 'metal', color: '#4a4c4e' }); for (const [q, r] of [[e.a, a], [e.b, c]]) { const sf = frameBetween(q, r, ctx.skirtY); g.rect(sf, 0, 0, sf.len, top - ctx.skirtY); g.rect(frameBetween(r, q, ctx.skirtY), 0, 0, sf.len, top - ctx.skirtY); }
    }
    if (plan.recess >= 1.5) {
      if (!lod) {
        const dm = -plan.recess / 2; g.surf('paving', '#8e8a84', 0.85); const fl = gy + 0.08;
        g.quad(V(e.a, fl), V(e.b, fl), V(c, fl), V(a, fl));
        if (shop) { g.light(WARM, 2.5, true); for (let s = 1.5; s < e.len - 1; s += 3) g.box(f, s - 0.2, H - 0.03, dm - 0.2, s + 0.2, H, dm + 0.2, F_BOTTOM, 1); }
        if (G) {
          if (G.beam) { g.surf(groundSurf(G)); g.box(f, 0, H - G.beam, -0.6, e.len, H, 0.05, SLAB | F_BACK, 0.8); }
          g.light(lampOf(t), (G.emit ?? 1) < 0.1 ? 1.2 : 2.5); const k = Math.max(1, Math.round(e.len / 3));
          for (let i = 0; i < k; i++) { const s = ((i + 0.5) * e.len) / k; g.box(f, s - 0.15, H - 0.03, dm - 0.15, s + 0.15, H, dm + 0.15, F_BOTTOM, 1); }
          if (G.steps && t.tier > 0) steps(t, G, f, e, s0, s1, d);
        } else if (detail && !own && !shop) {
          // transfer beam along the arcade edge and coffers across the soffit
          g.surf(stone ? clad : 'paint', stone ? p.wall : shadeHex(p.trim, 0.9)); g.box(f, 0, H - 0.7, -0.5, e.len, H, 0.05, SLAB | F_BACK, 0.8);
          g.surf({ ...soffit, ao: 0.6, glow: 0.2 }); for (let s = 3; s < e.len - 1; s += 4.5) g.box(f, s - 0.15, H - 0.35, -plan.recess, s + 0.15, H, -0.5, SHELL | F_BOTTOM, 0.8);
          if (t.high) for (let s = 0; s < e.len - 1; s += 24) {
            const z = Math.min(e.len, s + 24);
            closeOnly(ctx, () => {
              // slatted soffit and a bordered floor
              g.surf({ mat: 'timber', color: '#7a5e46', ao: 0.7, glow: 0.25 });
              for (let q = -plan.recess + 0.2; q < -0.6; q += 0.4) g.box(f, s, H - 0.12, q, z, H, q + 0.22, SLAB | F_BACK, 0.8);
              g.surf({ scan: 'granite-polished', color: '#4a4846' });
              g.box(f, s, 0, -0.5, z, 0.09, -0.1, F_TOP, 1);
              for (let x = s + 2; x < z; x += 4.5) g.box(f, x, 0, -plan.recess, x + 0.25, 0.09, -0.5, F_TOP, 1);
            });
          }
          g.light(WARM, 2.5); const k = Math.max(1, Math.round(e.len / 3));
          for (let i = 0; i < k; i++) { const s = ((i + 0.5) * e.len) / k; g.quad(at(f, s - 0.15, H - 0.02, dm - 0.15), at(f, s + 0.15, H - 0.02, dm - 0.15), at(f, s + 0.15, H - 0.02, dm + 0.15), at(f, s - 0.15, H - 0.02, dm + 0.15)); }
        }
      }
      const board = site?.sign?.e === e && site.sign.d < 0 ? site.sign : undefined;
      if (G) { if (G.col) column(t, f, e.len, e, board); }
      else if (own) {
        g.surf({ mat: 'concrete', color: '#b4aea4', glow: 0.15 });
        const k = Math.round(e.len / 9);
        for (let i = 0; i < k; i++) { const q = at(f, ((i + 0.5) * e.len) / k, 0, -0.8); g.cyl(q[0], ctx.skirtY, q[2], 0.65, top - ctx.skirtY, lod ? 5 : 12, 0.65, false); }
      } else if (shop) {
        g.surf({ mat: 'paint', color: '#8e8a84', glow: 0.1 });
        const k = Math.max(1, Math.round(e.len / 8));
        for (let i = 0; i < k; i++) { const s = ((i + 0.5) * e.len) / k + (e.front && k % 2 ? 4 : 0), q = at(f, s, 0, -0.6); g.cyl(q[0], ctx.skirtY, q[2], 0.42, top - ctx.skirtY, lod ? 6 : 14, 0.42, false); }
      } else column(t, f, e.len, e, board);
      if (G) { if (G.hedges && t.tier > 0) arcadeHedges(t, f, e, fronts.filter((q) => q.edge === e.i).map((q) => q.s + q.doors[0].along)); }
      else if (detail && !own && !shop && lets && t.tier > 0 && plan.recess >= 2.6 && (t.seed >>> 9) % 3 !== 0) arcadeHedges(t, f, e, [...fronts.filter((q) => q.edge === e.i).map((q) => q.s + q.doors[0].along), ...(board ? [board.s0, board.s1] : [])]);
      else if (detail && !own && !shop) arcadeDetail(t, f, e.len, plan.recess, H, fronts.filter((q) => q.edge === e.i).map((q) => q.s + q.doors[0].along), new Rng(t.seed + e.i * 13), board);
      const prev = part.edges[(e.i + n - 1) % n], next = part.edges[(e.i + 1) % n];
      for (const [nb, q, r, flip] of [[prev, e.a, a, false], [next, e.b, c, true]] as [Edge, Vec2, Vec2, boolean][]) {
        if (isSetBack(ctx, nb)) continue;
        const convex = flip ? e.t[0] * nb.n[0] + e.t[1] * nb.n[1] > 0.3 : nb.t[0] * e.n[0] + nb.t[1] * e.n[1] < -0.3;
        if (convex && nb.ctx.abut < 2) {
          if (G && !G.col) continue;
          if (!lod) { const k = flip ? e.len - 1.2 : 0; g.surf(clad, t.stone); g.box(f, k, skirt, -0.6, k + 1.2, H, 0, F_ALL & ~F_TOP & ~F_BOTTOM, 1); }
          continue;
        }
        g.surf({ mat: clad, color: t.stone, ao: 0.7 });
        const sf = frameBetween(q, r, ctx.skirtY); g.rect(sf, 0, 0, sf.len, top - ctx.skirtY); g.rect(frameBetween(r, q, ctx.skirtY), 0, 0, sf.len, top - ctx.skirtY);
      }
    }
  }
  if (part.holes.length) { g.surf(clad, t.stone, 0.8); for (const h of part.holes) g.walls(h, ctx.skirtY, top); }
  for (const q of fronts) if (q.kind === 'lobby') portal(t, q, slot, !!(site?.sign || site?.canopy) || b.parts.length > 1);
  if (G?.pier) namePier(t, G);
  entrance(t, site);
  return top;
}

/** Entrance lobbies alone, for a ground storey drawn elsewhere. */
export function portals(t: T, slot: number) {
  for (const q of t.ctx.frontages) if (q.part === t.part.index && q.kind === 'lobby') portal(t, q, slot, true);
}

/** Stone steps rising to the glazing, broken at each door. */
function steps(t: T, G: Ground, f: Frame, e: Edge, s0: number, s1: number, d: number) {
  const g = t.g, n = G.steps ?? 0, run = Math.min(0.4, (t.ctx.plan.recess - 1) / n);
  if (run < 0.2) return;
  let spans: [number, number][] = [[s0, s1]];
  for (const q of t.ctx.frontages) if (q.part === t.part.index && q.edge === e.i) {
    const m = q.s + q.doors[0].along;
    spans = spans.flatMap(([a, c]) => (m + 2.5 <= a || m - 2.5 >= c ? [[a, c]] : [[a, m - 2.5], [m + 2.5, c]].filter(([u, v]) => v - u > 1)) as [number, number][]);
  }
  for (const [a, c] of spans) for (let i = 0; i < n; i++) {
    g.surf({ mat: 'granite', scan: 'granite', color: shadeHex(G.clad, i % 2 ? 0.8 : 0.95) });
    g.box(f, a, -0.2, d - 0.2, c, (n - i) * 0.16, d + 0.5 + i * run, ALL5, 0.9);
  }
}

/** A broad stone pier at the end of the entrance front, carrying the name. */
function namePier(t: T, G: Ground) {
  const { g, ctx, part } = t, e = part.edges.find((q) => q.front);
  if (part.index !== ctx.b.main || !e || e.len < 16 || !isSetBack(ctx, e)) return;
  const f = frameOf(e, ctx.b.groundY), H = ctx.plan.height, w = Math.min(5, e.len * 0.15), s0 = e.len - w;
  g.surf({ mat: 'stone', scan: 'limestone', color: G.pier, glow: 0.12 });
  g.box(f, s0, -0.5, -ctx.plan.recess, e.len, H, 0.1, t.lod ? SHELL : F_ALL & ~F_TOP & ~F_BOTTOM, 0.9);
  if (t.lod) return;
  g.surf('paint', shadeHex(G.pier!, 0.75));
  for (let h = 1; h < H - 0.3; h += 1) g.rect(f, s0, h, e.len, h + 0.03, 0.11);
  if (G.name) g.sign(f, s0 + 0.4, H * 0.5, e.len - 0.4, H * 0.5 + 0.7, 0.13, { text: G.name, cutout: true, fg: '#e8c880', glow: 2.4, face: 'serif' });
  // planter at its foot
  g.surf('granite', '#3a3a3a'); g.box(f, s0 + 0.3, -0.3, 0.1, e.len - 0.3, 0.6, 0.9, ALL5, 0.9);
  for (let s = s0 + 0.8; s < e.len - 0.6; s += 1.1) { const q = at(f, s, 0.6, 0.5); shrub(t, q[0], q[1], q[2], 0.5); }
}

function column(t: T, f: Frame, len: number, e: Edge | undefined, sign?: Site['sign']) {
  const { g, p, lod, ctx } = t, H = ctx.plan.height, stone = t.style === 'framed' || t.cladding !== 'metal';
  const C = t.sv?.ground?.col, pitch = C?.pitch ?? 9;
  const w = C?.w ?? clamp(0.5 + ctx.b.h * 0.004, 0.6, 1.4);
  let marks: number[];
  if (len < 6) { if (!e || Math.floor(e.s0 / 8) === Math.floor((e.s0 + len) / 8)) return; marks = [len / 2]; }
  else { const k = Math.max(1, Math.round(len / pitch)); marks = Array.from({ length: k + (C && k > 1 ? 1 : 0) }, (_, i) => ((i + (k === 1 ? 0.5 : 0)) * len) / k); }
  const door = e ? ctx.frontages.filter((q) => q.part === t.part.index && q.edge === e.i).map((q) => q.s + q.width / 2) : [];
  for (let s of marks) {
    if (door.some((m) => Math.abs(m - s) < 2.6)) s += 4;
    if (C) {
      s = clamp(s, w / 2 + 0.05, len - w / 2);
      const d0 = -w - 0.1, G = t.sv!.ground!;
      g.surf({ mat: C.mat ?? 'paint', scan: C.mat && C.mat !== 'paint' ? G.scan : undefined, color: C.col, glow: G.hall ? 0.08 : 0 });
      if (C.round) { const q = at(f, s, 0, d0 + w / 2); g.cyl(q[0], f.y - 0.3, q[2], w / 2, H + 0.3, lod ? 6 : t.high ? 24 : 16, w / 2, false); continue; }
      // piers of an entrance run back toward the glazing and close off each bay
      const back = G.entry === 'piers' ? -ctx.plan.recess : d0;
      g.box(f, s - w / 2, -0.5, back, s + w / 2, H, -0.1, lod ? SHELL : F_ALL & ~F_TOP & ~F_BOTTOM, 0.85);
      if (!lod) { g.surf('paint', shadeHex(C.col, 0.7)); for (let h = 1.2; h < H - 0.5; h += 1.2) g.rect(f, s - w / 2, h, s + w / 2, h + 0.04, -0.09); }
      continue;
    }
    // keep the name board behind the colonnade in view
    if (sign && s > sign.s0 - w && s < sign.s1 + w) { s = sign.s1 + w; if (s > len - w) continue; }
    s = clamp(s, w / 2 + 0.1, len - w / 2);
    const d0 = -w - 0.15;
    const kind = (t.seed >>> 8) % 3;
    if (e && !stone && kind < 2 && calm(t)) {
      // pale coated round columns, the commonest kind in photos of tower bases
      const q = at(f, s, 0, d0 + w / 2);
      g.surf({ mat: 'paint', color: kind ? '#8e8e8c' : '#a6a6a2' }); g.cyl(q[0], f.y - 0.3, q[2], w / 2, H + 0.3, lod ? 6 : t.high ? 20 : 12, w / 2, false);
      if (!lod) { g.surf({ mat: 'granite', color: '#4a4a4a' }); g.cyl(q[0], f.y - 0.3, q[2], w / 2 + 0.04, 1.1, 12, w / 2 + 0.04, true); }
      continue;
    }
    if (stone || lod || kind === 2) {
      if (lod || stone) g.surf(stone ? t.cladding : 'metal', stone ? p.wall : '#a3a6a8'); else g.surf({ scan: 'granite-polished', color: t.stone });
      if (lod) g.box(f, s - w / 2, -0.5, d0, s + w / 2, H, -0.15, F_ALL & ~F_TOP & ~F_BOTTOM, 1);
      else bevelBox(g, f, s - w / 2, -0.5, d0, s + w / 2, H, -0.15, { bevel: 0.08, faces: F_ALL & ~F_TOP & ~F_BOTTOM, aoIn: 1 });
      if (!lod) { g.surf('granite', shadeHex(p.wall, 0.6)); g.box(f, s - w / 2 - 0.06, -0.5, d0 - 0.06, s + w / 2 + 0.06, 0.7, -0.09, F_ALL & ~F_BOTTOM, 1); g.box(f, s - w / 2 - 0.1, H - 0.6, d0 - 0.1, s + w / 2 + 0.1, H, -0.05, F_ALL & ~F_TOP, 0.9); }
    } else {
      const q = at(f, s, 0, d0 + w / 2);
      if (kind === 1) g.surf({ scan: 'bronze', color: '#7e6e5e' }); else g.surf({ mat: 'metal', scan: 'steel-brushed', color: '#a8abad' });
      g.cyl(q[0], f.y, q[2], w / 2, H, t.high ? 20 : 12, w / 2, false);
      g.surf('metal', '#4a4c4e'); g.cyl(q[0], f.y - 0.3, q[2], w / 2 + 0.06, 0.8, 12, w / 2 + 0.06, true); g.cyl(q[0], f.y + H - 0.5, q[2], w / 2 + 0.08, 0.5, 12, w / 2 + 0.08, false);
      if (t.high) closeOnly(ctx, () => { g.surf('metal', '#3a3c3e'); for (let h = 2; h < H - 1; h += 1.5) g.cyl(q[0], f.y + h, q[2], w / 2 + 0.012, 0.04, 20, w / 2 + 0.012, false); });
    }
  }
}

function label(t: T, text: string, f: Frame, mid: number, h: number, size: number, d: number, maxW: number, fg: string) {
  const w = Math.min(maxW, text.length * size * 0.6);
  if (w > 0.5 && size > 0.15) t.g.sign(f, mid - w / 2, h, mid + w / 2, h + size, d, { text, cutout: true, fg, glow: 2.4, face: 'sans' });
}

/** Full-height lobby glazing. Everything inside the opening is infill so interiors can open it. */
function portal(t: T, fr: Frontage, slot: number, signed: boolean) {
  const { g, ctx, lod } = t, f = frontageFrame(fr), o = fr.opening, dr = fr.doors[0];
  ctx.ownFrontage(fr);
  if (lod) return;
  const a = Math.max(o.from, dr.along - dr.width / 2), c = Math.min(o.to, dr.along + dr.width / 2), dh = Math.min(dr.height, o.top);
  const A = Math.max(o.from, a - 0.6), C = Math.min(o.to, c + 0.6), vd = 0.6;
  // glazing uses the wall's own frame so it continues the neighbouring wall
  const e = t.part.edges[fr.edge], W = subFrame(frameOf(e, f.y), 0, 0, -fr.recess), o0 = fr.s + o.from, o1 = fr.s + o.to;
  // a modelled room behind the central bays; the rest keeps shader glazing
  const G = t.sv?.ground, mid = fr.s + dr.along, flank = hasTenants(t) && o.top >= 3.4 && o1 - o0 >= 20;
  // long fronts keep a lobby around the door and let the rest to tenants
  const half = flank ? (o1 - o0 < 30 ? 5 : 8) : 16; let r0 = Math.max(o0, mid - half), r1 = Math.min(o1, mid + half);
  if (flank) { if (r0 - o0 < 5) r0 = o0; if (o1 - r1 < 5) r1 = o1; }
  const shop = !!t.ch?.shopfront, md = shop ? Math.max(fr.maxDepth, 4) : fr.maxDepth;
  const mirror = !!G && !G.hall && G.gain === undefined && (G.reflect ?? 0) > 2;
  const D = !mirror && r1 - r0 > 6 && o.top > 3 && (shop || (t.tier > 0 && lobbyTone(t).own) || left(t) > 1500 || (t.tier > 0 && t.route < 150 && ctx.b.parts.length <= 4)) ? roomDepth(t, W, r0, r1, Math.min(10, md)) : 0;
  g.beginInfill(fr.id, 'door');
  if (!D) panes(t, slot, W, fr.s + A, o.sill, fr.s + C, dh, -0.1, o.top);
  g.surf('metal', '#a0a4a8');
  for (const s of [A, (A + C) / 2, C]) g.box(f, s - 0.05, 0, -0.1, s + 0.05, dh, -0.02, SHELL);
  for (const s of [dr.along - 0.2, dr.along + 0.2]) g.box(f, s - 0.02, 0.8, 0, s + 0.02, 1.8, 0.05, SHELL);
  g.beginInfill(fr.id, 'glass');
  if (flank) {
    if (D) lobbyRoom(t, W, r0, r1, o.top, D, mid); else panes(t, slot, W, r0, 0, r1, o.top, -0.14, o.top);
    const F = subFrame(W, 0, 0, -0.2), seen = facesRoute(e);
    for (const [u, v] of [[o0, r0], [r1, o1]]) if (v - u > 1) tenantRun(t, { e, f: F, s0: u, s1: v, H: o.top, out: fr.recess > 1 ? Math.min(2, fr.recess - 0.6) : 1.2, rich: t.tier > 0, front: true, depth: (x, y, want) => (seen || e.front ? roomDepth(t, F, x, y, Math.min(want, md)) : 0) });
    g.surf('paint', '#4a4c4e'); for (const s of [r0, r1]) g.box(W, s - 0.1, 0, -0.4, s + 0.1, o.top, 0.15, SHELL);
    mullions(t, W, r0, 0, r1, o.top, -0.14, [fr.s + A - 0.1, fr.s + C + 0.1, dh + 0.5]);
  } else if (D) {
    lobbyRoom(t, W, r0, r1, o.top, D, mid);
    // the spans either side continue as full-height rooms
    let n = 0;
    for (const [u, v] of [[o0, r0], [r1, o1]]) {
      const k = Math.ceil((v - u) / 16), w = (v - u) / Math.max(1, k);
      for (let i = 0; i < k; i++) {
        const x0 = u + i * w, x1 = x0 + w, dd = w > 4 && n < (t.high ? 6 : 3) && (left(t) > 1500 || (t.tier > 0 && lobbyTone(t).own) || (n < 2 && t.tier > 0 && t.route < 80 && ctx.b.parts.length <= 4)) ? roomDepth(t, W, x0, x1, Math.min(7, md)) : 0;
        if (dd) lobbyWing(t, W, x0, x1, o.top, dd, n++ + fr.edge); else panes(t, slot, W, x0, 0, x1, o.top, -0.14, o.top);
      }
    }
    g.surf('paint', '#4a4c4e'); for (const s of [r0, r1]) g.box(W, s - 0.1, 0, -0.4, s + 0.1, o.top, 0.15, SHELL);
  } else panes(t, slot, W, o0, 0, o1, o.top, -0.14, o.top);
  if (!flank) mullions(t, W, o0, 0, o1, o.top, -0.14, [fr.s + A - 0.1, fr.s + C + 0.1, dh + 0.5]);
  // slim entrance frame under a thin canopy
  g.surf('metal', '#6e7274');
  bevelBox(g, f, A - 0.1, dh, -0.14, C + 0.1, dh + 0.22, vd, 0.03);
  for (const s of [A - 0.1, C]) bevelBox(g, f, s, 0, -0.14, s + 0.1, dh, vd, { bevel: 0.02, faces: SHELL });
  const reach = clamp(fr.recess - 0.4, 1.2, 2.6), cw = Math.min(1.5, A - o.from, o.to - C);
  g.surf('paint', G ? shadeHex(G.clad, 0.9) : '#8c8e8e'); bevelBox(g, f, A - Math.max(0.1, cw), dh + 0.22, -0.14, C + Math.max(0.1, cw), dh + 0.4, reach, 0.03);
  g.light(lampOf(t), 1.5, true); for (let s = A; s <= C + 0.01; s += (C - A) / 3) g.box(f, s - 0.12, dh + 0.2, reach * 0.6, s + 0.12, dh + 0.22, reach * 0.6 + 0.24, F_BOTTOM, 1);
  // directory plate beside the door
  if (o.to - C > 2) { g.surf('paint', '#3a3c3e'); g.box(f, C + 0.8, 1.2, -0.1, C + 1.5, 2.1, 0.12, ALL5); g.surf('paint', '#a8aaa8'); for (let h = 1.35; h < 2; h += 0.14) g.rect(f, C + 0.9, h, C + 1.35, h + 0.05, 0.125); }
  g.endInfill();
  g.spill.push({ pos: at(f, dr.along, 3, 1.5), dir: [f.nx * 0.45, -1, f.nz * 0.45], color: lobbyTone(t).warm < (G ? 0.35 : 0.1) ? '#dce8ff' : '#ffd8a8', intensity: 30, range: 14 });
  const nm = G?.pier ? '' : G?.name || fr.name || ctx.b.src.name || '';
  if (G?.beam && G.name && fr.recess > 0.5) {
    // on the outer beam, clear of the piers
    const sz = Math.min(0.5, G.beam * 0.5);
    label(t, G.name, frameOf(e, ctx.b.groundY), clamp(mid, 4, e.len - 4), ctx.plan.height - (G.beam + sz) / 2, sz, 0.1, Math.min(6, e.len - 2), '#f0f2f4');
  } else if (nm && nm.length < 40 && o.top - dh > 1.4 && !(D && t.ch?.feature === 'veil')) label(t, nm, f, dr.along, dh + 0.8, Math.min(signed ? 0.5 : 0.8, o.top - dh - 1), 0.2, Math.min(8, o.to - o.from - 1), '#dcd8cc');
}

function siteFor(t: T): Site | null {
  const { ctx, part, p } = t, b = ctx.b, fe = part.edges.find((e) => e.front) ?? part.edges[0];
  if (p.base === 'plain' || p.base === 'blank' || b.override?.base || !ctx.frontages.some((q) => q.part === part.index && q.kind === 'lobby' && q.edge === fe.i)) return null;
  return siteOf(b, part, fe, ctx.plan.height, ctx.plan.recess, rear(part, fe));
}

export function entrance(t: T, site = siteFor(t)) {
  if (!site) return;
  if (site.canopy) canopy(t, t.part.edges.find((e) => e.front) ?? t.part.edges[0], site.canopy, !site.sign);
  if (site.sign) monument(t, site.sign);
}

function monument(t: T, m: NonNullable<Site['sign']>) {
  const { g, lod } = t, f = frameOf(m.e, t.ctx.b.groundY), w = m.s1 - m.s0, h = clamp((w - 1) / (m.text.length * 0.5), 0.5, 0.9);
  g.surf({ mat: 'granite', color: '#1c1d1f', rough: -0.6 }); g.box(f, m.s0, -0.5, m.d - 0.5, m.s1, 0.55 + h + 0.35, m.d, ALL5 | F_BACK, 1);
  label(t, m.text, f, (m.s0 + m.s1) / 2, 0.72, h, m.d + 0.03, w - 0.8, '#ecebe6');
  if (lod) return;
  g.surf('concrete', '#3a3a3a'); g.box(f, m.s0 - 0.3, -0.5, m.d - 0.8, m.s1 + 0.3, 0.25, m.d + 0.6, ALL5 | F_BACK, 1);
  g.surf('foliage', GREEN[0], 0.85); g.box(f, m.s0 - 0.2, 0.25, m.d + 0.05, m.s1 + 0.2, 0.5, m.d + 0.55, ALL5 | F_BACK, 0.8);
}

function canopy(t: T, e: Edge, c: Canopy, named: boolean) {
  const { g, p, lod, ctx, part } = t, gy = ctx.b.groundY, H = ctx.plan.height, f = frameOf(e, gy);
  const { drop, hung, s0, s1, y, d0, depth, posts } = c, w = s1 - s0, th = drop ? 0.85 : 0.55;
  const col: Hex = t.style === 'framed' ? mixHex(p.trim, '#3a3836', 0.7) : '#484c50';
  g.surf('metal', col); g.box(f, s0, y, d0, s1, y + th, depth, hung ? ALL5 | F_BACK : ALL5, 0.9);
  if (!lod) { g.surf('paint', shadeHex(col, 1.5)); rail(g, f, s0, s1, [[y + th - 0.12, depth], [y + th - 0.12, depth + 0.06], [y + th, depth + 0.06], [y + th, depth]]); for (let s = s0 + 1.5; s < s1 - 1; s += 3) g.box(f, s - 0.08, y - 0.15, d0, s + 0.08, y, depth - 0.2, SHELL | F_BOTTOM); }
  const name = p.label.trim();
  if (named && name && !lod && name.length < 34) label(t, name, f, (s0 + s1) / 2, y + 0.07, th - 0.14, depth + 0.02, w - 2, '#ecebe6');
  g.surf({ mat: 'paint', color: '#c9c6bf', glow: 0.5 }); g.box(f, s0 + 0.3, y - 0.01, d0 + 0.2, s1 - 0.3, y, depth - 0.3, F_BOTTOM, 0.9);
  if (t.style === 'sunshade' || t.style === 'sky-garden') { g.surf('glass', p.glass); g.box(f, s0 + 0.5, y + th, Math.max(d0, 0) + 0.3, s1 - 0.5, y + th + 0.02, depth - 0.5, F_TOP); }
  if (hung && H - y > 0.5) { g.surf('metal', col); g.box(f, Math.max(0, s0 - 5), y, -0.9, Math.min(e.len, s1 + 5), y + th + 0.2, -0.05, F_ALL, 0.9); }
  if (posts) {
    for (const s of c.cols) {
      const q = at(f, s, 0, depth - 1); g.surf('metal', '#9a9c9e');
      if (lod) { g.block(q[0], gy - 0.5, q[2], 0.5, y + 0.5, 0.5); continue; }
      g.cyl(q[0], gy - 0.5, q[2], 0.25, y + 0.5, 10, 0.25, false);
      g.surf('granite', '#6f6c68'); g.box(f, s - 2, -0.5, depth - 1.8, s + 2, 0.45, depth - 0.2, ALL5 | F_BACK, 1);
      for (const o of [-1.2, 1.2]) { const r = at(f, s + o, 0.4, depth - 1); shrub(t, r[0], r[1], r[2], 0.65); }
    }
  } else if (!lod && depth > 2.5 && part.top > y + 4) {
    g.surf('metal', '#6a6d70');
    for (const s of [s0 + 1.2, s1 - 1.2]) g.beam(at(f, s, y + th, depth - 0.6), at(f, s, Math.min(y + th + (drop ? 4 : 2.5), part.top - 0.2), hung || y + th + 2.5 > H - 0.2 ? 0.05 : d0), drop ? 0.09 : 0.04, 4);
  }
  if (!lod) {
    g.light(WARM, 3); const k = Math.max(2, Math.round(w / 2.5));
    for (let i = 0; i < k; i++) for (const d of depth > 5 ? [depth * 0.3, depth * 0.7] : [depth * 0.5]) { const s = s0 + ((i + 0.5) * w) / k; g.box(f, s - 0.2, y - 0.03, d - 0.2, s + 0.2, y, d + 0.2, F_BOTTOM, 1); }
  }
}
