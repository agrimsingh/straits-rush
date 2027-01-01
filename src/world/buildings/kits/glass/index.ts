// Glass curtain-wall office towers of Singapore's CBD and Marina Bay.
import { roofMaterial } from '../../core/facade';
import { clamp, mixHex, obbCorners, pointInPoly, shadeHex } from '../../core/geom';
import { defineKit } from '../../core/kit';
import type { BuildCtx } from '../../core/kit';
import { frameOf } from '../../core/sink';
import { makeEdges } from '../../core/resolve';
import type { Edge, Part, Vec2 } from '../../core/types';
import { afroAsiaPlan, buildAfroAsia, isAfroAsia } from './afro-asia';
import { dressBlanks } from './blank';
import { buildBase, entrance, farLobby, glassPlan, lobbySlot, portals } from './base';
import { coarse, innerPoint, lowAO, makeT, overlapShare, scaleRing } from './common';
import type { T } from './common';
import { atticH, buildCrown, crownOf, deck, farCrown, farOutline, fill } from './crown';
import { bands, buildShaft } from './shaft';
import { altFace, articulate, capH, hasForm, ribs, ringFaces } from './form';
import { crownSigns, signed } from './signs';
import { toneGround, weather, weatherSlot } from './finish';
import { skinGap } from './skins';
import { surveyOf } from './survey';
import { lobbyTone } from './lobby';
import { CHARACTER, applyLook } from './character';
import { trellis } from './observed';
import { liftOf, ownPart, trackBase, trackDeck, trackGap } from './trackside';
import { KNOBS, STYLES, glassDefaults, isKnown } from './styles';

const score = (q: Part) => q.top * Math.sqrt(Math.min(q.area, 4000)) * clamp((q.top - q.base) / 40, 0.1, 1);

function simplifyEdges(part: Part, max: number): { poly: Vec2[]; edges: Edge[] } {
  if (part.edges.length <= max) return { poly: part.poly, edges: part.edges };
  const poly = coarse(part.poly, max), edges = makeEdges(poly, null, false, false);
  for (const e of edges) {
    const src = part.edges.filter((o) => o.s0 >= e.s0 - 2 && o.s0 < e.s0 + e.len);
    const o = src[0] ?? part.edges[0];
    e.rank = Math.max(...src.map((q) => q.rank), o.rank); e.front = src.some((q) => q.front);
    e.ctx = { ...o.ctx, abut: src.length ? Math.min(...src.map((q) => q.ctx.abut)) : 0 };
    e.curved = e.len < 12;
  }
  return { poly, edges };
}

function slab(t: T) {
  const { g, part, p } = t;
  if (t.form.steps) g.light(p.glow, 2); else g.surf('metal', p.trim); g.walls(part.poly, part.y0, part.y1);
  g.surf(p.roofMat === 'green' ? 'grass' : 'membrane', p.roof); g.cap(part.poly, part.y1, part.holes);
  g.surf('metal', shadeHex(p.trim, 0.7), 0.6); g.cap(part.poly, part.y0, part.holes, true);
}

const limit = new WeakMap<object, number>();
/** Walls hidden behind a sibling must reappear where that sibling's crown begins. */
function unhide(t: T, edges: Edge[]): Edge[] {
  const b = t.ctx.b; let lim = limit.get(b);
  if (lim === undefined) {
    lim = Infinity;
    for (const q of b.parts) {
      const qp = q.p.kit === 'glass' && b.p.kit === 'glass' ? applyLook(q.p, CHARACTER[b.id]?.look, (k) => b.override?.[k] !== undefined || b.override?.parts?.[q.id]?.[k] !== undefined, () => true) : q.p;
      if (qp.roofline === 'flat' || qp.roofline === 'parapet') continue;
      const rh = q.p.kit === 'glass' ? crownOf({ part: q, p: qp, ctx: t.ctx }, overlapShare(q, b.parts, true)).rh : q.p.roofH;
      if (rh > 0) lim = Math.min(lim, q.top - rh);
    }
    limit.set(b, lim);
  }
  return lim === Infinity ? edges : edges.map((e) => (e.ctx.abut > lim! ? { ...e, ctx: { ...e.ctx, abut: lim! } } : e));
}

/** Carry a tower across an open gap in its mapped massing. */
function supports(t: T): boolean {
  const { g, part, ctx, p } = t, all = ctx.b.parts, c = innerPoint(part);
  if (part.area < 300 || part.top - part.base < 15) return false;
  let below = -1, under: Part | undefined;
  for (const q of all) if (q !== part && q.id !== part.id && q.top < part.base && q.top > below && (q.area > 400 || (t.ch?.feature !== 'diagrid' && t.ch?.feature !== 'strata')) && pointInPoly(c[0], c[1], q.poly, q.holes)) { below = q.top; under = q; }
  const gap = part.base - below;
  if (below < 0 || gap < 1.5 || gap > 25) return false;
  if (skinGap(t, ctx.b.groundY + below, part.y0) || trackGap(t, ctx.b.groundY + below, part.y0, under)) return true;
  const y = ctx.b.groundY + below, core = scaleRing(coarse(part.poly, 10), c, 0.5);
  g.facade(t.spec({ pattern: 'mullion', mat: 'metal', win: [0.98, 0.8], bay: 3, split: [2, 1], group: 1, glowMode: 'none', strips: 0, frit: 0, structure: 0 })); g.walls(core, y, part.y0, 3, 0.7, 0.6, t.v0);
  g.surf(t.cladding, t.cladding === 'metal' ? '#9a9c9e' : p.wall);
  for (const q of scaleRing(coarse(part.poly, 12), c, 0.85)) g.block(q[0], y, q[1], 1.4, gap, 1.4, part.obb.u[0], part.obb.u[1]);
  return false;
}

/** Marks hang from a height every LOD agrees on. */
function signs(t: T, yt: number, flat: boolean) {
  const y0 = t.part.onGround ? t.v0 : t.part.y0, cap = capH(t, yt - y0, flat);
  crownSigns(t, cap >= 4 ? yt - 0.3 : yt - cap);
}

/** Ranges of ground-storey vertices and the tone each takes. */
let tones: [number, number, number][] = [];
/** Generic ground floors are brought down toward the level measured in daytime street photos. */
const GROUND_TONE = 0.9;

function buildPart(t: T) {
  const { g, part, p, ctx, lod } = t, b = ctx.b;
  const thick = part.y1 - part.y0;
  if (ownPart(t)) { if (part.onGround) portals(t, lobbySlot(t)); return; }
  if (!part.onGround) {
    if (thick < 2.6) return t.ch?.feature === 'veil' && part.area > 500 ? trellis(t) : slab(t);
    if (overlapShare(part, b.parts, false) < 0.95) {
      if (!supports(t)) g.surf({ mat: 'metal', color: mixHex(p.trim, '#6a6a68', 0.5), ao: 0.55, glow: part.base < 50 ? 0.2 : 0 }); g.cap(part.poly, part.y0, part.holes, true); }
  }
  const maxE = b.parts.length > 12 ? 6 : b.parts.length > 5 ? 12 : b.parts.length > 2 ? 20 : 26;
  if (part.p.pattern === 'blank' && part.area < 40 && thick > 10) { g.surf('paint', p.wall); g.cyl(part.obb.c[0], part.y0, part.obb.c[1], part.obb.hv, thick, 6, 0.3, false); return; }
  const covered = b.parts.length > 1 ? overlapShare(part, b.parts, true) : 0;
  const { kind, rh } = crownOf(t, covered);
  let y0 = part.y0;
  const lift = liftOf(t);
  if (lift && trackGap(t, y0, y0 + lift)) y0 += lift;
  if (part.onGround) {
    if (thick < 1.5) { g.surf(t.cladding, p.wall); g.prism(part.poly, ctx.skirtY, part.y1, part.holes); return; }
    if (lod && thick > ctx.plan.height + 2 && ctx.plan.height > 0) {
      y0 = b.groundY + ctx.plan.height;
      g.facade(farLobby(t));
      const ring = simplifyEdges(part, maxE).poly;
      g.walls(ring, ctx.skirtY, y0, 9, 0.7, 0.6, b.groundY - 0.3);
      for (const h of part.holes) g.walls(h, ctx.skirtY, y0);
      entrance(t);
    } else {
      const v = g.vertexCount; y0 = buildBase(t, lobbySlot(t));
      const k = t.sv?.ground ? t.sv.ground.tone ?? 1 : lobbyTone(t).seen || t.ch?.shopfront ? 1 : GROUND_TONE;
      if (k !== 1) tones.push([v, g.vertexCount, k]);
    }
    trackBase(t);
    if (part.y1 - y0 < 0.3) { if (trackDeck(t, part.y1)) return; deck(t, part.y1, 0, part.poly, part.area > 100); return; }
  }
  const att = rh <= 0 && covered < 0.3 ? atticH(t) : 0, yTop = part.y1 - rh - att;
  const { poly, edges } = lod ? simplifyEdges(part, maxE) : { poly: part.poly, edges: part.edges };
  buildShaft(t, y0, yTop, b.parts.length > 1 ? unhide(t, edges) : edges, poly, rh <= 0);
  if (covered <= 0.97) signs(t, yTop, rh <= 0);
  if (covered > 0.97) return;
  if (rh <= 0 && !att && trackDeck(t, yTop)) return;
  if (att) return buildCrown(t, kind, poly, yTop, att);
  if (rh <= 0) buildCrown(t, kind, part.poly, yTop, 0);
  else buildCrown(t, kind, part.edges.length > 40 && rh > 0 && !/slanted|curved|stepped/.test(kind) ? coarse(poly, 20) : poly, yTop, rh);
}

function far(ctx: BuildCtx, parts: Part[], hero: number) {
  const g = ctx.g, start = g.triCount, b = ctx.b;
  const rich = parts.length > 0 && makeT(ctx, parts[0], 1, hero).rich && b.h > 70, max = rich ? 8 : 6, many = parts.length > max;
  const cluster = parts.filter((q) => q.top > b.h * 0.8).length > 3;
  if (rich && parts.length > max && parts.some((q) => q.top - q.base < 1 && q.base > 200)) { const q = parts.filter((q) => q.top - q.base < 1).sort((a, c) => c.area - a.area)[0]; g.light(q.p.glow, 2); g.walls(q.poly, q.y0 - 2, q.y0 + 1); }
  if (rich) parts = parts.filter((q) => q.index === hero || (q.top > 12 && q.area > 60) || (q.p.pattern === 'blank' && q.top - q.base > 10));
  if (parts.length > max && rich && parts.filter((q) => q.area < 250).length > 6) parts = parts.filter((q) => q.area >= 250 || q.index === hero);
  if (parts.length > max) parts = parts.slice().sort((a, c) => score(c) - score(a)).slice(0, max);
  parts = parts.slice().sort((a, c) => Number(c.index === hero) - Number(a.index === hero));
  for (const part of parts) {
    if (many && part.index !== hero && (part.top < 30 || part.area < 150)) continue;
    if (!many && parts.length > 1 && part.area < 60 && !rich) continue;
    if (rich && part.index !== hero && g.triCount - start > 200) break;
    if (part.p.pattern === 'blank' && part.area < 40) { g.surf('paint', part.p.wall); g.cyl(part.obb.c[0], part.y0, part.obb.c[1], part.obb.hv, part.top - part.base, 4, 0.4, false); continue; }
    const t = makeT(ctx, part, 1, hero);
    const covered = parts.length > 1 ? overlapShare(part, b.parts, true) : 0;
    const marked = rich && part.poly.length <= 20 && covered <= 0.97 && !!signed(t), keepCrown = marked || (rich && t.hero);
    const c0 = !keepCrown && (cluster || (parts.length > 2 && part.index !== hero)) ? { kind: 'flat' as const, rh: 0 } : crownOf(t, covered);
    const kind = c0.kind, rh = c0.rh || (covered < 0.3 ? atticH(t) : 0);
    let poly = part.poly;
    const lim = marked && part.poly.length <= 20 ? 20 : rich ? (parts.length > 3 ? 5 : 12) : parts.length > 2 ? 5 : 8;
    if (poly.length > lim) poly = parts.length > 2 || (fill(t) > 0.8 && !part.holes.length) ? (rich && parts.length <= 3 ? coarse(poly, lim) : obbCorners(part.obb)) : coarse(poly, lim);
    const y0 = part.onGround ? ctx.skirtY : part.y0, yt = part.y1 - rh, y1 = rich && poly.length <= 20 ? articulate(t, poly, y0, yt, c0.rh <= 0) : yt;
    if (marked) signs(t, yt, c0.rh <= 0);
    const ao = (y: number) => (rich ? lowAO(t, y) : 1);
    const s = part.obb;
    g.facade(t.main);
    const dm = t.form.dim;
    if (dm && t.hero) {
      const a = part.y0 + (y1 - part.y0) * dm[0], z = part.y0 + (y1 - part.y0) * dm[1];
      g.walls(poly, y0, a, 0, ao(y0), ao(a), t.v0); if (z < y1) g.walls(poly, z, y1, 0, ao(z), ao(y1), t.v0); g.facade(t.dark); g.walls(poly, a, z, 0, ao(a), ao(z), t.v0);
    } else if (t.form.alt || t.form.end || t.form.ends) for (const e of part.edges) { g.facade(altFace(t, e.bearing, e.len) ? t.side : t.main); g.rect(frameOf(e, y0), 0, 0, e.len, y1 - y0, 0, [e.s0, y0 - t.v0], ao(y0), ao(y1)); }
    else if (rich && (t.form.belt || t.form.plinth || (t.hero && t.alt !== t.main && poly.length <= 8 && parts.length <= 3))) {
      const bs = bands(t, y0, y1);
      let from = y0;
      bs.forEach((q, i) => {
        const last = i === bs.length - 1, skip = q.plant && !t.form.belt;
        if (skip && !last) return;
        if (q.plant && !skip) g.surf('paint', t.form.belt![2]); else g.facade(skip ? t.main : q.slot);
        g.walls(poly, from, q.y1, 0, ao(from), ao(q.y1), t.v0); from = q.y1;
      });
    } else g.walls(poly, y0, y1, 0, ao(y0), ao(y1), t.v0);
    if (rich && t.hero && (t.form.lines || t.p.glowMode === 'bands')) ribs(t, ringFaces(poly.length > (t.form.lineCol ? 12 : 6) ? obbCorners(s) : poly, y0), y0 + 20, y1, 0, 80);
    if (rh > 0) farCrown(t, kind, poly, yt, rh);
    else if (covered < 0.97) {
      g.surf(t.p.roofMat === 'glass' || t.p.roofMat === 'clay' ? 'membrane' : roofMaterial(t.p.roofMat), t.p.roof); g.cap(poly, part.y1, poly === part.poly ? part.holes : []);
      if (rich && t.hero && t.glow) farOutline(t, poly, part.y1);
    }
  }
}

function build(ctx: BuildCtx) {
  if (buildAfroAsia(ctx)) return;
  const all = ctx.b.parts.filter((q) => q.p.kit === 'glass');
  let hero = all[0]; for (const q of all) if (score(q) > score(hero)) hero = q;
  if (!hero) return;
  if (ctx.lod === 2) return far(ctx, ctx.parts, hero.index);
  // share one triangle budget across separately built parts
  const w = (q: Part) => Math.sqrt(q.area) * (q.top - q.base + 10);
  const tot = all.reduce((s, q) => s + w(q), 0) || 1;
  const g = ctx.g, slot0 = g.baseSlot, v0 = g.vertexCount, aged = g.quality !== undefined;
  if (aged) g.baseSlot = weatherSlot((o) => ctx.spec(hero.p, o), hero.p.wear);
  tones = []; const m0 = g.mark();
  for (const part of ctx.parts) buildPart(makeT(ctx, part, clamp(w(part) / tot, 0.03, 1), hero.index));
  if (aged) dressBlanks(ctx, m0, hasForm(ctx.b.id) || !!CHARACTER[ctx.b.id] || !!surveyOf(ctx.b) || isKnown(ctx.b.src.name ?? ''));
  if (aged) { weather(g, v0, ctx.b.groundY, ctx.b.seed); for (const [a, b, k] of tones) toneGround(g, a, b, k); g.baseSlot = slot0; }
  tones = [];
}

export default defineKit({
  id: 'glass',
  styles: STYLES,
  knobs: KNOBS,
  defaults: glassDefaults,
  partKit: (q) => (q.count > 1 && q.base < 1 && q.top < 35 && q.maxTop > 60 && q.area > 3500 ? 'mall' : null),
  plan: (b, part) => (isAfroAsia(b) ? afroAsiaPlan() : glassPlan(b, part)),
  customFar: true,
  curated: (b) => isAfroAsia(b) || hasForm(b.id) || isKnown(b.src.name ?? '') || !!surveyOf(b)?.p,
  build,
});
