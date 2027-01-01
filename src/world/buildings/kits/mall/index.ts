// Shopping malls, convention halls, office podiums, strata malls and hawker centres.
import { farMass } from '../../core/baseline';
import { area, clamp, mixHex, simplify, obbCorners, shadeHex } from '../../core/geom';
import { defineKit } from '../../core/kit';
import type { BuildCtx } from '../../core/kit';
import { pitchedRoof } from '../../core/shapes';
import { frameBetween, frameOf } from '../../core/sink';
import type { Building, Edge, FrontageKind, GroundPlan, Material, Params, Part, Vec2 } from '../../core/types';
import { upperFacades } from './facade';
import { groundFloor } from './ground';
import { hallDims, hawkerHall } from './hawker';
import { marinaAdjust, marinaBuild, marinaPlan } from './marina';
import { buildPodium, farPodium, podiumAdjust, podiumCurated, podiumOf, podiumPlan, surveyOf } from './podium';
import { capHeight, isTrellis, roof, trellis } from './roof';
import { KNOBS, STYLES, isKnown, mallDefaults, knob, styleOf } from './styles';
import { Budget, V, coarse, round1, tenantNames, wmat } from './util';
import type { K, Look } from './util';

const weight = (p: Part) => { let s = 0; for (const e of p.edges) if (e.ctx.abut < p.top - 1) s += e.len * (p.onGround ? 1 : 0.5); return s * clamp((p.top - p.base) / 12, 0.3, 1.2) + 5; };

/** Single-spec stand-in for the mix of cladding and glazing. */
const mixed = (p: Params, style: string) => {
  const gz = knob(p, 'glaze');
  return style === 'clad' && p.pattern !== 'blank' ? {} : style === 'clad' ? { pattern: 'grid' as const, bay: 12, win: [clamp(gz * 0.9 + 0.1, 0.05, 0.9), 0.8] as [number, number], sill: 0.1, trim: p.wall, split: [4, 2] as [number, number], recess: 0.05, reflect: 1.4 }
    : style === 'granite' && p.pattern === 'arched' ? {} : style === 'granite' ? { pattern: 'grid' as const, bay: 12, win: [clamp(gz + 0.2, 0.15, 0.9), 0.65] as [number, number], sill: 0.18, trim: p.wall, split: [3, 2] as [number, number] }
    : style === 'atrium' ? { pattern: 'grid' as const, bay: 9, win: [clamp(gz, 0.2, 0.95), 0.85] as [number, number], sill: 0.08, trim: p.wall, split: [5, 2] as [number, number], recess: 0.05, reflect: 1.4 } : {};
};

function makeLook(ctx: BuildCtx, p: Params): Look {
  const style = styleOf(p.style), fl = round1(clamp(p.floor, 3, 8)), mat = wmat(p);
  const glow = p.glowMode === 'soffit' ? 'none' as const : p.glowMode;
  const base = { floor: fl, glowMode: glow, group: p.group, split: p.split };
  const feat = String(p.x.feature ?? 'none'), fittedLit = ctx.b.override?.lit !== undefined;
  // one lit state per glazed bay, so composed glazing never breaks into stepped holes
  const shopLit = fittedLit ? p.lit : 1;
  const gl = { ...base, lit: shopLit, zone: 8, emit: 0.85, panelVar: 0.25, continuous: true, mat: 'metal' as Material, bay: 4.5, win: [0.97, 0.88] as [number, number], sill: 0.06, recess: 0.04, split: [3, 2] as [number, number], group: 1, wall: shadeHex(p.wall, 0.7), trim: p.frame, reflect: 1.4, depth: 8, wobble: 0.2, blinds: 0, interior: p.interior === 'office' && !ctx.b.override?.interior ? 'lobby' as const : p.interior };
  const solidFloor = style === 'granite' ? 3 : style === 'tropical' ? 2.4 : style === 'strata' ? 6 : 3;
  const stripe = p.pattern === 'bands' && style === 'clad';
  // raising the wash origin to the foot of the upper facade keeps podiums readable at dusk
  const lead = ctx.b.parts[ctx.b.main], washY = ctx.b.groundY + Math.round(Math.min(p.gf, lead?.top ?? p.gf));
  const wash = glow === 'wash' ? { glow: shadeHex(p.glow, style === 'granite' ? 1 : 0.8), glowMode: 'wash' as const, groundY: washY, height: 30 } : { glowMode: glow };
  const main = stripe ? ctx.spec(p, { ...wash, pattern: 'bands', floor: 0.9, bay: 6, win: [0.98, 0.3], sill: 0.3, recess: 0, lit: 0, interior: 'dark', glass: shadeHex(p.wall, 0.85), reflect: 0.4 }) : p.pattern === 'blank' ? ctx.spec(p, { ...base, ...wash, floor: solidFloor, bay: Math.max(1.5, p.bay) }) : ctx.spec(p, { ...base, ...wash, lit: style === 'strata' ? p.lit : shopLit, zone: 6, depth: 7, blinds: style === 'strata' ? 0.25 : 0.1 });
  const solid = p.pattern === 'blank' || stripe ? main : ctx.spec(p, { ...base, ...wash, pattern: 'blank', bay: style === 'granite' ? 1.8 : 3, floor: solidFloor });
  const ov = ctx.b.override, fitGrid = p.pattern === 'grid' && (!!ov?.win || !!ov?.bay);
  const custom = style === 'atrium' && p.pattern !== 'blank' && (p.pattern !== 'grid' || fitGrid);
  const glass = custom ? (fitGrid ? ctx.spec(p, { ...base, pattern: 'grid', lit: shopLit, zone: 8, panelVar: 0.25, split: [3, 2], mat, depth: 8, blinds: 0.05, reflect: 1.3 }) : main) : ctx.spec(p, { ...gl, glowMode: glow === 'wash' ? 'none' : glow, pattern: 'grid', frameW: 1.2 });
  const lobby = style === 'hawker'
    ? ctx.spec(p, { ...gl, pattern: 'grid', floor: 4, interior: 'food', lit: 0.97, warm: p.warm, reflect: 0.5, depth: 4, glass: '#8a8070' })
    : ctx.spec(p, { ...gl, pattern: 'mullion', bay: 2.25, floor: round1(fl < 5.5 ? fl * 2 : fl), win: [0.97, 0.95], split: [1, fl < 5.5 ? 4 : 3], glowMode: 'none', interior: 'lobby', lit: 1, warm: 0.75, emit: 0.8, reflect: 1.3, depth: 14 });
  const fins = feat === 'screen' ? ctx.spec(p, { ...gl, pattern: 'grid', glass: p.accent, trim: '#c4d4c4', frame: p.accent, wall: p.accent, frit: 0.5, panelVar: 0.5, glowMode: 'none', reflect: 0.6, split: [3, 3] })
    : ctx.spec(p, { ...gl, glowMode: 'none', pattern: 'fins', bay: 1.8, split: [1, 2], frame: style === 'tropical' ? shadeHex(p.wall, 0.9) : p.frame, mat: 'metal' });
  const altCol = style === 'atrium' ? shadeHex(p.wall, 0.9) : style === 'clad' ? mixHex(p.wall, mat === 'stone' ? '#6e7478' : '#a89880', 0.45) : shadeHex(p.wall, 0.88);
  const altMat: Material = mat === 'metal' && style === 'clad' ? 'stone' : 'metal';
  const alt = feat === 'screen' || feat === 'band' ? solid : ctx.spec(p, { ...base, ...wash, pattern: 'blank', mat: altMat, wall: altCol, bay: 1.5, floor: 6 });
  const lit = ctx.spec(p, { ...base, pattern: 'blank', glowMode: 'soffit', glow: '#c8a888' });
  const soff = ({ clad: ['metal', '#9c9e9e'], atrium: ['metal', '#a8aaa8'], tropical: ['timber', '#8a6a4c'], strata: ['concrete', '#a29e96'], granite: ['stone', shadeHex(p.trim, 0.95)], hawker: ['concrete', '#a89e90'] } as Record<string, [Material, string]>)[style];
  const mix = ctx.lod > 0 ? ctx.spec(p, { ...base, ...mixed(p, style) }) : main;
  return { style, p, mat, feat, main, mix, solid, glass, lobby, alt, fins, lit, mainBay: p.pattern === 'blank' ? 0 : stripe ? 6 : p.bay, glassBay: custom ? p.bay : 4.5, altBay: 0, altCol, soffitMat: soff[0], soffit: soff[1] };
}

/** Parts of one building share a look unless a part carries its own override, so specs stay shared across build calls. */
function looks(ctx: BuildCtx) {
  const cache = new Map<string, Look>(), b = ctx.b, lead = b.parts[b.main].p.kit === 'mall' ? b.parts[b.main] : b.parts.find((q) => q.p.kit === 'mall')!;
  return (part: Part) => {
    const own = !!b.override?.parts?.[part.id] || part.p.style !== lead.p.style;
    const key = own ? `${part.p.style}${part.p.wall}${part.p.pattern}${part.p.mat}` : '';
    let l = cache.get(key);
    if (!l) { l = makeLook(ctx, own ? part.p : lead.p); cache.set(key, l); }
    return l;
  };
}

const exposed = (e: Edge) => !e.hole && e.ctx.abut < 2;
const active = (e: Edge) => exposed(e) && e.len >= 6 && (e.front || e.rank >= 0.6 || (e.ctx.roadClass >= 2 && e.ctx.road < (e.ctx.roadClass === 2 ? 30 : 60)));
// large complexes face plazas and the waterfront as well as roads
const open = (e: Edge, part: Part) => active(e) || (exposed(e) && e.len >= 30 && e.rank >= 0.3 && part.area > 1500);

function plan(b: Building, part: Part): GroundPlan {
  const P = podiumOf(b, part); if (P) return podiumPlan(b, part, P);
  const p = part.p, style = styleOf(p.style);
  if (style === 'hawker') {
    const d = hallDims(part, b.src.levels);
    // keep enough height above the open floor for core to treat it as a covered void
    return { height: clamp(Math.min(d.storeys === 2 ? 4 : d.eave, part.top - 0.8), 2.4, 6), recess: 0, edges: 'none', walkable: true, kind: 'food' };
  }
  if (p.x.feature === 'marina') { const m = marinaPlan(b, part); if (m) return m; }
  const height = part.top < p.gf + 2.5 ? part.top : p.gf;
  // bound the number of shop units on very large and fragmented footprints
  const grounds = b.parts.filter((q) => q.onGround && q.p.kit === 'mall' && q.top > 2.5);
  const minor = grounds.length - 1, cap = part.index === b.main || part === grounds.reduce((a, c) => (c.area > a.area ? c : a), part) ? (minor > 2 ? 18 : 24) : clamp(Math.floor(14 / Math.max(1, minor)), part.area > 1200 ? 4 : 0, 10);
  if (!cap) return { height, recess: 0, edges: 'none' };
  const cand = part.edges.filter((e) => open(e, part)).sort((a, c) => (c.front ? 1 : 0) - (a.front ? 1 : 0) || c.rank * Math.min(c.len, 60) - a.rank * Math.min(a.len, 60));
  let len = 0; for (const e of cand) len += e.len;
  let unit = clamp(len / cap, 8, 16);
  if (cand.length) unit = Math.max(unit, cand[0].len / cap);
  const allow = new Set<number>(); let n = 0;
  for (const e of cand) { const m = Math.max(1, Math.round(e.len / unit)); if (n && n + m > cap) continue; allow.add(e.i); n += m; }
  const recess = part.top < 7 || part.obb.hv < 8 ? 0 : p.arcade;
  // carry the walkway around curved and short connecting edges
  // deep undercrofts run only along long walls; wrapped around jogs they fold over themselves
  const deep = recess > 5;
  const walk = new Set(deep ? cand.filter((e) => e.len > recess * 5).map((e) => e.i) : allow);
  if (deep) for (const i of [...allow]) if (!walk.has(i)) allow.delete(i);
  if (recess > 0.5 && !deep) for (const e of cand.slice(0, 4)) walk.add(e.i);
  if (recess > 0.5 && !deep) for (let pass = 0; pass < 6; pass++) for (const e of part.edges) {
    const n = part.edges.length;
    if (!walk.has(e.i) && exposed(e) && e.len < 14 && (e.rank > 0.4 || e.ctx.roadClass >= 2) && (walk.has((e.i + 1) % n) || walk.has((e.i + n - 1) % n))) walk.add(e.i);
  }
  const kind = (e: Edge): FrontageKind | null => (!allow.has(e.i) ? null : e.front && part.index === b.main && e.len < 20 && style !== 'strata' ? 'lobby' : 'shop');
  return {
    height, recess, unit, kind, pier: 0.45,
    unitKind: (e, i, n) => (style !== 'strata' && n >= 3 && i === Math.floor(n / 2) && (e.front || e.rank > 0.7) ? 'lobby' : 'shop'),
    edges: (e) => !e.hole && walk.has(e.i), openingTop: clamp(height - (recess > 1 ? 2.3 : 1.6), 2.6, recess > 6 ? 5 : 4.2), depth: 10,
  };
}

function farRing(p: Vec2[], s: number): Vec2[] { const r = coarse(p, 8, s); return area(r) > area(p) * 0.7 ? r : simplify(p, Math.max(4, s * 0.08)); }

function far(ctx: BuildCtx) {
  const { g, b } = ctx;
  const ps = ctx.parts.length > 2 ? ctx.parts.slice().sort((a, c) => c.area * (c.top - c.base) - a.area * (a.top - a.base)).slice(0, 2) : ctx.parts;
  const lead = ps[0], p = lead.p, st = styleOf(p.style);
  if (st === 'hawker') {
    const d = hallDims(lead, b.src.levels), o = lead.obb;
    g.surf({ mat: 'paint', color: mixHex(p.wall, '#6a5a4a', 0.4), glow: 0.35 }); g.walls(obbCorners(o), ctx.skirtY, b.groundY + d.eave);
    const y = b.groundY + d.eave;
    pitchedRoof(ctx, o, y, d.ridge - d.eave, true, { mat: 'metal', color: p.roof }, { mat: 'plaster', color: p.wall }, 0);
    return;
  }
  // match the mix of cladding and glazing seen closer up
  const m = mixed(p, st), start = g.triCount;
  if (b.parts.length > 20) {
    // keep the tall lit pyramids of complexes such as Millenia Walk
    g.surf({ mat: 'metal', color: mixHex(p.roof, '#c8c8c4', 0.6), glow: 0.12 });
    for (const q of ctx.parts) { const rh = capHeight(q); if (rh > 6 && q.p.roofline === 'pyramidal' && !ps.includes(q)) { const r = obbCorners(q.obb); for (let i = 0; i < 4; i++) g.face3(V(r[i], q.y1 - rh), V(r[(i + 1) % 4], q.y1 - rh), V(q.obb.c, q.y1)); } }
  }
  for (const q of ps) {
    if (!q.onGround && q.top - q.base < 1.2 && q.area > 2500) { g.surf('metal', '#a9aaa8'); g.walls(obbCorners(q.obb), q.y0, q.y1); continue; }
    const panelled = !!m.pattern && ps.length === 1 && q.top - q.base > 12 && !/gable|hip/.test(q.p.roofline);
    const poly = q.poly.length > (panelled ? 6 : 8) ? (q.area / (4 * q.obb.hu * q.obb.hv) > 0.6 ? obbCorners(q.obb) : farRing(q.poly, q.obb.hu)) : q.poly;
    // one wide glazed panel per wall run keeps the clustered look of near facades
    const panels = panelled && poly.length <= 6;
    const slot = ctx.spec(p, panels ? { pattern: 'blank', bay: 6, glowMode: p.glowMode === 'soffit' ? 'none' : p.glowMode } : m);
    farMass(ctx, { ...q, poly, holes: [] }, slot);
    if (!panels) continue;
    g.facade(ctx.spec(p, { ...m, win: [0.97, 0.9], sill: 0.05, bay: 6, recess: 0 }));
    const share = clamp(knob(p, 'glaze') + 0.1, 0.15, 0.95);
    for (let i = 0; i < poly.length; i++) {
      const f = frameBetween(poly[i], poly[(i + 1) % poly.length], q.y0); if (f.len < 20) continue;
      const n = poly.length <= 4 && f.len > 70 && share < 0.7 ? 2 : 1, seg = f.len / n, w = seg * share, h = q.top - q.base;
      for (let j = 0; j < n && g.triCount - start < 40; j++) { const s0 = j * seg + (seg - w) * (0.25 + 0.5 * ((i * 0.618 + j * 0.4 + (b.seed % 7) * 0.3) % 1)); g.rect(f, s0, 0, s0 + w, h - 1, 0.6, [0, 0]); }
    }
  }
}

/** One-shell LOD1 for buildings whose outlines alone would exhaust the budget. */
function shell(k: K, part: Part, L: Look, maxV: number, featured = false) {
  const { g, ctx } = k, rh = capHeight(part), body = part.top - part.base, gy = ctx.b.groundY;
  const exact = featured && part.onGround && part.poly.length <= 70;
  const ring = exact ? part.poly : coarse(part.poly, maxV, part.obb.hu), holes = exact ? part.holes : [];
  const yTop = part.y1 - rh, y0 = part.onGround ? ctx.skirtY : part.y0, vb = part.onGround ? gy + ctx.plan.height : y0;
  const slot = part.src.mat === 'glass' ? L.glass : body < 3 ? L.solid : L.mix;
  if (exact && yTop - vb > 3.5) {
    const runs = part.edges.filter((q) => q.len > 24 && q.ctx.abut < part.top - 4).sort((a, c) => (c.front ? 1 : 0) - (a.front ? 1 : 0) || c.rank * c.len - a.rank * a.len).slice(0, 3);
    for (const e of part.edges) {
      if (e.ctx.abut >= part.top) continue;
      const f = frameOf(e, vb), dressed = runs.includes(e);
      g.facade(slot); g.rect(f, 0, y0 - vb, e.len, dressed ? 0 : yTop - vb, 0, [e.s0, 0]);
    }
    upperFacades({ ...k, bud: new Budget(g, 240) }, { ...part, edges: runs }, L, vb, yTop);
  } else if (body - rh > 0.5) { g.facade(slot); g.walls(ring, y0, yTop, 0, 1, 1, vb); for (const h of holes) g.walls(h, y0, yTop); }
  if (rh > 6 && !featured) { g.surf({ mat: 'metal', color: mixHex(part.p.roof, '#c8c8c4', 0.6), glow: ctx.b.parts.length > 20 ? 0.12 : 0 }); for (let i = 0; i < ring.length; i++) g.face3(V(ring[i], yTop), V(ring[(i + 1) % ring.length], yTop), V(part.obb.c, yTop + rh)); }
  else if (rh > 0.05) roof(k, { ...part, poly: ring, holes }, L, yTop, rh, true);
  else { g.surf('membrane', part.src.roofMat === 'grass' ? '#56663c' : part.p.roof); g.cap(ring, yTop, holes); }
}

export default defineKit({
  id: 'mall',
  styles: STYLES,
  knobs: KNOBS,
  customFar: true,
  defaults: mallDefaults,
  partKit(q, src) {
    if (q.count < 2) return null;
    if ((q.top > 60 && q.top - q.base > 40 && q.area < 6000) || (q.base > 8 && q.top > 55 && q.top - q.base > 15)) {
      const old = /peninsula|bras basah|fortune|people|international plaza|shaw house|orchid|shopping centre$/i.test(src.name ?? '') && !/raffles city/i.test(src.name ?? '');
      return old || (src.year && src.year < 1985) ? 'concrete' : 'glass';
    }
    // glazed office floors stacked over a retail podium
    const sp = src.parts[q.index];
    if (q.base >= 18 && q.top - q.base >= 14 && q.area < 2500 && !sp?.roofShape && (sp?.mat === 'glass' || /funan/i.test(src.name ?? ''))) return 'glass';
    return null;
  },
  plan,
  adjust(part, src, o) { marinaAdjust(part, src, o); podiumAdjust(part, src, o); },
  curated: (b) => podiumCurated(b) || (b.p.kit === 'mall' && b.parts.every((q) => q.p.kit === 'mall') && isKnown(b.src)),
  build(ctx) {
    if (!ctx.parts.length) return;
    if (ctx.parts.some((q) => q.p.x.feature === 'marina') && marinaBuild(ctx)) return;
    if (ctx.lod === 2) {
      const lead = ctx.parts.find((q) => q.index === ctx.b.main) ?? ctx.parts[0];
      if (!podiumOf(ctx.b, lead)) return far(ctx);
      for (const q of ctx.parts) { const P = podiumOf(ctx.b, q); if (P) farPodium(ctx, q, P); else if (q.top - q.base > 6 && q.area > 300) farMass(ctx, q); }
      return;
    }
    const { g, b } = ctx, near = ctx.lod === 0;
    let total = 0, mine = 0;
    const own = b.parts.filter((p) => p.p.kit === 'mall');
    for (const p of own) total += weight(p);
    for (const p of ctx.parts) mine += weight(p);
    const share = ctx.parts.length >= own.length ? 1 : Math.min(1, mine / (total || 1));
    const isMain = ctx.parts.some((p) => p.index === b.main);
    const hasOwnMain = b.parts[b.main]?.p.kit === 'mall';
    // leave room for storefronts and rooftop dressing
    const cap = (near ? 5200 : 520) * clamp(ctx.detail, 0.5, 1) * share - (near ? ctx.frontages.length * 30 : ctx.frontages.length * 2);
    const lead = ctx.parts.find((p) => p.index === b.main) ?? ctx.parts[0];
    const L0 = lead.p;
    const k: K = {
      ctx, g, near, bud: new Budget(g, Math.max(near ? 150 : 30, cap)), look: looks(ctx), seed: b.seed,
      media: isMain || !hasOwnMain ? Math.round(knob(L0, 'media')) : 0,
      labels: isMain || !hasOwnMain ? (b.src.area > 8000 ? 4 : 3) : lead.area > 2000 ? 1 : 0,
      text: near ? (styleOf(L0.style) === 'hawker' ? 24 : 8) : 0, roofs: isMain || !hasOwnMain ? 2 : lead.area > 1500 ? 1 : 0, signN: [], heavy: false, tenants: tenantNames(ctx), dress: false,
    };
    const parts = ctx.parts.length > 1 ? ctx.parts.slice().sort((a, c) => (c.index === b.main ? 1 : 0) - (a.index === b.main ? 1 : 0) || c.area - a.area) : ctx.parts;
    const many = parts.length > 12;
    let shellCost = 0; for (const q of own) shellCost += q.poly.length * 3 + 10;
    const heavy = !near && shellCost > 400;
    k.heavy = heavy;
    parts.forEach((part, i) => {
      const L = k.look(part); g.baseSlot = L.main;
      const P = podiumOf(b, part);
      if (P) {
        if (P.hidden) return;
        const surveyed = !!surveyOf(b.id, part.id), q = g.quality ?? 1;
        // tenants are drawn here, so this allowance replaces the storefront layer's
        const cap = near ? (surveyed ? 26000 : 15000) * clamp(ctx.detail, 0.6, 1.2) * (q < 0.7 ? 0.5 : q >= 1 ? 1.4 : 1) * (surveyed ? 1 : Math.max(0.4, share)) : 420 * Math.max(0.5, share);
        buildPodium(ctx, part, P, cap, surveyed ? 48 : 28);
        k.dress = part.index === b.main || i < 3 || surveyed;
        if (!P.plaza) { g.baseSlot = L.main; roof(k, part, L, part.y1, 0, false); }
        return;
      }
      if (L.style === 'hawker') return hawkerHall(k, part, L);
      if (isTrellis(k, part)) { trellis(k, part, L); return; }
      const body = part.top - part.base, rh = capHeight(part), yTop = part.y1 - rh;
      // deck registration must match between LODs, so it ignores the per-LOD triangle budget
      k.dress = part.index === b.main || i < 3;
      const basic = (many && i > 5) || part.area < 150 || part.obb.hv < 2.5 || body < 3 || (!isMain && hasOwnMain && part.area < 600 && !part.onGround);
      const simple = basic || (!near && part !== lead && (part.area < 1500 || body < 6));
      if (!part.onGround && body - rh < 0.5) return roof(k, part, L, part.y0, body, simple);
      if (!near && part === lead && (part.poly.length > 30 || (heavy && part.index !== b.main && hasOwnMain))) { shell(k, part, L, part.index === b.main ? 20 : 8, part.index === b.main); return; }
      if (heavy && part !== lead) { if (part.area > 400 || rh > 6) shell(k, part, L, rh > 6 ? 4 : clamp(Math.floor(40 / parts.length), 4, 8)); return; }
      let y0 = part.y0;
      if (part.onGround) {
        const H = ctx.plan.height;
        if (part !== lead) y0 = ctx.skirtY;
        else { groundFloor(k, part, L, Math.min(H, yTop - b.groundY)); y0 = b.groundY + H; }
      } else if (part.base > 0.5) {
        g.baseSlot = L.lit; g.surf({ mat: L.soffitMat, color: L.soffit, ao: 0.6 }); g.cap(part.poly, part.y0, part.holes, true); g.baseSlot = L.main;
      }
      if (yTop - y0 > 0.2) {
        if (simple) {
          const slot = part.src.mat === 'glass' ? L.glass : body < 3 ? L.solid : near ? (L.style === 'clad' ? L.solid : L.main) : L.mix;
          for (const e of part.edges) {
            const lo = Math.max(y0, b.groundY + e.ctx.abut - 0.3); if (lo >= yTop) continue;
            g.facade(slot); g.rect(frameOf(e, y0), 0, lo - y0, e.len, yTop - y0, 0, [e.s0, 0]);
          }
        } else upperFacades(k, part, L, y0, yTop);
      }
      if (!simple || near || k.dress || part.area > 400 || i < 8) roof(k, part, L, yTop, rh, rh > 0.05 || !k.dress ? simple : basic);
    });
  },
});
