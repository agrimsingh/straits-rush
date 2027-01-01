import { calibPlan } from './calib-model';
import { BASE_PARAMS, OSM_MAT, OSM_ROOF, classify, tame } from './classify';
import { Rng, area, offsetEdges, bearingOf, clamp, hashStr, headingOf, obb, orient, pointInPoly, rayRing, safeInset } from './geom';
import type { Kit } from './kit';
import { KIT_IDS } from './types';
import type { Building, Edge, EdgeCtx, Frontage, FrontageKind, GroundPlan, KitId, NameSource, Names, Override, Params, Part, Place, SrcBuilding, SrcPart, Vec2 } from './types';

export type Kits = Record<KitId, Kit>;
const NOCTX: EdgeCtx = { abut: 0, road: 99, roadClass: 0, street: null };

function apply(base: Params, o: Partial<Params>): Params {
  const r: any = { ...base, x: { ...base.x } };
  for (const k in BASE_PARAMS) if (k !== 'x' && (o as any)[k] !== undefined) r[k] = (o as any)[k];
  if (o.x) Object.assign(r.x, o.x);
  if (o.roofline && o.roofH === undefined && !r.roofH && !/flat|parapet|pediment/.test(o.roofline)) r.roofH = 4;
  return r as Params;
}

function finish(p: Params, h: number, kit: Kit, floorsGiven: boolean, floorGiven: boolean): Params {
  p.gf = clamp(p.gf, 2.4, Math.max(2.4, h));
  p.floor = clamp(p.floor, 2.4, 12); p.bay = clamp(p.bay, 0.8, 30);
  const body = Math.max(p.floor, h - (p.roofH > 0 && p.roofH < h * 0.6 ? p.roofH : 0));
  if (!floorsGiven) p.floors = body < p.gf + p.floor * 0.6 ? 1 : 1 + Math.max(1, Math.round((body - p.gf) / p.floor));
  if (!floorGiven && p.floors > 1) p.floor = clamp((body - p.gf) / (p.floors - 1), 2.4, 12);
  else if (floorGiven && p.floors > 1 && !floorsGiven) p.floor = (body - p.gf) / (p.floors - 1);
  p.win = [clamp(p.win[0], 0, 1), clamp(p.win[1], 0, 1)];
  p.sill = clamp(p.sill, 0, 1 - p.win[1]);
  if (kit.knobs) for (const k in kit.knobs) if (p.x[k] === undefined) p.x[k] = kit.knobs[k].default;
  return p;
}

function resolveParams(kits: Kits, kitId: KitId, src: SrcBuilding, h: number, seed: number, o: Override, tint = true, hints = src as { color?: string; mat?: string; roofColor?: string; roofMat?: string; levels?: number }): Params {
  const kit = kits[kitId];
  let p = apply({ ...BASE_PARAMS, kit: kitId, style: kit.styles[0] ?? 'default', label: '' }, kit.defaults(src, h, new Rng(seed ^ hashStr(kitId)), o));
  p.kit = kitId;
  if (tint) {
    // Raw OSM colours are crude; keep the kit's curated palette dominant.
    if (hints.color && !/shophouse|hdb/.test(kitId)) {
      if (p.mat === 'glass') p.glass = tame(hints.color, p.glass, 0.7); else p.wall = tame(hints.color, p.wall, 0.55);
    }
    if (hints.roofColor && !hints.roofColor.match(/^#f{2}[0-4]/i)) p.roof = tame(hints.roofColor, p.roof, 0.6);
  }
  p = apply(p, o); p.kit = kitId;
  let floorsGiven = o.floors !== undefined;
  const rec = hints.levels;
  if (!floorsGiven && rec && hints === src && src.parts.length === 1 && o.floor === undefined && !o.h) {
    const per = h / rec; if (per > 2.7 && per < 6.5) { p.floors = Math.round(rec); floorsGiven = true; if (rec > 1 && p.roofH > 0 && (h - p.roofH - p.gf) / (rec - 1) < 3) p.roofH = Math.max(1, h - p.gf - (rec - 1) * 3.2); if (rec > 1 && p.gf > per * 1.3) p.gf = per * 1.2; }
  }
  return finish(p, h, kit, floorsGiven, o.floor !== undefined);
}

export function makeEdges(poly: Vec2[], ctx: EdgeCtx[] | null, hole: boolean, onGround: boolean): Edge[] {
  let s0 = 0; const n = poly.length;
  const es: Edge[] = poly.map((a, i) => {
    const b = poly[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    const t: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], nn: Vec2 = [-t[1], t[0]];
    const c = ctx?.[i] ?? NOCTX;
    const e: Edge = { i, a, b, len, t, n: nn, bearing: bearingOf(nn[0], nn[1]), ctx: c, rank: 0, front: false, hole, s0, curved: false };
    s0 += len; return e;
  });
  for (let i = 0; i < n; i++) {
    const e = es[i], pv = es[(i + n - 1) % n], nx = es[(i + 1) % n];
    const d1 = e.t[0] * pv.t[0] + e.t[1] * pv.t[1], d2 = e.t[0] * nx.t[0] + e.t[1] * nx.t[1];
    e.curved = n > 8 && e.len < 8 && ((d1 > 0.9 && pv.len < 8) || (d2 > 0.9 && nx.len < 8));
    if (!hole) e.rank = !onGround ? 0.4 : e.ctx.abut >= 3 ? 0.05 : e.ctx.roadClass ? [0, 0.45, 0.6, 0.8, 0.95, 0.85][e.ctx.roadClass] - Math.min(0.2, e.ctx.road / 200) : 0.35;
    else e.rank = 0.2;
  }
  return es;
}

const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Per-building adjustments imposed at runtime, such as a widened race arcade. */
export interface Adjust { arcade?: number; step?: number; /** footprints of removed neighbours */ gone?: Vec2[][] }

export function resolveBuilding(src: SrcBuilding, kits: Kits, o?: Override, adj?: Adjust): Building {
  if (adj?.arcade !== undefined) o = { ...o, arcade: adj.arcade };
  const seed = hashStr(src.id), ov = o ?? {};
  const kitId: KitId = ov.kit && KIT_IDS.includes(ov.kit) ? ov.kit : classify(src);
  const h0 = ov.h ?? src.h, scale = ov.h && src.h > 0 ? ov.h / src.h : 1, h = h0 + (ov.addH ?? 0);
  const p = resolveParams(kits, kitId, src, h, seed, ov);

  let sparts: SrcPart[] = src.parts;
  if (ov.mass?.length) {
    const ref = makeEdges(src.parts[0].poly, src.parts[0].edges, false, true);
    sparts = ov.mass.map((m, i) => {
      const poly = m.poly ? orient(m.poly) : safeInset(src.poly, m.inset ?? 0);
      const edges = makeEdges(poly, null, false, true).map((e) => ref.reduce((bb, r) => (angDiff(r.bearing, e.bearing) / r.len < angDiff(bb.bearing, e.bearing) / bb.len ? r : bb)).ctx);
      return { id: `${src.id}/m${i}`, poly, holes: [], y0: m.y0, y1: m.y1, edges };
    });
  }
  const maxTop = Math.max(...sparts.map((s) => s.y1));
  const cache = new Map<string, Params>();
  const parts: Part[] = sparts.map((s, index) => {
    const po = ov.parts?.[s.id];
    const single = sparts.length === 1;
    const A = area(s.poly);
    const k = ov.mass ? 1 : scale;
    const base = po?.y0 ?? s.y0 * k;
    let top = po?.h ?? (s.y1 * k + (s.y1 >= maxTop - 0.5 ? ov.addH ?? 0 : 0));
    top = Math.max(top, base + 0.5);
    let pk: KitId = kitId;
    if (po?.kit && KIT_IDS.includes(po.kit)) pk = po.kit;
    else if (!single) {
      const rk = (!ov.kit && s.kit) || kits[kitId].partKit?.({ area: A, base, top, index, count: sparts.length, maxTop: h }, src);
      if (rk && kits[rk]) pk = rk;
    }
    let pp = p;
    if (!single || po) {
      const key = `${pk}|${s.color ?? ''}|${s.mat ?? ''}`;
      const hints = { color: s.color, mat: s.mat, roofColor: s.roofColor, roofMat: s.roofMat, levels: s.levels };
      if (pk !== kitId) {
        pp = cache.get(key) ?? resolveParams(kits, pk, { ...src, mat: s.mat, color: undefined, levels: s.levels, roofColor: undefined, h: top }, top, seed, {}, false);
        cache.set(key, pp); pp = apply(pp, {});
        // delegated parts inherit a little of the parent's fitted palette
        if (ov.trim) pp.trim = ov.trim;
        const inherit = () => { if (ov.top) pp.top = ov.top; for (const k in ov.x) if (!kits[kitId].knobs?.[k]) pp.x[k] = ov.x[k]; };
        inherit();
      } else pp = apply(p, {});
      if (pk === kitId && s.color && s.color !== src.color) { if (pp.mat === 'glass') { if (!ov.glass) pp.glass = tame(s.color, pp.glass, 0.6); } else if (!ov.wall) pp.wall = tame(s.color, pp.wall, 0.5); }
      if (hints.mat && OSM_MAT[hints.mat] === 'glass' && pp.kit === 'glass') pp.mat = 'glass';
      if (pk === kitId && top < h * 0.8 && !/gable|hip/.test(pp.roofline)) { pp.roofline = 'flat'; pp.roofH = 0; pp.glowMode = pp.glowMode === 'crown' ? 'none' : pp.glowMode; }
      if (po) {
        if (po.style && po.style !== pp.style) pp = resolveParams(kits, pk, { ...src, h: top }, top, seed, pk === kitId ? { ...ov, ...po, x: { ...ov.x, ...po.x } } : { top: ov.top, ...po, x: { ...pp.x, ...po.x } });
        else pp = apply(pp, po);
      }
      const body = top - (base > 0.5 ? base : 0);
      if (base > 0.5) { pp.floors = Math.max(1, Math.round(body / pp.floor)); if (!po?.floor) pp.floor = clamp(body / pp.floors, 2.4, 12); }
      else pp = finish(pp, body, kits[pk], po?.floors !== undefined, po?.floor !== undefined);
    } else pp = apply(p, {});
    const ro = s.roofShape ? OSM_ROOF[s.roofShape] : undefined;
    if (ro && !(po?.roofline ?? ov.roofline) && A > 12) {
      const keep = pp.kit === 'shophouse' || pp.kit === 'utility';
      if (!keep && !(ro === 'pyramidal' && top > 60 && pp.kit === 'glass' && pp.roofline !== 'flat')) {
        pp.roofline = ro === 'pyramidal' && top > 60 ? 'spire' : ro === 'gable' || ro === 'hip' ? (pp.kit === 'glass' || pp.kit === 'mall' ? 'slanted' : ro) : ro;
        pp.roofH = clamp(s.roofH ?? Math.min(12, Math.sqrt(A) * 0.25), 1, (top - base) * 0.5);
      }
    }
    const onGround = base < 1.5;
    const edges = makeEdges(s.poly, s.edges, false, onGround);
    let best: Edge | null = null, bs = -1;
    for (const e of edges) {
      const sc = (e.rank + 0.05) * Math.sqrt(e.len) * (ov.front === undefined && s.frontEdges?.includes(e.i) ? 1.3 : 1) * (ov.front !== undefined ? 3 * Math.max(0.02, 1 - angDiff(e.bearing, ov.front) / 90) : 1) * (onGround && e.ctx.abut >= 3 && ov.front === undefined ? 0.1 : 1);
      if (sc > bs) { bs = sc; best = e; }
    }
    if (best) { best.front = true; best.rank = Math.max(best.rank, 0.6); }
    return { id: s.id, index, poly: s.poly, holes: s.holes, y0: src.ground + base, y1: src.ground + top, base, top, onGround, area: A, obb: obb(s.poly), edges, holeEdges: s.holes.flatMap((hh) => makeEdges(hh, null, true, onGround)), p: pp, src: s, covered: [] };
  });
  // baked abutment goes stale when an override lowers a neighbouring part
  const lowered = ov.parts ? parts.filter((q) => q.top < q.src.y1 * scale - 0.5) : [];
  if (lowered.length) for (const q of parts) for (const e of q.edges) {
    const o = lowered.find((l) => l !== q && Math.abs(e.ctx.abut - l.src.y1) < 1.5 && pointInPoly((e.a[0] + e.b[0]) / 2 + e.n[0] * 0.8, (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.8, l.poly));
    if (o) { e.ctx = { ...e.ctx, abut: o.top }; if (q.onGround && o.top < 3) e.rank = 0.35; }
  }
  if (adj?.gone) for (const q of parts) for (const e of q.edges) {
    if (e.ctx.abut < 2) continue;
    const hit = [0.2, 0.5, 0.8].some((t) => { const x = e.a[0] + (e.b[0] - e.a[0]) * t + e.n[0] * 1.2, z = e.a[1] + (e.b[1] - e.a[1]) * t + e.n[1] * 1.2; return adj.gone!.some((r) => pointInPoly(x, z, r)); });
    if (hit) e.ctx = { ...e.ctx, exposed: true };
  }
  for (const q of parts) { const kit = kits[q.p.kit]; if (kit.adjust) { kit.adjust(q, src, ov); q.y1 = src.ground + q.top; } }
  if (parts.length > 1) for (const a of parts) for (const b of parts) {
    if (a !== b && b.top > a.top + 1 && b.base < a.top + 3 && (pointInPoly(b.obb.c[0], b.obb.c[1], a.poly) || b.poly.some((q) => pointInPoly(q[0], q[1], a.poly)))) a.covered.push(b.poly);
  }
  let main = 0, ms = -1;
  for (const q of parts) { const sc = q.area * (q.onGround ? (q.top < 2.5 ? 100 : 1000) : 1); if (sc > ms) { ms = sc; main = q.index; } }
  return { id: src.id, src, p, parts, groundY: src.ground, h: Math.max(...parts.map((q) => q.top)), seed, fitted: !!o && Object.keys(o).length > 2, hidden: !!ov.hide, override: o, main, flush: adj?.step };
}

const FOOD = /^(restaurant|cafe|food.court|food$|bar|pub|kopitiam|bakery|fast.food|ice.cream|hawker|coffee|bistro|dessert|drinks|nightclub)/;
const kindOf = (cat: string | undefined, d: FrontageKind): FrontageKind => (cat && FOOD.test(cat) ? 'food' : d);

export function defaultPlan(b: Building, part: Part): GroundPlan {
  const p = part.p, recess = p.arcade;
  const plan: GroundPlan = { height: p.gf, recess, unit: 7, kind: 'shop', edges: 'street' };
  const base = p.base === 'auto' ? ({ glass: 'lobby', concrete: 'shops', colonial: 'plain', shophouse: 'shops', condo: 'lobby', hdb: 'void', mall: 'shops', utility: 'blank' } as const)[p.kit] : p.base;
  switch (base) {
    case 'void': return { ...plan, recess: 0, walkable: true, edges: 'none', kind: 'residence' };
    case 'blank': return { ...plan, edges: 'none' };
    case 'lobby': return { ...plan, unit: 0, kind: 'lobby', edges: 'front', depth: 12 };
    case 'plain': return { ...plan, unit: 0, kind: 'lobby', edges: 'front', depth: 8 };
    default: return plan;
  }
}

export function planFor(b: Building, part: Part, kits: Kits): GroundPlan | null {
  if (!part.onGround || b.hidden) return null;
  const own = calibPlan(b, part); if (own) return own;
  const d = defaultPlan(b, part);
  const k = kits[part.p.kit].plan?.(b, part) ?? d;
  const plan = { ...d, ...k };
  const ob = b.override?.base;
  if (k !== d && ob && ob !== 'auto') {
    if (ob === 'void' || ob === 'blank') Object.assign(plan, { walkable: d.walkable, edges: 'none' });
    else if (ob === 'shops' || ob === 'lobby') Object.assign(plan, { walkable: false, edges: d.edges, kind: d.kind, unit: d.unit });
  }
  if (b.override?.arcade !== undefined) plan.recess = b.override.arcade;
  if (b.flush !== undefined) plan.step = b.flush;
  plan.height = Math.min(plan.height, part.top);
  const fe = part.edges.find((e) => e.front);
  const lim = plan.maxRecess ?? (fe && Math.abs(fe.n[0] * part.obb.u[0] + fe.n[1] * part.obb.u[1]) > 0.7 ? part.obb.hu * 0.6 : part.obb.hv * 0.8);
  plan.recess = clamp(plan.recess, 0, Math.max(0, lim));
  return plan;
}

export function edgeActive(plan: GroundPlan, e: Edge): boolean {
  const m = plan.edges ?? 'street';
  if (typeof m === 'function') return m(e);
  if (m === 'none' || e.hole || e.len < 2.6 || e.ctx.abut >= 2) return false;
  if (m === 'front') return e.front;
  if (m === 'exposed') return true;
  return e.front || (e.ctx.roadClass >= 3 && e.ctx.road < 40 && e.len > 4);
}

/** Deterministic frontage layout for all ground parts of a building. */
export function planFrontages(b: Building, kits: Kits): { frontages: Frontage[]; plans: (GroundPlan | null)[] } {
  const out: Frontage[] = [];
  const plans = b.parts.map((part) => planFor(b, part, kits));
  for (const part of b.parts) {
    const plan = plans[part.index]; if (!plan || part.top < 2.5) continue;
    const nE = part.poly.length;
    const inner = plan.recess >= 0.05 ? offsetEdges(part.poly, part.edges.map((q) => (edgeActive(plan, q) ? plan.recess : 0))) : part.poly;
    for (const e of part.edges) {
      if (!edgeActive(plan, e)) continue;
      const kind0 = typeof plan.kind === 'function' ? plan.kind(e) : plan.kind ?? 'shop';
      if (!kind0) continue;
      // depth available behind this edge
      const depthAt = (s: number) => {
        const x = e.a[0] + e.t[0] * s - e.n[0] * 0.05, z = e.a[1] + e.t[1] * s - e.n[1] * 0.05;
        let d = rayRing(x, z, -e.n[0], -e.n[1], part.poly);
        for (const hh of part.holes) d = Math.min(d, rayRing(x, z, -e.n[0], -e.n[1], hh));
        return d === Infinity ? 0 : d;
      };
      const recess = plan.recess;
      // usable span on the recessed plane, so units don't cross at arcade corners
      const along = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
      const corner = (q: Edge) => recess >= 0.05 && edgeActive(plan, q) && Math.abs(q.t[0] * e.t[0] + q.t[1] * e.t[1]) < 0.95;
      const lo = corner(part.edges[(e.i + nE - 1) % nE]) ? clamp(along(inner[e.i]), 0, e.len) + recess * 0.3 : 0;
      const span = (corner(part.edges[(e.i + 1) % nE]) ? clamp(along(inner[(e.i + 1) % nE]), 0, e.len) - recess * 0.3 : e.len) - lo;
      if (span < 2.4) continue;
      const unit = plan.edgeUnit ? plan.edgeUnit(e) : plan.unit;
      let count = unit ? Math.max(1, Math.round(span / unit)) : 1;
      count = Math.min(count, 40);
      const wide = kind0 === 'lobby' && !unit ? Math.min(span, part.p.base === 'plain' || part.p.kit === 'colonial' ? 4 : 12) : span / count;
      const rayAt = (s: number, back: number, side: number) => rayRing(e.a[0] + e.t[0] * s - e.n[0] * back, e.a[1] + e.t[1] * s - e.n[1] * back, e.t[0] * side, e.t[1] * side, part.poly, 0);
      for (let i = 0; i < count; i++) {
        const s = count === 1 ? lo + (span - wide) / 2 : lo + i * wide;
        const kind = plan.unitKind ? plan.unitKind(e, i, count) : kind0; if (!kind) continue;
        const lobby = kind === 'lobby';
        if (b.parts.length > 1) {
          const ox = e.a[0] + e.t[0] * (s + wide / 2) + e.n[0] * 0.8, oz = e.a[1] + e.t[1] * (s + wide / 2) + e.n[1] * 0.8;
          if (b.parts.some((o) => o !== part && o.onGround && o.top > 2 && pointInPoly(ox, oz, o.poly, o.holes))) continue;
        }
        const mid = s + wide / 2, probe = recess + 2.5;
        const lft = Math.min(wide / 2, rayAt(mid, probe, -1)), rgt = Math.min(wide / 2, rayAt(mid, probe, 1));
        const dAvail = Math.min(depthAt(mid - lft * 0.7), depthAt(mid), depthAt(mid + rgt * 0.7));
        if (dAvail < (part.p.kit === 'shophouse' && recess > 0.5 ? recess + 1.8 : recess + 3)) continue;
        const otherSide = part.edges.some((o) => o !== e && o.n[0] * e.n[0] + o.n[1] * e.n[1] < -0.8 && edgeActive(plan, o));
        let depth = Math.min(plan.depth ?? 10, otherSide ? dAvail / 2 - recess - 0.5 : dAvail - recess - 0.8);
        depth = Math.max(2, depth);
        const step = plan.step ?? 0.15, floorY = b.groundY + step;
        const head = plan.height - step;
        const pier = Math.min(plan.pier ?? (lobby ? 0.4 : 0.35), wide * 0.15);
        const top = Math.max(2.1, Math.min(plan.openingTop ?? (lobby ? head - 0.8 : Math.min(3.4, head - 1.0)), head - 0.3));
        const ceil = Math.max(top, Math.min(head - 0.25, top + 0.8));
        const ax = e.a[0] + e.t[0] * s, az = e.a[1] + e.t[1] * s;
        const P = (u: number, d: number): Vec2 => [ax + e.t[0] * u - e.n[0] * d, az + e.t[1] * u - e.n[1] * d];
        const id = `${b.id}#${out.length}`, heading = headingOf(e.n[0], e.n[1]);
        const c = P(wide / 2, 0), dp = P(wide / 2, recess), ap = P(wide / 2, -1.5);
        const dw = Math.min(lobby ? 3.2 : 1.8, wide - pier * 2), dh = Math.min(top, lobby ? 3 : 2.5);
        const inset0 = (lobby ? 0 : 0.1), v0 = wide / 2 - lft + inset0, v1 = wide / 2 + rgt - inset0;
        out.push({
          id, buildingId: b.id, index: out.length, part: part.index, edge: e.i, kind, name: null, names: {}, nameSource: 'none', category: null,
          street: e.ctx.street ?? b.src.street ?? null, mainStreet: e.ctx.roadClass >= 3,
          a: [ax, floorY, az], b: [ax + e.t[0] * wide, floorY, az + e.t[1] * wide], center: [c[0], floorY, c[1]], normal: e.n, t: e.t, heading,
          s, width: wide, recess, opening: { from: pier, to: wide - pier, sill: 0, top }, sign: { bottom: top + 0.1, top: Math.max(top + 0.2, head - 0.1) },
          floorY, ceiling: ceil, maxDepth: depth,
          volume: { footprint: orient([P(v0, recess), P(v1, recess), P(v1, recess + depth), P(v0, recess + depth)]), minY: floorY, maxY: floorY + ceil },
          doors: [{ id: `${id}/d0`, frontageId: id, buildingId: b.id, kind: lobby ? 'main' : kind === 'service' ? 'service' : 'shop', position: [dp[0], floorY, dp[1]], heading, width: dw, height: dh, approach: [ap[0], b.groundY, ap[1]], along: wide / 2 }],
          openable: kind !== 'service' && depth >= 3 && dAvail >= recess + 3,
          seed: hashStr(id),
        });
      }
    }
  }
  assignPlaces(b, out);
  return { frontages: out, plans };
}

function assignPlaces(b: Building, fs: Frontage[]) {
  const shops = fs.filter((f) => f.kind === 'shop' || f.kind === 'food');
  const put = (f: Frontage, name: string, names: Names | undefined, cat: string | undefined, src: NameSource) => {
    f.name = name; f.names = names ?? {}; f.category = cat ?? 'shop'; f.nameSource = src; f.kind = kindOf(cat, f.kind);
  };
  const fixed = b.override?.shops;
  const free = new Set(shops);
  if (fixed?.length) {
    const ordered = shops.slice().sort((a, c) => (b.parts[c.part].edges[c.edge].rank - b.parts[a.part].edges[a.edge].rank) || a.index - c.index);
    for (const s of fixed) {
      const f = ordered.find((q) => free.has(q) && (s.e === undefined || q.edge === s.e)) ?? ordered.find((q) => free.has(q));
      if (!f) break;
      free.delete(f);
      put(f, s.n, { ...(s.zh && { zh: s.zh }), ...(s.ms && { ms: s.ms }), ...(s.ta && { ta: s.ta }) }, s.c, 'fitted');
    }
  }
  const places: Place[] = b.src.places ?? [];
  if (places.length && free.size) {
    const pairs: [number, number, Frontage][] = [];
    places.forEach((pl, i) => { for (const f of free) pairs.push([Math.hypot(pl.x - f.center[0], pl.z - f.center[2]) - b.parts[f.part].edges[f.edge].rank * 8, i, f]); });
    pairs.sort((a, c) => a[0] - c[0]);
    const used = new Set<number>(), names = new Set(shops.filter((f) => f.name).map((f) => f.name!.toLowerCase()));
    for (const [, i, f] of pairs) {
      if (used.has(i) || !free.has(f)) continue;
      const pl = places[i]; used.add(i);
      if (names.has(pl.name.toLowerCase())) { continue; }
      names.add(pl.name.toLowerCase()); free.delete(f);
      put(f, pl.name, pl.names, pl.cat, pl.src);
      if (pl.food) f.kind = 'food';
      if (pl.cuisine) f.cuisine = pl.cuisine; if (pl.brand) f.brand = true;
    }
  }
  for (const f of fs) if (f.kind === 'lobby' && (b.p.label || b.src.name)) { f.name = b.p.label || b.src.name!; f.names = b.src.names ?? {}; f.nameSource = 'osm'; }
}
