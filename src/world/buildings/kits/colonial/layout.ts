import { clamp, pointInPoly } from '../../core/geom';
import type { Building, Edge, GroundPlan, Override, Part, SrcBuilding } from '../../core/types';
import { civicKind, floodlit } from './civic';
import { clubSplit } from './club';
import { isFitted } from './halls';
import { isPier, pierStack } from './pier';
import { depthBehind } from './roof';
import { isStreamline } from './streamline';
import { PITCH, civic, isStyle, known } from './styles';
import type { Style } from './styles';

export interface Layout {
  st: Style; pitched: boolean; rh: number; top: number; // top above ground
  gf: number; n: number; fl: number; front: Edge; active: Set<number>; recess: number; step: number; kind: 'lobby' | 'shop' | 'none'; chapel: boolean;
}

const memo = new WeakMap<Part, Layout>();
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1];
const ang = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

function depthAt(part: Part, e: Edge, s: number) { return depthBehind(part, e.a[0] + e.t[0] * s, e.a[1] + e.t[1] * s, e.n[0], e.n[1]); }
export function minDepth(part: Part, e: Edge, s0 = Math.min(2, e.len * 0.2), s1 = e.len - Math.min(2, e.len * 0.2)) {
  let d = Infinity;
  for (let i = 0; i <= 4; i++) d = Math.min(d, depthAt(part, e, s0 + ((s1 - s0) * i) / 4));
  return d;
}

function chooseFront(b: Building, part: Part, st: Style): Edge {
  const es = part.edges, kn = known(b.src), o = part.obb;
  const want = b.override?.front ?? (kn?.f || undefined);
  const core = es.find((e) => e.front) ?? es[0];
  let best = core, bs = -1;
  const chapelAxis = st === 'chapel' && o.hu > o.hv * 1.3;
  for (const e of es) {
    if (e.len < 2.5) continue;
    let sc = Math.sqrt(Math.min(e.len, 40)) * (0.4 + e.rank);
    if (e.ctx.abut >= 2) sc *= 0.05;
    if (part.p.x.centerpiece === 'tinted' && e.len < 30) sc *= 0.1;
    if (want !== undefined) sc *= 0.02 + 6 * Math.max(0, 1 - ang(e.bearing, want) / 50);
    else if (chapelAxis && Math.abs(dot(e.n, o.u)) > 0.85) sc *= 2.2;
    // mosques and shrines face the street of their address
    else if (part.p.x.form === 'mosque' && b.src.street && e.ctx.street === b.src.street && e.len >= 6) sc *= 3;
    // outer position along the normal favours projecting centre blocks
    const mx = (e.a[0] + e.b[0]) / 2 - o.c[0], mz = (e.a[1] + e.b[1]) / 2 - o.c[1];
    const out = mx * e.n[0] + mz * e.n[1], side = Math.abs(mx * e.t[0] + mz * e.t[1]);
    const ext = Math.abs(dot(e.n, o.u)) * o.hu + Math.abs(dot(e.n, o.v)) * o.hv;
    sc *= 0.8 + 0.3 * clamp(out / (ext || 1), 0, 1) + 0.2 * (1 - clamp(side / o.hu, 0, 1));
    if (part.p.x.portico === 'porch') sc *= (e.len < 6 ? 0.3 : 1) * (1.3 - clamp(side / o.hu, 0, 1)) * (0.6 + clamp(out / (ext || 1), 0, 1));
    if (Math.abs(ang(e.bearing, core.bearing)) < 20) sc *= 1.3;
    if (e.curved && e.len < 6) sc *= 0.4;
    if (sc > bs) { bs = sc; best = e; }
  }
  return best;
}

/** The principal mass of a building, ignoring low decks that enclose it. */
export function isMain(b: Building, part: Part) {
  const m = b.parts[b.main];
  if (m.top - m.base > 1.5) return part === m;
  let best = m;
  for (const q of b.parts) if (q.top - q.base > 1.5 && (best === m || q.area > best.area)) best = q;
  return part.index === best.index;
}

/** Walls standing inside a sibling part that is now a low deck are exposed again. */
export function unblock(part: Part, src: SrcBuilding, o: Override) {
  const kn = known(src);
  if (kn?.h && kn.p?.x?.hall && kn.p.x.hall === part.p.x.hall && /cinema|station|mission|cathedral|chambers|suites|clan|gatehouse/.test(String(part.p.x.hall)) && o.h === undefined && o.addH === undefined && !o.mass && o.parts?.[part.id]?.h === undefined && (src.parts.length === 1 || part.top >= src.h - 0.5)) part.top = kn.h;
  if ((isPier(part) || part.p.x.hall === 'club') && kn?.h && o.h === undefined && o.addH === undefined && o.parts?.[part.id]?.h === undefined) part.top = Math.max(part.top, kn.h);
  if (o.mass && floodlit(part)) {
    // replacement masses inherit stale abutment; measure it against the sibling masses
    const sibs = o.mass.filter((m, i) => `${src.id}/m${i}` !== part.id && m.poly && m.y0 < 1);
    part.edges = part.edges.map((e) => {
      let abut = 0;
      for (const m of sibs) if ([0.2, 0.5, 0.8].every((t) => pointInPoly(e.a[0] + e.t[0] * e.len * t + e.n[0] * 0.8, e.a[1] + e.t[1] * e.len * t + e.n[1] * 0.8, m.poly!))) abut = Math.max(abut, m.y1);
      return { ...e, ctx: { ...e.ctx, abut }, rank: abut >= part.top - 1 ? 0.05 : Math.max(e.rank, 0.6) };
    });
  }
  if (!o.parts || !part.onGround) return;
  const decks = src.parts.filter((q) => q.id !== part.id && (o.parts![q.id]?.h ?? q.y1) < 2 && q.y1 > 2);
  if (!decks.length) return;
  part.edges = part.edges.map((e) => {
    const x = (e.a[0] + e.b[0]) / 2 + e.n[0] * 0.5, z = (e.a[1] + e.b[1]) / 2 + e.n[1] * 0.5;
    return e.ctx.abut >= 2 && decks.some((q) => pointInPoly(x, z, q.poly, q.holes)) ? { ...e, ctx: { ...e.ctx, abut: 0 }, rank: 0.8 } : e;
  });
}

export function layoutOf(b: Building, part: Part): Layout {
  const hit = memo.get(part); if (hit) return hit;
  const p = part.p, st: Style = isStyle(p.style) ? p.style : 'arcade', H = part.top - part.base;
  const main = isMain(b, part), ov = b.override, pov = ov?.parts?.[part.id];
  const fixed = ov?.h !== undefined || ov?.addH !== undefined || ov?.roofH !== undefined || ov?.floors !== undefined || ov?.floor !== undefined || pov !== undefined;
  const kn = known(b.src);
  let pitched = /hip|gable|pyramidal|mansard/.test(p.roofline) && H > 3 && part.obb.hv > 1.2 && !(part.covered.length && b.parts.length > 2 && p.roofline !== 'gable' && !floodlit(part));
  const osm = part.src.roofShape && !part.src.roofH && ov?.roofH === undefined;
  let top = part.top, rh = pitched ? Math.min(osm ? Math.min(p.roofH, 4, part.obb.hv * 0.55) : p.roofH || 3, H * 0.45) : /flat|parapet|pediment|hip|gable|pyramidal|mansard/.test(p.roofline) || p.roofH <= 0 ? 0 : Math.min(p.roofH, H * 0.4);
  if (pitched && st !== 'chapel' && !fixed && !kn?.p?.roofH && ov?.roofH === undefined) rh = Math.min(rh, Math.max(1.5, H * 0.3));
  if (pitched && part.covered.length && !part.onGround) rh = Math.min(rh, 2);
  const lim: Record<Style, [number, number]> = { palladian: [4.1, 6.2], arcade: [3.7, 5.4], bungalow: [3.5, part.area > 800 ? 4.9 : 4.3], deco: [3.3, 5], interwar: [3.5, 5.4], chapel: [5, 13], monument: [3, 30] };
  let chapel = false;
  let n = Math.max(1, Number(p.x.floors) || p.floors), gf: number, fl: number;
  const single = b.parts.length === 1;
  const level = b.src.hSrc !== 0 || kn?.n;
  if (st === 'chapel' && ((main && H > 3.5) || (H > 8 && H < 26 && part.onGround && part.area > 250))) {
    n = 1; chapel = true;
    let body = H - rh;
    if (!fixed && single) {
      body = clamp(body, clamp(Math.max(H * 1.3, 5), 5, part.area > 300 && part.obb.hv > 6 ? 9 : 6), clamp(part.obb.hv * 1.7, 8, 16));
      if (pitched && kn?.p?.roofH === undefined) rh = clamp(Math.min(part.obb.hv, 10) * (p.x.arch === 'pointed' ? 1 : 0.6), 2.5, 7.5);
      top = body + rh;
    }
    gf = clamp(Math.min(p.gf, body * 0.7), 2.4, 6); fl = body;
  } else if (!part.onGround) {
    if (pitched && H > 20) { pitched = false; rh = 0; }
    n = Math.max(1, Math.round((H - rh) / Math.min(6, Math.max(3, p.floor)))); fl = (H - rh) / n; gf = 0;
  } else {
    let [lo, hi] = lim[st];
    if (p.x.form === 'mosque') hi = 8;
    // inter-war civic blocks have taller storeys than the 3.6 m assumed for derived heights
    else if (p.x.form === 'stripped' && b.src.hSrc === 1) lo = 4.3;
    else if (p.x.form === 'modern' && b.src.levels) hi = 7;
    else if (!kn && !b.src.levels && b.src.hSrc === 2 && n <= 2 && H > 12) hi = Math.max(hi, 6.5);
    let body = H - rh;
    if (!fixed && single) {
      if (body / n < lo) {
        if (pitched) rh = Math.min(Math.max(rh, 2.2), Math.max(1.6, part.obb.hv * PITCH[st]), 3);
        // heights derived from a storey count leave out the roof, so the roof sits on top of them
        const derived = b.src.hSrc === 1 && !!b.src.levels && !kn;
        body = derived ? Math.max(Math.min(n * lo, Math.max(body, H * 1.2 - rh)), Math.min(n * lo, H)) : Math.min(n * lo, Math.max(body, H * (level ? 1.2 : 1.1) - rh));
        if (body / n < 2.9 && n > 1) n = Math.max(1, Math.floor(body / 3.2));
      }
      if (body / n > hi) { if (kn?.n || p.x.form === 'mosque') body = Math.max(n * hi, H * 0.65 - rh); else n = Math.max(n, Math.round(body / ((lo + hi) / 2))); }
      top = body + rh;
      fl = body / n; gf = fl; n -= 1;
      if (n > 0) { gf = fl * (p.x.form === 'stripped' ? 1.15 : 1.03); fl = (body - gf) / n; }
    } else if (ov?.floors !== undefined || ov?.floor !== undefined || ov?.gf !== undefined || pov) {
      gf = Math.min(p.gf, body); n = ov?.floors !== undefined || pov?.floors !== undefined ? Math.max(0, p.floors - 1) : Math.max(0, Math.round((body - gf) / p.floor));
      if (n && ov?.gf === undefined && pov?.gf === undefined) gf = body / (n + 1);
      fl = n ? (body - gf) / n : gf; if (!n || fl < 1.5) { n = 0; gf = fl = body; }
    } else {
      n = Math.max(1, Math.round(body / clamp(p.floor, 3.4, 5.5))); gf = fl = body / n; n -= 1;
    }
  }
  if (!part.onGround) gf = 0;
  const front = chooseFront(b, part, st);
  const active = new Set<number>();
  let recess = part.onGround ? p.arcade : 0, kind: Layout['kind'] = 'lobby';
  if (ov?.arcade === undefined && recess > 0 && (gf < 3.2 || !main && b.parts.length > 3)) recess = 0;
  if (st === 'monument' || p.base === 'blank' || p.base === 'void' || H < 3 || part.area < 30) { kind = 'none'; recess = 0; }
  else if (p.base === 'shops' && (!civic(b.src) || ov?.base === 'shops')) kind = 'shop';
  // keep within core's own recess limit so both agree
  const core = part.edges.find((e) => e.front);
  if (core) recess = Math.min(recess, Math.abs(dot(core.n, part.obb.u)) > 0.7 ? part.obb.hu * 0.6 : part.obb.hv * 0.8);
  if (recess < 0.8 && ov?.arcade === undefined) recess = 0;
  if (kind !== 'none' && part.onGround && front.len >= 3) {
    const ok = (e: Edge) => e.len >= (st === 'chapel' ? 4.5 : 5.5) && e.ctx.abut < 1 && minDepth(part, e) > recess + 3.2;
    const N = part.edges.length;
    const all = (st === 'arcade' && recess > 0) || p.x.portico === 'verandah' && recess > 0 || ov?.base === 'arcade' || ov?.arcade !== undefined;
    const wide = kind === 'shop' && ov?.base !== 'lobby';
    // the portico recess goes on the front; for pediment porches only flush doors
    const frontOk = recess > 0 ? ok(front) : true;
    if (!frontOk && ov?.arcade === undefined && p.x.portico !== 'colonnade') recess = 0;
    active.add(front.i);
    for (const e of part.edges) {
      if (e === front || e.ctx.abut >= 1) continue;
      const same = dot(e.n, front.n) > 0.9;
      const exposed = e.ctx.roadClass >= 2 || st === 'arcade';
      if (recess > 0 && all && ok(e) && e.len >= 9 && (same || (exposed && e.ctx.road < 45) || p.x.portico === 'verandah')) active.add(e.i);
      else if (recess === 0 && wide && (e.len >= 8 || (kn?.p?.pattern === 'ribbon' && e.len >= 5)) && (kn?.p?.pattern === 'ribbon' || e.ctx.roadClass >= 2 && e.ctx.road < 40 || same || (b.src.places?.length ?? 0) >= 6 && e.len >= 12)) active.add(e.i);
    }
    if (recess > 0 && st === 'chapel' && p.x.portico === 'colonnade') for (const e of part.edges) if (ok(e)) active.add(e.i);
    if (recess > 0) {
      // drop edges whose neighbours would fold the inner ring
      for (const i of [...active]) {
        const e = part.edges[i];
        for (const nb of [part.edges[(i + N - 1) % N], part.edges[(i + 1) % N]]) {
          const d = dot(e.t, nb.t);
          if (active.has(nb.i)) { if (d < -0.5) active.delete(i); continue; }
          const convex = nb.i === (i + 1) % N ? dot(e.t, nb.n) > 0 : dot(nb.t, e.n) < 0;
          if ((!convex && nb.len < recess + 0.5 && d < 0.9) || d < -0.3 || (convex && nb.len < Math.min(recess, 1.8) && d < 0.9)) active.delete(i);
        }
      }
      if ((!active.size || (kind === 'lobby' && !active.has(front.i) && p.x.portico !== 'colonnade')) && ov?.arcade === undefined) { recess = 0; active.clear(); active.add(front.i); }
    }
  }
  if (chapel && recess > 0) gf = clamp(Math.max(gf, fl * 0.42), 3, 6.5);
  const step = recess > 0 || kind === 'shop' ? 0.15 : st === 'deco' || st === 'interwar' ? 0.3 : 0.45;
  const L: Layout = { st, pitched, rh, top, gf, n, fl, front, active, recess: part.onGround ? recess : 0, step, kind, chapel };
  memo.set(part, L);
  return L;
}

export const clubOf = (b: Building, part: Part) => { if (part.p.x.hall !== 'club' || !part.onGround || b.parts.length > 1) return null; const L = layoutOf(b, part); return L.st === 'bungalow' && L.n > 0 ? clubSplit(part, L.front, L.gf) : null; };

export function groundPlan(b: Building, part: Part): GroundPlan {
  if (isFitted(b, part)) return { height: 4.2, recess: 0, edges: 'none', walkable: false };
  if (civicKind(part)) return { height: part.p.gf, recess: 0, edges: 'none', walkable: false };
  if (clubOf(b, part)) return { height: layoutOf(b, part).gf, recess: 0, edges: 'none', walkable: false };
  if (isStreamline(part)) return { height: part.p.gf, recess: 0, edges: 'none', walkable: false };
  if (isPier(part)) return { height: pierStack(part).H, recess: 0, edges: 'none', walkable: false };
  const L = layoutOf(b, part), p = part.p;
  const edges = (e: Edge) => L.active.has(e.i) && !e.hole;
  const head = L.gf - L.step;
  if (L.kind === 'none' || floodlit(part)) return { height: Math.max(2, L.gf), recess: 0, edges: 'none', walkable: false };
  if (L.kind === 'shop' && p.x.form === 'stripped' && !L.recess) {
    // one tenant opening per structural bay, between heavy piers
    const unit = (e: Edge) => e.len / Math.max(1, Math.round(e.len / p.bay));
    return { height: L.gf, recess: 0, step: L.step, unit: unit(L.front), edgeUnit: unit, kind: 'shop', edges, pier: 0.85, openingTop: clamp(head - 0.8, 2.4, 3.4), depth: 8 };
  }
  if (L.kind === 'shop') {
    const k = Math.max(1, Math.round(7.5 / p.bay));
    const bayW = L.front.len / Math.max(1, Math.round(L.front.len / p.bay));
    return { height: L.gf, recess: L.recess, step: L.step, unit: Math.max(4, bayW * k), kind: 'shop', edges, pier: 0.6, openingTop: clamp(head - 1.3, 2.4, 3.4), depth: 8 };
  }
  // on unlisted edges of an arcade only the principal front keeps a door
  const kind = (e: Edge) => (e.i === L.front.i ? 'lobby' as const : null);
  return { height: L.gf, recess: L.recess, step: L.step, unit: 0, kind, edges, openingTop: clamp(Math.min(head - 0.9, 3.8), 2.2, 4), depth: L.st === 'chapel' ? 12 : 8 };
}
