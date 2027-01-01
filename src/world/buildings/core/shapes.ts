// Reusable massing helpers. Kits are free to replace any of them.
import { roofMaterial, wallMaterial } from './facade';
import { centroid, clamp, obbCorners, obbPoint, offsetEdges, safeInset, shadeHex } from './geom';
import type { BuildCtx } from './kit';
import { edgeActive } from './resolve';
import { F_BACK, F_BOTTOM, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf, subFrame } from './sink';
import type { Frame, Surf } from './sink';
import type { Edge, Frontage, OBB, Params, Part, Vec2, Vec3 } from './types';

export const wallSurf = (p: Params): Surf => ({ mat: wallMaterial(p.mat), color: p.wall });
export const trimSurf = (p: Params): Surf => ({ mat: p.mat === 'glass' ? 'metal' : wallMaterial(p.mat), color: p.trim });

export interface Opening { s0: number; h0: number; s1: number; h1: number }

/** Openings of the frontages on an edge, in the edge frame whose y = baseY. */
export function openingsOn(ctx: BuildCtx, part: Part, e: Edge, baseY: number): Opening[] {
  return ctx.frontages.filter((f) => f.part === part.index && f.edge === e.i && !e.hole)
    .map((f) => ({ s0: f.s + f.opening.from, s1: f.s + f.opening.to, h0: f.floorY - baseY + f.opening.sill, h1: f.floorY - baseY + f.opening.top }))
    .sort((a, b) => a.s0 - b.s0);
}

/**
 * Wall rectangle with rectangular holes (non-overlapping along s, sorted by s0).
 * Emits each remaining piece through `emit`, defaulting to the current surface.
 */
export function wallWithHoles(ctx: BuildCtx, f: Frame, s0: number, h0: number, s1: number, h1: number, holes: Opening[], d = 0, emit?: (a: number, b: number, c: number, e: number) => void) {
  const R = emit ?? ((a, b, c, e) => ctx.g.rect(f, a, b, c, e, d));
  let s = s0;
  for (const o of holes) {
    const a = Math.max(o.s0, s), c = Math.min(o.s1, s1); if (c <= a) continue;
    if (a > s) R(s, h0, a, h1);
    if (o.h0 > h0) R(a, h0, c, Math.min(o.h0, h1));
    if (o.h1 < h1) R(a, Math.max(o.h1, h0), c, h1);
    s = c;
  }
  if (s1 > s) R(s, h0, s1, h1);
}

/** Reveal faces (jambs, head, sill) of an opening going `depth` inward from d. */
export function reveal(ctx: BuildCtx, f: Frame, o: Opening, depth: number, d = 0, sill = true) {
  const g = ctx.g, i = d - depth, A = 0.55;
  g.quad(at(f, o.s0, o.h0, d), at(f, o.s0, o.h0, i), at(f, o.s0, o.h1, i), at(f, o.s0, o.h1, d), [1, A, A, 1]);
  g.quad(at(f, o.s1, o.h0, i), at(f, o.s1, o.h0, d), at(f, o.s1, o.h1, d), at(f, o.s1, o.h1, i), [A, 1, 1, A]);
  g.quad(at(f, o.s0, o.h1, i), at(f, o.s1, o.h1, i), at(f, o.s1, o.h1, d), at(f, o.s0, o.h1, d), [0.45, 0.45, 0.6, 0.6]);
  if (sill) g.quad(at(f, o.s0, o.h0, d), at(f, o.s1, o.h0, d), at(f, o.s1, o.h0, i), at(f, o.s0, o.h0, i), [1, 1, 0.8, 0.8]);
}

export interface GroundOpts {
  /** emit a piece of the ground wall; default uses `surf` or the facade slot */
  emit?: (f: Frame, a: number, b: number, c: number, e: number) => void;
  surf?: Surf; slot?: number;
  columns?: number | false;   // column spacing along recessed edges (default: at unit boundaries)
  colW?: number; colSurf?: Surf; round?: boolean;
  soffit?: Surf;
  /** upper limit of the storey in absolute Y is groundY + plan.height */
}

/** Inner ring of the ground storey after setting back active edges by plan.recess. */
export function groundRing(ctx: BuildCtx, part: Part): Vec2[] {
  const r = ctx.plan.recess;
  if (r < 0.05) return part.poly;
  return offsetEdges(part.poly, part.edges.map((e) => (edgeActive(ctx.plan, e) ? r : 0)));
}
/** Whether core treats this edge as set back by plan.recess. */
export const isSetBack = (ctx: BuildCtx, e: Edge) => ctx.plan.recess >= 0.05 && edgeActive(ctx.plan, e);

/**
 * Standard ground storey for a part standing on the ground: walls with frontage openings,
 * arcade setback with columns and soffit. Returns the absolute Y where upper floors start.
 */
export function groundStorey(ctx: BuildCtx, part: Part, o: GroundOpts = {}): number {
  const { g, b, plan } = ctx, p = part.p, top = b.groundY + plan.height;
  if (!part.onGround) return part.y0;
  const surf = o.surf ?? wallSurf(p);
  const inner = groundRing(ctx, part);
  if (plan.walkable) {
    g.surf({ ...(o.soffit ?? { mat: 'concrete', color: '#a9a59c' }), ao: 0.6 }); g.cap(part.poly, top, part.holes, true);
    return top;
  }
  const setS = () => { if (o.slot !== undefined) g.facade(o.slot); else g.surf(surf); };
  const n = part.poly.length;
  for (const e of part.edges) {
    const back = isSetBack(ctx, e);
    if (e.ctx.abut >= plan.height) continue;
    const a = inner[e.i], c = inner[(e.i + 1) % n];
    const f = frameOf(e, ctx.skirtY);
    // extent along the original edge frame, clipped to the inner ring
    const proj = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
    let s0 = proj(a), s1 = proj(c);
    const d = back ? -plan.recess : 0, H = top - ctx.skirtY;
    if (s1 - s0 < 0.2) continue;
    const holes = ctx.lod === 0 ? openingsOn(ctx, part, e, ctx.skirtY) : [];
    if (holes.length) { s0 = Math.min(s0, holes[0].s0); s1 = Math.max(s1, holes[holes.length - 1].s1); }
    setS();
    const emit = o.emit ? (x0: number, y0: number, x1: number, y1: number) => o.emit!(subFrame(f, 0, 0, d), x0, y0, x1, y1)
      : o.slot !== undefined ? (x0: number, y0: number, x1: number, y1: number) => g.rect(f, x0, y0, x1, y1, d, [0, ctx.skirtY - b.groundY], back ? 0.7 : 0.85, back ? 0.55 : 1)
      : (x0: number, y0: number, x1: number, y1: number) => g.rect(f, x0, y0, x1, y1, d, undefined, back ? 0.65 : 0.85, back ? 0.55 : 1);
    wallWithHoles(ctx, f, s0, 0, s1, H, holes, d, emit);
    if (!back) continue;
    // soffit over the arcade
    const A: Vec3 = [e.a[0], top, e.a[1]], B: Vec3 = [e.b[0], top, e.b[1]];
    g.surf({ ...(o.soffit ?? { mat: 'plaster', color: p.trim }), ao: 0.6 });
    g.quad(A, [a[0], top, a[1]], [c[0], top, c[1]], B);
    if (o.columns === false || ctx.lod === 2 || plan.recess < 0.8) continue;
    g.surf(o.colSurf ?? trimSurf(p));
    const w = o.colW ?? 0.45, fr = frameOf(e, b.groundY);
    let marks: number[];
    if (typeof o.columns === 'number') { const k = Math.max(1, Math.round(e.len / o.columns)); marks = Array.from({ length: k + 1 }, (_, i) => (i * e.len) / k); }
    else { const fs = ctx.frontages.filter((q) => q.part === part.index && q.edge === e.i); marks = fs.length ? [...fs.map((q) => q.s), fs[fs.length - 1].s + fs[fs.length - 1].width] : [0, e.len]; }
    for (const m of marks) {
      const s = clamp(m, w / 2, e.len - w / 2);
      if (o.round && ctx.lod === 0) { const q = at(fr, s, 0, -w / 2); g.cyl(q[0], b.groundY - 0.5, q[2], w / 2, plan.height + 0.5, 10, w / 2, false); }
      else g.box(fr, s - w / 2, -0.5, -w, s + w / 2, plan.height, 0, 1 | F_BACK | F_LEFT | F_RIGHT, 0.8);
    }
    // close the arcade ends where a neighbour edge is not set back
    const prev = part.edges[(e.i + n - 1) % n], next = part.edges[(e.i + 1) % n];
    g.surf({ ...surf, ao: 0.7 });
    for (const [nb, q, r, flip] of [[prev, e.a, a, false], [next, e.b, c, true]] as [Edge, Vec2, Vec2, boolean][]) {
      if (isSetBack(ctx, nb)) continue;
      const convex = flip ? e.t[0] * nb.n[0] + e.t[1] * nb.n[1] > 0.3 : nb.t[0] * e.n[0] + nb.t[1] * e.n[1] < -0.3;
      if (convex && nb.ctx.abut < 2) continue; // open corner
      const sf = flip ? frameBetween(r, q, ctx.skirtY) : frameBetween(q, r, ctx.skirtY);
      // face both ways cheaply so either corner orientation is watertight
      g.rect(sf, 0, 0, sf.len, H); g.rect(frameBetween(flip ? q : r, flip ? r : q, ctx.skirtY), 0, 0, sf.len, H);
    }
  }
  if (part.holes.length) { setS(); for (const h of part.holes) g.walls(h, ctx.skirtY, top); }
  return top;
}

/** Upper facades for every edge of a part between y0 and y1, skipping walls hidden behind neighbours. */
export function facadeWalls(ctx: BuildCtx, part: Part, slot: number, y0: number, y1: number, vBase = y0, party?: Surf) {
  const { g, b } = ctx, bay = part.p.bay;
  for (const e of [...part.edges, ...part.holeEdges]) {
    const lo = Math.max(y0, b.groundY + e.ctx.abut - (e.ctx.abut > 0 ? 0.3 : 99));
    if (lo >= y1 - 0.05) continue;
    const f = frameOf(e, y0), h0 = lo - y0, h1 = y1 - y0;
    if (party && e.ctx.abut >= 3 && y1 - lo < 9) { g.surf(party); g.rect(f, 0, h0, e.len, h1); continue; }
    if (e.len < bay * 0.6 || e.curved && e.len < bay) { g.facade(slot); g.rect(f, 0, h0, e.len, h1, 0, [e.s0, y0 - vBase]); }
    else g.facadeRect(f, slot, bay, 0, h0, e.len, h1, 0, vBase - y0);
  }
}

/** Underside of an elevated part. */
export function underside(ctx: BuildCtx, part: Part) {
  if (part.onGround) return;
  ctx.g.surf({ mat: 'concrete', color: shadeHex(part.p.wall, 0.8), ao: 0.55 }); ctx.g.cap(part.poly, part.y0, part.holes, true);
}

/** Flat deck with an optional parapet, registered for rooftop dressing. */
export function flatRoof(ctx: BuildCtx, part: Part, y: number, parapet = ctx.lod === 2 ? 0 : 1, poly = part.poly, holes = part.holes, dress = true) {
  const g = ctx.g, p = part.p;
  g.surf(p.roofMat === 'glass' ? 'glass' : roofMaterial(p.roofMat), p.roof); g.cap(poly, y, holes);
  if (parapet > 0 && ctx.lod < 2) {
    const t = ctx.lod === 0 ? 0.3 : 0;
    g.surf(trimSurf(p));
    const prof: Vec2[] = t ? [[0, 0], [0, parapet], [-t, parapet], [-t, 0]] : [[0, 0], [0, parapet]];
    g.sweep(poly, y, prof);
    if (ctx.lod === 0) for (const h of holes) g.sweep(h, y, prof);
  }
  if (dress && p.top !== 'none' && ctx.lod < 2) ctx.addRoof({ poly, holes, y, parapet, part, blocked: part.covered });
}

/** Height consumed by a pitched roof or crown. */
export function roofHeight(part: Part): number {
  const p = part.p;
  if (p.roofline === 'flat' || p.roofline === 'parapet' || p.roofline === 'pediment') return 0;
  const def = { crown: 6, stepped: 8, slanted: 10, curved: 6, spire: 14, gable: 3, hip: 3, pyramidal: 5, mansard: 3.5, dome: 8, sawtooth: 3 }[p.roofline] ?? 3;
  const rh = p.roofH || (/gable|hip/.test(p.roofline) ? clamp(part.obb.hv * 0.6, 1.5, 6) : def);
  return Math.min(rh, (part.top - part.base) * 0.45);
}

const V = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];

/** Gable or hip roof over an oriented box. Ridge runs along o.u unless `across`. */
export function pitchedRoof(ctx: BuildCtx, o: OBB, y: number, rh: number, hip: boolean, roof: Surf, gable: Surf, eave = 0.4, across = false) {
  const g = ctx.g;
  const B: OBB = across ? { c: o.c, u: o.v, v: [-o.u[0], -o.u[1]], hu: o.hv, hv: o.hu } : o;
  const L = B.hu + eave, W = B.hv + eave, drop = (rh / B.hv) * eave;
  const r = hip ? Math.max(0, B.hu - B.hv) : L;
  // ensure consistent handedness: with v = (-uz, ux), increasing angle goes u -> v which is clockwise from above
  const flip = B.u[0] * B.v[1] - B.u[1] * B.v[0] < 0 ? -1 : 1;
  const Q = (u: number, v: number, h: number) => V(obbPoint(B, u, v * flip), h);
  const ye = y - drop, yr = y + rh;
  // Seen from the -v side looking toward +v: with u=+x, v=+z we look south, so right is -u.
  g.surf(roof);
  g.quad(Q(L, -W, ye), Q(-L, -W, ye), Q(-r, 0, yr), Q(r, 0, yr));
  g.quad(Q(-L, W, ye), Q(L, W, ye), Q(r, 0, yr), Q(-r, 0, yr));
  if (hip) { g.face3(Q(L, W, ye), Q(L, -W, ye), Q(r, 0, yr)); g.face3(Q(-L, -W, ye), Q(-L, W, ye), Q(-r, 0, yr)); }
  else { g.surf(gable); g.face3(Q(B.hu, B.hv, y), Q(B.hu, -B.hv, y), Q(B.hu, 0, yr)); g.face3(Q(-B.hu, -B.hv, y), Q(-B.hu, B.hv, y), Q(-B.hu, 0, yr)); }
  if (eave > 0 && ctx.lod === 0) { g.surf({ mat: 'timber', color: '#5a4a3e', ao: 0.5 }); g.cap(obbCorners(B, eave), ye, [], true); }
}

/** Roof that follows an arbitrary footprint by insetting (fallback for non-rectangular plans). */
export function insetRoof(ctx: BuildCtx, poly: Vec2[], y: number, rh: number, depth: number, roof: Surf) {
  const inner = safeInset(poly, depth);
  ctx.g.surf(roof); ctx.g.loft(poly, y, inner, y + rh); ctx.g.cap(inner, y + rh);
}

/** Slanted top: builds walls and a sloped cap from y to y+rh, highest toward `dir`. */
export function slantedTop(ctx: BuildCtx, poly: Vec2[], y: number, rh: number, dir: Vec2, wall: () => void, roof: Surf) {
  const ds = poly.map((q) => q[0] * dir[0] + q[1] * dir[1]), lo = Math.min(...ds), hi = Math.max(...ds);
  const H = (i: number) => y + (rh * (ds[i] - lo)) / (hi - lo || 1);
  wall();
  for (let i = 0; i < poly.length; i++) { const j = (i + 1) % poly.length; ctx.g.quad(V(poly[i], y), V(poly[j], y), V(poly[j], H(j)), V(poly[i], H(i))); }
  ctx.g.surf(roof);
  const c = centroid(poly), hc = y + (rh * (c[0] * dir[0] + c[1] * dir[1] - lo)) / (hi - lo || 1);
  for (let i = 0; i < poly.length; i++) { const j = (i + 1) % poly.length; ctx.g.face3(V(poly[i], H(i)), V(poly[j], H(j)), V(c, hc)); }
}

/** Generic roofline for p.roofline, starting at y and rising rh. */
export function roofCap(ctx: BuildCtx, part: Part, y: number, rh: number, slot: number) {
  const { g } = ctx, p = part.p, roof: Surf = { mat: roofMaterial(p.roofMat), color: p.roof };
  const boxy = part.area / (4 * part.obb.hu * part.obb.hv) > 0.82 && !part.holes.length;
  if (rh <= 0.01) return flatRoof(ctx, part, y, p.roofline === 'flat' ? 0.4 : 1.1);
  switch (p.roofline) {
    case 'gable': case 'hip': case 'mansard':
      if (part.holes.length) { flatRoof(ctx, part, y); g.surf(roof); g.sweep(part.poly, y, [[0.3, 0], [-3, rh], [-6, 0]]); return; }
      if (boxy) pitchedRoof(ctx, part.obb, y, rh, p.roofline !== 'gable', roof, wallSurf(p), ctx.lod === 2 ? 0 : 0.4);
      else insetRoof(ctx, part.poly, y, rh, Math.min(part.obb.hv * 0.7, rh * 1.6), roof);
      return;
    case 'sawtooth': {
      flatRoof(ctx, part, y, 0.3, part.poly, part.holes, false);
      const k = Math.max(1, Math.round((part.obb.hu * 2) / 8));
      for (let i = 0; i < k; i++) { const w = (2 * part.obb.hu) / k; pitchedRoof(ctx, { c: obbPoint(part.obb, -part.obb.hu + (i + 0.5) * w, 0), u: part.obb.v, v: part.obb.u, hu: part.obb.hv, hv: w / 2 }, y, rh, false, roof, wallSurf(p), 0); }
      return;
    }
    case 'pyramidal': case 'spire': {
      const o = part.obb, c = o.c, base = part.poly;
      flatRoof(ctx, part, y, 0, part.poly, part.holes, false);
      const h1 = p.roofline === 'spire' ? rh * 0.45 : rh;
      if (p.roofline === 'spire') {
        const mid = base.map((q) => [c[0] + (q[0] - c[0]) * 0.35, c[1] + (q[1] - c[1]) * 0.35] as Vec2);
        g.surf('metal', p.trim); g.loft(base, y, mid, y + h1); g.cap(mid, y + h1);
        g.cyl(c[0], y + h1, c[1], Math.max(0.5, o.hv * 0.08), rh - h1, 6, 0.1, false);
      } else { g.surf(roof); for (let i = 0; i < base.length; i++) g.face3(V(base[i], y), V(base[(i + 1) % base.length], y), V(c, y + h1)); }
      return;
    }
    case 'dome': {
      flatRoof(ctx, part, y, 0.6, part.poly, part.holes, false);
      const r = Math.min(part.obb.hv * 0.8, Math.max(rh * 1.2, 4));
      g.surf(roof); g.blob(part.obb.c[0], y, part.obb.c[1], r, rh, r, ctx.lod === 0 ? 20 : 10, 0, 0, true); return;
    }
    case 'slanted': {
      const fe = part.edges.find((e) => e.front) ?? part.edges[0];
      slantedTop(ctx, part.poly, y, rh, [-fe.n[0], -fe.n[1]], () => g.facade(slot), roof); return;
    }
    case 'curved': {
      let prev = part.poly;
      for (let i = 1; i <= 4; i++) {
        const t = (i / 4) * Math.PI * 0.5, ring = safeInset(part.poly, (1 - Math.cos(t)) * Math.min(rh, part.obb.hv * 0.8));
        if (i < 3) g.surf(trimSurf(p)); else g.surf(roof);
        g.loft(prev, y + Math.sin(((i - 1) / 4) * Math.PI * 0.5) * rh, ring, y + Math.sin(t) * rh); prev = ring;
      }
      g.surf(roof); g.cap(prev, y + rh); return;
    }
    case 'stepped': {
      flatRoof(ctx, part, y, 0.6, part.poly, [], false);
      let ring = part.poly; const st = Math.min(part.obb.hv * 0.25, 5);
      for (let i = 0; i < 2; i++) { ring = safeInset(ring, st); g.facade(slot); g.walls(ring, y + (i * rh) / 2, y + ((i + 1) * rh) / 2, p.bay); g.surf(roof); g.cap(ring, y + ((i + 1) * rh) / 2); }
      return;
    }
    default: { // crown: louvred screen
      g.surf('louvre', p.frame); g.walls(part.poly, y, y + rh);
      if (p.glowMode !== 'none') { g.light(p.glow, 2.5); g.sweep(part.poly, y + rh - 0.6, [[0.05, 0], [0.05, 0.5]]); }
      g.surf(roof); g.cap(part.poly, y + rh);
    }
  }
}

/** Real relief fins and ledges on one edge, for LOD0. Costs about 6 tris each. */
export function relief(ctx: BuildCtx, part: Part, e: Edge, y0: number, y1: number, vBase: number, maxFins = 400) {
  const p = part.p, g = ctx.g, f = frameOf(e, vBase), lo = y0 - vBase, hi = y1 - vBase;
  if (e.len < 2 || (p.fins[1] <= 0 && p.ledge <= 0)) return;
  const nb = Math.max(1, Math.round(e.len / p.bay)), bw = e.len / nb;
  if (p.ledge > 0) {
    g.surf(trimSurf(p));
    const step = Math.max(1, Math.ceil(((hi - lo) / p.floor) / 30));
    for (let h = Math.ceil((lo - 0.01) / p.floor) * p.floor; h < hi - 0.2; h += p.floor * step) g.box(f, 0, h - 0.12, 0, e.len, h + 0.12, p.ledge, 1 | F_TOP | F_BOTTOM);
  }
  if (p.fins[1] > 0) {
    let k = p.fins[0] > 0 ? Math.max(1, Math.round(e.len / p.fins[0])) : nb;
    k = Math.min(k, maxFins);
    g.surf('metal', p.frame);
    const w = Math.min(0.12, (e.len / k) * 0.08);
    for (let i = 0; i <= k; i++) { const s = p.fins[0] > 0 ? (i * e.len) / k : i * bw; g.box(f, s - w, lo, 0, s + w, hi, p.fins[1], 1 | F_LEFT | F_RIGHT | F_TOP); }
  }
}

/** A complete, plain building part. Good fallback and a starting point. */
export function basicMass(ctx: BuildCtx, part: Part, o: { slot?: number; ground?: GroundOpts; reliefUpTo?: number } = {}) {
  const { g, b } = ctx, p = part.p;
  const slot = o.slot ?? ctx.spec(p, { height: part.top });
  const rh = roofHeight(part), yTop = part.y1 - rh;
  underside(ctx, part);
  let y0 = part.y0;
  if (part.onGround) {
    if (yTop - b.groundY < ctx.plan.height + 1) { y0 = ctx.skirtY; }
    else y0 = groundStorey(ctx, part, o.ground ?? { slot: ctx.spec(p, { pattern: p.mat === 'glass' || p.kit === 'glass' ? 'mullion' : 'punched', floor: ctx.plan.height + 0.01, bay: Math.max(p.bay, 3), win: [0.8, 0.68], sill: 0.06, group: 1, split: [2, 1], interior: p.kit === 'condo' || p.kit === 'hdb' ? 'lobby' : p.interior, glowMode: 'none' }) });
  }
  facadeWalls(ctx, part, slot, y0, yTop, part.onGround && y0 === ctx.skirtY ? b.groundY : y0, wallSurf(p));
  if (ctx.lod === 0 && (o.reliefUpTo ?? 30) > 0) for (const e of part.edges) {
    if (e.rank < 0.3) continue;
    const lo = Math.max(y0, b.groundY + e.ctx.abut);
    if (lo < yTop) relief(ctx, part, e, lo, Math.min(yTop, lo + (o.reliefUpTo ?? 30)), y0 === ctx.skirtY && part.onGround ? b.groundY : y0, 60);
  }
  roofCap(ctx, part, yTop, rh, slot);
  return slot;
}

/** Recessed storefront infill that honours opening modes: door panel + side glazing. */
export function infillGlazing(ctx: BuildCtx, f: Frontage, fr: Frame, slot: number, depth = 0.15) {
  const { g } = ctx, o = f.opening, d = f.doors[0];
  const a = Math.max(o.from, d.along - d.width / 2), c = Math.min(o.to, d.along + d.width / 2);
  g.beginInfill(f.id, 'door'); g.pane(fr, slot, a, o.sill, c, d.height, -depth); g.endInfill();
  g.beginInfill(f.id, 'glass');
  g.pane(fr, slot, o.from, o.sill, a, o.top, -depth); g.pane(fr, slot, c, o.sill, o.to, o.top, -depth);
  g.pane(fr, slot, a, d.height, c, o.top, -depth); g.endInfill();
}
