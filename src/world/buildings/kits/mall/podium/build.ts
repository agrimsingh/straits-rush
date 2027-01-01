// Assembles a podium from its data: ground plan, tenant units, cladding spans, entrances and boards.
import { farMass } from '../../../core/baseline';
import { bevelBox, trimBox } from '../../../core/detail';
import { clamp, inset, obb, obbCorners, orient, pointInPoly, rayRing, shadeHex, simplify } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { groundRing, isSetBack, wallWithHoles } from '../../../core/shapes';
import { F_BACK, F_BOTTOM, F_FRONT, F_TOP, at, frameBetween, frameOf } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Building, Edge, Frontage, FrontageKind, GroundPlan, Part, Vec2 } from '../../../core/types';
import { Budget, ceiling, deck, rngFor } from '../util';
import { FACE3, SHELL5, col, glassSlot, ledge, paint, solidSlot } from './pen';
import type { Pen } from './pen';
import { board, canopy, cladding, coffer, column, cutsCladding, entrance, proud } from './pieces';
import { lip, ribs } from './relief';
import { tenantFront, tenantsOf } from './tenants';
import type { Tenant } from './tenants';
import type { Entrance, Face, Ground, Podium, Span, Use } from './types';

interface Cut extends Span { s0: number; s1: number; E?: Entrance }
interface Side { e: Edge; face?: Face; cuts: Cut[]; ents: Entrance[]; active: boolean; shops: boolean; unit: number; lo: number; span: number; count: number; hidden: boolean }

const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
function faceOf(P: Podium, e: Edge): Face | undefined {
  return P.faces?.find((q) => q.edge === e.i) ?? P.faces?.find((q) => Array.isArray(q.edge) && q.edge.includes(e.i)) ?? P.faces?.find((q) => q.edge === undefined && q.bearing !== undefined && angDiff(q.bearing, e.bearing) < 30);
}

/** True when a taller mass of the same building occupies this wall. */
function buried(b: Building, part: Part, e: Edge): boolean {
  if (b.parts.length < 2) return false;
  const others = b.parts.filter((o) => o.index !== part.index && o.onGround && o.p.kit === 'mall' && (o.top > part.top + 0.3 || (Math.abs(o.top - part.top) <= 0.3 && o.index < part.index)));
  if (!others.length) return false;
  return [0.2, 0.5, 0.8].every((t) => {
    const x = e.a[0] + e.t[0] * e.len * t - e.n[0] * 0.6, z = e.a[1] + e.t[1] * e.len * t - e.n[1] * 0.6;
    return others.some((o) => pointInPoly(x, z, o.poly, o.holes));
  });
}

const KIND: Record<Use, FrontageKind | null> = { shop: 'shop', food: 'food', lobby: 'lobby', blank: null, carpark: null };

function sides(b: Building, part: Part, P: Podium, recess: number): Side[] {
  const G = P.ground, n = part.edges.length;
  const out: Side[] = part.edges.map((e) => {
    const face = faceOf(P, e), hidden = buried(b, part, e);
    const open = e.ctx.abut < 2 && !hidden;
    const street = P.allRound || e.front || e.rank >= 0.5 || (e.ctx.roadClass >= 2 && e.ctx.road < 40);
    const active = open && (face?.active ?? street);
    const cuts: Cut[] = [];
    const given = (face?.spans ?? [{}]).map((s) => ({ ...s, s0: clamp(s.from ?? 0, 0, e.len), s1: clamp(s.to ?? e.len, 0, e.len) })).filter((s) => s.s1 - s.s0 > 0.05).sort((p, q) => p.s0 - q.s0);
    let x = 0;
    for (const s of given) { if (s.s0 > x + 0.05) cuts.push({ s0: x, s1: s.s0 }); cuts.push(s); x = s.s1; }
    if (x < e.len - 0.05) cuts.push({ s0: x, s1: e.len });
    const ents = (face?.entrances ?? []).filter((E) => E.at > 0 && E.at < e.len);
    const shops = active && e.len >= 4.5 && cuts.some((s) => KIND[s.use ?? 'shop']);
    return { e, face, cuts, ents, active, shops, unit: given.find((s) => s.unit)?.unit ?? G.unit, lo: 0, span: e.len, count: 1, hidden };
  });
  // mirror core's unit layout so uses and entrances land on the intended units
  for (const S of out) {
    const e = S.e, pv = out[(e.i + n - 1) % n], nx = out[(e.i + 1) % n];
    const corner = (o: Side) => recess >= 0.05 && o.active && Math.abs(o.e.t[0] * e.t[0] + o.e.t[1] * e.t[1]) < 0.95;
    const trim = (o: Side) => { const c = e.t[0] * o.e.t[0] + e.t[1] * o.e.t[1]; return recess * Math.sqrt(Math.max(0, (1 - c) / Math.max(0.2, 1 + c))) + recess * 0.3; };
    S.lo = corner(pv) ? trim(pv) : 0;
    S.span = e.len - S.lo - (corner(nx) ? trim(nx) : 0);
    S.count = Math.min(40, Math.max(1, Math.round(S.span / S.unit)));
  }
  return out;
}

const cutAt = (S: Side, s: number) => S.cuts.find((c) => s >= c.s0 && s < c.s1) ?? S.cuts[S.cuts.length - 1];
const inEnt = (S: Side, s: number) => S.ents.find((E) => Math.abs(s - E.at) < E.w / 2);

export function podiumPlan(b: Building, part: Part, P: Podium): GroundPlan {
  const G = P.ground;
  if (P.hidden) return { height: G.h, recess: 0, edges: 'none' };
  if (P.plaza) {
    const Z = P.plaza, posts = part.holes.map((h) => ({ ring: orient(inset(orient(h), -Z.skirt)), top: Z.h }));
    const R = plazaRoof(part, P);
    if (R) for (const q of R.cols) { const p = at(R.f, q[0], 0, q[1]), r = Z.roof.cols.w / 2; posts.push({ ring: orient([[p[0] - r, p[2] - r], [p[0] + r, p[2] - r], [p[0] + r, p[2] + r], [p[0] - r, p[2] + r]]), top: Z.roof.h }); }
    // the smallest valid solid keeps the mapped outline open; skirts and columns carry the collision
    return { height: Z.h, recess: 0, edges: 'none', posts, solid: posts[0]?.ring };
  }
  const S = sides(b, part, P, G.recess);
  const posts: { ring: Vec2[]; top: number }[] = [];
  for (const s of S) for (const E of s.ents) {
    const C = E.canopy; if (!C?.posts) continue;
    const f = frameOf(s.e, 0), o = C.over ?? 0, a = Math.max(0, E.at - E.w / 2 - o), c = Math.min(s.e.len, E.at + E.w / 2 + o);
    const m = Math.max(1, Math.round((c - a - 2) / (C.posts.pitch ?? 30))), r = C.posts.w / 2, d = C.depth - (C.posts.inset ?? 0.8);
    for (let i = 0; i <= m; i++) { const x = a + 1 + ((c - a - 2) * i) / m; posts.push({ ring: orient([[-r, -r], [r, -r], [r, r], [-r, r]].map(([u, v]) => { const p = at(f, x + u, 0, d + v); return [p[0], p[2]] as Vec2; })), top: C.h }); }
  }
  return {
    height: G.h, recess: G.recess, maxRecess: Math.max(G.recess, 0), unit: G.unit, pier: G.pier / 2, openingTop: G.open, depth: 9,
    edgeUnit: (e) => S[e.i].unit,
    edges: (e) => !e.hole && S[e.i].active,
    kind: (e) => (S[e.i].shops ? 'shop' : null),
    unitKind: (e, i, n) => {
      const s = S[e.i], w = s.span / n, m = s.lo + (i + 0.5) * w;
      const E = inEnt(s, m) ?? s.ents.find((q) => Math.abs(q.at - m) <= w / 2);
      if (E) return E.kind === 'portico' ? null : 'lobby';
      return KIND[cutAt(s, m).use ?? 'shop'];
    },
    ...(posts.length ? { posts } : {}),
  };
}

function makePen(ctx: BuildCtx, part: Part, P: Podium, cap: number, texts: number): Pen {
  const p = part.p, near = ctx.lod === 0;
  return {
    ctx, g: ctx.g, near, rich: near && (ctx.g.quality ?? 1) >= 1, bud: new Budget(ctx.g, cap), P, p, part, top: part.top, texts,
    pal: { wall: p.wall, trim: p.trim, accent: p.accent, frame: p.frame, glass: p.glass, dark: P.dark ?? '#2e2f31', pier: P.pier ?? p.trim, alt: P.alt ?? shadeHex(p.wall, 0.9) },
  };
}

/** Split spans at the entrances that replace cladding. */
function pieces(S: Side): Cut[] {
  let cuts = S.cuts;
  for (const E of S.ents) {
    if (!cutsCladding(E)) continue;
    const a = clamp(E.at - E.w / 2, 0, S.e.len), c = clamp(E.at + E.w / 2, 0, S.e.len), next: Cut[] = [];
    let host: Cut | undefined;
    for (const q of cuts) {
      if (q.s1 <= a || q.s0 >= c) { next.push(q); continue; }
      host ??= q;
      if (a - q.s0 > 0.05) next.push({ ...q, s1: a });
      if (q.s1 - c > 0.05) next.push({ ...q, s0: c });
    }
    next.push({ ...host, canopy: undefined, s0: a, s1: c, E });
    cuts = next.sort((p, q) => p.s0 - q.s0);
  }
  return cuts;
}

/** One facade that carries the mix of cladding and glazing at a distance. */
export function farSlot(ctx: BuildCtx, part: Part, P: Podium): number {
  const F = P.far ?? { win: [0.6, 0.6] as [number, number], bay: 8, floor: 5, sill: 0.2 };
  return ctx.spec(part.p, { pattern: F.pattern ?? 'grid', win: F.win, bay: F.bay, floor: F.floor, sill: F.sill, trim: part.p.wall, mat: P.finish.mat, group: 1, glowMode: part.p.glowMode === 'wash' ? 'wash' : 'none' });
}

export function buildPodium(ctx: BuildCtx, part: Part, P: Podium, cap: number, texts = 40) {
  if (P.hidden) return;
  const k = makePen(ctx, part, P, cap, texts), { g, near } = k, b = ctx.b, gy = b.groundY, G = P.ground;
  g.baseSlot = solidSlot(k);
  if (P.plaza) return plaza(k);
  const H = Math.min(ctx.plan.height, part.top), recess = ctx.plan.recess;
  const S = sides(b, part, P, recess), inner = groundRing(ctx, part), n = part.poly.length;
  const T = tenantsOf(ctx, part, G, P.notTenants);
  const byEdge = new Map<number, Frontage[]>();
  for (const q of ctx.frontages) if (q.part === part.index) { ctx.ownFrontage(q); const l = byEdge.get(q.edge); if (l) l.push(q); else byEdge.set(q.edge, [q]); }
  const order = S.slice().sort((p, q) => (q.face ? 4 : 0) + (q.e.front ? 2 : 0) + q.e.rank - ((p.face ? 4 : 0) + (p.e.front ? 2 : 0) + p.e.rank));
  let rank = 0;
  for (const s of order) {
    const e = s.e; if (s.hidden || e.ctx.abut >= part.top - 0.3) continue;
    const f = frameOf(e, gy), cuts = pieces(s), fs = byEdge.get(e.i) ?? [];
    const back = isSetBack(ctx, e), d = back ? -recess : 0;
    const rear = !s.active && !s.face;
    const cladOf = (c: Cut) => c.clad ?? (rear && P.rear ? P.rear : P.clad);
    if (e.ctx.abut < H) ground(k, s, f, cuts, fs, T, d, H, inner, cladOf);
    const lo = Math.max(H, e.ctx.abut > 0.5 ? e.ctx.abut - 0.3 : 0);
    const fine = near && (s.active || !!s.face || e.rank > 0.15) && k.bud.can(e.len * 12, 300);
    if (!near && !s.ents.some((q) => q.kind === 'portico') && (e.len < 14 || (!s.face && rank++ > 1) || (rank > 1 && !surveyed(k)))) {
      // secondary walls at mid distance
      if (part.top > lo) g.facadeRect(f, farSlot(ctx, part, P), P.far?.bay ?? 8, 0, lo, e.len, part.top, 0, H);
    } else for (const c of cuts) {
      const C = cladOf(c), W = { f, s0: c.s0, s1: c.s1, lo, hi: part.top, u: e.s0, fine, recess: -d };
      if (c.E) entrance(k, W, { ...c.E, at: (c.s0 + c.s1) / 2, w: c.s1 - c.s0 }, C, { h: H, open: G.open });
      else cladding(k, W, C);
      if (c.canopy && e.ctx.abut < 1) canopy(k, f, c.s0, c.s1, c.canopy, -d);
      else if (G.canopy && !c.E && fs.length && e.ctx.abut < 1 && c.use !== 'blank' && c.use !== 'carpark' && (near || e.front)) {
        const reach = e.ctx.roadClass >= 3 && e.ctx.roadClass <= 4 ? Math.min(G.canopy.depth, Math.max(0.8, e.ctx.road - 0.5)) : G.canopy.depth;
        canopy(k, f, Math.max(c.s0, fs[0].s), Math.min(c.s1, fs[fs.length - 1].s + fs[fs.length - 1].width), { ...G.canopy, depth: reach }, -d);
      }
    }
    if (e.ctx.abut < 1 && (near || surveyed(k) || s.e.front)) for (const E of s.ents) if (!cutsCladding(E)) entrance(k, { f, s0: 0, s1: e.len, lo, hi: part.top, u: e.s0, fine, recess: -d }, E, cladOf(cutAt(s, E.at)), { h: H, open: G.open });
    for (const B of s.face?.boards ?? []) {
      const C = cladOf(cutAt(s, B.at)), clear = near ? Math.max(proud(C) + 0.5, C.piers ? Math.max(C.piers.out, proud(C) + 0.4) + 0.2 : 0) : 0.3;
      board(k, f, near && B.out !== undefined && B.kind !== 'name' ? { ...B, out: Math.max(B.out, clear + 0.3) } : B, clear);
    }
    if (back) for (const [nb, q, r] of [[part.edges[(e.i + n - 1) % n], e.a, inner[e.i]], [part.edges[(e.i + 1) % n], e.b, inner[(e.i + 1) % n]]] as [Edge, Vec2, Vec2][]) {
      if (isSetBack(ctx, nb) || Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.1) continue;
      paint(k, G.wall ?? 'dark', G.pierMat, 0, 0.75);
      for (const sf of [frameBetween(q, r, gy), frameBetween(r, q, gy)]) g.rect(sf, 0, -3, sf.len, H);
    }
  }
  for (const h of part.holes) { g.facade(solidSlot(k)); g.walls(h, ctx.skirtY, part.y1); }
}

const stripSlot = (k: Pen, c: string) => k.ctx.spec(k.p, { pattern: 'grid', bay: 10, floor: 8, win: [0.85, 0.95], sill: 0, recess: 0, split: [3, 1], group: 1, wall: c, trim: c, mat: 'concrete', interior: 'shop', lit: 0.95, emit: 0.8, warm: 0.65, glowMode: 'none', zone: 1 });

const surveyed = (k: Pen) => k.P.params !== undefined;

function ground(k: Pen, s: Side, f: Frame, cuts: Cut[], fs: Frontage[], T: Map<string, Tenant>, d: number, H: number, inner: Vec2[], cladOf: (c: Cut) => Podium['clad']) {
  const { g, near, ctx } = k, G = k.P.ground, e = s.e, gy = ctx.b.groundY, n = inner.length;
  const A = inner[e.i], B = inner[(e.i + 1) % n], proj = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
  const moved = ctx.plan.recess >= 0.05;
  let w0 = moved ? proj(A) : 0, w1 = moved ? proj(B) : e.len;
  if (fs.length) { const z = fs[fs.length - 1]; w0 = Math.min(w0, fs[0].s + fs[0].opening.from); w1 = Math.max(w1, z.s + z.opening.to); }
  const back = d < -0.05, ao0 = back ? 0.75 : 0.9, ao1 = back ? 0.5 : 0.75;
  const wallC = col(k, G.wall, 'dark'), headC = col(k, G.head ?? G.wall, 'dark');
  const porticos = cuts.filter((c) => c.E?.kind === 'portico');
  const holes = [
    ...(near ? fs.map((q) => ({ s0: q.s + q.opening.from, s1: q.s + q.opening.to, h0: q.floorY - gy, h1: q.floorY - gy + q.opening.top })) : []),
    ...porticos.map((c) => ({ s0: c.s0, s1: c.s1, h0: -3, h1: H })),
  ].sort((p, q) => p.s0 - q.s0);
  if (w1 - w0 > 0.1) {
    if (!s.active && !fs.length) {
      g.facade(solidSlot(k, shadeHex(k.pal.wall, 0.88))); g.rect(f, w0, -3, w1, H, d, [e.s0, 0], 0.85, 0.95);
      if (near && e.len > 14 && e.ctx.abut < 1) {
        const r = rngFor(ctx.b.seed, e.i, 77);
        for (let x = 4 + r.range(0, 6); x < e.len - 6; x += r.range(12, 24)) {
          if (r.chance(0.5)) { g.surf('metal', '#5a5d5f'); g.rect(f, x, 0.1, x + 1.8, 2.4, d + 0.05); g.surf('concrete', '#8a8884'); g.box(f, x - 0.25, -1, d, x, 2.4, d + 0.4, FACE3); g.box(f, x + 1.8, -1, d, x + 2.05, 2.4, d + 0.4, FACE3); g.box(f, x - 0.5, 2.4, d, x + 2.3, 2.65, d + 1.1, SHELL5); }
          else { g.surf('louvre', '#6a6d6e'); g.box(f, x, H - 2.4, d, x + 3.5, H - 0.8, d + 0.35, SHELL5); g.surf('concrete', '#8a8884'); lip(k, f, x - 0.3, x + 3.8, H - 0.7, d, 0.8, 0.2, true); }
        }
      }
    } else {
      paint(k, wallC, G.pierMat);
      const headY = Math.min(H, G.open + 0.15);
      wallWithHoles(ctx, f, w0, -3, w1, H, holes, d, (a, y0, c, y1) => {
        if (headC === wallC || y1 <= headY) { g.rect(f, a, y0, c, y1, d, [e.s0, 0], ao0, ao1); return; }
        if (y0 < headY) g.rect(f, a, y0, c, headY, d, [e.s0, 0], ao0, ao1);
        const st = g.save(); paint(k, headC, G.pierMat); g.rect(f, a, Math.max(y0, headY), c, y1, d, [e.s0, 0], ao1, ao1); g.restore(st);
      });
    }
  }
  // piers between units
  const rv = G.reveal ?? 0.5;
  if (near && fs.length && rv > 0.02 && k.bud.can(fs.length * 30, 200)) {
    const top = G.pier > 1.2 ? H : Math.min(H, G.open + 0.15);
    const post = (x0: number, x1: number) => {
      paint(k, G.pierCol ?? 'pier', G.pierMat); bevelBox(g, f, x0, -1, d, x1, top, d + rv, { bevel: 0.08, faces: FACE3 | F_TOP, aoIn: 0.55 });
      g.surf({ mat: 'granite', scan: 'granite-polished', color: shadeHex(col(k, G.pierCol, 'pier'), 0.5) }); g.box(f, x0 - 0.05, -1, d, x1 + 0.05, 0.6, d + rv + 0.06, FACE3 | F_TOP);
    };
    for (let i = 0; i < fs.length; i++) {
      const q = fs[i], hw = q.opening.from, nx = fs[i + 1];
      if (hw < 0.15) continue;
      if (i === 0 || Math.abs(fs[i - 1].s + fs[i - 1].width - q.s) > 0.1) post(q.s, q.s + hw);
      const joined = nx && Math.abs(nx.s - (q.s + q.width)) < 0.1;
      post(q.s + q.opening.to, q.s + q.width + (joined ? nx.opening.from : 0));
    }
  }
  for (const c of cuts) if (c.use === 'carpark') {
    const m = (c.s0 + c.s1) / 2, hw = Math.min(4, (c.s1 - c.s0) / 2 - 0.5), th = Math.min(3.2, H - 0.6);
    if (hw < 1.5) continue;
    g.surf({ mat: 'concrete', color: '#1e1f20', ao: 0.6 }); g.rect(f, m - hw, -1, m + hw, th, d + 0.05);
    if (near) { paint(k, G.pierCol ?? 'pier', G.pierMat); g.box(f, m - hw - 0.5, -1, d, m - hw, th, d + 0.8, FACE3, 0.5); g.box(f, m + hw, -1, d, m + hw + 0.5, th, d + 0.8, FACE3, 0.5); g.box(f, m - hw - 0.5, th, d, m + hw + 0.5, th + 0.5, d + 1.2, SHELL5, 0.5); }
    if (near) { g.surf('paint', '#c8a030'); g.rect(f, m - hw, th, m + hw, th + 0.25, d + 1.22); g.light('#e8f0ff', 1.2); g.rect(f, m - hw * 0.6, th - 0.5, m + hw * 0.6, th - 0.4, d + 0.07); }
  }
  if (!near && fs.length) {
    // one lit strip per run of units
    const z = fs[fs.length - 1], y = fs[0].floorY - gy;
    for (const c of cuts) {
      if (c.E?.kind === 'portico' || c.use === 'blank' || c.use === 'carpark') continue;
      const a = Math.max(c.s0, fs[0].s), e1 = Math.min(c.s1, z.s + z.width);
      if (e1 - a > 1) g.facadeRect(f, stripSlot(k, wallC), 10, a, 0, e1, y + G.open, d + 0.05, 0);
    }
  }
  if (near) for (const q of fs) {
    const t = T.get(q.id)!, c = cutAt(s, q.s + q.width / 2), gq: Ground = c.ground ? { ...G, ...c.ground } : G;
    const y = q.floorY - gy + q.opening.top, fh = gq.fascia ?? Math.max(0.5, H - y - 0.1);
    const rises = y + fh > H + 0.05;
    const sd = rises ? proud(cladOf(c)) + 0.3 : d;
    const P2 = rises ? cladOf(c).piers : undefined;
    const E = t.lobby ? inEnt(s, q.s + q.width / 2) ?? s.ents.find((o) => Math.abs(o.at - q.s - q.width / 2) <= q.width / 2) : undefined;
    const deep = E && t.trade === 'lobby' && q.kind !== 'service' ? clamp(Math.min(E.vestibule ?? 2.2, depthBehind(k.part, e, q.s + q.width / 2) + d - 3), 0, 4) : 0;
    tenantFront(k, f, q, t, gq, d, { inset: P2 ? Math.max(0, P2.w / 2 - q.opening.from + 0.1) : 0, d: sd, h0: y + (rises ? Math.max(0, H - y) : 0.05), h1: rises ? H + fh : y + fh, on: rises ? k.pal.wall : headC }, deep > 0.8 ? deep : 0);
  }
  if (!back) return;
  // arcade soffit, beam and columns
  const runs: [number, number][] = []; let x = 0;
  for (const c of porticos) { if (c.s0 > x) runs.push([x, c.s0]); x = c.s1; }
  if (x < e.len) runs.push([x, e.len]);
  const base = g.baseSlot, deep = Math.max(-d, ...cuts.filter((c) => c.E?.kind === 'recessed').map((c) => c.E!.depth ?? 4));
  for (const [a, c] of runs) {
    g.baseSlot = ctx.spec(k.p, { pattern: 'blank', glowMode: 'soffit', glow: '#c8a888' });
    g.surf({ mat: G.soffitMat ?? 'concrete', color: col(k, G.soffit ?? '#a09c94'), ao: 0.8 });
    const top = gy + H;
    if (runs.length === 1 && !porticos.length) g.quad([e.a[0], top, e.a[1]], [A[0], top, A[1]], [B[0], top, B[1]], [e.b[0], top, e.b[1]], [0.9, 0.55, 0.55, 0.9]);
    else ceiling(g, f, a, -deep, c, 0, H, 0.55, 0.85);
    if (near && -d > 1) { g.color(shadeHex(col(k, G.soffit ?? '#a09c94'), 0.8)); ribs(k, f, a, c, d, -0.4, H, Math.max(2.5, G.unit / 3), 0.3, 0.3); }
    g.baseSlot = base;
    if (near && -d > 1.2 && c - a > 4) { g.light('#ffe4c0', 2); ceiling(g, f, a + 0.8, d * 0.55, c - 0.8, d * 0.55 + 0.16, H - 0.32); }
    const bm = G.beam ?? (-d > 1.2 ? 0.5 : 0);
    if (near && bm > 0) { paint(k, 'wall'); g.box(f, a, H - bm, -0.5, c, H, 0.1, F_FRONT | F_BACK | F_BOTTOM, 0.6); ledge(k); lip(k, f, a, c, H - 0.2, 0.1, 0.35 + proud(cladOf(cutAt(s, (a + c) / 2))), 0.25); }
  }
  const C = G.columns;
  if (C && near && -d > 1.2 && e.len > 5) {
    const pitch = C.pitch ?? G.unit, m = Math.max(1, Math.round(e.len / pitch));
    const xs = fs.length > 1 && !C.pitch ? fs.slice(1).map((q) => q.s) : Array.from({ length: m + 1 }, (_, i) => (i * e.len) / m);
    for (const x0 of xs) {
      if (inEnt(s, x0)?.kind === 'portico') continue;
      column(k, f, clamp(x0, C.w, e.len - C.w), -(C.inset ?? C.w * 0.6 + 0.2), -1, H, C);
    }
  }
}

/** Roof spanning the gap between the first two towers of a plaza. */
function plazaRoof(part: Part, P: Podium) {
  const Z = P.plaza!; if (part.holes.length < 2) return null;
  const A = obb(part.holes[0]), B = obb(part.holes[1]);
  let ux = B.c[0] - A.c[0], uz = B.c[1] - A.c[1]; const L = Math.hypot(ux, uz); ux /= L; uz /= L;
  const ext = (o: typeof A, x: number, z: number) => Math.abs(o.u[0] * x + o.u[1] * z) * o.hu + Math.abs(o.v[0] * x + o.v[1] * z) * o.hv;
  const gap0 = ext(A, ux, uz) + Z.skirt - 1, gap1 = L - ext(B, ux, uz) - Z.skirt + 1, half = Math.min(ext(A, -uz, ux), ext(B, -uz, ux));
  // frame on the near tower face, looking across the gap
  const tx = uz, tz = -ux, s = -half - Z.roof.inset[0], len = 2 * half + Z.roof.inset[0] + Z.roof.inset[1];
  const f: Frame = { x: A.c[0] + ux * gap0 + tx * s, y: 0, z: A.c[1] + uz * gap0 + tz * s, tx, tz, nx: ux, nz: uz, len };
  const D = gap1 - gap0, cols: [number, number][] = [], m = Math.max(1, Math.round(len / Z.roof.colPitch)), r = Math.max(1, Math.round(D / Z.roof.colPitch));
  for (let i = 0; i < m; i++) for (let j = 0; j < r; j++) cols.push([((i + 0.5) * len) / m, ((j + 0.5) * D) / r]);
  return { f, D, cols };
}

function plaza(k: Pen) {
  const { g, near, part, ctx } = k, Z = k.P.plaza!, G = k.P.ground, gy = ctx.b.groundY;
  const fake: Frontage[] = [], rings: Frame[] = [];
  part.holes.forEach((h) => {
    const ring = orient(inset(orient(h), -Z.skirt));
    for (let i = 0; i < ring.length; i++) rings.push(frameBetween(ring[i], ring[(i + 1) % ring.length], gy));
  });
  // units on the skirts borrow recorded tenants of the site
  const places = (ctx.b.src.places ?? []).slice(), r = rngFor(ctx.b.seed, 31);
  rings.forEach((f, i) => {
    const n = Math.max(1, Math.round(f.len / G.unit)), w = f.len / n;
    for (let j = 0; j < n; j++) {
      const lobby = j === Math.floor(n / 2), pl = !lobby && (i + j) % 2 === 0 ? places.shift() : undefined, id = `${ctx.b.id}~${i}.${j}`;
      fake.push({ id, buildingId: ctx.b.id, index: fake.length, part: part.index, edge: i, kind: lobby ? 'lobby' : pl?.food ? 'food' : 'shop', name: pl?.name ?? null, names: pl?.names ?? {}, nameSource: pl?.src ?? 'none', category: pl?.cat ?? null, cuisine: pl?.cuisine, brand: pl?.brand,
        street: null, mainStreet: true, a: at(f, j * w, 0.15, 0), b: at(f, (j + 1) * w, 0.15, 0), center: at(f, (j + 0.5) * w, 0.15, 0), normal: [f.nx, f.nz], t: [f.tx, f.tz], heading: 0,
        s: j * w, width: w, recess: 0, opening: { from: G.pier / 2, to: w - G.pier / 2, sill: 0, top: G.open }, sign: { bottom: G.open, top: G.h }, floorY: gy + 0.15, ceiling: G.open, maxDepth: 6,
        volume: { footprint: [], minY: gy, maxY: gy + G.h }, doors: [{ id: id + '/d', frontageId: id, buildingId: ctx.b.id, kind: 'shop', position: at(f, (j + 0.5) * w, 0, 0), heading: 0, width: lobby ? 3.2 : 1.8, height: 2.7, approach: at(f, 0, 0, 0), along: w / 2 }], openable: false, seed: Math.floor(r.next() * 1e9) });
    }
  });
  // the roof is the landmark of the plaza, so it takes its share of the budget first
  const R = plazaRoof(part, k.P);
  if (R) coffer(k, { ...R.f, y: gy }, 0, R.f.len, 0, R.D, Z.roof.h, Z.roof.th, Z.roof.cell, Z.roof.col, Z.roof.sky);
  const T = tenantsOf({ ...ctx, frontages: fake }, part, G, k.P.notTenants), slot = solidSlot(k, Z.wall, 'metal');
  rings.forEach((f, i) => {
    const fs = fake.filter((q) => q.edge === i);
    g.facade(slot);
    wallWithHoles(ctx, f, 0, -3, f.len, Z.h, near ? fs.map((q) => ({ s0: q.s + q.opening.from, s1: q.s + q.opening.to, h0: 0.15, h1: 0.15 + G.open })) : [], 0, (a, b, c, e) => g.rect(f, a, b, c, e, 0, [i * 60, 0]));
    if (!near && fs.length) g.facadeRect(f, stripSlot(k, col(k, Z.wall)), 10, 0, 0, f.len, G.open, 0.05, 0);
    else for (const q of fs) tenantFront(k, f, q, T.get(q.id)!, G, 0, { d: 0, h0: G.open + 0.3, h1: G.open + 0.3 + (G.fascia ?? 0.9), on: col(k, Z.wall) }, q.kind === 'lobby' ? Math.min(1.8, Z.skirt - 0.8) : 0);
    if (Z.eave) canopy(k, f, 0, f.len, Z.eave, 0);
    if (near && f.len > 4) {
      // piers between units, fins over the skirt and a capping ledge
      const y0 = (Z.eave ? Z.eave.h + (Z.eave.th ?? 0.5) : G.h) + 0.1, wc = col(k, Z.wall);
      g.surf({ mat: 'metal', scan: 'steel-dark', color: shadeHex(wc, 1.5) });
      for (const q of fs) if (q.s > 0.1) trimBox(g, f, q.s - G.pier / 2, -1, 0, q.s + G.pier / 2, Z.eave?.h ?? G.h, 0.6, FACE3, 0.5);
      const n = Math.round(f.len / 3);
      if (Z.h - y0 > 1 && k.bud.can(n * 6, 500)) for (let j = 0; j < n; j++) { const x = ((j + 0.5) * f.len) / n; trimBox(g, f, x - 0.12, y0, 0, x + 0.12, Z.h - 0.3, 0.45, FACE3, 0.5); }
      g.box(f, 0, Z.h - 0.35, -0.3, f.len, Z.h + 0.1, 0.7, SHELL5);
      if (Z.riser && part.top > Z.h + 1 && k.bud.can(n * 6, 500)) {
        g.surf('metal', col(k, Z.riser.frame, 'frame'));
        for (let j = 1; j < n; j++) { const x = (j * f.len) / n; trimBox(g, f, x - 0.1, Z.h, -0.3, x + 0.1, part.top, 0.15, FACE3); }
      }
    }
    if (Z.riser && part.top > Z.h + 1) g.facadeRect(f, glassSlot(k, Z.riser), Z.riser.bay ?? 3, 0, Z.h, f.len, part.top, -0.3, Z.h);
  });
  for (const h of part.holes) { g.surf('membrane', '#4a4b4c'); g.cap(orient(inset(orient(h), -Z.skirt)), gy + (Z.riser ? Math.max(Z.h, part.top) : Z.h), [h]); }
  if (R) {
    const f = { ...R.f, y: gy };
    const P2 = (s: number, d: number): Vec2 => { const q = at(f, s, 0, d); return [q[0], q[2]]; };
    if (Z.roof.screen) {
      const S2 = Z.roof.screen, slot2 = glassSlot(k, S2.glaze);
      for (const [a, c] of [[P2(0, R.D), P2(0, 0)], [P2(f.len, 0), P2(f.len, R.D)]]) for (const sf of [frameBetween(a, c, gy), frameBetween(c, a, gy)]) {
        g.facadeRect(sf, slot2, S2.glaze.bay ?? 3, 0, S2.h0, sf.len, Z.roof.h, 0.05, S2.h0);
        if (!near) continue;
        const n = Math.max(1, Math.round(sf.len / (S2.glaze.bay ?? 3)));
        g.surf({ mat: 'metal', color: col(k, S2.glaze.frame, 'frame') });
        for (let j = 0; j <= n; j++) { const x = (j * sf.len) / n; trimBox(g, sf, x - 0.12, S2.h0, 0, x + 0.12, Z.roof.h, 0.55, FACE3); }
        lip(k, sf, 0, sf.len, S2.h0 - 0.2, 0, 0.7, 0.35);
        lip(k, sf, 0, sf.len, (S2.h0 + Z.roof.h) / 2, 0, 0.5, 0.25);
        lip(k, sf, 0, sf.len, Z.roof.h + Z.roof.th - 0.4, 0, 0.6, 0.5);
      }
    }
    if (Z.roof.media) for (const [i, mf] of [frameBetween(P2(0, 1.4), P2(f.len, 1.4), gy), frameBetween(P2(f.len, R.D - 1.4), P2(0, R.D - 1.4), gy)].entries())
      for (const t of [0.3, 0.7]) board(k, mf, { kind: 'screen', at: f.len * t, h: Z.h - 3.5, w: 14, ht: 5, out: 0.9, seed: i * 7 + t * 10 }, 0);
    if (Z.roof.floor && near) { g.surf({ mat: 'paving', color: col(k, Z.roof.floor), ao: 0.7 }); deck(g, f, 0, 0, f.len, R.D, 0.12); }
    for (const [s, d] of R.cols) column(k, f, s, d, -1, Z.roof.h, Z.roof.cols);
  }
  for (const fc of k.P.faces ?? []) {
    const e = part.edges[Array.isArray(fc.edge) ? fc.edge[0] : fc.edge ?? 0], f = frameOf(e, gy);
    for (const E of fc.entrances ?? []) if (E.canopy) canopy(k, f, E.at - E.w / 2, E.at + E.w / 2, E.canopy, 0);
    for (const B of fc.boards ?? []) board(k, f, B, 0);
  }
}

/** Distant stand-in. */
export function farPodium(ctx: BuildCtx, part: Part, P: Podium) {
  if (P.hidden) return;
  const k = makePen(ctx, part, P, 60, 0), { g } = k;
  if (P.plaza) {
    const R = plazaRoof(part, P); g.surf('metal', col(k, P.plaza.wall));
    for (const h of part.holes) g.walls(obbCorners(obb(h), P.plaza.skirt), ctx.skirtY, ctx.b.groundY + P.plaza.h);
    if (R) { const f = { ...R.f, y: ctx.b.groundY }; g.surf('metal', col(k, P.plaza.roof.col)); deck(g, f, 0, 0, f.len, R.D, P.plaza.roof.h); }
    return;
  }
  const slot = farSlot(ctx, part, P);
  const poly = part.poly.length > 8 ? (part.area / (4 * part.obb.hu * part.obb.hv) > 0.6 ? obbCorners(part.obb) : simplify(part.poly, 6)) : part.poly;
  farMass(ctx, { ...part, poly, holes: [] }, slot);
}

/** Free depth behind a point on an edge. */
export function depthBehind(part: Part, e: Edge, s: number): number {
  const x = e.a[0] + e.t[0] * s - e.n[0] * 0.05, z = e.a[1] + e.t[1] * s - e.n[1] * 0.05;
  let d = rayRing(x, z, -e.n[0], -e.n[1], part.poly);
  for (const h of part.holes) d = Math.min(d, rayRing(x, z, -e.n[0], -e.n[1], h));
  return Number.isFinite(d) ? d : 0;
}
