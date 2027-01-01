import { condoRoom, pinAll, pinOpts } from '../../rooms/kits';
import { frontageFrame } from '../../core/build';
import { clamp, mixHex, obbCorners, pointInPoly, safeInset, shadeHex } from '../../core/geom';
import { edgeActive } from '../../core/resolve';
import { groundStorey, infillGlazing, isSetBack, reveal, wallWithHoles } from '../../core/shapes';
import type { Opening } from '../../core/shapes';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameOf } from '../../core/sink';
import type { Frame, Surf } from '../../core/sink';
import type { Building, Frontage, GroundPlan, Part } from '../../core/types';
import { FOLIAGE, WARM, hash, num, str } from './common';
import type { Look } from './common';
import { arcade, arcadeEnds, baseOf, baseWall, decks, dropOff, dropOffAt, lobby, trough } from './entry';
import { styleOf } from './styles';
import { bandRect, panelRing, panelWall, ventRect } from './walls';

export const isPodium = (b: Building, part: Part) => part.onGround && b.parts.length > 1 && part.top < Math.min(45, b.h * 0.55) && (part.covered.length > 0 || (b.h > 100 && part.area > 1200 && b.parts.some((o) => !o.onGround && o.base >= part.top - 1 && o.base - part.top < 30 && (pointInPoly(o.obb.c[0], o.obb.c[1], part.poly) || part.holes.some((h) => pointInPoly(o.obb.c[0], o.obb.c[1], h)))))) && styleOf(part.p.style) !== 'lowrise';
export const isClub = (b: Building, part: Part) => b.parts.length === 1 && b.h < 5 && part.area < 500;

export function condoPlan(b: Building, part: Part): GroundPlan {
  const p = part.p, st = styleOf(p.style);
  const fe = part.edges.find((e) => e.front);
  if (!fe || isClub(b, part) || !part.onGround) return { height: p.gf, recess: 0, edges: 'none' };
  if (b.parts.length > 1 && part.index !== b.main && (part.area < 400 || b.parts.length > 5)) return { height: Math.min(p.gf, 4), recess: 0, edges: 'none' };
  const height = part.top - p.gf < 2.6 ? Math.min(p.gf, part.top) : p.gf;
  const shallow = fe.len < 6 || part.edges.length > 40;
  const recess = shallow ? Math.min(0.3, p.arcade) : Math.min(p.arcade, part.obb.hv * 0.4);
  if (st === 'lowrise') return { height, recess, unit: part.area > 400 ? 7 : 0, kind: part.area > 400 ? (e) => (e.front ? 'residence' : null) : 'residence', edges: 'front', pier: part.area > 400 ? 1 : 1.2, openingTop: 2.7, depth: 5, step: 0.3 };
  const shops = (b.src.places?.length ?? 0) >= 2 || (b.override?.shops?.length ?? 0) > 0;
  if (shops) {
    // Keep the shop run near the number of tenants.
    const keep = new Set([fe.i]);
    let room = Math.max(30, Math.min(90, ((b.src.places?.length ?? 0) + (b.override?.shops?.length ?? 0)) * 12)) - fe.len;
    for (const e of part.edges.slice().sort((a, c) => c.rank - a.rank)) {
      if (room <= 0) break;
      if (!e.front && e.len > 8 && e.ctx.abut < 2 && e.ctx.roadClass >= 3 && e.ctx.road < 40) { keep.add(e.i); room -= e.len; }
    }
    const run = part.edges.reduce((s, e) => s + (keep.has(e.i) ? e.len : 0), 0);
    return { height, recess: Math.min(recess, 3), unit: clamp(run / 10, 9, 18), pier: 0.5, openingTop: Math.min(4.5, height - 1.4), edges: (e) => !e.hole && keep.has(e.i), kind: 'shop',
      // one residents' entrance among the shops
      unitKind: b.override?.base || b.override?.shops?.length ? undefined : (e, i, n) => (e.i === fe.i && n >= 3 && i === Math.floor(n / 2) ? 'lobby' : 'shop') };
  }
  if (p.base === 'plain') return { height, recess: Math.min(recess, 0.4), unit: 0, kind: 'lobby', edges: 'front', depth: 8 };
  const round = (st === 'luxury' || st === 'modern' || st === 'serviced') && part.edges.length <= 12 && part.area > 300 && recess > 1.5;
  // deeper drop-off where the plan allows
  const deep = shallow || p.arcade < 2 ? recess : Math.min(Math.max(p.arcade, 4.5), part.obb.hv * 0.5);
  return {
    height, recess: deep, unit: 0, pier: 0.5, depth: 12, openingTop: Math.min(height - 1.3, 6.5),
    edges: round ? (e) => !e.hole && e.ctx.abut < 2 && e.len >= 2.6 && (e.front || (e.len > 8 && recess > 1.5)) : 'front',
    kind: (e) => (e.front ? 'lobby' : null),
  };
}

const lobbySlot = (L: Look) => L.ctx.spec(L.p, { interior: 'lobby', lit: 0.85, emit: 0.5, warm: 0.8, blinds: 0, split: [1, 2], group: 1, glowMode: 'none', depth: 9, glass: '#5d6460' });

function lobbyInfill(L: Look, fr: Frontage) {
  const { ctx } = L, g = ctx.g, f = frontageFrame(fr), o = fr.opening;
  ctx.ownFrontage(fr);
  const slot = lobbySlot(L);
  const metal = L.st === 'classic' ? '#8a7a5c' : '#3b3c3d';
  const pin = { ...pinOpts(condoRoom(o.to - o.from), o.from, 0, o.to, o.top, { ceiling: o.top + 0.5 }), seed: fr.seed % 250 };
  if (L.lod) { g.pane(f, slot, o.from, 0.2, o.to, o.top, 0.06, { bars: true, ...pin }); return; }
  g.surf('metal', metal); reveal(ctx, f, { s0: o.from, s1: o.to, h0: o.sill, h1: o.top }, 0.2);
  pinAll(g, pin, () => infillGlazing(ctx, fr, f, slot, 0.2));
  const d = fr.doors[0];
  if (!d) return;
  g.beginInfill(fr.id, 'glass'); g.surf('metal', metal);
  const n = Math.max(2, Math.round((o.to - o.from) / 1.8));
  for (let i = 1; i < n; i++) { const s = o.from + ((o.to - o.from) * i) / n; if (Math.abs(s - d.along) > d.width / 2 + 0.1) g.box(f, s - 0.05, 0, -0.2, s + 0.05, o.top, -0.08, F_FRONT | F_LEFT | F_RIGHT); }
  if (o.top > d.height + 0.5) g.box(f, o.from, d.height, -0.2, o.to, d.height + 0.15, -0.08, F_FRONT | F_BOTTOM);
  g.endInfill();
  g.beginInfill(fr.id, 'door'); g.surf('metal', metal);
  for (const s of [d.along - d.width / 2, d.along, d.along + d.width / 2]) g.box(f, s - 0.06, 0, -0.2, s + 0.06, d.height, -0.1, F_FRONT | F_LEFT | F_RIGHT);
  g.endInfill();
  const name = fr.name ?? '';
  const sh = fr.sign.top - fr.sign.bottom;
  if (name && sh > 0.35) {
    const w = Math.min((o.to - o.from) / 2, Math.max(2.5, name.length * sh * 0.32)), c = (o.from + o.to) / 2;
    g.sign(f, c - w, fr.sign.bottom, c + w, fr.sign.top, 0.04, { text: name, face: L.st === 'classic' || L.st === 'luxury' ? 'serif' : 'sans', bg: L.st === 'classic' ? '#5a4c3c' : '#34363a', fg: '#d8ccae', glow: 1.4 });
  }
}

function homeInfill(L: Look, fr: Frontage) {
  const g = L.ctx.g, f = frontageFrame(fr), o = fr.opening, d = fr.doors[0];
  if (!d) return;
  L.ctx.ownFrontage(fr);
  const slot = L.ctx.spec(L.p, { interior: 'home', lit: 0.7, warm: 0.85, glowMode: 'none', split: [1, 1] });
  if (L.lod) { g.pane(f, slot, o.from, 0.3, o.to, o.top, 0.05); return; }
  g.surf(L.wallM, L.p.wall); reveal(L.ctx, f, { s0: o.from, s1: o.to, h0: o.sill, h1: o.top }, 0.15);
  const a = Math.max(o.from, d.along - 0.6), c = Math.min(o.to, d.along + 0.6), top = Math.min(o.top, d.height);
  g.beginInfill(fr.id, 'door'); g.surf('timber', '#6a4a34'); g.rect(f, a, 0, c, top, -0.12);
  g.surf('metal', '#b0b0aa'); g.box(f, c - 0.22, 0.8, -0.12, c - 0.18, 1.6, -0.06); g.endInfill();
  g.beginInfill(fr.id, 'glass');
  g.pane(f, slot, a, top, c, o.top, -0.15);
  if (hash(fr.seed) < 0.5 && a - o.from > 2.2 && L.p.roofline !== 'parapet') { g.surf('louvre', '#8c8a86'); g.rect(f, o.from, 0, a, o.top, -0.15); }
  else g.pane(f, slot, o.from, 0, a, o.top, -0.15, { bars: true });
  g.pane(f, slot, c, 0, o.to, o.top, -0.15, { bars: true });
  g.endInfill();
  // front gate and low boundary wall on the outer line
  const out = fr.recess + 0.15, w = fr.width, gy = -0.3;
  if (fr.recess > 0.8) {
    g.surf('paving', '#8d8983'); g.quad(at(f, 0, -0.22, fr.recess), at(f, w, -0.22, fr.recess), at(f, w, -0.22, 0), at(f, 0, -0.22, 0));
    const gs = w * 0.3;
    g.surf(L.wallM, L.p.wall); g.box(f, 0, gy - 0.3, out - 0.25, gs, 1.2, out, F_FRONT | F_BACK | F_TOP | F_RIGHT, 1);
    g.surf('foliage', FOLIAGE[fr.seed % 4]); g.box(f, 0.2, 0.5, out - 0.9, gs - 0.2, 1.55, out - 0.3, 31);
    g.surf('metal', '#55585a'); g.box(f, gs, 1.25, out - 0.15, w - 0.1, 1.33, out - 0.08, F_FRONT | F_BACK | F_TOP, 1); g.rect(f, gs, gy + 0.08, w - 0.1, gy + 0.18, out - 0.1);
    g.surf('timber', '#6b5442'); const sl = Math.max(0.22, (w - gs) / 30); for (let s = gs + 0.1; s < w - 0.25; s += sl) g.rect(f, s, gy + 0.18, s + sl * 0.64, 1.25, out - 0.1);
    const no = L.ctx.b.src.num;
    if (no && gs > 1) g.sign(f, gs / 2 - 0.35, 0.65, gs / 2 + 0.35, 1.0, out + 0.02, { text: no, bg: '#3a3a3a', fg: '#d6d2c8', glow: 0.8, face: 'sans' });
  }
}

function planter(L: Look, f: Frame, s0: number, s1: number, d: number, i: number) {
  const g = L.ctx.g;
  g.surf(L.st === 'luxury' ? 'granite' : 'stone', L.st === 'luxury' ? '#5e5d5b' : '#a09b91');
  g.box(f, s0, -0.3, 0, s1, 0.6, d, F_FRONT | F_LEFT | F_RIGHT | F_TOP);
  g.surf('foliage', FOLIAGE[i % 4]);
  g.box(f, s0 + 0.12, 0.6, 0.08, s1 - 0.12, 1.15 + (i % 3) * 0.12, d - 0.1, F_FRONT | F_LEFT | F_RIGHT | F_TOP);
}

/** Ground storey: double-height drop-off porch for towers, gated porch for houses. */
export function buildGround(L: Look, single: boolean): number {
  const { ctx, p, part, st } = L, { g, b, plan } = ctx, low = st === 'lowrise', lux = st === 'luxury';
  const stone: Surf = low ? { mat: L.wallM, color: p.wall } : lux ? { mat: 'granite', color: mixHex(p.accent, '#6d6a66', 0.5) } : st === 'modern' ? { mat: 'stone', color: mixHex(p.accent, '#77736c', 0.6) } : { mat: 'stone', color: mixHex(p.wall, '#8f877a', 0.45) };
  const colSurf: Surf = lux ? { mat: 'metal', color: mixHex(p.trim, '#9a9a98', 0.4) } : st === 'modern' ? { mat: 'concrete', color: '#a5a39d' } : { mat: 'plaster', color: p.wall };
  const glint = ctx.spec(p, { pattern: 'punched', mat: stone.mat, wall: stone.color, trim: shadeHex(stone.color!, 0.85), floor: 4.4, bay: 5, win: low ? [0.5, 0.45] : [0.45, 0.42], sill: 0.27, group: 1, split: [2, 1], recess: 0.25, glowMode: 'none', interior: low ? 'home' : 'lobby', lit: low ? 0.35 : 0.25, emit: 0.6 });
  const top = b.groundY + plan.height, H = top - ctx.skirtY, base = b.groundY - ctx.skirtY;
  const fronts = ctx.frontages.filter((f) => f.part === part.index);

  if (plan.walkable) {
    groundStorey(ctx, part, {});
    g.surf(colSurf); const ring = safeInset(part.poly, 0.8);
    for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]), k = Math.ceil(l / (L.lod ? 16 : 8)); for (let j = 0; j < k && j < 10; j++) g.block(a[0] + ((c[0] - a[0]) * j) / k, b.groundY - 0.5, a[1] + ((c[1] - a[1]) * j) / k, 0.7, plan.height + 0.5, 0.7, part.obb.u[0], part.obb.u[1]); }
    if (pointInPoly(part.obb.c[0], part.obb.c[1], part.poly)) { const c = obbCorners({ ...part.obb, hu: Math.min(5, part.obb.hu * 0.4), hv: Math.min(4, part.obb.hv * 0.4) }); panelRing(ctx, p, c, b.groundY, top, stone, { fixtures: true, budget: 300 }); g.surf(stone); g.cap(c, top); }
    return top;
  }
  const gh = Math.min(4.4, plan.height);
  if (!L.lod && !low && L.rich) return richGround(L, single, fronts, glint);
  groundStorey(ctx, part, {
    surf: stone, columns: low ? 30 : L.lod ? 14 : lux ? 9 : 7.5, colW: low ? 0.4 : lux ? 1.1 : 0.8, colSurf, round: st === 'classic',
    soffit: low ? { mat: 'plaster', color: p.trim } : { mat: lux || st === 'modern' ? 'timber' : 'plaster', color: lux || st === 'modern' ? '#a47c58' : '#cfc6b4', glow: 0.2 },
    emit: (f, s0, h0, s1, h1) => {
      const back = !low && part.edges.some((e) => isSetBack(ctx, e) && Math.abs(e.n[0] - f.nx) + Math.abs(e.n[1] - f.nz) < 1e-6 && Math.abs(e.a[0] - e.n[0] * plan.recess - f.x) + Math.abs(e.a[1] - e.n[1] * plan.recess - f.z) < 0.01);
      if (s1 - s0 < 3.2 || h0 > 0.01 || h1 < H - 0.01) { remnant(L, f, s0, h0, s1, h1, base, stone); return; }
      if (!back || L.lod) {
        g.surf(stone); g.rect(f, s0, h0, s1, base);
        const k = (Math.max(1, Math.round((s1 - s0) / 5)) * 5) / (s1 - s0);
        g.facade(glint); g.rect(f, s0, base, s1, base + gh, 0, [-s0 * k, -base, k], 0.85, 1);
        remnant(L, f, s0, base + gh, s1, h1, base, stone); return;
      }
      const o: Opening = { s0: s0 + 0.7, s1: s1 - 0.7, h0: base + 0.3, h1: h1 - 1.1 };
      g.surf(stone); wallWithHoles(ctx, f, s0, h0, s1, h1, [o], 0, (a, c, d, e) => g.rect(f, a, c, d, e, 0, undefined, 0.7, 0.7));
      g.surf(stone); reveal(ctx, f, o, 0.15);
      g.pane(f, lobbySlot(L), o.s0, o.h0, Math.min(o.s1, o.s0 + 31), o.h1, -0.15, { bars: true, pin: condoRoom(o.s1 - o.s0) });
      if (o.s1 - o.s0 > 31) { g.surf(stone); g.rect(f, o.s0 + 31, o.h0, o.s1, o.h1, -0.15); }
    },
  });
  if (!low) arcadeEnds(L, stone);
  for (const fr of fronts) { if (fr.kind === 'lobby') lobbyInfill(L, fr); else if (fr.kind === 'residence' && !fr.name) homeInfill(L, fr); }
  if (low) return top;

  const fe = part.edges.find((e) => e.front);
  // porte-cochère canopy
  if (fe && edgeActive(plan, fe) && fe.len > 10 && plan.height > 4.5) {
    const f = frameOf(fe, b.groundY), w = Math.min(fe.len * 0.4, 8), c = fe.len / 2, y = Math.min(plan.height - 0.4, 5.2);
    const d = clamp((fe.ctx.road || 99) - 1, 1.5, lux ? 7 : 5.5), back = -plan.recess;
    g.surf(lux ? 'metal' : 'concrete', lux ? mixHex(p.trim, '#55585a', 0.5) : st === 'modern' ? '#4a4c4e' : p.trim);
    g.box(f, c - w, y, back, c + w, y + 0.6, d, F_FRONT | F_LEFT | F_RIGHT | F_TOP | F_BACK, 1);
    g.surf({ mat: 'timber', color: '#b08a62', glow: 0.3, ao: 0.8 }); g.box(f, c - w, y, back, c + w, y + 0.6, d, F_BOTTOM, 1);
    if (!L.lod) {
      g.light(WARM, 3);
      for (let i = 0; i < 4; i++) { const s = c - w + 1.2 + (i * (2 * w - 2.4)) / 3; g.box(f, s - 0.08, y - 0.03, back + 0.3, s + 0.08, y, d - 0.5, F_BOTTOM); }
      if (d > 3 && st !== 'modern') { g.surf(colSurf); for (const s of [c - w + 0.8, c + w - 0.8]) { const q = at(f, s, 0, d - 0.7); g.cyl(q[0], b.groundY - 0.3, q[2], 0.35, y + 0.3, 10, 0.35, false); } }
    }
    if (st === 'classic') { g.surf('clay', '#9c5c4a'); const P = (s: number, u: number, dd: number) => at(f, c + s * (w + 0.3), y + u, dd), m = (d + back) / 2; g.quad(P(-1, 0.6, d + 0.3), P(1, 0.6, d + 0.3), P(0.7, 1.9, m), P(-0.7, 1.9, m)); g.quad(P(1, 0.6, back), P(-1, 0.6, back), P(-0.7, 1.9, m), P(0.7, 1.9, m)); g.face3(P(1, 0.6, d + 0.3), P(1, 0.6, back), P(0.7, 1.9, m)); g.face3(P(-1, 0.6, back), P(-1, 0.6, d + 0.3), P(-0.7, 1.9, m)); }
    g.surf('paving', '#8a867f'); g.quad(at(f, c - w, 0.04, d + 1), at(f, c + w, 0.04, d + 1), at(f, c + w, 0.04, back), at(f, c - w, 0.04, back));
  }
  // transfer beam and planting
  if (!single && plan.height > 0 && (!L.lod || part.poly.length < 30)) { g.surf(L.trimM, p.trim); g.sweep(part.poly, top - 0.5, L.lod ? [[0.15, 0], [0.15, 0.7]] : [[0, -0.1], [0.2, 0], [0.2, 0.6], [0, 0.6]]); }
  if (!L.lod && L.green > 0.1) {
    let n = 0;
    for (const e of part.edges) {
      if (n > 8 || e.len < 8 || e.ctx.abut > 0 || fronts.some((q) => q.edge === e.i && q.kind !== 'lobby')) continue;
      const f = frameOf(e, b.groundY), back = isSetBack(ctx, e) ? -plan.recess : 0;
      const lb = fronts.find((q) => q.edge === e.i);
      if (lb) { if (lb.s > 3) planter(L, f, 0.8, lb.s - 0.6, back + 0.8, n++); }
      else if (back === 0) planter(L, f, 1, Math.min(e.len - 1, 1 + 14), 0.9, n++);
    }
  }
  return top;
}

/** Leftover piece of a ground-storey wall. */
function remnant(L: Look, f: Frame, s0: number, h0: number, s1: number, h1: number, base: number, S: Surf) {
  const { ctx, p } = L, g = ctx.g, lo = Math.max(h0, base);
  if (s1 - s0 < 1.2 || h1 - lo < 1.2) { g.surf(S); g.rect(f, s0, h0, s1, h1, 0, undefined, 0.75, 0.9); return; }
  if (lo > h0) { g.surf(S); g.rect(f, s0, h0, s1, lo); }
  if (L.rich && L.left() > 1500) panelWall(ctx, f, s0, lo, s1, h1, S, 0, { out: 0.08, fixtures: h0 <= base, budget: 60, trim: p.trim });
  else if (s1 - s0 >= 2) ventRect(ctx, p, f, s0, lo, s1, h1, S.color!, 0, 0.8, 0.9);
  else { g.surf(S); g.rect(f, s0, lo, s1, h1, 0, undefined, 0.75, 0.9); }
}

function richGround(L: Look, single: boolean, fronts: Frontage[], glint: number): number {
  const { ctx, p, part, st } = L, { g, b, plan } = ctx, lux = st === 'luxury', B = baseOf(L);
  const top = b.groundY + plan.height, H = top - ctx.skirtY, base = b.groundY - ctx.skirtY;
  const budget = { left: Math.max(1200, L.left() * 0.18) };
  const set = part.edges.filter((e) => isSetBack(ctx, e));
  groundStorey(ctx, part, {
    surf: B.stone, columns: false, soffit: { mat: 'plaster', color: '#c4bcae', glow: 0.1 },
    emit: (f, s0, h0, s1, h1) => {
      const back = set.some((e) => Math.abs(e.n[0] - f.nx) + Math.abs(e.n[1] - f.nz) < 1e-6 && Math.abs(e.a[0] - e.n[0] * plan.recess - f.x) + Math.abs(e.a[1] - e.n[1] * plan.recess - f.z) < 0.01);
      if (s1 - s0 < 3.2 || h0 > 0.01 || h1 < H - 0.01 || plan.height < 3) { remnant(L, f, s0, h0, s1, h1, base, B.stone); return; }
      if (budget.left < 0) {
        g.surf(B.stone); g.rect(f, s0, h0, s1, base);
        const k = (Math.max(1, Math.round((s1 - s0) / 5)) * 5) / (s1 - s0), gh = Math.min(4.4, plan.height);
        g.facade(glint); g.rect(f, s0, base, s1, base + gh, 0, [-s0 * k, -base, k], 0.85, 1);
        remnant(L, f, s0, base + gh, s1, h1, base, B.stone); return;
      }
      g.surf(B.plinth); g.rect(f, s0, h0, s1, base);
      baseWall(L, B, f, s0, s1, base, h1, back, budget);
    },
  });
  arcadeEnds(L, B.stone);
  const P = dropOffAt(L, fronts);
  arcade(L, B, lux ? 9 : 7.5, lux ? 1 : 0.8, P?.drive ? { e: P.e.i, s0: P.c - P.w, s1: P.c + P.w } : undefined);
  for (const fr of fronts) if (fr.kind === 'lobby') lobby(L, B, fr, P?.e.i === fr.edge);
  if (P) dropOff(L, B, P);
  if (!single && plan.height > 0) { g.surf(L.trimM, p.trim); g.sweep(part.poly, top - 0.6, [[0, -0.1], [0.3, 0], [0.35, 0.05], [0.35, 0.65], [0, 0.7]]); }
  if (L.green > 0.1) {
    let n = 0;
    for (const e of part.edges) {
      if (n > 6 || e.len < 8 || e.ctx.abut > 0 || fronts.some((q) => q.edge === e.i && q.kind !== 'lobby')) continue;
      const f = frameOf(e, b.groundY), back = isSetBack(ctx, e) ? -plan.recess : 0;
      if (P && P.e === e) {
        if (P.c - P.w > 4) trough(L, B, f, Math.max(1, P.c - P.w - 10), P.c - P.w - 1, back + 1.3, n++);
        if (e.len - P.c - P.w > 4) trough(L, B, f, P.c + P.w + 1, Math.min(e.len - 1, P.c + P.w + 10), back + 1.3, n++);
      } else if (back === 0 && !fronts.some((q) => q.edge === e.i)) trough(L, B, f, 1, Math.min(e.len - 1, 11), 1.3, n++);
    }
  }
  return top;
}

export function carPark(L: Look, y0: number, y1: number) {
  const { ctx, p, part } = L, g = ctx.g, H = y1 - y0;
  const fh = 3.2, n = Math.ceil(H / fh);
  const screened = L.st === 'luxury' || L.st === 'modern' || L.st === 'serviced';
  const hero = str(p, 'skin', 'auto');
  const slot = hero === 'wave'
    ? ctx.spec(p, { pattern: 'punched', mat: 'concrete', wall: '#a6a49e', trim: '#9a9892', frame: '#8a8884', glass: '#74726e', floor: 1.6, bay: 1.8, win: [0.5, 0.5], sill: 0.25, group: 1, split: [1, 1], recess: 0.2, reflect: 0.4, lit: 0.06, emit: 0.5, warm: 0.7, blinds: 0, glowMode: 'none' })
    : hero === 'ribs' ? ctx.spec(p, { pattern: 'bands', mat: 'concrete', wall: p.accent, trim: mixHex(p.accent, p.trim, 0.5), frame: p.frame, floor: 2.6, bay: 8, win: [0.98, 0.4], sill: 0.35, group: 1, lit: 0.3, glowMode: 'none' })
    : hero === 'slot' ? ctx.spec(p, { pattern: 'ribbon', mat: 'concrete', wall: p.trim, trim: p.trim, floor: 4.4, bay: 8, win: [0.98, 0.5], sill: 0.3, group: 1, lit: 0.5, continuous: true, glowMode: 'none' })
    : screened
    ? ctx.spec(p, { pattern: 'grid', mat: 'concrete', wall: mixHex(p.accent, '#6c6a66', 0.4), trim: mixHex(p.trim, '#6c6a66', 0.4), frame: p.frame, glass: '#5c5e5c', floor: fh, bay: 8, win: [0.92, 0.55], sill: 0.25, recess: 1.5, group: 1, split: [6, 1], interior: 'carpark', lit: 0.5, warm: 0.3, blinds: 0, reflect: 0.3, frameW: 3, glowMode: 'none' })
    : ctx.spec(p, { pattern: 'punched', mat: 'concrete', wall: mixHex(p.wall, p.trim, 0.3), trim: mixHex(p.wall, p.accent, 0.6), frame: shadeHex(p.wall, 0.7), glass: '#6a6a64', floor: fh, bay: 8, win: [0.84, 0.4], sill: 0.36, recess: 1.4, group: 1, split: [1, 1], interior: 'carpark', lit: 0.5, warm: 0.3, blinds: 0, reflect: 0.2, frameW: 0.5, glowMode: 'none' });
  const open = !L.lod && L.rich && hero !== 'wave' && hero !== 'ribs' && hero !== 'slot' && H >= 3.2;
  const inner = open ? ctx.spec(p, { pattern: 'ribbon', mat: 'concrete', wall: '#5a5a58', trim: '#5a5a58', frame: '#4a4a48', glass: '#5c5e5c', floor: 3.2, bay: 8, win: [0.98, 0.55], sill: 0.33, recess: 0.5, group: 1, split: [1, 1], interior: 'carpark', lit: 0.5, warm: 0.3, blinds: 0, reflect: 0.2, frameW: 0.5, glowMode: 'none', autoRelief: false }) : -1;
  const budget = { left: Math.max(1200, L.left() * 0.5) }, B = open ? baseOf(L) : null;
  const edges = [...part.edges, ...part.holeEdges];
  if (B) edges.sort((m, q) => q.rank + (q.front ? 1 : 0) - m.rank - (m.front ? 1 : 0));
  for (const e of edges) {
    const lo = e.ctx.exposed ? y0 : Math.max(y0, ctx.b.groundY + e.ctx.abut - (e.ctx.abut > 0 ? 0.3 : 99));
    const f = frameOf(e, y0);
    // close the wall behind a neighbour that may cover only part of it
    if (!L.lod && lo > y0 + 0.3) { g.facade(slot); g.rect(f, 0, 0, e.len, Math.min(H, lo - y0), -0.02); }
    if (lo > y1 - 0.3) continue;
    if (B && !e.hole && e.len >= 6 && H - (lo - y0) >= 3.2 && budget.left > 0) { decks(L, B, f, inner, lo - y0, H, screened, budget); continue; }
    g.facade(slot); const bw = hero === 'wave' ? 1.8 : 8, k = e.len > 6 ? (Math.round(e.len / bw) * bw) / e.len : 1;
    g.rect(f, 0, lo - y0, e.len, H, 0, [e.len > 6 ? 0 : e.s0, 0, k], 0.9, 1);
    if (L.lod || e.hole || e.len < 6 || e.rank < 0.3 || L.left() < 600 || hero === 'wave' || hero === 'ribs' || hero === 'slot') continue;
    if (screened) {
      g.surf('metal', mixHex(p.frame, p.trim, 0.5));
      const m = Math.min(24, Math.floor(e.len / 1.6));
      for (let i = 1; i < m; i++) { const s = (i * e.len) / m; g.box(f, s - 0.08, lo - y0 + 0.2, 0, s + 0.08, H, 0.45, F_FRONT | F_LEFT); }
    } else {
      g.surf('concrete', mixHex(p.wall, p.trim, 0.4));
      for (let i = 0; i < Math.min(n, 8) && i * fh + 1.6 < H; i++) { const h = i * fh; if (h + y0 < lo - 0.1) continue; g.box(f, 0, h, 0, e.len, h + fh * 0.36, 0.3, F_FRONT | F_TOP | F_BOTTOM);
        if (L.green > 0.25 && i > 0 && i % 2) { g.surf('foliage', FOLIAGE[(i + e.i) % 4]); g.box(f, 0.5, h + fh * 0.36, 0, e.len - 0.5, h + fh * 0.36 + 0.35, 0.35, F_FRONT | F_TOP); g.surf('concrete', mixHex(p.wall, p.trim, 0.4)); } }
      const m = Math.min(14, Math.max(1, Math.round(e.len / 8)));
      for (let i = 0; i <= m; i++) { const s = clamp((i * e.len) / m, 0.4, e.len - 0.4); g.box(f, s - 0.4, lo - y0, 0, s + 0.4, H, 0.45, F_FRONT | F_LEFT | F_RIGHT); }
    }
  }
}

/** Small clubhouse or guardhouse. */
export function clubhouse(L: Look) {
  const { g } = L.ctx, { part, p } = L;
  g.surf(L.wallM, p.wall); g.walls(part.poly, L.ctx.skirtY, part.y0); for (const h of part.holes) g.walls(h, L.ctx.skirtY, part.y1);
  if (part.area > 40) { g.facade(L.S.door); g.walls(part.poly, part.y0, part.y1 - 0.4, L.bay); } else for (const e of part.edges) {
    const f = frameOf(e, part.y0), h = part.top - 0.4;
    if (e.len >= 2.2 && h > 1.8) g.facadeRect(f, L.S.win, L.bay, 0, 0, e.len, h, 0, h - L.fh);
    else bandRect(L.ctx, p, f, 0, 0, e.len, h, { mat: L.wallM, color: p.wall }, false);
  }
  const o = safeInset(part.poly, part.poly.length < 16 ? -0.8 : 0);
  g.surf(L.trimM, p.trim); g.walls(o, part.y1 - 0.5, part.y1);
  g.surf({ mat: 'timber', color: '#8a6e54', ao: 0.6, glow: 0.2 }); g.cap(o, part.y1 - 0.5, part.holes, true);
  g.surf('membrane', '#85827c'); g.cap(o, part.y1, part.holes);
}
export const decksOf = (L: Look) => Math.round(num(L.p, 'podium', 0));
