// Painted pedestrian lanes: a pale grey carriageway between coloured margins, with a wide brushed-concrete
// drain cover along one side and a planted bed along the other.
import type { City } from '../kit/city';
import { bbox, clamp, cumulative, frameAt, hash, lerp, offX, offZ, rectsOverlap, type Frame } from '../kit/geom';
import type { Planting, TileCtx } from '../kit/layer';
import { occupied } from '../kit/occupied';
import { isPaintedLane, isTarmacWalk } from '../kit/streets';
import { SURFACE_ID } from '../kit/surfaces';
import type { Rect, WalkEdge } from '../kit/types';
import { noise } from './emit';
import { model } from './footway';
import { G_BLOB, G_BRUSH, G_EDGE, Grime } from './grime';
import { block, Sculpt, UP, type Map3, type V } from './sculpt';

interface Lane { pts: number[]; cum: number[]; box: Rect; s0: number; s1: number; left: number; right: number }

const cache = new WeakMap<City, Lane[]>();
const TOP = 0.2;

/** Join touching walks of one street into a single run and measure the room between the frontages. */
export function paintedLanes(city: City): Lane[] {
  let out = cache.get(city);
  if (out) return out;
  cache.set(city, (out = []));
  const rest = city.data.walks.filter((w) => isPaintedLane(w) && !isTarmacWalk(w) && w.pts.length >= 6);
  const mod = model(city);
  while (rest.length) {
    const w = rest.pop()!, pts = Array.from(w.pts);
    const same = (i: number, o: WalkEdge, j: number) => Math.hypot(pts[i] - o.pts[j], pts[i + 2] - o.pts[j + 2]) < 0.5;
    for (let grew = true; grew; ) {
      grew = false;
      for (let k = 0; k < rest.length; k++) {
        const o = rest[k], n = o.pts.length - 3, end = pts.length - 3;
        if (o.name !== w.name) continue;
        if (same(end, o, 0)) pts.push(...Array.from(o.pts).slice(3));
        else if (same(0, o, n)) pts.unshift(...Array.from(o.pts).slice(0, n));
        else continue;
        rest.splice(k, 1); grew = true; break;
      }
    }
    const cum = cumulative(pts), L = cum[cum.length - 1];
    const open = (s: number) => { const f = frameAt(pts, cum, s); return !mod.at(f.x, f.z); };
    let s0 = 0, s1 = L;
    while (s0 < L && !open(s0)) s0 += 0.5;
    while (s1 > s0 && !open(s1)) s1 -= 0.5;
    if (s1 - s0 < 12) continue;
    const room = (sg: number) => {
      const d: number[] = [];
      for (let s = s0 + 4; s < s1 - 4; s += 4) {
        const f = frameAt(pts, cum, s);
        for (let o = 3; o < 14; o += 0.25) if (city.buildingAt(offX(f, o * sg), offZ(f, o * sg))) { d.push(o); break; }
      }
      d.sort((a, b) => a - b);
      return d.length ? d[d.length >> 2] : 6;
    };
    out.push({ pts, cum, box: bbox(pts, 3), s0, s1, left: room(1), right: room(-1) });
  }
  return out;
}

// Tints over the paint surface, whose albedo is about 0.63.
const GREY = [1.6, 1.5, 1.36], GREEN = [0.07, 0.095, 0.08], RED = [0.7, 0.17, 0.15], BLUE = [0.3, 0.4, 0.88], WHITE = [1.8, 1.75, 1.65], SLATE = [0.24, 0.26, 0.24];
const WIDE = 1.3, NARROW = 0.12;

/**
 * Layout of the margin beside the drain cover, in metres from the start of the lane. The blue wedge widens
 * toward decreasing s and ends at `wedge`, where a row of red dashes leads into the white pattern.
 */
function layout(len: number) {
  const wedge = len * 0.4, taper = Math.min(8, len * 0.2);
  return {
    wedge, tip: wedge + taper,
    /** width of the coloured margin */
    width: (s: number) => (s <= wedge ? WIDE : lerp(WIDE, NARROW, clamp((s - wedge) / taper, 0, 1))),
    grate: wedge + taper * 0.4, opening: wedge + taper * 0.62,
  };
}

export function buildLanes(ctx: TileCtx) {
  const r = ctx.rect, grow = { minX: r.minX - 16, minZ: r.minZ - 16, maxX: r.maxX + 16, maxZ: r.maxZ + 16 };
  for (const lane of paintedLanes(ctx.city)) if (rectsOverlap(lane.box, grow)) build(ctx, lane);
}

function build(ctx: TileCtx, lane: Lane) {
  const city = ctx.city, mod = model(city), S = new Sculpt(ctx.mesh('solid:flat')), fine = ctx.lod === 0 && ctx.quality !== 'low';
  const grime = fine && (ctx.quality === 'high' || ctx.quality === 'ultra') ? new Grime(ctx) : null;
  const len = lane.s1 - lane.s0, n = Math.ceil(len / 2), step = len / n, Y = layout(len);
  Y.opening = (Math.floor(Y.opening / step) + 0.5) * step;
  const fr: Frame[] = Array.from({ length: n + 1 }, (_, i) => frameAt(lane.pts, lane.cum, lane.s0 + i * step));
  const F = (s: number) => frameAt(lane.pts, lane.cum, lane.s0 + s);
  const P = (f: Frame, l: number, h: number): V => { const x = offX(f, l), z = offZ(f, l); return [x, city.ground(x, z) + h, z]; };
  const Q: Map3 = (s, l, h) => P(F(s), l, h);
  const use = (c: number[], k = 1) => S.use(SURFACE_ID.paint, c[0] * k, c[1] * k, c[2] * k);
  const flat = (a: Frame, b: Frame, l0: number, l1: number, h = TOP, ao: number | number[] = 1) =>
    S.q(P(a, l0, h), P(b, l0, h), P(b, l1, h), P(a, l1, h), UP, [a.s, l0, b.s, l0, b.s, l1, a.s, l1], ao);
  const rect = (s0: number, s1: number, l0: number, l1: number, h = TOP, ao: number | number[] = 1) => flat(F(s0), F(s1), l0, l1, h, ao);
  /** vertical face at offset l looking toward `dir` (+1 left) */
  const wall = (a: Frame, b: Frame, l: number, h0: number, h1: number, dir: number, lo = 0.45) =>
    S.q(P(a, l, h0), P(b, l, h0), P(b, l, h1), P(a, l, h1), [a.dz * dir, 0, -a.dx * dir], [a.s, h0, b.s, h0, b.s, h1, a.s, h1], [lo, lo, 1, 1]);
  const cross = (f: Frame, l0: number, l1: number, h0: number, h1: number, dir: number) =>
    S.q(P(f, l0, h0), P(f, l1, h0), P(f, l1, h1), P(f, l0, h1), [f.dx * dir, 0, f.dz * dir], [l0, h0, l1, h0, l1, h1, l0, h1], [0.3, 0.3, 1, 1]);

  // cross-section, left of travel positive: green margin | red edge | grey lane | coloured margin | drain cover
  const room = Math.min(lane.left, lane.right), half = Math.min(4.2, room - 1.6);
  const g0 = -2.3, c1 = half - 2.2, c0 = c1 - 0.2, d1 = g0 - 1.0, d2 = d1 - 1.8;
  const outerL = Math.max(half + 0.5, lane.left + 0.4), outerR = Math.min(d2 - 0.3, -Math.max(half + 1.2, lane.right + 0.4));
  const plants: NonNullable<Planting['plants']> = [];
  const OVER = TOP + 0.005;

  for (let i = 0; i < n; i++) {
    const a = fr[i], b = fr[i + 1], m = F((i + 0.5) * step);
    if (!ctx.owns(m.x, m.z)) continue;
    if (!ctx.clear.empty && (ctx.clear.blocked('cut', m.x, m.z, half, m.y, m.y + 0.5) || ctx.clear.blocked('walks', m.x, m.z, half, m.y, m.y + 0.5))) continue;
    const s = i * step, e = s + step, k = 0.97 + 0.03 * hash(i, 3);
    const free = (l: number) => { const x = offX(m, l), z = offZ(m, l); return !mod.at(x, z) && !city.buildingAt(x, z); };
    const cut = (pts: number[]) => [s, ...pts.filter((q) => q > s + 0.02 && q < e - 0.02), e];

    use(GREEN, k); flat(a, b, c1, half);
    use(RED); flat(a, b, c0, c1);
    const cs = cut([Y.wedge, Y.tip]);
    for (let j = 0; j + 1 < cs.length; j++) {
      const u = cs[j], v = cs[j + 1], A = F(u), B = F(v), wa = g0 + Y.width(u), wb = g0 + Y.width(v);
      const quad = (a0: number, b0: number, a1: number, b1: number) => S.q(P(A, a0, TOP), P(B, b0, TOP), P(B, b1, TOP), P(A, a1, TOP), UP, [u, a0, v, b0, v, b1, u, a1]);
      use(GREY, k); quad(wa, wb, c0, c0);
      if ((u + v) / 2 < Y.wedge) { use(SLATE, k); quad(g0, g0, wa, wb); }
      else if ((u + v) / 2 < Y.tip) { use(BLUE); quad(g0, g0, wa, wb); }
      else { use(GREY, k); quad(g0, g0, wa, wb); }
    }

    if (fine) {
      use([0.07, 0.06, 0.06]);
      for (let t = 0.2; t < step - 0.1; t += 0.5) rect(s + t, s + t + 0.05, c0, c1, OVER);
      // a row of short red dashes closes the wide end of the wedge
      if (Y.wedge - 0.4 >= s && Y.wedge - 0.4 < e) { use(RED); for (let q = 0; q < 5; q++) { const l = g0 + 0.08 + q * 0.25; rect(Y.wedge - 0.45, Y.wedge - 0.05, l, l + 0.17, OVER); } }
      // staggered white frames: each cell holds two offset bars joined by a cross bar
      const CELL = 3;
      for (let c = Math.floor((Y.wedge - 0.6 - e) / CELL); ; c++) {
        const hi = Y.wedge - 0.6 - c * CELL, lo = hi - CELL;
        if (hi <= s) break;
        if (c < 0 || hi > e || lo < 0) continue;
        const flip = c & 1, X = (o: number) => g0 + (flip ? WIDE - o : o);
        const bar = (u0: number, u1: number, o0: number, o1: number) => rect(lo + u0, lo + u1, Math.min(X(o0), X(o1)), Math.max(X(o0), X(o1)), OVER);
        use(WHITE, 0.94 + 0.08 * hash(c, 5));
        bar(0, 1.9, 0.08, 0.4); bar(1.4, 1.9, 0.4, 1.22); bar(1.9, CELL, 0.9, 1.22);
        bar(0.3, 1.0, 0.62, 1.1); bar(2.25, 2.7, 0.2, 0.65);
      }
    }

    // drain cover: a smooth strip beside the paint and a wide brushed slab beyond it
    const tone = 1.9 + 0.2 * noise(s / 6, 1, 31);
    S.use(SURFACE_ID.concreteWeathered, tone * 1.25, tone * 1.12, tone * 0.95); flat(a, b, d1, g0);
    const o0 = Y.opening - 0.3, o1 = Y.opening + 0.3, open = o0 > s && o1 < e;
    S.use(SURFACE_ID.concreteWeathered, tone * 1.4, tone * 1.22, tone * 1.0);
    if (open) {
      const A = F(o0), B = F(o1), floor = 0.03;
      flat(a, A, d2, d1); flat(B, b, d2, d1);
      S.use(SURFACE_ID.concreteWeathered, 0.7);
      wall(A, B, d1, floor, TOP, -1, 0.25); wall(A, B, d2, floor, TOP, 1, 0.25);
      cross(A, d2, d1, floor, TOP, 1); cross(B, d2, d1, floor, TOP, -1);
      S.use(SURFACE_ID.concreteWeathered, 0.25, 0.25, 0.22); flat(A, B, d2, d1, floor, 0.3);
    } else flat(a, b, d2, d1);
    if (fine) {
      // joint between the two strips
      S.use(SURFACE_ID.concreteWeathered, 0.85); flat(a, b, d1 - 0.012, d1 + 0.012, TOP + 0.003);
      for (const [u, v] of open ? [[s, o0], [o1, e]] : [[s, e]]) {
        if (grime) grime.quad(G_BRUSH, Q(u, d2, TOP), Q(u, d1, TOP), Q(v, d1, TOP), Q(v, d2, TOP), 0.8, u, v, 0.6);
        else {
          S.use(SURFACE_ID.concreteWeathered, tone * 1.15, tone, tone * 0.82);
          for (let t = u + 0.05; t < v - 0.03; t += 0.12) rect(t, t + 0.025, d2 + 0.06, d1 - 0.06, TOP + 0.003);
        }
      }
      if (Y.grate >= s && Y.grate < e) {
        // one slot grate in a concrete surround
        const g = Y.grate, l = g0 - 0.5;
        S.use(SURFACE_ID.concrete, 1.5, 1.42, 1.3); block(S, Q, g - 1.0, g + 1.0, l - 0.24, l + 0.24, TOP + 0.008, TOP, 0.006, [0.2, 0.2, 1.5, 0.4], false);
        S.use(SURFACE_ID.rubber, 0.5); rect(g - 0.85, g + 0.85, l - 0.1, l + 0.1, TOP + 0.011, 0.4);
        S.use(SURFACE_ID.galvanised, 0.8);
        for (const o of [-0.12, 0.1]) rect(g - 0.87, g + 0.87, l + o, l + o + 0.02, TOP + 0.013);
        for (let q = 0; q < 14; q++) { const t = g - 0.8 + q * 0.12; rect(t, t + 0.03, l - 0.1, l + 0.1, TOP + 0.013); }
        grime?.patch(G_BLOB, Q, g - 1.3, g + 1.3, l - 0.5, l + 0.5, TOP + 0.006, 0.5, 0.7);
      }
    }
    grime?.quad(G_EDGE, P(a, g0, TOP), P(a, g0 + 0.5, TOP), P(b, g0 + 0.5, TOP), P(b, g0, TOP), 0.35, s, e, 0.7);
    S.use(SURFACE_ID.concreteWeathered, 2 * k, 1.8 * k, 1.55 * k);
    if (free(d2 - 0.4)) flat(a, b, outerR, d2, TOP - 0.01);
    else wall(a, b, d2, -0.1, TOP, -1);

    // planted bed against the frontage
    if (free(half + 0.6)) {
      S.use(SURFACE_ID.concrete, 0.9); flat(a, b, half, half + 0.15, TOP + 0.06); wall(a, b, half, TOP, TOP + 0.06, -1, 0.7);
      S.use(SURFACE_ID.foliageSoil, 1); flat(a, b, half + 0.15, outerL, TOP + 0.04);
      if (ctx.lod === 0) for (const [t, l] of [[0.5, 0.9], [1.5, 1.9]]) {
        const q = P(F(s + t), half + l, TOP + 0.04);
        if (city.buildingAt(q[0], q[2]) || occupied(city, q[0], q[2], 0.6) || (!ctx.clear.empty && ctx.clear.blocked('props', q[0], q[2], 1, q[1], q[1] + 1.5))) continue;
        plants.push({ species: 'mix-shrub', position: [q[0], q[1], q[2]], height: 0.8 + 0.6 * hash(i, l * 10) });
      }
    } else { S.use(SURFACE_ID.concreteWeathered, 0.8); wall(a, b, half, -0.1, TOP, 1); }
  }
  // close both ends
  for (const [f, dir] of [[fr[0], -1], [fr[n], 1]] as [Frame, number][]) if (ctx.owns(f.x, f.z)) {
    S.use(SURFACE_ID.concreteWeathered, 0.8).q(P(f, d2, -0.1), P(f, half, -0.1), P(f, half, TOP), P(f, d2, TOP), [f.dx * dir, 0, f.dz * dir]);
  }
  S.m.ao = 1; S.m.use(0);
  if (plants.length) ctx.plant({ plants });
}
