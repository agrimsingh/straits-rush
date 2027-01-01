// Distinct roof silhouettes for composed mid-rise blocks.
import { closeOnly, louvres, PROFILES, railing } from '../../core/detail';
import { area, clamp, distToRing, mixHex, obbCorners, obbPoint, orient, pointInPoly, safeInset, shadeHex, simplify } from '../../core/geom';
import { pitchedRoof } from '../../core/shapes';
import { at, F_ALL, F_BACK, F_BOTTOM, F_LEFT, F_RIGHT, F_TOP, frameBetween, frameOf } from '../../core/sink';
import type { Surf } from '../../core/sink';
import type { Edge, OBB, Part, Vec2 } from '../../core/types';
import { charRng, surveyed } from './character';
import type { Topper } from './character';
import type { Look } from './compose';
import { member } from './prims';

const POST = 1 | F_BACK | F_LEFT | F_RIGHT, BEAM = F_ALL & ~F_LEFT & ~F_RIGHT;

export interface CrownSite {
  L: Look; part: Part; kind: Topper;
  /** absolute Y of the deck and of the parapet top */
  y: number; yt: number;
  /** how far the facade relief stands out */
  out: number;
  seed: number;
}

/** Height taken out of the body for a set-back attic. */
export const atticHeight = (kind: Topper | null, avail: number, floor: number) => (kind === 'attic' && avail > floor * 3.5 ? floor * (avail > 40 ? 2 : 1) : 0);

/** A rectangle inside the footprint, scaled from the oriented box. */
function inner(part: Part, ku: number, kv: number, su = 0, sv = 0, pad = 0.8): OBB | null {
  const o = part.obb;
  for (let t = 1; t > 0.4; t -= 0.15) {
    const q: OBB = { c: obbPoint(o, su * o.hu, sv * o.hv), u: o.u, v: o.v, hu: o.hu * ku * t, hv: o.hv * kv * t };
    if (q.hv < 1.5) return null;
    const cs = obbCorners(q, pad);
    const probes = [...cs, ...cs.map((p, i): Vec2 => [(p[0] + cs[(i + 1) % 4][0]) / 2, (p[1] + cs[(i + 1) % 4][1]) / 2])];
    if (probes.every((p) => pointInPoly(p[0], p[1], part.poly, part.holes)) && !part.poly.some((p) => pointInPoly(p[0], p[1], cs))) return q;
  }
  return null;
}
const frames = (ring: Vec2[], y: number) => ring.map((p, i) => frameBetween(p, ring[(i + 1) % ring.length], y));
const deck: Surf = { mat: 'membrane', color: '#7f7d78' };

/** Draw the crown. Returns areas to keep roof dressing out of, and whether the deck is fully used. */
export function crown(S: CrownSite): { blocked: Vec2[][]; full: boolean } {
  const { L, part, y, yt } = S, g = L.g, near = L.near, o = part.obb, r = charRng(S.seed, 21);
  const blocked: Vec2[][] = [];
  const H = clamp(3 + part.top / 25, 3.2, 6);
  const ring = part.poly.length > 24 ? simplify(part.poly, 1) : part.poly;
  const long = part.edges.filter((e) => e.len > 8 && e.ctx.abut < part.top - 1).sort((a, b) => (b.front ? 1e3 : 0) + b.len - ((a.front ? 1e3 : 0) + a.len));
  let kind = S.kind;
  const boxy = part.area / (4 * o.hu * o.hv) > 0.85 && !part.holes.length;
  if (kind === 'hip' && (!boxy || o.hv > 16 || part.area > 2500)) kind = 'flat';
  if (kind === 'gable' && (!boxy || part.area > 2500)) kind = 'flat';
  if ((kind === 'pediment' || kind === 'turret') && !long.length) kind = 'flat';
  if (part.holes.length && kind !== 'cornice' && kind !== 'hat' && kind !== 'comb') kind = 'flat';
  const free = part.edges.every((e) => e.ctx.abut < part.top - 2);

  const mass = (q: OBB, h: number, slot: number | null, bay: number, surf: Surf = L.wall) => {
    const rr = obbCorners(q);
    if (slot !== null) g.facade(slot); else g.surf(surf);
    g.walls(rr, y, y + h, bay, 0.8, 1); g.surf(deck); g.cap(rr, y + h);
    blocked.push(obbCorners(q, 1));
    return rr;
  };

  switch (kind) {
    case 'flat': {
      // plain parapet with a modest lift overrun
      const q = part.area > 150 ? inner(part, clamp(5 / o.hu, 0.15, 0.45), clamp(3.5 / o.hv, 0.2, 0.5), L.flip ? 0.3 : -0.3, 0.1, 1.5) : null;
      if (q) {
        const rr = mass(q, clamp(H * 0.8, 3, 5), null, 0, { mat: 'concrete', color: mixHex(L.p.wall, '#9a9c9c', 0.4) });
        if (near) { const f = frames(rr, y)[0]; g.surf({ mat: 'louvre', color: '#6a6c6e' }); g.rect(f, 0.6, 1, f.len - 0.6, 2.4, 0.03); }
      }
      break;
    }
    case 'gable': {
      const across = o.hu < o.hv * 1.3, w = across ? o.hu : o.hv, rh = clamp(w * 0.5, 3, 6);
      pitchedRoof(L.ctx, o, yt, rh, false, { mat: 'metal', color: L.p.roof }, L.wall, free ? 0.6 : 0.1, across);
      return { blocked, full: true };
    }
    case 'cornice': {
      const p = clamp(0.5 + S.out * 0.6, 0.6, 1.3);
      g.surf(L.trim);
      if (near) {
        g.sweep(ring, yt - 1.1, PROFILES.cornice(p, 1.1).concat([[-0.4, 1.16]]));
        if (free) g.sweep(ring, yt - 2.4, [[0, 0], [p * 0.35, 0], [p * 0.35, 0.25], [0, 0.25]]);
      } else g.sweep(ring, yt - 0.8, [[0, 0], [p, 0], [p, 0.8], [0, 0.8]]);
      const q = part.area > 250 ? inner(part, 0.3, 0.35, 0.2) : null;
      if (q) { const rr = mass(q, 3.2, null, 0); if (near) { g.surf(L.trim); g.sweep(rr, y + 3, [[0, 0], [0.3, 0], [0.3, 0.4], [0, 0.4]]); } }
      break;
    }
    case 'hat': {
      // a thin roof plate floating over a shadowed gap
      const q = inner(part, 0.92, 0.9, 0, 0, 0.3);
      const over = free ? clamp(S.out + 0.8, 1.2, 2.2) : 0.2, gap = clamp(H * 0.6, 2, 3.2);
      const core = q ? obbCorners({ ...q, hu: q.hu * 0.75, hv: q.hv * 0.7 }) : safeInset(ring, Math.min(4, o.hv * 0.4));
      const slot = L.spec({ pattern: 'grid', floor: gap, bay: 3, win: [0.94, 0.9], sill: 0.05, split: [2, 1], lit: Math.max(L.p.lit, 0.5), autoRelief: false });
      g.facade(slot); g.walls(core, y, yt + gap, 3, 0.6, 0.5);
      const plate = safeInset(ring, -over), t = 0.55, yp = yt + gap;
      g.surf(L.v > 0.5 ? L.accent : L.trim); g.walls(plate, yp, yp + t);
      g.surf({ mat: 'timber', color: '#9a8874', glow: 0.15, ao: 0.7 }); g.cap(plate, yp, [], true);
      g.surf(deck); g.cap(plate, yp + t);
      if (near) {
        g.surf(L.metal);
        for (const f of frames(safeInset(ring, 0.6), y)) { const n = Math.max(1, Math.round(f.len / 7)); if (f.len < 3) continue; for (let i = 0; i < n; i++) { const s = (i / n) * f.len + 0.2; g.box(f, s - 0.15, 0, -0.3, s + 0.15, yp - y, 0, POST); } }
      }
      return { blocked, full: true };
    }
    case 'pergola': {
      const q = inner(part, 0.9, 0.88, 0, 0, 0.4);
      if (!q) return crown({ ...S, kind: 'flat' });
      const rr = obbCorners(q), h = yt - y + H * 0.8, sf = L.v > 0.6 ? L.metal : L.trim;
      g.surf(sf);
      for (const f of frames(rr, y)) {
        const n = clamp(Math.round(f.len / (near ? 5 : 10)), 1, near ? 12 : 4);
        for (let i = 0; i < n; i++) { const s = (i / n) * f.len; g.box(f, s, 0, -0.45, s + 0.45, h, 0, POST); }
        g.box(f, 0, h - 0.6, -0.45, f.len, h, 0, BEAM);
      }
      // cross slats
      const f0 = frames(rr, y).reduce((a, b) => (b.len > a.len ? b : a));
      const n = clamp(Math.round(f0.len / (near ? 2.2 : 6)), 2, near ? 24 : 6);
      for (let i = 1; i < n; i++) { const s = (i / n) * f0.len; g.box(f0, s - 0.1, h - 0.45, -2 * q.hv + 0.4, s + 0.1, h - 0.05, -0.4, F_LEFT | F_RIGHT | F_BOTTOM | F_TOP, 1); }
      const core: OBB = { ...q, hu: Math.max(1.5, q.hu * 0.45), hv: Math.max(1.5, q.hv * 0.5) };
      mass(core, h - 1, L.spec({ pattern: 'grid', floor: h - 1, bay: 3, win: [0.9, 0.8], sill: 0.1, split: [2, 1], lit: 0.55, warm: 0.8, autoRelief: false }), 3);
      if (near) { g.surf({ mat: 'foliage', color: '#56703e' }); for (let i = 0; i < 6; i++) { const p = obbPoint(q, (i % 2 ? 1 : -1) * q.hu * 0.75, (Math.floor(i / 2) - 1) * q.hv * 0.55); g.blob(p[0], y + 0.9, p[1], 1.3, 1.1, 1.3, 6, 0.2, i); } }
      return { blocked, full: true };
    }
    case 'comb': {
      // fins rise past the parapet and carry a ring beam
      const sf = L.v > 0.5 ? L.trim : L.metal, h = H;
      g.surf(sf);
      const per = ring.reduce((a, p, i) => a + Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]), 0);
      const pitch = Math.max(near ? 2.4 : 7, per / (near ? 80 : 16));
      for (const f of frames(ring, yt)) {
        if (f.len < 2) continue;
        const n = Math.max(1, Math.round(f.len / pitch));
        for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * f.len; g.box(f, s - 0.15, -0.3, -0.6, s + 0.15, h, 0.1, near ? POST | F_TOP : 1 | F_LEFT | F_RIGHT, 1); }
        if (L.v < 0.7) g.box(f, 0, h - 0.5, -0.5, f.len, h, 0.05, near ? BEAM : 1 | F_BOTTOM, 1);
      }
      const q = inner(part, 0.55, 0.55, 0, 0, 1.5);
      if (q) mass(q, yt - y + h * 0.7, null, 0, { mat: 'louvre', color: mixHex(L.p.wall, '#4a4c4e', 0.5) });
      break;
    }
    case 'plant': {
      const q = inner(part, 0.68, 0.66, 0, 0, 1.5);
      if (!q) return crown({ ...S, kind: 'flat' });
      const h = H + 1, lv: Surf = { mat: 'louvre', color: mixHex(L.p.wall, '#55585a', 0.45) };
      const rr = mass(q, h, null, 0, lv);
      g.surf(L.trim); g.sweep(rr, y + h - 0.5, [[0.25, 0], [0.25, 0.7], [0, 0.7]]);
      if (near) for (const f of frames(rr, y)) {
        const n = Math.max(1, Math.round(f.len / 4));
        g.surf(L.trim); for (let i = 0; i <= n; i++) { const s = clamp((i / n) * f.len, 0.25, f.len - 0.25); member(g, f, s - 0.25, 0, s + 0.25, h - 0.5, 0.25, 3); }
        if (L.rich) closeOnly(L.ctx, () => { g.surf({ scan: 'aluminium', color: lv.color }); louvres(g, f, { s0: 0.5, h0: 1.2, s1: f.len - 0.5, h1: h - 0.6 }, 0.15, 0.4, 0.15); });
      }
      const up: OBB = { ...q, c: obbPoint(q, q.hu * 0.3, 0), hu: q.hu * 0.45, hv: q.hv * 0.6 }, r2 = obbCorners(up);
      g.surf(L.wall); g.walls(r2, y + h, y + h + 2.6); g.surf(deck); g.cap(r2, y + h + 2.6);
      if (part.top > 50 && r.chance(0.5)) { g.surf(L.metal); g.cyl(up.c[0], y + h + 2.6, up.c[1], 0.25, 8, 5, 0.08, false); }
      break;
    }
    case 'hip': {
      const rh = clamp(o.hv * 0.45, 2.5, 6);
      const col = surveyed(L.ctx.b)?.roof ?? r.pick(['#8a6a5c', '#6c7a74', '#6a625c', '#8e7462']);
      pitchedRoof(L.ctx, o, yt, rh, true, { mat: col === '#6c7a74' ? 'metal' : 'clay', color: col }, L.wall, free ? 0.8 : 0.1);
      if (near) { g.surf(L.trim); g.sweep(ring, yt - 0.5, [[0, 0], [0.35, 0.2], [0.35, 0.5], [0, 0.5]]); }
      return { blocked, full: true };
    }
    case 'pediment': {
      const steps = r.int(0, 2);
      for (const e of long.slice(0, 2)) {
        const f = frameOf(e, yt), w = clamp(e.len * 0.5, 6, 22), c = e.len / 2, h = clamp(w * 0.22, 2, 4.5);
        const pts: Vec2[] = steps === 0 ? [[c - w / 2, 0], [c + w / 2, 0], [c, h]]
          : steps === 1 ? [[c - w / 2, 0], [c + w / 2, 0], [c + w / 2, h * 0.4], [c + w * 0.3, h * 0.4], [c + w * 0.3, h * 0.75], [c + w * 0.12, h * 0.75], [c + w * 0.12, h], [c - w * 0.12, h], [c - w * 0.12, h * 0.75], [c - w * 0.3, h * 0.75], [c - w * 0.3, h * 0.4], [c - w / 2, h * 0.4]]
          : Array.from({ length: 9 }, (_, i): Vec2 => { const t = (i / 8) * Math.PI; return [c + (Math.cos(t) * w) / 2, Math.sin(t) * h]; });
        g.surf(L.wall); g.extrude(f, pts, -0.5, 0.05);
        g.shape(frameBetween(e.b, e.a, yt), pts.map(([s, v]): Vec2 => [e.len - s, v]), 0.5);
        if (near) {
          g.surf(L.accent); g.shape(f, pts.map(([s, v]): Vec2 => [c + (s - c) * 0.7, 0.3 + v * 0.6]), 0.09);
          g.surf(L.trim); member(g, f, 0, -0.6, e.len, -0.1, 0.45, 15);
        }
      }
      const q = inner(part, 0.28, 0.35, -0.3);
      if (q) mass(q, 3.4, null, 0);
      break;
    }
    case 'turret': {
      const e = long[0], f = frameOf(e, y), w = clamp(e.len * 0.25, 4, 8), dep = Math.min(w, o.hv * 1.2), h = yt - y + H + 1;
      const s0 = L.flip ? 0.3 : e.len - w - 0.3, s1 = s0 + w;
      const P = (s: number, d: number): Vec2 => { const v = at(f, s, 0, d); return [v[0], v[2]]; };
      const rr = [P(s0, -0.1), P(s1, -0.1), P(s1, -dep), P(s0, -dep)];
      if (!rr.slice(2).every((p) => pointInPoly(p[0], p[1], part.poly))) return crown({ ...S, kind: 'cornice' });
      const ringT = orient(rr);
      g.surf(L.v > 0.5 ? L.accent : L.wall); g.walls(ringT, y, y + h); g.surf(deck); g.cap(ringT, y + h);
      g.surf(L.trim); g.sweep(ringT, y + h - 0.4, [[0, 0], [0.5, 0], [0.5, 0.6], [0, 0.6]]);
      for (const q of frames(ringT, yt)) g.pane(q, L.slot, q.len / 2 - 0.5, 0.6, q.len / 2 + 0.5, h - (yt - y) - 1, 0.04);
      if (near && L.v < 0.5) { g.surf({ mat: 'metal', color: '#6c7a74' }); const c = P((s0 + s1) / 2, -dep / 2); g.loft(safeInset(ringT, -0.5), y + h + 0.2, ringT.map((): Vec2 => c), y + h + 2.8); }
      blocked.push(ringT);
      break;
    }
    case 'attic': break;
  }
  return { blocked, full: false };
}

/** Set-back top storey standing on the deck at y, rising h. */
export function attic(L: Look, part: Part, y: number, h: number): Vec2[] {
  const g = L.g, o = part.obb, inset = clamp(o.hv * 0.3, 1.8, 4);
  const base = part.poly.length > 24 ? simplify(part.poly, 1) : part.poly;
  let rr = safeInset(base, inset);
  if (area(rr) < area(base) * 0.2 || rr.some((p) => !pointInPoly(p[0], p[1], part.poly))) {
    const q = inner(part, 0.7, 0.7); rr = q ? obbCorners(q) : safeInset(base, 1);
  }
  const floors = Math.max(1, Math.round(h / L.F)), F = Math.round((h / floors) * 100) / 100;
  const glazed = L.curtain || L.v > 0.6;
  const slot = glazed ? L.spec({ pattern: 'grid', floor: F, bay: 3, win: [0.92, 0.8], sill: 0.1, split: [2, 1], wall: '#5a5e62', mat: 'plaster', scan: undefined, glassSpandrel: false, lit: Math.max(0.35, L.p.lit), warm: 0.5 }) : L.slot;
  g.facade(slot); g.walls(rr, y, y + h, glazed ? 3 : L.bay, 0.85, 1);
  g.surf(L.trim);
  const over = 0.4;
  if (L.near) g.sweep(rr, y + h - 0.3, [[0, 0], [over, 0], [over, 0.5], [0, 0.5]]); else g.sweep(rr, y + h - 0.3, [[0, 0], [over, 0], [over, 0.5]]);
  g.surf(deck); g.cap(rr, y + h + (L.near ? 0.2 : 0));
  if (L.near) {
    // planting along the terrace
    g.surf({ mat: 'foliage', color: '#5a7442' });
    const edge = safeInset(base, 0.9);
    for (const f of frames(edge, y)) for (let s = 2; s < f.len - 2; s += 5) { const p = at(f, s, 0, 0); if (distToRing(p[0], p[2], rr) > 0.8) g.blob(p[0], y + 0.8, p[2], 0.9, 0.8, 0.9, 5, 0.2, s); }
    if (L.rich) closeOnly(L.ctx, () => { g.surf(L.metal); for (const f of frames(safeInset(base, 0.2), y)) railing(g, f, 0, f.len, 0.6, 0, { height: 0.5, rails: 1, post: 2 }); });
  }
  return rr;
}
