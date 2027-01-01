import { clamp, headingFrom, wrapAngle, type Vec3 } from '../../../core/math';
import type { SurfaceKind } from '../../../sim/kart/types';
import type { EdgeInfo, RouteSample } from '../../../sim/trackTypes';
import type { SurfaceType } from '../../../sim/types';
import type { GreyboxLayout, RoadRibbon, RoadSample } from '../layout/types';

/** Kart surface -> engine surface. 'kerb' has no engine equivalent and passes through by name. */
export function surfaceOf(s: SurfaceKind): SurfaceType {
  switch (s) {
    case 'road': return 'asphalt';
    case 'boostPad': return 'boost';
    case 'glidePad': return 'glide';
    case 'kerb': case 'grass': case 'dirt': case 'sand': case 'water': return s;
    default: { const never: never = s; return never; }
  }
}

/** 0 on-road .. 1 full off-road, ordered like the kart tuning's slowdowns. */
export function offroadOf(s: SurfaceKind): number {
  return s === 'sand' ? 1 : s === 'grass' ? 0.75 : s === 'dirt' ? 0.5 : 0;
}

const CELL = 24;
/** Metres around the hint searched before falling back to the whole route. */
const HINT_WINDOW = 80;

export interface Loc {
  route: Route;
  i: number;
  f: number;
  lateral: number;
  /** Distance from the centre line, with height differences weighted in. */
  dist: number;
}

export interface Route {
  id: string;
  S: RoadSample[];
  n: number;
  segs: number;
  loop: boolean;
  len: number;
  /** Span on the main route (s1 > main length when it wraps). */
  s0: number;
  s1: number;
  curv: number[];
  grid: Map<number, number[]>;
}

const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
export const endS = (r: Route, i: number) => (i + 1 < r.n ? r.S[i + 1].s : r.len);
export const nextOf = (r: Route, i: number) => r.S[(i + 1) % r.n];
export const toMain = (r: Route, rs: number) => r.s0 + (rs / r.len) * (r.s1 - r.s0);
export const fromMain = (r: Route, s: number) => clamp((s - r.s0) / (r.s1 - r.s0 || 1), 0, 1) * r.len;

function makeRoute(b: RoadRibbon, loop: boolean): Route {
  const S = b.samples;
  const n = S.length;
  const r: Route = { id: b.id, S, n, segs: loop ? n : n - 1, loop, len: b.length, s0: 0, s1: b.length, curv: [], grid: new Map() };
  for (let i = 0; i < r.segs; i++) {
    const a = S[i].pos, c = S[(i + 1) % n].pos;
    for (let x = Math.floor(Math.min(a.x, c.x) / CELL); x <= Math.floor(Math.max(a.x, c.x) / CELL); x++)
      for (let z = Math.floor(Math.min(a.z, c.z) / CELL); z <= Math.floor(Math.max(a.z, c.z) / CELL); z++) {
        const k = key(x, z), l = r.grid.get(k);
        if (l) l.push(i); else r.grid.set(k, [i]);
      }
  }
  const H = S.map((c) => headingFrom(c.tangent.x, c.tangent.z));
  r.curv = S.map((_, i) => {
    const reach = 2;
    const p = loop ? (i - reach + n * reach) % n : Math.max(0, i - reach);
    const q = loop ? (i + reach) % n : Math.min(n - 1, i + reach);
    let d = S[q].s - S[p].s;
    if (d < 0) d += r.len;
    return d > 0.1 ? wrapAngle(H[q] - H[p]) / d : 0;
  });
  return r;
}

export function segAt(r: Route, rs: number): number {
  let lo = 0, hi = r.segs - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.S[m].s <= rs) lo = m; else hi = m - 1; }
  return lo;
}

function test(r: Route, i: number, p: Vec3, best: Loc): number {
  const a = r.S[i].pos, b = r.S[(i + 1) % r.n].pos;
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return Infinity;
  const f = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2, 0, 1);
  const ex = p.x - a.x - dx * f, ez = p.z - a.z - dz * f;
  const ey = Math.max(0, Math.abs(p.y - (a.y + (b.y - a.y) * f)) - 6);
  const d = Math.sqrt(ex * ex + ez * ez) + ey * 2;
  if (d < best.dist) {
    best.dist = d; best.i = i; best.f = f;
    best.lateral = (ex * dz - ez * dx) / Math.sqrt(l2);
  }
  return d;
}

/** Nearest point on one route; `hint` is a route-local s. */
export function locate(r: Route, p: Vec3, hint?: number): Loc {
  const best: Loc = { route: r, i: -1, f: 0, lateral: 0, dist: Infinity };
  if (hint !== undefined && Number.isFinite(hint)) {
    const c = segAt(r, hint);
    test(r, c, p, best);
    for (const dir of [1, -1]) {
      for (let k = 1; k < r.segs; k++) {
        let i = c + dir * k;
        if (r.loop) i = (i + r.segs) % r.segs; else if (i < 0 || i >= r.segs) break;
        let gap = Math.abs(r.S[i].s - hint);
        if (r.loop) gap = Math.min(gap, r.len - gap);
        if (gap > HINT_WINDOW) break;
        test(r, i, p, best);
      }
    }
    if (best.i >= 0 && best.dist < r.S[best.i].halfWidth + 20) return best;
    best.i = -1; best.dist = Infinity;
  }
  const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
  if (r.segs > 150 && Number.isFinite(cx + cz)) {
    for (let ring = 0; ring <= 4; ring++) {
      for (let x = cx - ring; x <= cx + ring; x++)
        for (let z = cz - ring; z <= cz + ring; z++) {
          if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) !== ring) continue;
          const l = r.grid.get(key(x, z));
          if (l) for (const i of l) test(r, i, p, best);
        }
      if (best.dist <= ring * CELL) break;
    }
    if (best.i >= 0 && best.dist <= 4 * CELL) return best;
  }
  for (let i = 0; i < r.segs; i++) test(r, i, p, best);
  if (best.i < 0) best.i = 0;
  return best;
}

export interface Routes {
  main: Route;
  all: Route[];
  find(id?: string): Route;
  wrap(s: number): number;
  delta(a: number, b: number): number;
  /** Locate a main-route s on `r`. */
  at(r: Route, s: number): Loc;
  mainS(l: Loc): number;
  project(p: Vec3, hintS?: number, hintRoute?: string): Loc;
  sample(l: Loc): RouteSample;
  left(l: Loc): Vec3;
  point(l: Loc, lateral: number): Vec3;
}

const mix = (a: Vec3, b: Vec3, f: number): Vec3 => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
function unit(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}
const localS = (l: Loc) => l.route.S[l.i].s + (endS(l.route, l.i) - l.route.S[l.i].s) * l.f;

export function buildRoutes(layout: GreyboxLayout): Routes {
  const [first, ...rest] = layout.ribbons;
  const main = makeRoute(first, first.closed);
  const L = main.len;
  const wrap = (s: number) => (!Number.isFinite(s) ? 0 : main.loop ? ((s % L) + L) % L : clamp(s, 0, L));
  const delta = (a: number, b: number) => {
    let d = b - a;
    if (main.loop) { d = wrap(d); if (d > L / 2) d -= L; }
    return d;
  };
  const all = [main];
  for (const b of rest) {
    if (b.samples.length < 2 || b.length <= 0) continue;
    const r = makeRoute(b, false);
    r.s0 = b.fromS ?? localS(locate(main, b.samples[0].pos));
    r.s1 = b.toS ?? localS(locate(main, b.samples[b.samples.length - 1].pos));
    if (main.loop && r.s1 <= r.s0) r.s1 += L;
    all.push(r);
  }

  const unwrapFor = (r: Route, s: number) => {
    s = wrap(s);
    if (r === main || !main.loop) return s;
    // Pick the lap-equivalent closest to the branch span.
    return Math.abs(s + L - (r.s0 + r.s1) / 2) < Math.abs(s - (r.s0 + r.s1) / 2) ? s + L : s;
  };
  const R: Routes = {
    main, all, wrap, delta,
    find: (id) => (id === undefined || id === main.id ? main : all.find((r) => r.id === id) ?? main),
    mainS: (l) => wrap(l.route === main ? localS(l) : toMain(l.route, localS(l))),
    at(r, s) {
      const rs = r === main ? wrap(s) : fromMain(r, unwrapFor(r, s));
      const i = segAt(r, rs);
      const len = endS(r, i) - r.S[i].s;
      return { route: r, i, f: len > 1e-9 ? clamp((rs - r.S[i].s) / len, 0, 1) : 0, lateral: 0, dist: 0 };
    },
    project(p, hintS, hintRoute) {
      let best = locate(main, p, hintS);
      if (all.length === 1) return best;
      // Score by how far outside each road the point is, so wide roads keep their karts.
      const score = (l: Loc) => l.dist - l.route.S[l.i].halfWidth + (hintRoute === l.route.id ? -1.5 : 0);
      let bs = score(best);
      for (let k = 1; k < all.length; k++) {
        const r = all[k];
        const l = locate(r, p);
        const sc = score(l);
        // Branch ends overlap the main road; only count the stretch between them.
        const rs = localS(l);
        if (rs <= 0.01 || rs >= r.len - 0.01) continue;
        if (hintS !== undefined && Math.abs(delta(hintS, R.mainS(l))) > HINT_WINDOW) continue;
        if (sc < bs) { bs = sc; best = l; }
      }
      return best;
    },
    left: (l) => unit(mix(l.route.S[l.i].left, nextOf(l.route, l.i).left, l.f)),
    point(l, lateral) {
      const c = mix(l.route.S[l.i].pos, nextOf(l.route, l.i).pos, l.f);
      const v = R.left(l);
      return { x: c.x + v.x * lateral, y: c.y + v.y * lateral, z: c.z + v.z * lateral };
    },
    sample(l) {
      const r = l.route, a = r.S[l.i], b = nextOf(r, l.i), f = l.f;
      const hw = a.halfWidth + (b.halfWidth - a.halfWidth) * f;
      const tangent = unit(mix(a.tangent, b.tangent, f));
      const edge = (wall: boolean, sh: number): EdgeInfo => ({ kind: wall ? 'wall' : sh > 0 ? 'verge' : 'drop', halfWidth: hw, runoff: sh });
      return {
        route: r.id, s: R.mainS(l), routeS: localS(l), lateral: l.lateral,
        center: mix(a.pos, b.pos, f), tangent, up: unit(mix(a.normal, b.normal, f)),
        heading: headingFrom(tangent.x, tangent.z), halfWidth: hw,
        left: edge(a.wallL, a.shoulderL), right: edge(a.wallR, a.shoulderR),
        traversal: !a.solid ? 'air' : a.surface === 'water' ? 'water' : 'road',
        surface: surfaceOf(a.surface),
        curvature: r.curv[l.i] + (r.curv[(l.i + 1) % r.n] - r.curv[l.i]) * f,
      };
    },
  };
  return R;
}
