import { builtRailExtra } from '../../world/trackside/it/stunts-d';
// The circuit installation along the route: lighting truss, debris fencing, sponsor boards and painted run-off.
import type { TrackSample } from '../../sim/track';
import { sign } from '../../world/trackside/barriers';
import { chevronCell, mine, mineRail, noted, notedCue, recordOf } from '../../world/trackside/it/circuit-b/record';
import { Ctx, lateral, on, type PathInfo } from '../../world/trackside/ctx';
import { E, Frame, P, UP, add, cross, extrude, len, lerp3, lin, mat, mul, norm, sub, type Geo, type V3 } from '../../world/trackside/geo';
import { glow } from '../../world/trackside/props';
import { normalOf, strip } from '../../world/trackside/surface';
import { SIGNALS } from '../../world/trackside/themes';
import type { Cell } from '../../world/trackside/textures';
import type { TracksideLight } from '../../world/trackside/types';
import * as K from './models';
import { LAMP, M, type Level } from './models';

export type Side = 1 | -1;
export type Draw = (g: Geo, l: Level) => void;

/** Stretches lit by the truss in place of the kit's masts: the whole lap except the glide, the water and the underpasses. */
export const LIT: [number, number][] = [[4368, 1588], [1956, 3823], [3975, 4218]];
/** Stretches with debris fencing on both walls: Raffles Avenue, Esplanade Drive and its bridge, Temasek and Republic, and the event ground. */
export const FENCED: [number, number][] = [[4370, 915], [3738, 3822], [3976, 4217], [1986, 2790]];

/** Truss runs [from, to, side]. Runs prefer the inside of bends, where a straight span stays behind the wall. */
const RUNS: [number, number, Side][] = [
  // Raffles Avenue, truss on the left as in the photographs.
  [4406, 4548, 1], [8, 248, 1], [254, 292, -1], [298, 440, 1], [446, 526, 1],
  // Esplanade Drive and the bridge, clear of the wall ride on the right.
  [540, 580, -1], [590, 720, 1], [728, 1016, 1],
  // Fullerton Road and the causeway. The left side keeps Marina Bay Sands in view.
  [1024, 1240, 1], [1246, 1580, 1],
  // Event ground.
  [1992, 2082, 1], [2088, 2150, -1], [2158, 2400, 1], [2408, 2530, -1],
  // Out of the hook the truss stays on the right, which keeps Marina Bay Sands clear.
  [2536, 2596, -1], [2604, 2784, 1],
  // Bayfront Avenue, its bridge and the flyover, clear of the wall ride on the left.
  [2798, 3192, 1], [3208, 3728, -1],
  // Temasek Avenue, Republic Boulevard.
  [3742, 3818, -1], [3982, 4212, -1],
];
export const TRUSS_H = 10;

export interface Site {
  ctx: Ctx; pi: PathInfo; near: Level; fx: Geo;
  put(s: number, draw: Draw, o?: { far?: boolean }): void;
  shadow(f: Frame, rx: number, rz: number, k?: number): void;
  groundAt(x: number, z: number, ref: number): number;
  walled(s: number, side: Side): boolean;
  tree?(x: number, z: number, r: number): boolean;
  overhead?(x: number, z: number, r: number): boolean;
  spill: TracksideLight[];
  /** Tint that restores the colour of each sponsor board. */
  tints: Map<Cell, V3>;
  /** Main-route spans where an authored stretch carries its own lighting. */
  yieldLight: [number, number][];
}

const V = (p: V3) => ({ x: p[0], y: p[1], z: p[2] });

/** A hidden spot for the host only, so it reaches trees and ground without touching the road bake. */
export function hostSpot(from: V3, to: V3, lux: number, range: number, cone: number): TracksideLight {
  const d = sub(to, from), dist = len(d), d2 = dist * dist, r2 = range * range, w = (1 - (d2 / r2) ** 2) ** 2;
  return { position: V(from), color: LAMP, intensity: (lux * (d2 + 0.0081 * r2)) / (w * Math.max(0.35, -d[1] / dist)), range, preset: 'window', mode: 'night', direction: V(mul(d, 1 / dist)), cone };
}

export function buildTruss(S: Site) {
  const { ctx, pi, near, fx, put } = S;
  const lux = ctx.theme.lux ?? 1;
  const feeds: { s: number; side: Side; p: V3 }[] = [];
  const spans: [number, number, Side][] = [];
  const gantries = pi.occ[1].filter(([a, b]) => b - a === 4 && pi.occ[-1].some(([c, d]) => c === a && d === b)).map(([a]) => a + 2);
  const marks = ctx.marks.filter((m) => m.kind !== 'clutter');
  const blocked = ctx.taken.slice();
  // Footbridges and flyovers crossing the route.
  const over: number[] = [];
  if (ctx.opts.site?.deckAt) for (const q of pi.p.samples) if (q.solid) for (const h of [6, 10, 14]) {
    const y = ctx.opts.site.deckAt(q.pos.x, q.pos.z, q.pos.y + h);
    if (y !== null && y > q.pos.y + 3) { over.push(q.s); break; }
  }
  const under = (a: number, b: number) => over.some((o) => o > a - 8 && o < b + 8);

  type Post = { s: number; f: Frame; top: number; head: V3; hung: boolean };
  const post = (s: number, side: Side): Post | null => {
    const q = ctx.frameAt(pi, s), i = ctx.idx(pi, s), smp = pi.p.samples[i]!;
    // Pylons stand beside any barrier, open fencing included.
    if (!smp.solid || (side > 0 ? smp.rideL || pi.openL[i] : smp.rideR || pi.openR[i]) || under(s, s) || gantries.some((g) => Math.abs(ctx.delta(pi, g, s)) < 5)) return null;
    const deep = (side > 0 ? pi.impactL[i] : pi.impactR[i]) && pi.styles[i]!.impact === 'foam';
    const e = Ctx.pt(q, side * (Ctx.edge(q, side) + (deep ? 2.6 : 1.6)));
    if (!ctx.clear(e, 0.5, q) || ctx.onTrack(e[0], e[1] + 6, e[2], 1, q, 12) || S.overhead?.(e[0], e[2], 12)) return null;
    if (marks.some((m) => Math.hypot(m.x - e[0], m.z - e[2]) < m.r + 1.6)) return null;
    if (blocked.some((m) => Math.hypot(m.x - e[0], m.z - e[2]) < Math.min(m.r, 6) + 0.8)) return null;
    if (S.tree?.(e[0], e[2], 1.5)) return null;
    const deck = pi.raised[i] === 2 || q.style === 'city-bridge';
    let base: number, hung = false;
    if (q.kind === 'bridge' || (q.kind === 'deck' && e[1] - ctx.ground(e[0], e[2], e[1], 'deck') > 3)) { base = e[1]; hung = true; }
    else if (deck) {
      const y = ctx.opts.site?.deckAt ? ctx.opts.site.deckAt(e[0], e[2], e[1]) : e[1];
      if (y === null || Math.abs(y - e[1]) > 1) return null;
      base = y;
    } else {
      const wet = ctx.wet(e[0], e[2]);
      if (wet !== null && q.kind === 'road') return null;
      base = wet ?? S.groundAt(e[0], e[2], ctx.ground(e[0], e[2], e[1], 'deck'));
    }
    const f = Frame.at([e[0], Math.min(base, e[1]), e[2]], q.heading + (side * Math.PI) / 2), top = e[1] + TRUSS_H - f.o[1];
    return { s, f, top, head: f.p(0, top, 0.75), hung };
  };
  /** How far the middle of a straight span strays from the line of the wall. */
  const stray = (a: number, b: number, side: Side) => {
    const at = (s: number) => { const q = ctx.frameAt(pi, s); return Ctx.pt(q, side * (Ctx.edge(q, side) + 0.85)); };
    const m = (a + b) / 2, q = ctx.frameAt(pi, m);
    return side * lateral(q, lerp3(at(a), at(b), 0.5)) - (Ctx.edge(q, side) + 0.85);
  };

  const lay = (a: number, b: number, side: Side, fallback: boolean) => {
    // Shorter spans through bends keep the truss over the wall line.
    const marksAt = [a];
    for (let s = a; s < b - 1;) {
      let L = Math.min(32, b - s);
      while (L > 10 && Math.abs(stray(s, s + L, side)) > (stray(s, s + L, side) < 0 ? 0.7 : 1.8)) L -= 2;
      if (b - s - L < 8) L = b - s;
      s += L; marksAt.push(s);
    }
    const posts = marksAt.map((s0, i) => {
      const room = Math.min(i ? s0 - marksAt[i - 1]! : 99, i < marksAt.length - 1 ? marksAt[i + 1]! - s0 : 99) * 0.4;
      for (const ds of [0, 2.5, -2.5, 5, -5, 8, -8]) {
        if (Math.abs(ds) > room) continue;
        const p = post(s0 + ds, side); if (p) return p;
      }
      return null;
    }).filter((p): p is Post => !!p);
    const joins = (p?: Post, o?: Post) => {
      if (!p || !o || o.s - p.s > 46 || under(p.s, o.s)) return false;
      const m = lerp3(p.head, o.head, 0.5);
      return !ctx.opts.site?.inBuilding?.(m[0], m[2], 0.5) && Math.abs(stray(p.s, o.s, side)) < 3.5;
    };
    posts.forEach((p, i) => {
      const o = posts[i + 1], next = joins(p, o);
      if (!next && !joins(posts[i - 1], p)) return;
      put(p.s, (g, l) => {
        K.pylon(g, l, p.f, p.top, p.hung ? -0.3 : 0, !p.hung);
        if (p.hung) { g.tube(p.f.p(0, -0.6, 0), p.f.p(0, -0.8, 4), 0.16, 0.16, M.steel, 4); g.tube(p.f.p(0, -0.6, 0), p.f.p(0, -3, 3.5), 0.12, 0.12, M.steel, 4); }
        K.pylonKit(g, l, p.f, p.top - 3.2, i % 2 === 1);
      });
      ctx.take(p.f.o[0], p.f.o[2], 1.2);
      ctx.claim(pi, side, p.s - 1.5, p.s + 1.5);
      if (!p.hung) { S.shadow(p.f, 1.5, 1.5); feeds.push({ s: p.s, side, p: p.f.p(0, 0, -1.4) }); }
      ctx.count('marina:pylons');
      if (!next || !o) return;
      const L = len(sub(o.head, p.head)), cnt = Math.max(2, Math.round(L / 4)), mid = (p.s + o.s) / 2;
      const x = norm([o.head[0] - p.head[0], 0, o.head[2] - p.head[2]]);
      let z = cross(x, UP); const ax = z[0] * p.f.z[0] + z[2] * p.f.z[2] < 0 ? mul(x, -1) : x; z = cross(ax, UP);
      // Alternate lamps turn a little along the road, which spreads the light.
      const yaw = ax === x ? 0.55 : -0.55;
      const lampAt = (k: number) => new Frame(add(lerp3(p.head, o.head, (k + 0.5) / cnt), UP, -0.28), ax, UP, z).child(0, 0, 0, k % 2 ? yaw : -yaw * 0.5);
      put(mid, (g, l) => {
        K.truss(g, l, p.head, o.head, 0.55, M.litAlu);
        // Stay cables from the mast tops, as on the real spans.
        if (l > 0 && L > 18) for (const [u, v] of [[p, o], [o, p]] as const) g.tube(u.f.p(0, u.top + 2.1, 0), add(lerp3(u.head, v.head, 0.3), UP, 0.27), 0.015, 0.015, M.steel, 3);
        for (let k = 0; k < cnt; k++) K.flood(g, l, lampAt(k), k % 2 ? 0.6 : 0.95, 7);
      });
      // Small, separate points of glare that weaken from behind.
      for (let k = 0; k < cnt; k++) { const h = lampAt(k).child(0, -0.42, 0.1).pitch(k % 2 ? 0.6 : 0.95); glow(fx, h.p(0, 0, 0.2), lin(LAMP), 0.9, 2.4, h.z); }
      spans.push([p.s, o.s, side]);
      ctx.count('marina:trussMetres', Math.round(o.s - p.s));
    });
    // Where buildings or junctions block one side, try the other.
    if (!fallback) return;
    const done = spans.filter(([c, d, sd]) => sd === side && c >= a - 9 && d <= b + 9).sort((x, y) => x[0] - y[0]);
    let at0 = a;
    for (const [c, d] of [...done, [b, b]]) { if (c! - at0 > 40) lay(at0 + 4, c! - 4, -side as Side, false); at0 = Math.max(at0, d!); }
  };
  const yielded = (s: number) => S.yieldLight.some(([c, d]) => s >= c && s <= d);
  for (const [a, b, side] of RUNS) {
    const fb = !(a > 700 && a < 1600) && a !== 3208 && a !== 2536;
    let from = a;
    for (const [c, d] of [...S.yieldLight].sort((x, y) => x[0] - y[0])) {
      if (d <= from || c >= b) continue;
      if (c - from > 12) lay(from, c, side, fb);
      from = d;
    }
    if (from === a || b - from > 12) lay(from, b, side, fb);
  }

  // One even row of sources every 16 m, whether or not a span stands there, so joins and gaps stay lit.
  // Sources sit inside the road edge and below the lamps, clear of the truss in the shadow bake.
  const STEP = 16;
  for (const [a, b] of LIT) {
    const L = ctx.wrap(pi, b - a), n = Math.round(L / STEP);
    let side: Side = 1;
    for (let i = 0; i < n; i++) {
      const s = ctx.wrap(pi, a + ((i + 0.5) * L) / n), q = ctx.frameAt(pi, s);
      if (!q.solid || yielded(s)) continue;
      const sp = spans.find(([c, d]) => s >= c - 8 && s <= d + 8);
      if (sp) side = sp[2];
      // The carousel is already brightened by the stage lights, and the causeway stays softer so the skyline leads.
      const k = lux * 0.5 * (s > 2160 && s < 2290 ? 0.85 : s > 1292 && s < 1590 ? 0.6 : 1) * (L / n / STEP);
      for (const half of [1, -1]) {
        const from = Ctx.pt(q, side * q.halfWidth * (half > 0 ? 0.6 : 0.1), TRUSS_H + 1), to = Ctx.pt(q, side * half * q.halfWidth * 0.6), e = k * (half > 0 ? 0.85 : 1.15);
        if (!ctx.hero || (half > 0 && i % 2 === 0)) { ctx.spot(from, to, e, 44, 1.5, true, LAMP); ctx.pools.pop(); }
        else ctx.fixtures.push({ p: from, to, lux: e, r: 44, cone: 1.5, c: LAMP });
      }
      if (i % 2 === 0) {
        ctx.lamp(Ctx.pt(q, side * 3, 9), 34, 1.5);
        // Spill behind both walls, onto the trees.
        for (const sd of [1, -1]) {
          const e = Ctx.edge(q, sd), back = Ctx.pt(q, sd * (e + 8));
          if (!S.tree?.(back[0], back[2], 14)) continue;
          S.spill.push(hostSpot(Ctx.pt(q, sd * (e - 2), 12), Ctx.pt(q, sd * (e + 10), 6), lux * 0.8, 26, 1.0));
        }
      }
    }
  }
  // Gantries shade the road under them from the row above.
  for (const g of gantries) if (LIT.some(([a, b]) => ctx.inSpan(pi, ctx.wrap(pi, g), a, b))) for (const ds of [-5, 5]) for (const d of [-4, 4]) {
    ctx.fixtures.push({ p: ctx.pt(pi, g + ds, d, 5), to: ctx.pt(pi, g + ds * 0.3, d), lux: lux * 0.3, r: 16, cone: 1.4, c: LAMP });
  }
  return feeds;
}

/** Welded mesh: the kit's diagonal chain link turned square. */
function mesh(g: Geo, a: V3, b: V3, c: V3, d: V3, u0: number, v0: number, col: V3) {
  const ab = sub(b, a), ad = sub(d, a), w = len(ab), h = len(ad), n = norm(cross(ab, ad)), m = [0, 0, 0, 0], Z = [0, 0, 0, 0];
  const put = (p: V3, x: number, y: number) => { const X = (u0 + x) * 1.1, Y = (v0 + y) * 0.55; return g.raw(p, n, (X + Y) / 2, (X - Y) / 2, col, m, Z); };
  const i = put(a, 0, 0); put(b, w, 0); put(c, w, h); put(d, 0, h);
  g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

interface St { o: V3; out: V3; v: number }
const at = (s: St, o: number, y: number): V3 => [s.o[0] + s.out[0] * o, s.o[1] + s.out[1] * o + y, s.o[2] + s.out[2] * o];
const station = (q: TrackSample, side: Side, v: number): St => ({ o: Ctx.pt(q, side * Ctx.edge(q, side)), out: Ctx.outDir(q, side), v });

const POST = mat(0x9da2a6, { pat: P.metal, metal: 0.5, rough: 0.5 });
const MARK = mat(0xb02a24, { pat: P.paint, rough: 0.5 });
const CAP = mat(0x8c9094, { pat: P.metal, metal: 0.35, rough: 0.45 });
const MESH: V3 = [0.42, 0.44, 0.46];

/** What stands at the edge: offset of the fence line, or null where there is no wall to carry it. */
function edgeKind(S: Site, s: number, side: Side): 'wall' | 'foam' | 'tyre' | 'hoarding' | null {
  const { ctx, pi } = S, i = ctx.idx(pi, s), st = pi.styles[i]!;
  if (!S.walled(s, side)) return null;
  const b = side > 0 ? st.bL : st.bR;
  if (b !== 'wall' && b !== 'fence') return null;
  if ((side > 0 ? pi.impactL[i] : pi.impactR[i]) && st.impact !== 'wall') return st.impact === 'foam' ? 'foam' : null;
  const ins = ctx.insetAt(ctx.wrap(pi, s), side);
  return ins?.kind === 'tyre' || ins?.kind === 'hoarding' ? ins.kind : 'wall';
}

/** Split [a, b] into stretches of one edge kind. */
function stretches(S: Site, a: number, b: number, side: Side, key: (k: NonNullable<ReturnType<typeof edgeKind>>, s: number) => string | null, fn: (k: string, s0: number, s1: number) => void) {
  const { ctx, pi } = S, step = pi.p.spacing;
  let cur: string | null = null, s0 = a;
  for (let s = a; s <= b + step; s += step) {
    const e = s < b ? edgeKind(S, s, side) : null, k = e ? key(e, s) : null;
    const cut = cur !== null && (k !== cur || Math.floor(ctx.wrap(pi, s) / 64) !== Math.floor(ctx.wrap(pi, s0) / 64));
    if (cut) { fn(cur!, s0, Math.min(s, b)); cur = null; }
    if (cur === null && k !== null) { cur = k; s0 = s; }
  }
}

/** Samples where the kit drew a barrier, per side. */
function covered(S: Site, only?: string): Record<Side, Uint8Array> {
  const { ctx, pi } = S, n = pi.p.samples.length, out = { 1: new Uint8Array(n), [-1]: new Uint8Array(n) };
  const grid = new Map<string, V3[]>(), key = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  for (const b of ctx.edgeCover.barriers) if (!only || b.kind === only) for (let i = 0; i < b.points.length - 1; i++) {
    const a = b.points[i]!, c = b.points[i + 1]!, k = Math.max(1, Math.ceil(len(sub(c, a)) / 1.5));
    for (let j = 0; j <= k; j++) { const p = lerp3(a, c, j / k), id = key(p[0], p[2]); const l = grid.get(id); if (l) l.push(p); else grid.set(id, [p]); }
  }
  pi.p.samples.forEach((q, i) => {
    for (const side of [1, -1] as Side[]) {
      const e = Ctx.pt(q, side * Ctx.edge(q, side));
      for (let x = -1; x <= 1 && !out[side][i]; x++) for (let z = -1; z <= 1; z++) {
        if (grid.get(key(e[0] + x * 8, e[2] + z * 8))?.some((p) => Math.abs(p[0] - e[0]) < 1.6 && Math.abs(p[2] - e[2]) < 1.6 && Math.abs(p[1] - e[1]) < 2)) { out[side][i] = 1; break; }
      }
    }
  });
  return out;
}

export function buildFence(S: Site) {
  const { ctx, pi, put } = S;
  // A rebuilt street may swap walls for railings; the fence and boards then get a wall of their own.
  const street = ctx.opts as { street?: unknown; walledSpans?: unknown };
  const has = street.street && !street.walledSpans ? covered(S) : null;
  for (const [a, b0] of FENCED) for (const side of [1, -1] as Side[]) {
    const b = b0 < a ? b0 + pi.p.length : b0;
    stretches(S, a, b, side, (k) => k, (kind, s0, s1) => {
      const L = s1 - s0; if (L < 2) return;
      if (has && kind === 'wall') {
        let run: St[] = [];
        const close = () => {
          const all = run; run = [];
          if (all.length < 2) return;
          const r = all.filter((_, i) => i % 2 === 0 || i === all.length - 1);
          const own = () => put(r[0]!.v, (g) => extrude(g, r, [[-0.02, -0.3], [0.04, 0.25], [0.13, 0.4], [0.15, 1.1], [0.2, 1.15], [0.5, 1.15], [0.62, -0.3]], M.conc, { caps: true }));
          if (!recordOf(ctx)?.edge({ kind: 'wall', side, st: all, fenced: true, signs: true }, own)) own();
          ctx.count('marina:ownWallMetres', Math.round(r[r.length - 1]!.v - r[0]!.v));
        };
        for (let v = s0; v <= s1 + 0.01; v += pi.p.spacing) {
          if (has[side][ctx.idx(pi, v)]) { if (run.length) { run.push(station(ctx.frameAt(pi, v), side, v)); close(); } continue; }
          if (!run.length && v > s0) run.push(station(ctx.frameAt(pi, v - pi.p.spacing), side, v - pi.p.spacing));
          run.push(station(ctx.frameAt(pi, v), side, v));
        }
        close();
      }
      const rec = recordOf(ctx);
      rec?.fences.push({ side, s0, s1 });
      noted(ctx, !!rec, () => {
      const o = kind === 'foam' ? 1.55 : kind === 'tyre' ? 1.05 : 0.4, y0 = 1.05, H = 3.5, crank = 0.55, top = H + 0.6;
      const n = Math.max(1, Math.round(L / 4));
      const st = Array.from({ length: n + 1 }, (_, i) => station(ctx.frameAt(pi, s0 + (L * i) / n), side, s0 + (L * i) / n));
      const gf = ctx.geo(ctx.wrap(pi, s0), 'fence');
      const straight = Math.abs(ctx.sample(pi, (s0 + s1) / 2).curvature) < 0.004;
      const coarse = straight ? st.filter((_, i) => i % 3 === 0 || i === n) : st;
      for (let i = 0; i < coarse.length - 1; i++) {
        const A = coarse[i]!, B = coarse[i + 1]!;
        mesh(gf, at(A, o, y0), at(B, o, y0), at(B, o, H), at(A, o, H), A.v, 0, MESH);
        mesh(gf, at(A, o, H), at(B, o, H), at(B, o - crank, top), at(A, o - crank, top), A.v, H - y0, MESH);
      }
      put((s0 + s1) / 2, (g, l) => {
        if (kind === 'foam') extrude(g, coarse, [[1.3, -0.2], [1.3, 1.05], [1.8, 1.05], [1.8, -0.2]], M.conc);
        for (const [oo, y] of (l ? [[o, H], [o - crank, top]] : [[o - crank, top]]) as [number, number][]) extrude(g, coarse, [[oo - 0.025, y - 0.03], [oo, y + 0.03], [oo + 0.025, y - 0.03]], POST);
        st.forEach((A, i) => {
          const B = st[i + 1], f = new Frame(at(A, o, 0), cross(UP, mul(norm([A.out[0], 0, A.out[2]]), -1)), UP, mul(norm([A.out[0], 0, A.out[2]]), -1));
          if (i === n) return;
          const foot = kind === 'hoarding' ? 0 : y0 - 0.05;
          if (l === 0) {
            g.quad(f.p(-0.05, foot, 0), f.p(0.05, foot, 0), f.p(0.05, H, 0), f.p(-0.05, H, 0), POST);
            g.quad(f.p(-0.04, H, 0), f.p(0.04, H, 0), f.p(0.04, top, crank), f.p(-0.04, top, crank), POST);
            return;
          }
          g.box(f, 0, (foot + H) / 2, -0.05, 0.09, H - foot, 0.09, POST);
          g.tube(f.p(0, H, -0.05), f.p(0, top + 0.03, crank - 0.05), 0.045, 0.04, POST, l === 2 ? 6 : 4);
          if (Math.round(A.v / 4) % 6 === 0) {
            g.box(f, 0, 2.6, 0.03, 0.3, 0.4, 0.06, MARK, true);
            // Raking stay behind the post.
            g.tube(at(A, o + 0.08, 2.9), at(A, o + 1.3, -0.2), 0.035, 0.035, M.steel, 4);
          }
          if (l === 1) g.box(f, 0, y0 + 0.02, -0.05, 0.24, 0.05, 0.22, M.steel);
          if (B) for (const y of l === 2 ? [1.2, 2.0, 2.8] : [2.2]) g.tube(at(A, o, y), at(B, o, y), 0.01, 0.01, POST, 3);
          if (l === 2) {
            g.box(f, 0, y0 + 0.015, -0.05, 0.26, 0.03, 0.22, POST);
            for (const y of [1.2, 2.0, 2.8]) g.box(f, 0, y, -0.03, 0.13, 0.05, 0.12, M.steel);
          }
        });
      });
      if (ctx.opts.inCity && o > 1) ctx.clearings.push({ corridor: coarse.map((s) => at(s, o, 0)), halfWidth: 0.4, headroom: 5 });
      }, mine);
      ctx.count('marina:fenceMetres', Math.round(L));
    });

    boards(S, a, b, side);
  }
  // Blocks of boards with gaps between them on the open walls of Bayfront Avenue and before Temasek Cut.
  const walls = covered(S, 'wall');
  for (const [a, b] of [[2940, 3180], [3545, 3665]] as const) for (let s = a; s < b; s += 60) for (const side of [1, -1] as Side[]) boards(S, s, s + 36, side, walls);
}

/** Sponsor boards in repeated blocks, as along the real walls. */
function boards(S: Site, a: number, b: number, side: Side, has: Record<Side, Uint8Array> | null = null) {
  const { ctx, pi } = S;
  const list = ctx.atlas.sponsors;
  stretches(S, a, b, side, (k, s) => (k === 'wall' && on(ctx.style(pi, s), 'signs', side) && (!has || has[side][ctx.idx(pi, s)]) ? 'b' : null), (_k, s0, s1) => {
    const gs = ctx.geo(ctx.wrap(pi, s0), 'sign'), h = 0.8, y = 0.18, o = 0.0;
    const n = Math.max(Math.floor((s1 - s0) / 5.6), s1 - s0 >= 4.2 ? 1 : 0), w = (s1 - s0) / Math.max(1, n);
    if (!n) return;
    noted(ctx, true, () => {
    // Each board bends through as many facets as the curve needs. The frame behind shares those facets,
    // so that neither cuts through the other.
    const segsAt = Array.from({ length: n }, (_, i) => {
      const k = Math.abs(ctx.frameAt(pi, s0 + (i + 0.5) * w).curvature);
      return k < 0.003 ? 1 : Math.min(4, Math.max(2, Math.ceil(w / Math.sqrt(0.2 / k))));
    });
    const st = [station(ctx.frameAt(pi, s0), side, s0)];
    segsAt.forEach((c, i) => { for (let k = 1; k <= c; k++) { const v = s0 + (i + k / c) * w; st.push(station(ctx.frameAt(pi, v), side, v)); } });
    // The boards stand off the wall on a backing, between a capping rail and a sill.
    S.put((s0 + s1) / 2, (g, l) => {
      extrude(g, st, [[o + 0.04, y], [o + 0.14, y + h], [0.2, y + h]], M.iron);
      extrude(g, st, [[o + 0.14, y + h], [o + 0.02, y + h], [o + 0.02, y + h + 0.1], [0.26, y + h + 0.1]], CAP, { ao: [0.4, 0.6, 1, 1] });
      extrude(g, st, [[o - 0.07, y - 0.1], [o - 0.07, y], [o + 0.05, y]], CAP, { ao: [0.6, 0.9, 1] });
      if (l === 0) return;
      // Clamp strips over the joints.
      for (let i = 0; i <= n; i++) {
        const v = s0 + i * w, A = station(ctx.frameAt(pi, v - 0.09), side, v), B = station(ctx.frameAt(pi, v + 0.09), side, v);
        extrude(g, [A, B], [[o - 0.05, y], [o + 0.05, y + h]], CAP);
        for (const [q, sg] of [[A, -1], [B, 1]] as const) {
          const t = norm(sub(B.o, A.o));
          K.face(g, [at(q, o - 0.05, y), at(q, o + 0.05, y), at(q, o + 0.15, y + h), at(q, o + 0.05, y + h)], mul(t, sg), M.iron);
        }
      }
    }, { far: false });
    let j = 0;
    for (let i = 0; i < n; i++) {
      const v = s0 + i * w, block = Math.floor(v / 40) + (side > 0 ? 0 : 3);
      const cell = list[(block * 3) % list.length]!, fwd = side > 0, segs = segsAt[i]!;
      for (let k = 0; k < segs; k++) {
        const A = st[j + (fwd ? k : segs - k)]!, B = st[j + (fwd ? k + 1 : segs - k - 1)]!;
        sign(gs, at(A, o, y), at(B, o, y), at(B, o + 0.1, y + h), at(A, o + 0.1, y + h), cell, 0.75, 0.2, { age: 0.01, tint: S.tints.get(cell), u: [k / segs, (k + 1) / segs] });
      }
      j += segs;
      ctx.count('marina:boards');
    }
    }, mine);
  });
}

/**
 * Road paint in the kit's lit batch. Kit decals read only the coarse city light map, which leaves them dark and blotchy.
 * The small glow stands in for the share of the baked road light that props do not receive.
 */
const paint = (c: number, k: number) => mat(c, { pat: P.rubber, rough: 0.7, glow: k, mode: E.always });
const GREEN = [paint(0x62c46a, 0.24), paint(0xe8e8e0, 0.16)] as const, BLUE = [paint(0x8e9ad0, 0.38), paint(0xe0b030, 0.18)] as const;

/** Painted run-off along the outside of the main bends. */
export function buildPaint(S: Site) {
  const { ctx, pi } = S, g = ctx.geo(0, 'feature');
  const schemes: Record<string, typeof GREEN | typeof BLUE> = {
    'raffles-bend': GREEN, 'theatre-turn': GREEN, 'esses-l': GREEN,
    'plaza-r': BLUE, carousel: BLUE, hook: GREEN,
    'canyon-l': GREEN, temasek: BLUE, republic: GREEN, 'flyer-turn': BLUE,
  };
  const taken = (s: number, d: number) => (ctx.track.pads ?? []).some((p) => p.path === 0 && Math.abs(p.s - s) < p.length / 2 + 3 && Math.abs(p.offset - d) < p.width / 2 + 3.5)
    || (ctx.track.rails ?? []).some((r) => r.path === 0 && s > r.s0 - 3 && s < r.s1 + 3 && Math.abs(r.offset - d) < 4);
  for (const c of pi.corners) {
    const sc = schemes[c.id]; if (!sc) continue;
    const side = -c.dir as Side, a = c.s0 - 30, b = c.s1 + 15, n = Math.ceil((b - a) / 2.5);
    // [inner, outer] as fractions of the band.
    for (const [f0, f1, m] of [[0, 0.14, sc[1]], [0.14, 1, sc[0]]] as const) {
      let base = -1, rows = 0;
      const flush = () => { if (rows > 1) strip(g, base, rows, 2); base = -1; rows = 0; };
      for (let i = 0; i <= n; i++) {
        const s = a + ((b - a) * i) / n, q = ctx.frameAt(pi, s), j = ctx.idx(pi, s);
        const kerb = (side > 0 ? pi.kerbL[j] : pi.kerbR[j]) ? 1.35 : 0.45;
        const taper = Math.min(1, (s - a) / 14, (b - s) / 10), W = 3.4 * Math.max(0.05, taper), outer = q.halfWidth - kerb;
        if (!S.walled(s, side) || taken(s, side * (outer - 1.3))) { flush(); continue; }
        if (base < 0) base = g.count;
        const ds = [outer - W + W * f0, outer - W + W * f1].map((d) => side * d).sort((x, y) => y - x);
        // Faint tyre wear along the inner edge.
        const wear = 0.93 + 0.07 * Math.sin(s * 0.37) * Math.sin(s * 0.11 + 1);
        for (const d of ds) g.vert(Ctx.pt(q, d, ctx.lift + 0.02), normalOf(q), d, s, { ...m, c: mul(m.c, wear) }, Math.abs(d) < outer - W * 0.5 ? 0.85 : 1);
        rows++;
      }
      flush();
    }
    ctx.count('marina:paint');
  }
}

/** Cut arrows and grind rails, restated so they hold up on the floodlit road. */
export function buildSignals(S: Site) {
  const { ctx } = S, g = ctx.geo(0, 'feature');
  const ink = mat(0x2c3032, { rough: 0.8 });
  const teal = mat(0x12b8a0, { rough: 0.6, glow: 0.55, mode: E.always });
  const violet = mat(0x7a3cff, { rough: 0.5, glow: 0.9, mode: E.always });
  const shown = (p: PathInfo, s: number) => on(ctx.style(p, s), 'features');
  const ok = (p: PathInfo, s: number) => { const q = ctx.sample(p, s); return q.solid && q.kind !== 'water' && shown(p, s); };
  // Drop the kit's worn arrows; they are the only lane paint with this half thickness.
  const drop = (i: number) => g.m4.a[i * 4 + 2] === P.lanePaint + 32 * E.always && Math.abs(g.e4.a[i * 4 + 1]! - 0.22) < 1e-4;
  if (ctx.hero && ctx.auto('cutMarks')) {
    const keep: number[] = [];
    for (let i = 0; i < g.idx.length; i += 3) if (!drop(g.idx[i]!)) keep.push(g.idx[i]!, g.idx[i + 1]!, g.idx[i + 2]!);
    g.idx = keep;
    const chevron = (p: PathInfo, s: number, c: number, w: number) => {
      // One flat piece: the edge and the fill share their vertices, so neither can cover the other.
      const th = 0.42, e = 0.2, ex = 0.16, h = 0.055;
      const pt = (x: number, o: number, m: typeof ink) => { const q = ctx.frameAt(p, s - Math.abs(x) * 0.9 + o); return g.vert(Ctx.pt(q, c - x, ctx.lift + h), normalOf(q), x, o, m); };
      const band = (x0: number, x1: number, o0: number, o1: number, m: typeof ink, cnt: number) => {
        const base = g.count;
        for (let i = 0; i <= cnt; i++) { const x = x0 + ((x1 - x0) * i) / cnt; pt(x, o1, m); pt(x, o0, m); }
        strip(g, base, cnt + 1, 2);
      };
      for (const sg of [-1, 1]) {
        const run = (a0: number, a1: number, o0: number, o1: number, m: typeof ink, cnt: number) => (sg > 0 ? band(a0, a1, o0, o1, m, cnt) : band(-a1, -a0, o0, o1, m, cnt));
        run(0, w, -th, th, teal, 4);
        run(0, w, th, th + e, ink, 4); run(0, w, -th - e, -th, ink, 4);
        run(w, w + ex, -th - e, th + e, ink, 1);
      }
    };
    for (const p of ctx.paths) {
      const b = p?.p.branch;
      if (!p || !b || b.hidden || b.aiExclude || !(b.kind === 'boost' || b.needsBoost > 0)) continue;
      const par = ctx.path(b.parent), s0 = Math.max(6, b.commitS);
      if (!ok(p, s0)) continue;
      for (let i = 0; i < 3; i++) {
        const s = b.splitS - 24 + i * 9;
        if (ok(par, s)) chevron(par, s, b.side * Math.max(0, ctx.sample(par, s).halfWidth - 3.2), 1.6);
      }
      for (let i = 0; i < 2; i++) { const s = s0 + i * 7; if (ok(p, s)) chevron(p, s, 0, Math.min(2, ctx.sample(p, s).halfWidth * 0.6)); }
      ctx.count('marina:cutArrows');
    }
  }
  // Brighter sleeves over every other marker band of the kit's rails.
  for (const r of ctx.track.rails ?? []) {
    const p = ctx.path(r.path), N = r.points.length;
    if (N < 2) continue;
    builtRailExtra(ctx, r, () => {
    const pts = r.points.map((v) => [v.x, v.y - 0.08, v.z] as V3);
    let acc = 0, next = 1.25, any = false;
    noted(ctx, mineRail(r), () => {
    for (let i = 0; i < N - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!, L = len(sub(b, a)), s = r.s0 + ((r.s1 - r.s0) * i) / (N - 1);
      if (!shown(p, s)) { acc = 0; next = 1.25; continue; }
      for (; next < acc + L; next += 5) {
        const t = (next - acc) / L, d = 0.45 / L;
        g.tube(lerp3(a, b, t - d), lerp3(a, b, t + d), 0.14, 0.14, violet, 6);
        any = true;
      }
      acc += L;
    }
    });
    if (any) ctx.count('marina:railCues');
    });
  }
}

/** Keep corner cues readable through the fence: brighten the kit's boards and hang chevron banners on the track side of the mesh. */
export function buildCues(S: Site) {
  const { ctx, pi } = S, A = ctx.atlas;
  const cues = [A.chevronL, A.chevronR, ...Object.values(A.dist), ...A.turn];
  for (const c of ctx.chunks.values()) {
    const g = c.sign; if (!g) continue;
    for (let i = 0; i < g.count; i++) {
      const u = g.uv.a[i * 2]!, v = g.uv.a[i * 2 + 1]!;
      if (g.m4.a[i * 4 + 1]! > 0.5 && cues.some((k) => u >= k.u0 - 1e-4 && u <= k.u1 + 1e-4 && v >= k.v0 - 1e-4 && v <= k.v1 + 1e-4)) g.m4.a[i * 4] = Math.max(g.m4.a[i * 4]!, 1.1);
    }
  }
  // The kit's own scattered boards get the same treatment.
  for (const c of ctx.chunks.values()) {
    const g = c.sign; if (!g) continue;
    for (let i = 0; i < g.count; i++) {
      if (g.m4.a[i * 4 + 2]! < 0.2) continue;
      const u = g.uv.a[i * 2]!, v = g.uv.a[i * 2 + 1]!;
      for (const [k, t] of S.tints) if (u >= k.u0 - 1e-4 && u <= k.u1 + 1e-4 && v >= k.v0 - 1e-4 && v <= k.v1 + 1e-4) {
        g.m4.a[i * 4] = 0.6; g.m4.a[i * 4 + 2] = 0.05;
        for (let j = 0; j < 3; j++) g.col.a[i * 3 + j] = t[j]!;
        break;
      }
    }
  }
  for (const c of pi.corners) {
    if (c.turnDeg <= 40 || c.radius >= 110 || !FENCED.some(([a, b]) => ctx.inSpan(pi, c.apex, a, b))) continue;
    const side = -c.dir as Side, L = c.length || c.s1 - c.s0, n = Math.min(4, Math.max(2, Math.round(L / 26)));
    const cell = c.dir > 0 ? A.chevronL : A.chevronR;
    for (let j = 0; j < n; j++) {
      const s = c.s0 + L * (0.25 + (0.6 * j) / (n - 1)), kind = edgeKind(S, s, side);
      if (!kind || edgeKind(S, s - 2.5, side) !== kind || edgeKind(S, s + 2.5, side) !== kind) continue;
      notedCue(ctx, s, side, chevronCell(c.dir), () => {
      const o = (kind === 'foam' ? 1.55 : kind === 'tyre' ? 1.05 : 0.4) - 0.06, gs = ctx.geo(ctx.wrap(pi, s), 'sign'), dir = side > 0 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const P0 = (t: number) => { const v = s + dir * (t - 0.5) * 4.4; return station(ctx.frameAt(pi, v), side, v); };
        const a = P0(k / 3), b = P0((k + 1) / 3);
        sign(gs, at(a, o, 1.35), at(b, o, 1.35), at(b, o, 2.45), at(a, o, 2.45), cell, 0.9, 0.7, { age: 0.02, u: [k / 3, (k + 1) / 3] });
      }
      // Rails above and below give the banner thickness.
      const st = [0, 1, 2, 3].map((k) => station(ctx.frameAt(pi, s + (k / 3 - 0.5) * 4.5), side, s + k));
      S.put(s, (g) => {
        for (const yy of [1.3, 2.5]) extrude(g, st, [[o + 0.04, yy - 0.05], [o - 0.05, yy - 0.05], [o - 0.05, yy + 0.05], [o + 0.04, yy + 0.05]], CAP);
        extrude(g, st, [[o + 0.03, 2.45], [o + 0.03, 1.35]], M.iron);
      }, { far: false });
      });
      ctx.count('marina:cues');
    }
  }
}
