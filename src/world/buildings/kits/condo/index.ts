import { farMass } from '../../core/baseline';
import { wallMaterial } from '../../core/facade';
import { area, centroid, clamp, distToRing, mixHex, obbCorners, offsetEdges, pointInPoly, safeInset, shadeHex, simplify } from '../../core/geom';
import { defineKit } from '../../core/kit';
import type { BuildCtx } from '../../core/kit';
import { basicMass, pitchedRoof, roofCap, underside } from '../../core/shapes';
import { F_BACK, F_FRONT, F_LEFT, F_RIGHT, frameBetween, frameOf } from '../../core/sink';
import type { Edge, Part, Vec2 } from '../../core/types';
import { FOLIAGE, dot, hash, makeSlots, num, str } from './common';
import type { Look } from './common';
import { allocate, blockersOf, emitRun, runs } from './facade';
import type { Run } from './facade';
import { baseOf, baseWall } from './entry';
import { allocateRelief, emitRelief, finishOf } from './relief';
import type { CloseBudget } from './relief';
import { facing, priority } from './routes';
import { DEEP_SKINS, deepSkin } from './skinrelief';
import { buildGround, carPark, clubhouse, condoPlan, decksOf, isClub, isPodium } from './ground';
import { buildRoof, crownOf, gardenDeck, sharedCrown } from './roof';
import { exposed, isBroad, nightOn, outerScreen, reshape, skinFace, skinOf, skyBreak, tiersOf, towerCrown } from './tower';
import type { Tower } from './tower';
import { bandRect, bandRing, panelWall, sliver, ventRect } from './walls';
import { KNOBS, STYLES, condoDefaults, estateSeed, isKnown, styleOf } from './styles';

const weight = (q: Part) => Math.sqrt(q.area) * (q.top - q.base + 6), weight0 = weight;

function makeLook(ctx: BuildCtx, part: Part, limit: number, rich = false): Look {
  const b = ctx.b, own = b.override?.parts?.[part.id];
  // Parts share one facade set unless a fitter singled them out.
  const shared = !own && b.p.kit === 'condo' && b.p.style === part.p.style && b.parts.length > 1;
  const p = shared ? b.p : part.p;
  const st = styleOf(p.style), seed = estateSeed(b.src) & 0xffff;
  const fh = clamp(p.floor, 2.7, 5), bay = clamp(p.bay, 2, 8);
  const rail = str(p, 'rail', 'glass');
  const wallM = p.mat === 'glass' ? 'concrete' : wallMaterial(p.mat);
  const g = ctx.g;
  const end = g.triCount + limit;
  return {
    ctx, part, p, st, lod: ctx.lod, wallM, trimM: p.mat === 'glass' ? 'paint' : wallM, railC: mixHex(p.glass, '#a9b8b8', 0.55),
    balc: clamp(num(p, 'balc', 1.8), 0, 3), share: clamp(num(p, 'balcShare', 0.4), 0, 1), rail, ac: num(p, 'ac', 0.6),
    green: num(p, 'green', 0.4), sky: Math.round(clamp(num(p, 'sky', 0), 0, 4)), fh, bay, seed, skin: skinOf(p, st, part),
    S: makeSlots(ctx, p, st, fh, bay, rail, rich), left: () => end - g.triCount, rich,
  };
}

function skyGarden(L: Look, y0: number, y1: number, ring: Part['poly']) {
  const { g } = L.ctx, { part, p } = L;
  if (L.lod || L.skin !== 'stack') return skyBreak(L, part.poly, ring, y0, y1, L.green, part.poly.length <= 10);
  g.facade(L.S.door); g.walls(ring, y0, y1, L.bay, 0.7, 0.45);
  g.surf(L.trimM, p.trim); g.cap(part.poly, y0, part.holes);
  g.surf({ mat: L.trimM, color: mixHex(p.trim, '#c9a27a', 0.4), ao: 0.6, glow: 0.5 }); g.cap(part.poly, y1, part.holes, true);
  g.surf(L.trimM, p.trim); g.sweep(part.poly, y0 - 0.3, [[0.25, 0], [0.25, 0.7]]);
  const n = part.edges.length;
  for (let i = 0; i < n; i++) {
    const e = part.edges[i];
    if (e.len < 5) continue;
    const f = frameOf(e, y0), k = Math.max(1, Math.round(e.len / 9));
    g.surf(L.trimM, shadeHex(p.trim, 0.95));
    for (let j = 0; j < k; j++) g.box(f, (j * e.len) / k + 0.2, 0, -0.9, (j * e.len) / k + 0.9, y1 - y0, -0.2, L.lod ? F_FRONT | F_LEFT : F_FRONT | F_LEFT | F_RIGHT | F_BACK, 0.7);
    if (L.green > 0.1) { g.surf('foliage', FOLIAGE[i % 4]); g.box(f, 1.2, 0, -1.3, e.len - 0.8, 1.3, -0.4, L.lod ? F_FRONT : F_FRONT | 16); }
  }
}

const over = (q: Part, o: Part, c: Vec2 = q.obb.c) => pointInPoly(c[0], c[1], o.poly) || o.holes.some((h) => pointInPoly(c[0], c[1], h));

/** Parts another kit draws above this podium get a support, since that kit may leave the gap open. */
function support(ctx: BuildCtx, pod: Part, p: Part['p']) {
  for (const o of ctx.b.parts) {
    const gap = o.y0 - pod.y1;
    if (o.onGround || o.p.kit === 'condo' || gap < 3 || gap > 30 || o.area < 200 || !over(o, pod)) continue;
    ctx.g.surf(gap > 12 ? 'glass' : 'concrete', gap > 12 ? shadeHex(o.p.glass, 0.8) : p.accent);
    ctx.g.loft(safeInset(o.poly, Math.min(6, gap * 0.35)), pod.y1, o.poly, o.y0 + 0.2);
  }
}

/** Carry a raised tower down to the podium below it. */
function stilts(L: Look) {
  const { g, b } = L.ctx, part = L.part;
  if (b.parts.length < 2) return;
  const c = pointInPoly(part.obb.c[0], part.obb.c[1], part.poly) ? part.obb.c : centroid(part.poly);
  let under = -1e9;
  for (const o of b.parts) if (o.index !== part.index && o.y1 <= part.y0 + 1 && o.y1 > under && over(part, o, c)) under = o.y1;
  const gap = part.y0 - under;
  if (gap < 1 || gap > 30) return;
  g.surf(L.trimM, shadeHex(L.p.trim, 0.9));
  if (gap < 3) { g.walls(part.poly, under, part.y0); return; }
  if (L.skin === 'wave') {
    // open planted terrace under the shaft
    const core = safeInset(part.poly, 5);
    g.facade(L.ctx.spec(L.p, { pattern: 'mullion', floor: gap, bay: 4, split: [2, 1], interior: 'lobby', lit: 0.5, emit: 0.5, glowMode: 'none' })); g.walls(core, under, part.y0, 4, 0.6, 0.4);
    const ring = safeInset(part.poly, 1);
    g.surf('paint', L.p.trim); for (const q of ring) g.block(q[0], under, q[1], 1.3, gap, 1.3, part.obb.u[0], part.obb.u[1], F_FRONT | F_BACK | F_LEFT | F_RIGHT);
    g.surf('foliage', FOLIAGE[1]); g.walls(safeInset(part.poly, 0.4), under, under + 1.8);
    return;
  }
  const core = safeInset(part.poly, Math.min(8, part.obb.hv * 0.6));
  g.facade(L.ctx.spec(L.p, { pattern: 'grid', floor: Math.round(clamp(gap / Math.max(1, Math.round(gap / 5)), 3, 8) * 2) / 2, bay: 4, win: [0.9, 0.85], sill: 0.05, group: 1, split: [2, 1], interior: 'lobby', lit: 0.5, emit: 0.5, glowMode: 'none' })); g.walls(core, under, part.y0, 4, 0.7, 0.45);
  const ring = safeInset(part.poly, 0.8);
  ring.forEach((q, i) => { if (ring.length < 12 || i % 3 === 0) g.block(q[0], under, q[1], 1.1, gap, 1.1, part.obb.u[0], part.obb.u[1], F_FRONT | F_BACK | F_LEFT | F_RIGHT); });
}

/** A thin slab mapped as its own building against a neighbour is that neighbour's facade. */
const isCladding = (b: BuildCtx['b'], q: Part) => b.parts.length === 1 && q.onGround && q.obb.hv < 1.3 && q.top > 15 && q.obb.hu > 6 && q.edges.some((e) => e.ctx.abut > 10);

function cladding(L: Look, close: CloseBudget) {
  const { ctx, part } = L, { g, b } = ctx, F = finishOf(L);
  const y = b.groundY + Math.min(ctx.plan.height || 4.5, 6), floors = Math.floor((part.y1 - y) / L.fh), top = y + floors * L.fh;
  const base = baseOf(L), budget = { left: 2500 };
  for (const e of part.edges) {
    const f = frameOf(e, ctx.skirtY), h = y - ctx.skirtY;
    if (e.ctx.abut > 3 && !e.ctx.exposed) { ventRect(ctx, L.p, f, 0, 0, f.len, h, base.stone.color!); continue; }
    if (e.len < 3.2) { g.surf(base.stone); g.rect(f, 0, 0, e.len, h); continue; }
    g.surf(base.plinth); g.rect(f, 0, 0, e.len, b.groundY - ctx.skirtY);
    baseWall(L, base, f, 0, e.len, b.groundY - ctx.skirtY, h, false, budget);
  }
  bandRing(ctx, L.p, part.poly, top, part.y1, F.wall, true);
  g.surf('membrane', '#7d7b76'); g.cap(part.poly, part.y1);
  const all = runs(L, y, top, y, 0, part.edges.map(() => -1e9)), shares = allocateRelief(L, F, all, L.left() - 200);
  for (const r of all) if (!emitRelief(L, F, r, shares.get(r), close)) emitRun(L, r);
}

function buildPart(L: Look, podiumish: boolean, close: CloseBudget = { left: 0 }) {
  const { ctx, part, p } = L, { g, b } = ctx;
  if (!L.lod || part.poly.length < 30) underside(ctx, part);
  const H = part.top - part.base;
  if (isClub(b, part) && part.onGround) return clubhouse(L);
  // sky bridges and very thin slabs
  if (!part.onGround && H < 6) {
    g.surf(L.trimM, p.trim); g.walls(part.poly, part.y0, part.y0 + H * 0.35);
    g.facade(L.S.door); g.walls(part.poly, part.y0 + H * 0.35, part.y1, 0);
    g.surf(part.src.roofMat === 'grass' ? 'grass' : 'membrane', part.src.roofMat === 'grass' ? '#5d6e40' : '#7d7b76'); g.cap(part.poly, part.y1, part.holes);
    return;
  }
  let y = part.y0;
  if (!part.onGround) stilts(L); else if (podiumish) support(ctx, part, p);
  const crown = podiumish ? { kind: 'flat', rh: 0 } : crownOf(part, H - (part.onGround ? ctx.plan.height : 0));
  let top = part.y1 - crown.rh;
  if (part.onGround) {
    if (top - b.groundY < ctx.plan.height - 0.05) return void basicMass(ctx, part, { slot: L.S.win, reliefUpTo: 0 });
    y = buildGround(L, top - (b.groundY + ctx.plan.height) < 0.5);
    if (!ctx.plan.walkable) for (const e of part.edges) if (e.ctx.abut >= ctx.plan.height && (!L.lod || e.ctx.exposed)) {
      const f = frameOf(e, ctx.skirtY);
      if (e.ctx.exposed && L.rich && e.len >= 1.2) { g.surf(L.wallM, p.wall); g.rect(f, 0, 0, e.len, b.groundY - ctx.skirtY); panelWall(ctx, f, 0, b.groundY - ctx.skirtY, e.len, y - ctx.skirtY, { mat: L.wallM, color: p.wall }, 0, { fixtures: true, budget: 200 }); }
      else if (e.len >= 2) ventRect(ctx, p, f, 0, 0, e.len, y - ctx.skirtY, p.wall, -0.02);
      else { g.surf(L.wallM, p.wall); g.rect(f, 0, 0, e.len, y - ctx.skirtY, -0.02); }
    }
    if (top - y < 2.2) {
      if (top - y > 0.01) { bandRing(ctx, p, part.poly, y, top, { mat: L.wallM, color: p.wall }, L.rich); for (const h of part.holes) bandRing(ctx, p, h, y, top, { mat: L.wallM, color: p.wall }, false); }
      return podiumish ? gardenDeck(L, Math.max(top, y)) : buildRoof(L, Math.max(top, y), crown.kind, crown.rh);
    }
  }
  if (podiumish) {
    if (hash(L.seed, 21) < 0.7 || L.st !== 'slab' || decksOf(L) > 0 || part.area > 2500) { carPark(L, y, top); gardenDeck(L, top); return; }
  }
  const decks = part.onGround && b.parts.length === 1 ? Math.min(decksOf(L), Math.floor((top - y) / 3.1 - 8)) : 0;
  if (decks > 0) { carPark(L, y, y + decks * 3.1); y += decks * 3.1; }

  // whole floors only; absorb the remainder in the podium edge or the parapet
  let floors = Math.max(1, Math.floor((top - y) / L.fh + 0.4));
  if (y + floors * L.fh > top + 0.05) {
    const extra = y + floors * L.fh - top;
    if (crown.rh - extra >= 1.5) { top += extra; crown.rh -= extra; } else if (floors > 1) floors--; else { top += extra; crown.kind = 'flat'; crown.rh = 0; }
  }
  const rem = top - y - floors * L.fh, blockers = blockersOf(L);
  let start = y;
  if (rem > 0.05 && crown.rh > 0) { top -= rem; crown.rh += rem; }
  else if (rem > 0.05) { bandRing(ctx, p, part.poly, y, y + rem, { mat: L.wallM, color: p.wall }, L.rich); for (const h of part.holes) bandRing(ctx, p, h, y, y + rem, { mat: L.wallM, color: p.wall }, false); start = y + rem; }

  // tiers separated by recessed sky gardens
  const inner = L.sky > 0 && floors >= 24 && !part.holes.length && part.obb.hv > 6 && part.poly.length <= 24 ? safeInset(part.poly, L.skin === 'screen' ? 3 : 2.5) : null;
  let tiers: [number, number][] = [];
  if (inner && area(inner) > part.area * 0.4) {
    tiers = tiersOf(ctx, part, start, L.fh, floors, L.sky);
  } else tiers.push([0, floors]);

  // Upper fifth of a tall shaft may step back.
  const back = setbackOf(L, floors), cut = start + (floors - back.n) * L.fh;
  const skin = L.skin !== 'stack';
  let roofL = L;
  if (back.n) {
    const last = tiers[tiers.length - 1], c = floors - back.n;
    if (c - last[0] < 4) back.n = 0;
    else {
      last[1] = c;
      g.surf('concrete', shadeHex(p.wall, 0.9)); g.cap(part.poly, cut);
      roofL = { ...L, part: reshape(part, back.ring) };
      const deco = decoBudget(L, back.n / floors);
      bodyOf(roofL, cut, top, start, tiers.length, deco, FREE);
    }
  }
  const screen = L.skin === 'screen' && !back.n;
  const scBudget = screen ? Math.min(L.left() * 0.45, L.lod ? 300 : 1500) : 0;
  if (screen) {
    let low = start; if (part.onGround) for (const e of part.edges) low = Math.max(low, b.groundY + e.ctx.abut * (e.ctx.abut < 40 ? 1 : 0));
    if (crown.kind === 'frame' || crown.kind === 'lattice') { g.surf('membrane', shadeHex(p.roof, 0.85)); g.cap(part.poly, top); }
    outerScreen(L, part.poly, low, top, crown.kind === 'frame' || crown.kind === 'lattice' ? crown.rh : 0, scBudget, tiers.length > 2 ? start + tiers[1][1] * L.fh : undefined);
  }
  const roof = () => {
    if (podiumish) gardenDeck(L, top);
    else if (!(screen && (crown.kind === 'frame' || crown.kind === 'lattice') && screenable(L))) buildRoof(roofL, top, crown.kind, crown.rh);
    if (!podiumish && crown.kind === 'flat' && p.glowMode === 'crown' && part.top > 60 && !part.covered.length) { g.light(p.glow, 0.7); g.sweep(part.poly, top - 0.7, [[0.2, 0], [0.2, 0.45]]); }
    if (!podiumish) edgeLights(L, part.poly, start, back.n ? cut : top);
  };
  if (skin) {
    const deco = decoBudget(L, 1 - back.n / floors);
    const tot = tiers.reduce((t, [a, c]) => t + c - a, 0);
    tiers.forEach(([a, c], i) => {
      const y1 = start + c * L.fh;
      if (inner && i < tiers.length - 1) skyGarden(L, y1, y1 + 2 * L.fh, inner);
    });
    const left = Math.max(0, Math.min(deco, L.left() - (L.lod ? (crown.rh > 0 && !screen ? 110 : 40) : 900)));
    const wt = (a: number, c: number, i: number) => (c - a) * (L.rich && i === 0 && tiers.length > 1 ? 2.5 : 1), tw = tiers.reduce((t, [a, c], i) => t + wt(a, c, i), 0) || tot;
    tiers.forEach(([a, c], i) => bodyOf(L, start + a * L.fh, start + c * L.fh, start, i, (left * wt(a, c, i)) / tw, blockers));
    return roof();
  }

  const all: Run[] = [];
  tiers.forEach(([a, c], i) => {
    const y0 = start + a * L.fh, y1 = start + c * L.fh;
    for (const r of runs(L, y0, y1, start, i % 2, blockers)) all.push(r);
    for (const e of part.holeEdges) {
      const f = frameOf(e, start); g.facade(L.S.win);
      const k = e.len > L.bay ? (Math.round(e.len / L.bay) * L.bay) / e.len : 1;
      g.rect(f, 0, y0 - start, e.len, y1 - start, 0, [e.len > L.bay ? 0 : e.s0, 0, k], 0.75, 1);
    }
    if (inner && i < tiers.length - 1) skyGarden(L, y1, y1 + 2 * L.fh, inner);
  });

  const reserve = 60 + part.poly.length * 14 + (crown.kind === 'frame' ? 500 : 350);
  const base = all.reduce((s, r) => s + r.mods.reduce((t, m) => t + (m.d > 0 ? (m.k === 'bal' ? 26 : 12) + m.n * (p.fins[1] > 0 ? 6 : 0) : 2 + (p.fins[1] > 0 ? 12 : 0)), 2), 0)
    + (ctx.frontages.length > 3 ? ctx.frontages.length * 60 : 0);
  if (L.rich) {
    for (const r of all) r.imp *= facing(r.e) * (r.e.front ? 1.8 : 1);
    const F = finishOf(L), shares = allocateRelief(L, F, all, L.left() - reserve - base * 0.5);
    all.sort((m, n) => n.imp - m.imp);
    for (const r of all) if (!emitRelief(L, F, r, shares.get(r), close)) emitRun(L, r);
    return roof();
  }
  if (L.lod === 0 && L.left() - reserve - base > 0) allocate(L, all, L.left() - reserve - base);
  else {
    // Keep projections only where affordable.
    let budget = L.left() - (L.lod ? 60 + part.poly.length * 6 : reserve + ctx.frontages.length * 60);
    const own = (r: Run) => r.mods.length * (L.lod ? 8 : 10 + (p.fins[1] > 0 ? 10 : 0));
    all.sort((m, n) => n.imp - m.imp);
    for (const r of all) {
      const cost = own(r);
      if (cost > budget) {
        if (r.e.len < 8 || r.mods.length < 2 || budget < 0) r.mods = r.e.len >= 3 && r.mods.length ? r.mods.slice(0, 1).map((m) => ({ ...m, k: 'win' as const, s0: 0, s1: r.e.len, d: 0, n: Math.max(1, Math.round(r.e.len / L.bay)) })) : [];
        else for (const m of r.mods) m.d = 0;
        budget -= r.mods.length * 2 + 2;
      } else budget -= cost;
    }
  }
  if (L.lod === 1) pilasters(L, all);
  for (const r of all) emitRun(L, r);
  roof();
}

const screenable = (L: Tower) => L.part.edges.some((e) => e.len > 12 && exposed(L.ctx, L.part, e.a, e.b));
const FREE: number[] = [];
/** Narrow full-height connector between twin waved shafts; left open so the shafts read apart. */
const isLink = (ctx: BuildCtx, q: Part) => str(ctx.b.p, 'skin', '') === 'wave' && !q.onGround && q.obb.hv < 3 && q.top - q.base > 30 && q.top < ctx.b.h * 0.8;
function partApart(ctx: BuildCtx, part: Part): Part {
  const link = ctx.b.parts.find((q) => isLink(ctx, q));
  if (!link || part.holes.length) return part;
  const d = part.edges.map((e) => (distToRing((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, link.poly) < 1.5 ? 1.5 : 0));
  if (!d.some(Boolean)) return part;
  const r = reshape(part, offsetEdges(part.poly, d));
  r.edges.forEach((e, i) => { if (d[i]) e.ctx = { ...e.ctx, abut: 0 }; });
  return r;
}
function decoBudget(L: Look, k: number) { if (L.rich && DEEP_SKINS.has(L.skin)) return Math.max(3000, L.left() - 900) * k; return Math.max(0, L.lod ? Math.min(1300, (L.left() - 100) * 0.97) : 3000) * k; }
function setbackOf(T: Tower, floors: number): { n: number; ring: Vec2[] } {
  const d = Math.min(num(T.p, 'setback', 0), T.part.obb.hv * 0.4);
  if (d <= 0.5 || floors < 16 || T.part.holes.length || T.part.covered.length || T.part.poly.length > 16) return { n: 0, ring: T.part.poly };
  // one-sided step keeps a flush face for variety
  const ring = offsetEdges(T.part.poly, T.part.edges.map((e) => (dot(e.n, T.part.obb.u) > 0.5 ? 0 : dot(e.n, T.part.obb.u) < -0.5 ? d * 1.6 : d * 0.6)));
  const A = area(ring);
  return A > T.part.area * 0.35 && A < T.part.area ? { n: Math.max(3, Math.round(floors * 0.2)), ring } : { n: 0, ring: T.part.poly };
}

/** One tier of a skinned shaft. */
function bodyOf(T: Tower, y0: number, y1: number, vb: number, tier: number, budget: number, blockers: number[]) {
  const { g, b } = T.ctx, es = T.part.edges, lo = (e: Edge) => Math.max(y0, e.ctx.exposed ? y0 : b.groundY + e.ctx.abut - (e.ctx.abut > 0 ? 0.3 : 99), (blockers[e.i] ?? -1e9) - 0.3);
  const rich = (T as Look).rich === true;
  const W = (e: Edge) => (e.len < 5 ? 0 : e.len * (e.front ? (T.skin === 'wave' ? 2.5 : 1.25) : 1) * (rich ? facing(e) : 1));
  // the Sail strip sits on the one edge nearest the middle of each long side
  const o = T.part.obb, mid = (e: Edge) => Math.abs(dot([(e.a[0] + e.b[0]) / 2 - o.c[0], (e.a[1] + e.b[1]) / 2 - o.c[1]], o.u));
  const spine = T.skin === 'sail' ? [1, -1].map((sg) => es.filter((e) => dot(e.n, o.v) * sg > 0.5 && e.len > 8).sort((m, q) => mid(m) - mid(q))[0]) : [];
  const tot = es.reduce((s, e) => s + (lo(e) < y1 - 0.3 ? W(e) : 0), 0) || 1;
  const K = T.skin === 'stack' ? { ...T, skin: T.st === 'luxury' ? 'curtain' : 'ribs' } : T;
  for (const e of es) {
    const l = lo(e);
    if (e.ctx.abut > 0 && !T.lod && !e.ctx.exposed) { const k = (Math.max(1, Math.round(e.len / T.bay)) * T.bay) / e.len; g.facade(T.ctx.spec(T.p, { floor: T.fh, bay: T.bay, glowMode: 'none', autoRelief: false })); g.rect(frameOf(e, y0), 0, 0, e.len, Math.min(y1, b.groundY + e.ctx.abut) - y0, -0.02, [0, y0 - vb, k]); }
    if (l >= y1 - 0.3) continue;
    const face = { f: frameOf(e, vb), lo: l - vb, hi: y1 - vb, i: e.i, s0: e.s0, broad: T.skin === 'sail' ? spine.includes(e) : isBroad(T.part, e.n, e.len), tier, d: 0 };
    if (!(rich && deepSkin(K as Look, face, (budget * W(e)) / tot))) skinFace(K, face, (budget * W(e)) / tot);
  }
  if (T.part.holes.length) { g.facade(T.ctx.spec(T.p, { floor: T.fh, glowMode: 'none' })); for (const h of T.part.holes) g.walls(h, y0, y1, 0, 1, 1, vb); }
}

/** Lit corners for `edges`, readable from afar. */
function edgeLights(T: Tower, ring: Vec2[], y0: number, y1: number) {
  if (T.p.glowMode !== 'edges' || y1 - y0 < 20) return;
  T.ctx.g.light(T.p.glow, 1);
  const w = T.lod === 2 ? 1 : 0.5;
  ring.forEach((a, i) => { const f = frameBetween(a, ring[(i + 1) % ring.length], y0); if (f.len > 10 && i % 2 === 0) T.ctx.g.rect(f, 0, 0, w, y1 - y0, 0.3); });
}

/** Full-height trims and fins at LOD1 so balcony columns keep their rhythm. */
function pilasters(L: Look, rs: Run[]) {
  const p = L.p, g = L.ctx.g;
  if ((L.st !== 'luxury' && L.st !== 'modern') || L.part.top < 50) return;
  let n = Math.min(40, Math.floor(L.left() * 0.12 / 2));
  g.surf(L.st === 'luxury' ? 'metal' : 'paint', L.st === 'luxury' ? p.frame : p.trim);
  for (const r of rs.slice().sort((a, b) => b.imp * b.e.len - a.imp * a.e.len)) {
    if (r.mods.length < 2 || r.e.len < 12) continue;
    for (const m of r.mods) {
      if (n <= 0) return;
      const deep = m.k === 'bal' ? m.d : p.fins[1] > 0 && m.d >= 0 ? m.d + p.fins[1] : 0;
      if (!deep) continue;
      const w = 0.35;
      if (m.k === 'bal') { g.rect(r.f, m.s0, r.lo, m.s0 + w * 2, r.hi, deep + 0.08); n--; }
      else { const k = Math.max(1, Math.floor(m.n / 2)); for (let j = 0; j < k && n > 0; j++, n--) { const s = m.s0 + ((m.s1 - m.s0) * (j + 0.5)) / k; g.rect(r.f, s - w, r.lo, s + w, r.hi, deep); } }
    }
  }
}

/** Plain mass on a simplified outline, for LOD2 and for outlines too dense for their LOD1 budget. */
function coarse(ctx: BuildCtx, part: Part, slot: number, tol: number, boxy: number) {
  const p = part.p, c = crownOf(part, part.top - part.base), tiled = c.kind === 'tiled', o = part.obb;
  const fill = part.area / (4 * o.hu * o.hv), k = Math.min(1, 0.3 + 0.7 * Math.sqrt(fill));
  let poly = simplify(part.poly, tol);
  if (part.poly.length > 8 && (fill > boxy || poly.length > 16)) poly = obbCorners({ ...o, hu: o.hu * k, hv: o.hv * k });
  if (!part.onGround) underside(ctx, { ...part, poly, holes: [] });
  if (tiled && fill < 0.75) {
    // Follow the outline; a box hip would overhang L-shaped plans.
    ctx.g.facade(slot); ctx.g.walls(poly, part.onGround ? ctx.skirtY : part.y0, part.y1 - c.rh, 0, 1, 1, part.y0);
    ctx.g.surf('clay', p.roof); ctx.g.cap(poly, part.y1 - c.rh);
    const k2 = 0.6 * Math.min(1, fill + 0.2), at = pointInPoly(o.c[0], o.c[1], poly) ? o.c : centroid(poly);
    pitchedRoof(ctx, { c: at, u: o.u, v: o.v, hu: o.hu * k2, hv: o.hv * k2 }, part.y1 - c.rh, c.rh, true, { mat: 'clay', color: p.roof }, { color: p.wall }, 0);
    return;
  }
  farMass(ctx, { ...part, poly, holes: poly === part.poly ? part.holes : [], p: { ...p, roofline: tiled ? 'hip' : 'flat', roofH: tiled ? c.rh : 0, roofMat: tiled ? (p.roofMat === 'membrane' ? 'clay' : p.roofMat) : p.roofMat === 'clay' ? 'membrane' : p.roofMat, roof: !tiled && p.roofMat === 'clay' ? '#85827b' : p.roof } }, slot);
}

function outline(part: Part, max: number, tol: number): Vec2[] {
  let poly = part.poly;
  for (let t = tol; poly.length > max && t < 40; t *= 1.5) poly = simplify(part.poly, t);
  const o = part.obb, fill = part.area / (4 * o.hu * o.hv);
  if (poly.length > max || poly.length < 3) { const k = Math.min(1, 0.3 + 0.7 * Math.sqrt(fill)); poly = obbCorners({ ...o, hu: o.hu * k, hv: o.hv * k }); }
  return poly;
}

/** LOD2 tower: keeps tiers, setback, skin rhythm, crown and its glow within `budget` triangles. */
function farTower(T0: Tower, poly: Vec2[], budget: number, slot: number) {
  const part = poly === T0.part.poly ? T0.part : reshape(T0.part, poly), T = { ...T0, part };
  const { ctx, p, fh } = T, g = ctx.g, end = g.triCount + budget, b = ctx.b, n = poly.length;
  const H = part.top - part.base, gh = p.gf > 0 ? Math.min(ctx.plan.height || p.gf, 8) : 0;
  const crown = crownOf(T0.part, H - (part.onGround ? gh : 0));
  let y0 = part.onGround ? ctx.skirtY : part.y0;
  const vb = part.onGround ? b.groundY + gh : part.y0;
  if (!part.onGround) {
    underside(ctx, { ...part, holes: [] });
    // close gaps above a podium
    for (const o of b.parts) if (o.index !== part.index && o.y1 < part.y0 - 0.5 && part.y0 - o.y1 < 30 && over(part, o)) y0 = Math.max(y0 === part.y0 ? -1e9 : y0, o.y1);
    if (y0 < part.y0 && T.skin !== 'wave') { g.surf('concrete', shadeHex(p.trim, 0.8)); g.walls(safeInset(poly, 4), y0, part.y0); y0 = part.y0; }
  }
  let top = part.y1 - crown.rh;
  const floors = Math.max(1, Math.floor((top - vb) / fh + 0.4));
  if (crown.rh > 0 && part.y1 - vb - floors * fh > 1) { top = vb + floors * fh; crown.rh = part.y1 - top; }
  let tiers = n <= 8 && part.obb.hv > 6 && num(p, 'sky', 0) > 0 ? tiersOf(ctx, part, vb, fh, floors, Math.round(clamp(num(p, 'sky', 0), 0, 4))) : [[0, floors] as [number, number]];
  if ((tiers.length - 1) * n * 6 > budget * (T.skin === 'stack' ? 0.6 : 1.2)) tiers = [[0, floors]];
  const screen = T.skin === 'screen' && screenable(T), latt = screen && (crown.kind === 'frame' || crown.kind === 'lattice');
  const back = setbackOf(T, floors), last = tiers[tiers.length - 1], c = floors - back.n;
  let roofT = T, bodyTop = top;
  if (back.n && !screen && c - last[0] >= 4) {
    last[1] = c; bodyTop = vb + c * fh; roofT = { ...T, part: reshape(part, back.ring) };
    g.surf('concrete', shadeHex(p.wall, 0.9)); g.cap(poly, bodyTop);
    if (T.skin === 'stack') { g.facade(slot); g.walls(back.ring, bodyTop, top, 0, 1, 1, vb); } else bodyOf(roofT, bodyTop, top, vb, tiers.length, 0, FREE);
  }
  if (screen) { if (latt) { g.surf('membrane', shadeHex(p.roof, 0.85)); g.cap(poly, top); } outerScreen(T, poly, vb, top, latt ? crown.rh : 0, budget * 0.35); }
  if (!latt) {
    if (sharedCrown(roofT, crown.kind) || (crown.kind === 'pergola' && part.top > 60)) towerCrown(roofT, crown.kind === 'pergola' ? 'frame' : crown.kind, roofT.part.poly, top, crown.rh, budget > 120 ? 50 : 30);
    else {
      if (crown.kind === 'generic') roofCap(ctx, { ...roofT.part, holes: [] }, top, crown.rh, slot);
      else { g.surf('membrane', p.roofMat === 'clay' ? '#85827b' : p.roof); g.cap(roofT.part.poly, top); }
      if (crown.kind === 'frame') { const o = obbCorners({ ...part.obb, hu: part.obb.hu * 0.6, hv: part.obb.hv * 0.6 }); g.surf('paint', p.trim); g.prism(o, top, top + crown.rh); if (nightOn(p)) { g.light(p.glow, 2); g.sweep(o, top + crown.rh - 1, [[0.15, 0], [0.15, 0.9]]); } }
      else if (p.glowMode === 'crown') { g.light(p.glow, 0.8); g.sweep(roofT.part.poly, top - 1.2, [[0.2, 0], [0.2, 1.1]]); }
    }
  }
  edgeLights(T, poly, vb, bodyTop);
  if (tiers.length > 1) { const inner = safeInset(poly, T.skin === 'screen' ? 3 : 2.5); tiers.slice(0, -1).forEach(([, e]) => skyBreak(T, poly, inner, vb + e * fh, vb + (e + 2) * fh, 0, budget > 170 && n <= 6)); }
  const tot = tiers.reduce((s, [a, e]) => s + e - a, 0), deco = Math.max(0, end - g.triCount - n * 2 * tiers.length - 4);
  if (T.skin === 'stack') {
    tiers.forEach(([a, e], i) => {
      const lo = i ? vb + a * fh : y0, hi = i === tiers.length - 1 && bodyTop === top ? top : vb + e * fh;
      g.facade(slot); g.walls(poly, lo, hi, 0, 1, 1, vb);
      // colour zones of the balcony columns
      if (deco / tiers.length > 8 && (T.st === 'modern' || T.st === 'luxury')) {
        g.surf('paint', T.st === 'luxury' ? p.trim : p.accent);
        for (const ed of part.edges) if (ed.len > 12) { const f = frameOf(ed, lo), s = ed.len * (0.2 + 0.4 * hash(T.seed, ed.i)); g.rect(f, s, 0, s + Math.min(4, ed.len * 0.18), hi - lo, 0.25); }
      }
    });
    return;
  }
  if (y0 < vb) { g.surf({ mat: 'glass', color: '#4a4a46', glow: 0.3 }); g.walls(poly, y0, vb); }
  tiers.forEach(([a, e], i) => bodyOf(T, vb + a * fh, i === tiers.length - 1 && bodyTop === top ? top : vb + e * fh, vb, i, (deco * (e - a)) / tot, FREE));
}

function far(ctx: BuildCtx) {
  const parts = ctx.parts.slice().sort((a, c) => weight(c) - weight(a));
  const H = ctx.b.h, tall = H > 60 && styleOf(parts[0]?.p.style ?? '') !== 'lowrise';
  const keep = parts.filter((q, i) => !(i > 4 || (i && (q.area < 100 || q.top - q.base < 8 || weight(q) < weight(parts[0]) * 0.15)))).slice(0, tall ? 4 : 5);
  const isT = (q: Part) => tall && q.top > 60 && q.top - q.base > 35 && q.obb.hv > 4 && crownOf(q, q.top - q.base).kind !== 'tiled';
  const allow = clamp(60 + (H - 60) * 1.0, 60, 190) * Math.max(0.8, ctx.detail) * clamp(ctx.parts.reduce((s, q) => s + weight(q), 0) / (ctx.b.parts.reduce((s, q) => s + weight(q), 0) || 1), 0.7, 1);
  const wsum = keep.reduce((s, q) => s + (isT(q) ? weight(q) : 0), 0) || 1;
  let slot = -1, k0: Part | null = null;
  keep.forEach((part) => {
    const p = part.p, share = num(p, 'balcShare', 0.4), st = styleOf(p.style);
    // Average the mixed strips into one pattern.
    if (!k0 || (k0.p.wall !== p.wall && ctx.b.override?.parts?.[part.id])) {
      k0 = part;
      slot = ctx.spec(p, st === 'luxury' ? { wall: mixHex(p.wall, p.trim, 0.5), win: [0.92, 0.8], lit: p.lit * 0.8, reflect: 1.5, panelVar: 0.45, glowMode: p.glowMode === 'bands' ? 'bands' : 'none' } : { pattern: share > 0.45 ? 'balcony' : p.pattern, win: [clamp(p.win[0] + share * 0.35, 0.3, 0.95), clamp(p.win[1] + share * 0.4, 0.3, 0.9)], wall: mixHex(p.wall, p.accent, st === 'modern' ? 0.3 : 0.15), glowMode: 'none', lit: share > 0.45 ? p.lit * 0.8 : p.lit });
    }
    if (isT(part)) {
      const bud = (allow * weight(part)) / wsum, T: Tower = { ctx, part, p, st, skin: skinOf(p, st, part), fh: clamp(p.floor, 2.7, 5), bay: clamp(p.bay, 2, 8), seed: estateSeed(ctx.b.src) & 0xffff, lod: 2, share };
      const o = part.obb, fill = part.area / (4 * o.hu * o.hv);
      const poly = part.poly.length <= (bud < 130 ? 4 : 6) ? part.poly : fill > 0.8 && bud < 160 ? obbCorners({ ...o, hu: o.hu * Math.sqrt(fill), hv: o.hv * Math.sqrt(fill) }) : outline(part, bud < 120 ? 6 : 8, 2.2);
      if (bud > 30 || st !== 'classic') { farTower(T, poly, bud, slot); return; }
    }
    if (tall && part.onGround && part.top < 45 && H > 100) {
      const q = outline(part, 8, 3);
      support(ctx, part, p);
      ctx.g.facade(ctx.spec(p, { pattern: 'ribbon', mat: 'concrete', wall: mixHex(p.accent, p.wall, 0.5), win: [0.98, 0.4], floor: 4, bay: 8, lit: 0.4, glowMode: 'none' })); ctx.g.walls(q, ctx.skirtY, part.y1, 0, 1, 1, part.y0);
      ctx.g.surf('membrane', '#6f6e66'); ctx.g.cap(q, part.y1);
      return;
    }
    coarse(ctx, part, slot, Math.max(2.5, part.obb.hv * 0.3), 0.7);
  });
}

const deepOn = (ctx: BuildCtx) => ctx.lod === 0 && (ctx.g.quality ?? 0.8) >= 0.8;

/** Triangle allowance for a whole building. */
export function allowance(ctx: BuildCtx) {
  const h = ctx.b.h, A = ctx.b.src.area;
  const k = clamp((h - 70) / 130, 0, 1.15);
  if (deepOn(ctx)) {
    const q = ctx.g.quality ?? 0.8, size = A < 200 && h < 16 ? 3000 : h < 22 ? 6000 : 12000 + 12000 * k + clamp((A - 1200) * 3, 0, 8000);
    // buildings seen from the routes get the larger share
    return size * (0.7 + 0.5 * priority(ctx.b.src.c)) * q * 1.25 * clamp(ctx.detail / q, 0.7, 1);
  }
  const size = ctx.lod === 0 ? (A < 200 && h < 16 ? 1800 : h < 22 ? 3500 : 4700 + 9500 * k) : Math.min(/stagger|wave/.test(str(ctx.b.p, 'skin', 'auto')) ? 1450 : 1300, 450 + 1000 * k + Math.min(300, ctx.b.parts.length * 30));
  return size * (ctx.lod === 0 ? ctx.detail : Math.max(0.7, ctx.detail));
}

export default defineKit({
  id: 'condo', styles: STYLES, knobs: KNOBS, defaults: condoDefaults, plan: condoPlan, customFar: true, curated: (b) => isKnown(b.src),
  // office slabs that share a site with a residential tower
  partKit: (q, s) => (/UIC Building/i.test(s.parts[q.index]?.name ?? '') ? 'glass' : null),
  build(ctx) {
    if (ctx.lod === 2) return far(ctx);
    // Skinned towers take most of a complex's allowance from its podium and neighbours.
    const hero = str(ctx.b.p, 'skin', 'auto') === 'wave';
    const rich = deepOn(ctx);
    // thin cladding slabs and podiums need less of the relief budget than the shafts
    const share = (q: Part) => (!rich || isCladding(ctx.b, q) ? 1 : q.area < 28 || q.obb.hv < 1.3 ? 0.05 : isPodium(ctx.b, q) ? 0.6 : 1);
    const weight = (q: Part) => (hero && (q.top < 60 || q.p.kit !== 'condo') ? 0.4 : 1) * share(q) * weight0(q);
    const total = ctx.b.parts.reduce((s, q) => s + weight(q), 0) || 1, allow = allowance(ctx);
    const close = { left: (9000 + 7000 * priority(ctx.b.src.c)) * (ctx.g.quality ?? 0.8) };
    // Larger parts first so leftovers flow down.
    const mine = ctx.parts.reduce((s, q) => s + weight(q), 0);
    const end = ctx.g.triCount + (allow * mine) / total;
    const order = ctx.parts.slice().sort((a, c) => weight(c) - weight(a));
    let leftW = mine;
    for (const part of order) {
      const w = weight(part), lim = ((end - ctx.g.triCount) * w) / (leftW || 1); leftW -= w;
      if (isLink(ctx, part)) continue;
      if (rich && isCladding(ctx.b, part)) { cladding(makeLook(ctx, part, lim, true), close); continue; }
      if (part.area < 28 || part.obb.hv < 1.3) {
        // A thin cladding slab on a tower would hide its facade behind a blank face.
        if (part.top - part.base > 30 && ctx.b.parts.some((o) => o.index !== part.index && o.area > 150 && o.top > part.top - 5 && distToRing(part.obb.c[0], part.obb.c[1], o.poly) < 2.5)) continue;
        const q = part.p; underside(ctx, part);
        sliver(ctx, part, { mat: part.p.mat === 'glass' ? 'concrete' : wallMaterial(q.mat), color: q.mat === 'glass' ? q.accent : q.wall }, rich); continue;
      }
      let L = makeLook(ctx, part, lim, rich);
      if (L.skin === 'wave' && ctx.b.parts.length > 1) L = { ...L, part: partApart(ctx, part) };
      if (ctx.lod === 1 && part.poly.length > 12 && (lim < part.poly.length * 10 || (part.poly.length > 24 && part.top > 50 && L.st !== 'classic'))) {
        for (const fr of ctx.frontages) if (fr.part === part.index) ctx.ownFrontage(fr);
        if (part.top > 50 && lim > 250 && L.st !== 'lowrise') {
          // Dense sawtooth outlines: keep the full build on a simpler ring.
          L = makeLook(ctx, reshape(part, outline(part, lim > 600 ? 14 : 8, 1.2)), lim);
        } else {
          if (L.st === 'modern' || L.st === 'luxury') { const q = outline(part, 8, 1.5); if (part.top > 40 && crownOf(part, part.top - part.base).kind !== 'tiled') { farTower({ ...L, lod: 2 }, q, Math.max(40, lim), L.share > 0.45 ? L.S.balc : L.S.win); continue; } }
          coarse(ctx, part, L.share > 0.45 ? L.S.balc : L.S.win, 1.5, 2); continue;
        }
      }
      buildPart(L, isPodium(ctx.b, part), close);
    }
  },
});
