// The race dressing of Upper Hokien Street as `stretches/hokien/street.ts` lays it out, and what replaces it.
import { G, M, S, STRIDE, Xf, cross, dot, sub, type Buf, type V } from '../../../lookdev/stretch/dress/geo';
import { roadLight } from '../../../lookdev/stretch/dress/props';
import { LightField, type Route, type Site } from '../../../lookdev/stretch/dress/site';
import { crowdBarrier, flagPole, moduleAt } from '../../../lookdev/stretches/hokien/props';
import { S0 } from '../../../lookdev/stretches/hokien/plan';
import { WALK } from '../../../lookdev/stretches/hokien/road';
import { FROM, TO } from './flag';

export interface Module { s: number; side: number; f: Xf; w: number }

const FLAGS = [[312, -1], [356, -1], [390, -1], [334, 1], [358, 1]] as const;
const LAMPS = [304, 335, 371, 414, 454];

/** Barrier modules between FROM and TO, on the same stations as the stretch. */
export function modules(site: Site): Module[] {
  const out: Module[] = [];
  for (const side of [1, -1]) {
    const corner = (s: number) => side > 0 && ((s > 268 && s < 298) || s > 492);
    for (let s = S0 + 1; s < TO;) {
      const L = corner(s) ? 3 : 2.5;
      if (s >= FROM) { const [f, w] = moduleAt(site, s, s + L, side, 0.3, WALK); out.push({ s, side, f, w }); }
      s += L;
    }
  }
  return out;
}

const key = (x: number, y: number, z: number) => `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;

/** Vertex positions of the earlier barriers and flags, redrawn so they can be found in the stretch's mesh. */
export function earlier(site: Site, mods: Module[]) {
  const g = new G(); g.q = site.hi ? 1 : 0.55;
  for (const m of mods) { g.f = m.f; crowdBarrier(site, g, m.w, 0); crowdBarrier(site, g, m.w, -1); }
  for (const [s, side] of FLAGS) {
    const p = site.route.out(s, side, 0.9, WALK), q = site.route.out(s - 5, side, 0.9);
    g.f = Xf.facing(p, q[0] - p[0], q[2] - p[2]); flagPole(site, g, 0);
  }
  const set = new Set<string>(), a = g.b.a;
  for (let i = 0; i < g.b.n; i++) set.add(key(a[i * STRIDE]!, a[i * STRIDE + 1]!, a[i * STRIDE + 2]!));
  return (x: number, y: number, z: number) => set.has(key(x, y, z));
}

/** Bakes the light of the street's lamps into new geometry, as the stretch does. */
export function bake(site: Site, b: Buf) {
  const g = new G();
  site.lamps.length = 0;
  for (const s of LAMPS) { g.f = site.route.face(s, -1, 0.75, WALK); roadLight(site, g, 9.5); }
  new LightField(site.lamps, [0.03, 0.03, 0.035]).bake(b);
}

function face(g: G, a: V, b: V, c: V, d: V, n: V, ao0 = 1, ao1 = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), n) >= 0) g.quadW(a, b, c, d, ao0, ao1); else g.quadW(b, a, d, c, ao0, ao1);
}

/** The grind rail as a slim steel tube on short posts over a narrow kerb. Its riding line stays put. */
export function slimRail(g: G, R: Route, s0: number, s1: number, d: number, top: (s: number) => number, hi: boolean) {
  const L = s1 - s0, r = 0.07, nose = 1.4, tail = 1.0;
  const ease = (u: number) => Math.max(0, Math.min(1, Math.min((u + nose) / (nose + 0.5), (L + tail - u) / (tail + 0.5))));
  const crest = (u: number) => 0.04 + (top(s0 + Math.max(0, Math.min(L, u))) + 0.05 - 0.04) * ease(u);
  const P = (u: number, x: number, h: number) => R.p(s0 + u, d + x, h);
  const side = sub(P(10, 1, 0), P(10, 0, 0)), fwd = sub(P(11, 0, 0), P(10, 0, 0)), UP: V = [0, 1, 0];
  const neg = (v: V): V => [-v[0], -v[1], -v[2]];
  const A = -nose, B = L + tail, n = Math.round((B - A) / 1.5), U = (B - A) / n;
  const kw = (u: number) => 0.2 * (0.6 + 0.4 * ease(u)), kh = (u: number) => Math.min(0.12, crest(u) * 0.8);
  for (let i = 0; i < n; i++) {
    const u = A + i * U, v = u + U;
    g.m(M.paint, i % 2 ? 0x343536 : 0xa8a69f, 0, 0.8);
    face(g, P(u, -kw(u), kh(u)), P(v, -kw(v), kh(v)), P(v, kw(v), kh(v)), P(u, kw(u), kh(u)), UP);
    face(g, P(u, kw(u), -0.02), P(v, kw(v), -0.02), P(v, kw(v), kh(v)), P(u, kw(u), kh(u)), side, 0.6, 0.95);
    face(g, P(u, -kw(u), -0.02), P(v, -kw(v), -0.02), P(v, -kw(v), kh(v)), P(u, -kw(u), kh(u)), neg(side), 0.6, 0.95);
  }
  for (const [u, nn] of [[A, neg(fwd)], [B, fwd]] as const) face(g, P(u, -kw(u), -0.02), P(u, kw(u), -0.02), P(u, kw(u), kh(u)), P(u, -kw(u), kh(u)), nn, 0.6, 0.9);
  const cy = (u: number) => Math.max(r * 0.6, crest(u) - r);
  const pts: V[] = [];
  for (let u = -0.9; u < L + 0.6; u += u < 9 || u > L - 2 ? 0.6 : 6) pts.push(P(u, 0, cy(u)));
  pts.push(P(L + 0.6, 0, cy(L + 0.6)));
  g.metal(0xa4a8ac, 0.4).tubeW(pts, r, hi ? 10 : 12, true);
  g.metal(0x8c9094, 0.5);
  for (let u = 1; u < L; u += 2.5) { const h = cy(u); if (h > 0.16) g.barW(P(u, 0, 0.1), P(u, 0, h), 0.07, 0.07); }
  // Short collars keep the cue.
  g.m(S.flat, 0x7a5cc8, 0.35, 0.5);
  for (let u = 0.4; u < L - 1; u += 6) { const e = u + (u < 1 ? 1.6 : 0.9); g.tubeW([P(u, 0, cy(u)), P(e, 0, cy(e))], r + 0.008, hi ? 10 : 12); }
}

/** One slim rail on spaced posts along a run of ground points. */
export function lowRail(g: G, pts: V[], hi: boolean) {
  const top = 0.72, n = hi ? 8 : 10, up = (p: V, h: number): V => [p[0], p[1] + h, p[2]];
  g.metal(0x8e9296, 0.5).tubeW(pts.map((p) => up(p, top)), 0.032, n, true);
  pts.forEach((p, i) => {
    g.metal(0x7c8084, 0.5).cyl(p[0], p[1] - 0.02, p[2], 0.036, top + 0.06, n);
    if (i % 2 === 0) g.flat(0xd8b040, 0.45, 0.12).cyl(p[0], p[1] + top - 0.2, p[2], 0.042, 0.1, n, 0.042, false);
  });
}
