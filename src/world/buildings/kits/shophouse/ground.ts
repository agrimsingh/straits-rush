import { bevelBox } from '../../core/detail';
import { Rng, clamp, mixHex, shadeHex } from '../../core/geom';
import { edgeActive } from '../../core/resolve';
import { openingsOn, wallWithHoles } from '../../core/shapes';
import { at, frameBetween, frameOf, subFrame } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Edge, Frontage, Hex, Material, Vec2, Vec3 } from '../../core/types';
import { arc, canopy, dm, dome, face, fine, fv, hash, lathe, m, mould, quadI, stand, wall } from './draw';
import type { Job } from './draw';
import { grid } from './front';
import { shelterOn } from './layout';
import { TERRACOTTA } from './mats';
import { liveOn } from './interiors';
import { brickWalk, dress, fill, highTable, plant, propsOf, shelter } from './props';
import { bladeSign, bladeText, board, boardOf, drawFront, frontOn, letters, nameOf, ownKind, seenAt, slopeLetters, tenantOf } from './shop';
import type { FrontKind } from './shop';
import { isQuay, knob } from './styles';
import type { Unit } from './styles';
import { isQuiet } from './survey';
import type { SignAt } from './survey';

const CANVAS: Hex[] = ['#7a3430', '#34564a', '#2f4f86', '#b8ac90', '#3a3a3c', '#9a6a38'];
const MARKET: Hex[] = ['#3a3c40', '#a83a2e', '#2f5a96', '#3a6a50', '#c8962e', '#8a2e3a'];
const QUAY: Hex[] = ['#2e2c2c', '#3a2e2a', '#8a4a36', '#6a3a3a', '#3a4a40', '#3a4658', '#7a6a50', '#34363a', '#4a4c50', '#5a5e60'];
const STREET: Hex[] = ['#2a2a2e', '#34363a', '#6e5c58', '#1f4a48', '#2a3278', '#9a3a34', '#a09c98', '#2c2c2e'];
const FLOORS: Record<string, [Material, Hex]> = { early: ['tile', '#86564a'], transitional: ['tile', '#8e6452'], late: ['tile', '#9c6a54'], transitional2: ['paving', '#989084'], deco: ['paving', '#a0988a'], modern: ['paving', '#8f8c86'], riverside: ['timber', '#7a5a44'], godown: ['paving', '#8e7a6a'] };
const uvIn = (f: Frame, pts: Vec3[], k = 1) => pts.flatMap((p) => { const x = p[0] - f.x, z = p[2] - f.z; return [(x * f.tx + z * f.tz) * k, (x * f.nx + z * f.nz) * k]; });
const flat4 = (j: Job, f: Frame, q: Vec3[], up: number, ao: [number, number, number, number], k = 1) => face(j.g, q[0], q[1], q[2], q[3], 0, up, 0, ao, uvIn(f, q, k));
/** Horizontal rectangle in a frame. */
function hz(g: Sink, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, up: number, ao0 = 1, ao1 = ao0) {
  const v = g.vertexCount;
  if (up > 0) { fv(g, f, s0, h, d1, 0, 1, 0, ao1, s0, d1); fv(g, f, s1, h, d1, 0, 1, 0, ao1, s1, d1); fv(g, f, s1, h, d0, 0, 1, 0, ao0, s1, d0); fv(g, f, s0, h, d0, 0, 1, 0, ao0, s0, d0); }
  else { fv(g, f, s0, h, d0, 0, -1, 0, ao0, s0, d0); fv(g, f, s1, h, d0, 0, -1, 0, ao0, s1, d0); fv(g, f, s1, h, d1, 0, -1, 0, ao1, s1, d1); fv(g, f, s0, h, d1, 0, -1, 0, ao1, s0, d1); }
  quadI(g, v, v + 1, v + 2, v + 3);
}

export const isArcade = (j: Job, e: Edge) => j.ctx.plan.recess >= 0.05 && j.part.onGround && edgeActive(j.ctx.plan, e);

/** Spans of units along an edge, following the frontage layout when there is one. */
export function spans(j: Job, e: Edge): [number, number][] {
  const fs = j.ctx.frontages.filter((f) => f.part === j.part.index && f.edge === e.i);
  if (fs.length > 1 && Math.abs(fs.reduce((a, f) => a + f.width, 0) - e.len) < 0.5) return fs.map((f) => [f.s, f.s + f.width]);
  const n = splitCount(j, e.len);
  return Array.from({ length: n }, (_, i) => [(e.len * i) / n, (e.len * (i + 1)) / n] as [number, number]);
}
export function splitCount(j: Job, len: number) { const u = knob(j.part.p, 'unit'); return len < u * 1.6 ? 1 : clamp(Math.round(len / u), 2, 24); }

interface Awning { tiled: boolean; col: Hex; depth: number; drop: number; lift: number; val: number; terrace?: boolean; under?: boolean; street?: boolean; below?: Hex; ink?: Hex }

/** Where a unit shows its name on the surveyed trading streets. */
function signAt(j: Job, u: Unit, fr: Frontage | undefined, aw: Awning | null): SignAt | null {
  if ((!u.row && !u.house) || u.row === 'quay' || j.L.floors < 2) return null;
  const S = fr ? seenAt(j.ctx, fr, u) : u.house;
  if (S?.sign) return S.sign;
  if (aw && !aw.tiled) return 'none';
  const x = hash(u.seed, 320);
  if (u.row === 'ayer') return x < 0.4 ? 'beam' : x < 0.6 ? 'wall' : 'none';
  return u.row === 'canal' ? (x < 0.5 ? 'apron' : x < 0.8 ? 'beam' : 'none') : x < 0.35 ? 'apron' : x < 0.6 ? 'wall' : x < 0.85 ? 'beam' : 'none';
}

/** Canvas awning on a trading street; shallow where the carriageway runs close to the columns. */
function streetAwning(col: Hex, e: Edge | null, ink?: Hex): Awning {
  const depth = clamp((e?.ctx.road ?? 2) + 1.5, 1.5, 2.1);
  return { tiled: false, col, depth, drop: depth * 0.65, lift: -0.05, val: 0.28, street: true, ink };
}
/** Canopy over one unit, or null. */
function awningOf(j: Job, u: Unit, W: number, e: Edge | null): Awning | null {
  const r = new Rng(u.seed ^ 0x5bd1), p = knob(j.part.p, 'awning');
  if (e && W >= 2.5 && p > 0 && isQuay(j.ctx.b.src) && e.ctx.street === 'Boat Quay') {
    // restaurant awnings over the edge of the promenade
    const S = u.house;
    if (S?.awn && S.awn !== 'tile') return { tiled: false, col: S.awn, depth: 2.1, drop: 0.6, lift: -0.6, val: 0.28, terrace: true, ink: S.ink };
    return { tiled: false, col: r.pick(QUAY), depth: r.pick([1.7, 2.0, 2.3]), drop: 0.6, lift: -0.6, val: 0.28, terrace: true };
  }
  if (!r.chance(isQuiet(e?.ctx.street) ? p * 0.4 : p) || W < 2.5) return null;
  if (u.row !== 'quay' && (u.row || u.house)) {
    const S = u.house, c = S?.awn ?? ((u.row === 'circular' && r.chance(0.3)) || (u.row === 'ayer' && r.chance(0.6)) ? 'tile' : r.pick(STREET));
    if (c === 'tile') return { tiled: true, col: '#3e6252', depth: 0.8, drop: 0.34, lift: 0.4, val: 0.08, below: S?.under, ink: S?.ink };
    return streetAwning(c, e, S?.ink);
  }
  // market streets hang canvas awnings beneath the fascia board
  if (e && /^(Temple|Pagoda) Street$/.test(e.ctx.street ?? '') && r.chance(0.7)) return { tiled: false, col: r.pick(MARKET), depth: r.range(1.4, 1.8), drop: 0.5, lift: -0.68, val: 0.3, under: true };
  const old = /late|transitional|early/.test(u.style);
  if (old && !(u.zone === 'glam' && r.chance(0.4))) {
    const green = r.chance(u.zone === 'telok' ? 0.45 : 0.7);
    return { tiled: true, col: green ? r.pick(['#466e58', '#4e7462', '#3e6252']) : u.roof, depth: 0.85, drop: 0.36, lift: 0.36, val: 0.08 };
  }
  const river = u.style === 'riverside';
  const room = e && e.ctx.roadClass >= 3 ? clamp(e.ctx.road + 0.8, 0.9, 2.2) : 2.2;
  const depth = Math.min(room, river ? 1.9 : 1.2);
  return { tiled: false, col: r.pick(river ? QUAY : CANVAS), depth, drop: depth * 0.28, lift: 0.2, val: 0.38 };
}

/** Five-foot way or flush shop wall on one edge, from the skirt up to `top`. */
export function shopfront(j: Job, e: Edge, inner: Vec2[], unitAt: (i: number) => Unit, top: number, awnings = false) {
  const { g, ctx } = j, plan = ctx.plan, back = isArcade(j, e), R = back ? plan.recess : 0;
  const f = frameOf(e, j.gy), sk = ctx.skirtY - j.gy, n = j.part.poly.length;
  const A = inner[e.i], B = inner[(e.i + 1) % n];
  const proj = (q: Vec2) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
  let s0 = proj(A), s1 = proj(B);
  if (s1 - s0 < 0.3) { s0 = 0; s1 = e.len; }
  const holes = j.q ? openingsOn(ctx, j.part, e, j.gy) : [];
  const fronts = ctx.frontages.filter((q) => q.part === j.part.index && q.edge === e.i);
  const known = fronts.length > 0;
  if (holes.length) { s0 = Math.min(s0, holes[0].s0); s1 = Math.max(s1, holes[holes.length - 1].s1); }
  const sp = spans(j, e), H = top, step = plan.step ?? 0.1, ceil = back ? H - 0.02 : H;
  const race = R > 3.2 || ctx.b.flush !== undefined;
  const quiet = isQuiet(e.ctx.street ?? ctx.b.src.street), dim = quiet ? 0.35 : 1;
  g.baseSlot = j.wash;
  const owned = new Map<number, [Frontage, FrontKind]>();

  sp.forEach(([a0, b0], i) => {
    const a = i === 0 ? s0 : Math.max(a0, s0), b = i === sp.length - 1 ? s1 : Math.min(b0, s1);
    if (b - a < 0.05) return;
    const u = unitAt(i);
    const wallC = back ? mixHex(u.wall, '#cfc8b8', 0.25) : u.wall;
    const fr = fronts.find((q) => q.s >= a0 - 0.05 && q.s + q.width <= b0 + 0.05);
    const kind = fr && fr.s + fr.opening.from >= s0 - 0.01 && Math.abs(fr.recess - R) < 0.01 ? ownKind(j, fr, u) : null;
    const glow = back ? (kind ? (frontOn(fr!, kind) ? 0.12 : 0.04) : 0.1) : 0;
    if (back) fill(g, 'plaster', wallC, (0.25 + glow) * dim); else m(j, 'plaster', wallC, 1, glow);
    const hs = holes.filter((h) => h.s1 > a && h.s0 < b);
    wallWithHoles(ctx, f, a, sk, b, H, hs, -R, (p, q, r, s) => wall(g, f, p, q, r, s, -R, 0.85, 0.85, back ? 0.7 : 0.9));
    if (kind && fr) { owned.set(i, [fr, kind]); ctx.ownFrontage(fr); drawFront(j, fr, u, kind, wallC); }
    if (!known && b - a > 2 && H > 2.8) {
      // core found no room for a frontage here (usually a skewed lot)
      g.pane(f, j.rear, a + 0.5, step + 0.1, b - 0.5, Math.min(3, H - 0.8), -R + 0.03, { bars: true, seed: 3 });
    }
    if (j.q) for (const h of hs) {
      m(j, u.style === 'late' ? 'tile' : 'granite', u.style === 'late' ? mixHex(u.accent, '#6a8a80', 0.5) : '#8a867e', 0.7);
      if (h.s0 - a > 0.05) g.rect(f, a, step, h.s0, 1.1, -R + 0.01);
      if (b - h.s1 > 0.05 && (h === hs[hs.length - 1])) g.rect(f, h.s1, step, b, 1.1, -R + 0.01);
    }
    if (!back && kind && fr) signFor(j, f, u, fr, kind, a0, b0, H, null, false);
  });
  if (!back) return;

  const prev = j.part.edges[(e.i + n - 1) % n], next = j.part.edges[(e.i + 1) % n];
  const V = (q: Vec2, h: number): Vec3 => [q[0], j.gy + h, q[1]];
  const u0 = unitAt(0);
  const [fm, fc] = u0.row === 'bridge' ? ['tile', '#a8502e'] as [Material, Hex] : u0.row === 'circular' || u0.row === 'ayer' || (u0.row === 'quay' && u0.house) ? ['tile', '#9a6a58'] as [Material, Hex] : FLOORS[u0.style] ?? FLOORS.late;
  const trad = /early|transitional|late|godown/.test(u0.style);
  const bare = trad && !u0.house && (u0.style === 'early' || u0.style === 'godown' || u0.seed % 3 === 0 || (u0.zone === 'telok' && u0.seed % 2 === 0));
  const ceilC = bare ? '#8a6c54' : '#cfc6b4';
  const lit = !known || [...owned.values()].some(([q, k]) => frontOn(q, k)) || owned.size < sp.length;
  const fk = (lit ? 0.7 : 0.45) * dim, floorC = u0.row ? fc : mixHex(fc, u0.wall, 0.12);
  fill(g, bare ? 'timber' : 'plaster', ceilC, (lit ? 0.45 : 0.25) * dim, 0.9);
  flat4(j, f, [V(e.a, ceil), V(e.b, ceil), V(B, ceil), V(A, ceil)], -1, [1, 1, 0.85, 0.85]);
  g.surf({ mat: fm, color: floorC, glow: fk, indoor: true, scan: fm === 'tile' ? TERRACOTTA : u0.style === 'deco' ? 'marble' : u0.style === 'modern' ? 'limestone' : undefined });
  flat4(j, f, [V(e.a, step), V(e.b, step), V(B, step), V(A, step)], 1, [1, 1, 0.8, 0.8], fm === 'paving' ? 2 : fm === 'tile' && TERRACOTTA ? 1 : 0.6);
  m(j, 'granite', '#8a867e');
  g.rect(f, 0, sk, e.len, step);
  const square = Math.abs(s0) < 0.5 && Math.abs(s1 - e.len) < 0.5;
  if (j.q && square) flat4(j, f, [at(f, 0, step + 0.008, 0), at(f, e.len, step + 0.008, 0), at(f, e.len, step + 0.008, -0.5), at(f, 0, step + 0.008, -0.5)], 1, [1, 1, 1, 1]);

  for (const [nb, q, r, right] of [[prev, e.a, A, false], [next, e.b, B, true]] as [Edge, Vec2, Vec2, boolean][]) {
    if (isArcade(j, nb)) continue;
    const convex = right ? nb.n[0] * e.t[0] + nb.n[1] * e.t[1] > 0.2 : nb.n[0] * e.t[0] + nb.n[1] * e.t[1] < -0.2;
    const out = right ? frameBetween(q, r, j.gy) : frameBetween(r, q, j.gy);
    const inn = right ? frameBetween(r, q, j.gy) : frameBetween(q, r, j.gy);
    m(j, 'granite', '#8a867e'); g.rect(out, 0, sk, out.len, step);
    if (!convex) {
      m(j, 'plaster', u0.wall); g.rect(out, 0, sk, out.len, H);
      fill(g, 'plaster', u0.wall, 0.3 * dim, 0.85); g.rect(inn, 0, step, inn.len, H);
    } else if (nb.ctx.exposed) {
      // the neighbouring walkway is gone: close this end
      m(j, 'plaster', '#dcd8ce', 1, 0.25); g.rect(out, 0, step, out.len, H); g.rect(inn, 0, step, inn.len, H);
    } else if (nb.ctx.abut >= 2 && nb.ctx.abut < H - 0.3) {
      m(j, 'plaster', u0.wall); g.rect(out, 0, nb.ctx.abut - 0.5, out.len, H); g.rect(inn, 0, nb.ctx.abut - 0.5, inn.len, H);
    }
  }
  if (R < 0.9) return;
  // One wide, soft light every 16 m along trading streets, hung high over the kerb so it reaches the road
  // without a hot spot. The runtime keeps the strongest 80 lights of a tile, so these outrank single-shop spill.
  if (j.q && e === j.L.front && u0.style !== 'godown' && fronts.some((q) => q.kind !== 'residence' && q.kind !== 'service')) {
    const ax = Math.abs(e.t[0]) > Math.abs(e.t[1]) ? 0 : 1, o = e.a[ax], k = e.t[ax];
    for (let c = Math.ceil(Math.min(o, e.b[ax]) / 16) * 16; c < Math.max(o, e.b[ax]); c += 16)
      g.spill.push({ pos: at(f, (c - o) / k, 7, 6), dir: [f.nx * 0.2, -1, f.nz * 0.2], color: '#f2f2f4', intensity: 36, range: 28 });
  }

  const cw = u0.style === 'godown' ? 0.3 : 0.25, beam = Math.min(0.5, H - 2.6), soffit = H - beam;
  sp.forEach(([a, b], i) => {
    const u = unitAt(i), st = u.style, col = u.house?.pier ?? (st === 'early' || st === 'modern' ? u.wall : u.trim);
    const own = owned.get(i), on = own ? frontOn(own[0], own[1]) : true;
    const gl = on ? 1 : 0.4;
    m(j, 'plaster', u.wall);
    g.box(f, a, soffit, -0.42, b, H, 0, 1, 0.7);
    if (j.q) { fill(g, 'plaster', u.wall, 0.3 * gl * dim, 0.85); g.box(f, a, soffit, -0.42, b, H, 0, 2 | 32, 0.8); }
    const pillar = () => (st === 'godown' ? m(j, 'timber', u.frame, 1, 0.06) : g.surf({ mat: 'paint', color: col, glow: 0.06 * gl, rough: 0.05 }));
    const ornate = u.ornament > 0.3 && st !== 'godown' && st !== 'modern';
    const capC = st === 'deco' ? u.accent : u.trim;
    const d = j.q ? fine(j) : null;
    for (const [c0, c1] of [[a, a + cw], [b - cw, b]] as [number, number][]) {
      const left = c0 === a, innerF = left ? 8 : 4, outerF = (c0 <= 0.01 || c1 >= e.len - 0.01) ? (left ? 4 : 8) : 0;
      pillar();
      g.box(f, c0, step - 0.2, -0.46, c1, soffit, -0.02, j.q ? 1 | 2 | innerF | outerF : 1 | 4 | 8, 0.75);
      if (!j.q) continue;
      const X = (e2: number): [number, number] => (left ? [c0, c1 + e2] : [c0 - e2, c1]);
      const ring = (s: Sink, e2: number, y0: number, y1: number, extra: number) => {
        const [p, q] = X(e2), faces = 1 | 2 | innerF | outerF | extra;
        if (s === g || j.rich < 0.5) s.box(f, p, y0, -0.46 - e2, q, y1, -0.02 + e2, s === g ? faces : faces & ~2, 0.8); else bevelBox(s, f, p, y0, -0.46 - e2, q, y1, -0.02 + e2, { bevel: 0.02, faces, aoIn: 0.8 });
      };
      m(j, 'granite', '#8c8880'); stand(j, d, () => ring(g, 0.03, step - 0.1, step + 0.45, 16));
      if (ornate) { m(j, 'plaster', capC); stand(j, d, () => ring(g, 0.05, soffit - 0.2, soffit, 32)); }
      if (d) {
        dm(d, 'granite', '#8c8880'); ring(d, 0.05, step - 0.1, step + 0.3, 16); ring(d, 0.04, step + 0.3, step + 0.47, 16);
        if (!j.rich) { const [p0, q0] = X(0.05); d.box(f, p0, step - 0.1, -0.51, q0, step + 0.47, 0.03, 2, 0.8); }
        if (st !== 'godown') {
          dm(d, 'paint', col, 1, 0.06 * gl, 0.05); ring(d, 0.02, step + 0.47, step + 0.55, 16);
          // recessed-looking shaft panel
          const [p, q] = X(0); dm(d, 'paint', shadeHex(col, 0.93), 1, 0.06 * gl, 0.05);
          if (ornate) { const [pa, pb] = left ? [p, q - 0.06] : [p + 0.06, q]; d.box(f, pa, step + 0.8, -0.02, pb, soffit - 0.55, -0.005, 1 | innerF | 16 | 32); }
        }
        if (ornate) {
          dm(d, 'plaster', capC); ring(d, 0.025, soffit - 0.38, soffit - 0.33, 32); ring(d, 0.035, soffit - 0.33, soffit - 0.2, 32);
          ring(d, 0.065, soffit - 0.2, soffit - 0.1, 32); ring(d, 0.09, soffit - 0.1, soffit, 32);
          if (!j.rich) { const [p0, q0] = X(0.07); d.box(f, p0, soffit - 0.2, -0.53, q0, soffit, 0.05, 2, 0.8); }
          if (st === 'late') { dm(d, 'plaster', mixHex(u.accent, u.trim, 0.3)); dome(d, f, left ? c1 : c0, soffit - 0.2, 0.06, 0.07, 0.04, 0.04, 6, 1); }
        }
      }
    }
    const aw = awnings ? awningOf(j, u, b - a, e) : null;
    if (aw) awning(j, subFrame(f, a, 0, 0, b - a), u, H, aw, own);
    if (aw?.terrace && e === j.L.front && shelterOn(j.L, ctx.b.src, j.part)) {
      const keep = g.baseSlot, t = own ? nameOf(ctx, own[0], u) : ''; g.baseSlot = j.dry;
      brickWalk(g, subFrame(f, a, 0, 0, b - a));
      shelter(j, subFrame(f, a, 0, 0, b - a), u.seed, on, (s, fr, x0, y0, x1, y1, z = 0) => { if (t) letters(s, fr, x0, y0, x1, y1, z + 0.22, t, '#f4eee2', on ? 1.2 : 0, 'bold'); });
      g.baseSlot = keep;
    }
    if (own) signFor(j, f, u, own[0], own[1], a, b, H, aw, true);
    if (!j.q) return;
    if (d && ornate) { dm(d, 'plaster', u.trim); mould(d, f, a, b, soffit, [[0, 0], [0.03, 0], [0.04, 0.05], [0, 0.07]]); }
    // transverse beam over each party line
    const bc = bare ? '#6e5440' : '#c8c0b0', bm: Material = bare ? 'timber' : 'plaster';
    fill(g, bm, bc, 0.4 * gl * dim, 0.85);
    g.box(f, a, H - 0.28, -R, a + 0.2, ceil, -0.42, 8 | 32);
    if (i === sp.length - 1) g.box(f, b - 0.2, H - 0.28, -R, b, ceil, -0.42, 4 | 32);
    if (d) {
      fill(d, bm, bc, 0.4 * gl * dim, 0.85);
      if (bare) for (let x = a + 0.6; x < b - 0.4; x += j.rich ? 0.55 : 0.8) d.box(f, x - 0.05, ceil - 0.16, -R, x + 0.05, ceil, -0.42, 4 | 8 | 32, 0.6);
      else {
        // coffered ceiling
        const c = (a + b) / 2;
        d.box(f, a + 0.2, ceil - 0.1, -R, b - 0.2, ceil, -R + 0.12, 1 | 32);
        d.box(f, c - 0.08, ceil - 0.1, -R, c + 0.08, ceil, -0.42, 4 | 8 | 32);
        if (j.rich) for (const [p, q] of [[a + 0.35, c - 0.23], [c + 0.23, b - 0.35]]) if (q - p > 0.5) {
          d.box(f, p, ceil - 0.05, -R + 0.27, q, ceil, -R + 0.32, 1 | 2 | 32); d.box(f, p, ceil - 0.05, -0.62, q, ceil, -0.57, 1 | 2 | 32);
          d.box(f, p, ceil - 0.05, -R + 0.32, p + 0.05, ceil, -0.62, 4 | 8 | 32); d.box(f, q - 0.05, ceil - 0.05, -R + 0.32, q, ceil, -0.62, 4 | 8 | 32);
        }
      }
      // corbels where the cross beam meets the wall
      if (ornate) { d.box(f, a, H - 0.5, -R, a + 0.18, H - 0.28, -R + 0.18, 1 | 8 | 32); d.box(f, a, H - 0.4, -R + 0.18, a + 0.18, H - 0.28, -R + 0.32, 1 | 8 | 32); }
    }
    const c = (a + b) / 2, lz = -R * 0.5 - 0.1;
    if (own) {
      const lantern = u.zone === 'chinatown' || (u.zone === 'pasoh' && u.seed % 2 === 0);
      const ly = ceil - (lantern ? 0.75 : 0.45);
      if (on) g.light(lantern ? '#ff5a30' : '#ffcf94', 2.2, false); else m(j, 'paint', lantern ? '#a83a28' : '#c8c0b0');
      stand(j, d, () => g.box(f, c - 0.12, ly, lz - 0.12, c + 0.12, ly + 0.25, lz + 0.12, 15 | 32, 1));
      if (d) {
        const p = at(f, c, ly, lz);
        if (lantern) dm(d, 'fabric', '#c03a24', 1, on ? 1.6 : 0); else dm(d, 'paint', '#e0c8a0', 1, on ? 2.2 : 0);
        lathe(d, p[0], p[1] - 0.08, p[2], [[0.01, -0.01], [0.18, 0.06], [0.23, 0.2], [0.18, 0.34], [0.06, 0.4]], j.rich ? 8 : 6);
        dm(d, 'metal', '#2a2a2a'); d.cyl(p[0], p[1] + 0.32, p[2], 0.015, ceil - ly - 0.32, 3, 0.015, false);
        if (lantern) { dm(d, 'fabric', '#c8a040', 1, on ? 0.8 : 0); d.cyl(p[0], p[1] - 0.35, p[2], 0.03, 0.27, 4, 0.03, false); }
      }
    } else {
      g.light('#ffcf94', 2.2, false);
      g.box(f, c - 0.2, ceil - 0.2, lz - 0.1, c + 0.2, ceil - 0.1, lz + 0.1, 15 | 32, 1);
      if (d) { dm(d, 'metal', '#3a3a3a'); d.box(f, c - 0.22, ceil - 0.12, lz - 0.12, c + 0.22, ceil, lz + 0.12, 15); }
    }
    // floor border
    if (d && square && !race && R > 1.6 && !u.row) {
      const tiledFloor = st === 'late' && (u.zone === 'blair' || u.zone === 'chinatown' || u.zone === 'pasoh');
      fill(d, 'tile', tiledFloor ? '#5a3a30' : shadeHex(fc, 0.7), fk * 0.8, 0.9);
      const y = step + 0.01, z0 = -R + 0.15, z1 = -0.62;
      hz(d, f, a + 0.1, b - 0.1, z0, z0 + 0.12, y, 1, 0.7); hz(d, f, a + 0.1, b - 0.1, z1 - 0.12, z1, y, 1);
      hz(d, f, a + 0.1, a + 0.22, z0 + 0.12, z1 - 0.12, y, 1, 0.7, 1); hz(d, f, b - 0.22, b - 0.1, z0 + 0.12, z1 - 0.12, y, 1, 0.7, 1);
      if (tiledFloor) {
        fill(d, 'paint', '#c8b088', fk * 0.8, 0.9);
        const cell = j.rich < 0.5 ? 0.55 : 0.4, nz = Math.max(1, Math.round((z1 - z0 - 0.24) / cell)), nx = Math.max(1, Math.round((b - a - 0.44) / cell)), tx = (b - a - 0.44) / nx, tz = (z1 - z0 - 0.24) / nz;
        for (let p = 0; p < nx; p++) for (let q = 0; q < nz; q++) {
          const x = a + 0.22 + (p + 0.5) * tx, z = z0 + 0.12 + (q + 0.5) * tz, ao = 0.7 + 0.3 * (q / nz), yy = y + 0.004;
          const v = fv(d, f, x, yy, z + tz * 0.45, 0, 1, 0, ao); fv(d, f, x + tx * 0.45, yy, z, 0, 1, 0, ao); fv(d, f, x, yy, z - tz * 0.45, 0, 1, 0, ao); fv(d, f, x - tx * 0.45, yy, z, 0, 1, 0, ao);
          quadI(d, v, v + 1, v + 2, v + 3);
        }
      }
    }
    if (st === 'modern' && b - a > 7) { pillar(); g.box(f, c - 0.2, step, -0.45, c + 0.2, soffit, -0.05, 15); }
    // segmental arch or corner brackets at the mouth
    if (own && st === 'late' && u.seed % 3 === 0 && !race && !u.row && !u.house) {
      const rr = (b - a) / 2 - cw, A2 = arc(c, soffit - 0.4, rr, 8, 0.4);
      m(j, 'plaster', u.wall);
      for (let k = 0; k < 8; k++) {
        const p = A2[k], q = A2[k + 1];
        g.quad(at(f, q[0], q[1], -0.03), at(f, p[0], p[1], -0.03), at(f, p[0], soffit, -0.03), at(f, q[0], soffit, -0.03));
        g.quad(at(f, p[0], p[1], -0.4), at(f, q[0], q[1], -0.4), at(f, q[0], soffit, -0.4), at(f, p[0], soffit, -0.4), [0.7, 0.7, 0.7, 0.7]);
        g.quad(at(f, q[0], q[1], -0.4), at(f, p[0], p[1], -0.4), at(f, p[0], p[1], -0.03), at(f, q[0], q[1], -0.03), [0.6, 0.6, 0.7, 0.7]);
      }
    }
    // potted plants against the wall of homes
    const pots = liveOn(g) ? g : d;
    if (pots && own && own[1] === 'solid' && own[0].kind === 'residence' && !race && R > 2 && hash(u.seed, i) < (pots === g ? 0.35 : 0.6)) {
      const fr = own[0], x = fr.s + fr.width / 2;
      for (const sg of [-1, 1]) plant(pots, f, x + sg * 1.05, step, -R + 0.3, u.seed + sg);
    } else if (own && own[1] === 'hall' && on && !race && R > 2 && b - a > 3.2 && g.triCount < j.cap && (!u.house || seenAt(ctx, own[0], u))) {
      const list = propsOf(u, own[0].seed, tenantOf(ctx, own[0], u).fit, false);
      if (list.length) { const keep = g.baseSlot; g.baseSlot = j.dry; dress(j, f, list, a, b, step, R, own[0].seed, floorC, fk, u.house?.cover); g.baseSlot = keep; }
    }
  });
}

function signFor(j: Job, f: Frame, u: Unit, fr: Frontage, kind: FrontKind, a: number, b: number, H: number, aw: Awning | null, arcade: boolean) {
  if (fr.kind === 'residence' || !nameOf(j.ctx, fr, u)) return;
  const { copy } = tenantOf(j.ctx, fr, u);
  const on = frontOn(fr, kind), W = b - a, c = (a + b) / 2, vary = u.house ? 1 : hash(fr.seed, 81), half = Math.min(W / 2 - 0.32, 3.2) * (u.house ? 1 : 0.85 + 0.15 * vary);
  if (half < 0.6) return;
  const head = fr.floorY - j.gy + fr.opening.top;
  const S = seenAt(j.ctx, fr, u), where = arcade ? signAt(j, u, fr, aw) : null;
  if (where === 'apron' || where === 'wall') {
    // on the wall between the beam and the first-floor sills
    const sill = grid(u, W, j.L.floor).sill, hw = S?.signW ? (W * S.signW) / 2 : half - 0.1;
    const lo = aw?.tiled ? H + 0.45 : aw ? H + 0.05 : H - 0.4;
    const top = S?.signH ? lo + S.signH : Math.max(lo + 0.5, Math.min(H + Math.max(sill - 0.15, 0.5), lo + (where === 'wall' ? 0.65 : 0.95)));
    if (where === 'apron') {
      board(j, f, c - hw, lo, c + hw, top, 0.15, copy, fr, on, u);
      if (j.q) { m(j, 'paint', boardOf(fr, u)[0], 0.7); j.g.box(f, c - hw, lo, 0.15, c + hw, top, 0.16, 2); }
    } else letters(j.g, f, c - hw, lo + 0.05, c + hw, top, 0.16, copy.main, S?.board?.[1] ?? '#241e1a', on ? 0.5 : 0, copy.face ?? 'serif', S?.sub, !j.q);
  } else if (where === 'none') { /* nothing on the wall */ }
  else if (isQuiet(fr.street)) {
    // a modest board on the beam, and no blade
    const hw = Math.min(half, 1.3), lo = arcade ? H - 0.55 : head + 0.1, z = arcade ? 0.15 : 0.02;
    board(j, f, c - hw, lo, c + hw, lo + 0.45, z, copy, fr, on);
    if (arcade && j.q) { m(j, 'paint', boardOf(fr)[0], 0.7); j.g.box(f, c - hw, lo, z, c + hw, lo + 0.45, z + 0.01, 2); }
    return;
  }
  else if (where === 'beam' && S?.signH) {
    board(j, f, c - half - 0.1, H - 0.55, c + half + 0.1, H - 0.55 + S.signH, 0.15, copy, fr, on, u);
    if (j.q) { m(j, 'paint', boardOf(fr, u)[0], 0.7); j.g.box(f, c - half - 0.1, H - 0.55, 0.15, c + half + 0.1, H - 0.55 + S.signH, 0.16, 2); }
  }
  else if (aw && !aw.tiled && !aw.under) { /* lettering goes on the valance */ }
  else if (arcade) {
    // a fascia sized to the bay, on the street face of the beam
    const tall = j.L.floors > 1;
    const grow = (hash(fr.seed, 82) - 0.5) * 0.3, lo = Math.max(2.75, H - 0.72 - grow * 0.4), hi = tall ? Math.max(H + 0.14 + grow, lo + 0.7) : H - 0.05;
    if (hi - lo > 0.35) {
      board(j, f, c - half, lo, c + half, hi, 0.15, copy, fr, on, u);
      if (j.q) { m(j, 'paint', boardOf(fr, u)[0], 0.7); j.g.box(f, c - half, lo, 0.15, c + half, hi, 0.16, 2); }
    }
    else if (fr.recess > 1.5) {
      // under a low canopy the board hangs inside the walkway
      const z = -(fr.recess - Math.max(0.8, fr.recess - 0.75)), top = H - 0.32;
      board(j, f, c - half, top - 0.6, c + half, top, z, copy, fr, on);
      if (j.q) { m(j, 'paint', boardOf(fr)[0], 0.7); j.g.box(f, c - half, top - 0.6, z - 0.01, c + half, top, z, 2); }
    }
  } else {
    const lo = head + 0.08;
    if (H - lo > 0.4) board(j, f, c - half, lo, c + half, Math.min(H + 0.1, lo + 0.8), 0.02, copy, fr, on);
  }
  if (S) {
    if (S.blade && j.q) bladeSign(j, f, S.bladeAt === 'R' ? b - 0.15 : a + 0.15, H + 1.0, Math.min((j.L.floors - 1) * j.L.floor - 1.2, clamp([...S.blade].length * (/^[A-Z]/.test(S.blade) ? 0.45 : 0.8) + 0.3, 1.6, 4.2)), S.blade, fr, on, u);
    return;
  }
  const word = bladeText(copy);
  const share = u.style === 'riverside' ? 0.7 : /Temple|Pagoda|Smith|Ter?engganu/.test(fr.street ?? '') ? 0.65 : u.zone === 'chinatown' || u.zone === 'pagar' ? 0.4 : 0.3;
  if (j.q && [...word].length >= 2 && (kind === 'hall' || share > 0.6) && j.L.floors > 1 && hash(fr.seed, 5) < share)
    bladeSign(j, f, hash(fr.seed, 6) < 0.5 ? a + 0.15 : b - 0.15, H + 0.9 + vary * 0.6, Math.min((j.L.floors - 1) * j.L.floor - 1.2 - vary * 0.6, clamp([...word].length * (/^[A-Z]/.test(word) ? 0.55 : 0.65) + 0.3, 1.8, 3.6)), word, fr, on);
}

/** Canopy projecting from the beam over the street. */
function awning(j: Job, f: Frame, u: Unit, H: number, aw: Awning, own?: [Frontage, FrontKind]) {
  const g = j.g, W = f.len, keep = g.baseSlot;
  g.baseSlot = j.dry;
  if (aw.terrace) { terrace(j, f, u, H, aw, own); g.baseSlot = keep; return; }
  if (aw.street) { canvasAwning(j, f, u, H, aw, own); g.baseSlot = keep; return; }
  if (aw.below) canvasAwning(j, f, u, H, { ...streetAwning(aw.below, null, aw.ink), lift: -0.05, depth: 1.6, drop: 0.8 }, own);
  const on = own ? frontOn(own[0], own[1]) : true, y = aw.under ? Math.max(3.15, Math.max(2.75, H - 0.66) - 0.02) : H + aw.lift, s0 = 0.15, s1 = W - 0.15, D = aw.depth, lo = y - aw.drop;
  let col = aw.col;
  if (own && !aw.tiled && !aw.under) col = mixHex(aw.col, boardOf(own[0])[0], 0.3);
  canopy(j, f, s0, s1, y, D, aw.drop, aw.tiled ? 'clay' : 'fabric', col, aw.val, aw.tiled ? 0.05 : on ? 0.3 : 0.05, aw.under ? mixHex(col, '#c8b8a0', 0.25) : col);
  if (!aw.tiled) {
    // closed cheeks
    m(j, 'fabric', col, 0.9, on ? 0.15 : 0);
    for (const [s, sg] of [[s0, -1], [s1, 1]]) {
      const p = at(f, s, y, 0), q = at(f, s, lo, D), r = at(f, s, lo - aw.val, D), t = at(f, s, lo - aw.val * 0.3, 0);
      face(g, p, q, r, t, f.tx * sg, 0, f.tz * sg); if (j.q) face(g, p, q, r, t, -f.tx * sg, 0, -f.tz * sg);
    }
    if (own && j.q && !aw.under) { const t = nameOf(j.ctx, own[0], u); if (t) letters(g, f, s0 + 0.25, lo - aw.val + 0.04, s1 - 0.25, lo - 0.04, D + 0.015, t, '#e8e2d4', on ? 0.9 : 0, 'sans'); }
  }
  const d = j.q ? fine(j) : null;
  if (d) {
    if (aw.tiled) {
      tileRolls(d, f, s0, s1, y, D, aw.drop, col, j.rich ? 0.222 : 0.33);
      dm(d, 'timber', '#5a4638', 0.8);
      for (const x of [s0 + 0.15, s1 - 0.15]) { d.beam(at(f, x, y - 0.75, 0), at(f, x, lo - 0.02, D - 0.15), 0.04, 4); d.box(f, x - 0.04, y - 0.85, 0, x + 0.04, y - 0.05, 0.08, 13); }
      d.box(f, s0, lo - 0.14, D - 0.06, s1, lo - 0.02, D + 0.01, 1 | 32);
    } else {
      dm(d, 'metal', '#4a4a4a');
      for (const x of [s0 + 0.2, s1 - 0.2]) d.beam(at(f, x, aw.under ? lo - 0.3 : lo - 0.5, 0), at(f, x, lo - 0.04, D - 0.05), 0.025, 3);
    }
  }
  g.baseSlot = keep;
}

/** Open-sided canvas awning with a lettered slope and a pale roller bar. */
function canvasAwning(j: Job, f: Frame, u: Unit, H: number, aw: Awning, own?: [Frontage, FrontKind]) {
  const g = j.g, W = f.len, on = own ? frontOn(own[0], own[1]) : true;
  const y = Math.max(3.5, H + aw.lift), lo = Math.max(2.65, y - aw.drop), s0 = 0.3, s1 = W - 0.3, D = aw.depth;
  canopy(j, f, s0, s1, y, D, y - lo, 'fabric', aw.col, aw.val, on ? 0.3 : 0.05, mixHex(aw.col, '#c8b8a0', 0.2));
  if (!j.q) return;
  m(j, 'metal', '#b8b8b4'); g.box(f, s0, lo - 0.05, D - 0.05, s1, lo + 0.02, D + 0.03, 1 | 16 | 32);
  m(j, 'metal', '#3a3a3a');
  for (const x of [s0 + 0.25, s1 - 0.25]) g.beam(at(f, x, lo - 0.35, 0), at(f, x, lo - 0.04, D - 0.05), 0.02, 3);
  const t = own && aw.ink !== aw.col ? nameOf(j.ctx, own[0], u) : '';
  if (!t || !own) return;
  const S = seenAt(j.ctx, own[0], u), face = tenantOf(j.ctx, own[0], u).copy.face ?? 'sans', ink = aw.ink ?? '#e8e2d4';
  const big = S ? S.slope : hash(u.seed, 330) < 0.6 ? t : undefined;
  if (big) slopeLetters(g, f, s0 + 0.5, s1 - 0.5, y, D, y - lo, big, ink, on ? 0.6 : 0, face);
  if (!big || S?.sub) letters(g, f, s0 + 0.25, lo - aw.val + 0.03, s1 - 0.25, lo - 0.06, D + 0.015, S?.sub ?? t, ink, on ? 0.9 : 0, face);
}

/** Rolled cover tiles running down a small canopy. */
function tileRolls(d: Sink, f: Frame, s0: number, s1: number, y: number, D: number, drop: number, col: Hex, pitch: number) {
  const n = Math.max(2, Math.round((s1 - s0) / pitch)), p = (s1 - s0) / n, L = Math.hypot(D, drop), ny = D / L, nd = drop / L;
  dm(d, 'clay', col, 1, 0, -0.3);
  for (let i = 0; i < n; i++) {
    const x = s0 + (i + 0.5) * p, r = pitch * 0.23;
    const v = d.vertexCount;
    for (const [o, h, ns] of [[-r, 0, -0.8], [0, r * 0.7, 0], [r, 0, 0.8]]) {
      const k = Math.hypot(ns, 1);
      fv(d, f, x + o, y - drop + h, D + 0.03, ns / k, ny / k, nd / k, o ? 0.7 : 1, x + o, 0);
      fv(d, f, x + o, y + h, 0, ns / k, ny / k, nd / k, o ? 0.6 : 0.85, x + o, L);
    }
    quadI(d, v, v + 2, v + 3, v + 1); quadI(d, v + 2, v + 4, v + 5, v + 3);
    const e = fv(d, f, x - r, y - drop - 0.02, D + 0.03, 0, 0, 1, 0.9); fv(d, f, x + r, y - drop - 0.02, D + 0.03, 0, 0, 1, 0.9); fv(d, f, x, y - drop + r * 0.7, D + 0.03, 0, 0, 1, 1);
    d.tri(e, e + 1, e + 2);
  }
}

/** Restaurant awning over the edge of the quay promenade, with a high table beneath. */
function terrace(j: Job, f: Frame, u: Unit, H: number, aw: Awning, own?: [Frontage, FrontKind]) {
  const g = j.g, W = f.len, D = aw.depth, y = Math.max(3.3, H + aw.lift), lo = y - aw.drop, col = aw.col;
  const on = own ? frontOn(own[0], own[1]) : hash(u.seed, 90) < 0.8;
  canopy(j, f, 0.05, W - 0.05, y, D, aw.drop, 'fabric', col, aw.val, on ? 0.5 : 0.05, mixHex(col, '#b8a890', 0.35));
  if (!j.q) return;
  g.surf({ mat: 'paint', color: '#34322f' });
  for (const x of [0.3, W - 0.3]) g.beam(at(f, x, lo - 0.45, 0), at(f, x, lo - 0.05, D - 0.05), 0.025, 3);
  const t = own ? nameOf(j.ctx, own[0], u) : '', S = own ? seenAt(j.ctx, own[0], u) : undefined;
  if (t && own && S?.sign === 'none') { if (aw.ink) letters(g, f, 0.4, lo - aw.val + 0.03, W - 0.4, lo - 0.03, D + 0.015, t, aw.ink, on ? 0.9 : 0, S.face ?? 'sans'); }
  else if (t && own) {
    // fascia board above the awning, clear of the shelters in front
    const hw = S?.signW ? (W * S.signW) / 2 : Math.min(W / 2 - 0.3, 2.6), hi = y + 0.08 + (S?.signH ?? 0.77);
    board(j, f, W / 2 - hw, y + 0.08, W / 2 + hw, hi, 0.15, tenantOf(j.ctx, own[0], u).copy, own[0], on, u);
    m(j, 'paint', boardOf(own[0], u)[0], 0.7); g.box(f, W / 2 - hw, y + 0.08, 0.15, W / 2 + hw, hi, 0.16, 2);
  }
  if (hash(u.seed, 91) < 0.85) highTable(g, f, W * 0.27, 0.9, u.seed, on);
  if (hash(u.seed, 92) < 0.5 && W > 4.5) highTable(g, f, W * 0.73, 1.0, u.seed + 1, on);
  if (on) { g.light('#ffc890', 1.6); g.box(f, W / 2 - 0.06, lo - 0.1, D * 0.5, W / 2 + 0.06, lo - 0.04, D * 0.5 + 0.12, 15 | 32); }
}
