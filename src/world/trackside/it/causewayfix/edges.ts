// Low terraces and edges that keep the crowd beside the track and the view behind it open.
import type { Track } from '../../../../sim/track';
import { M, S, Xf, clamp, mix, scaleHex, type V, type Yard } from '../causeway-c/pen';
import { Sweep, deck, frameOn, type Strip } from '../causeway-c/stands';
import { FOOTWAY, LEDGE } from './plan';

type Out = (s: number, side: number, e: number, h?: number) => V;
const DEPTH = 3.2;

/** Two rows of seats on a low deck with only a rail behind them. */
export function terrace(Y: Yard, st: Strip, s0: number, s1: number, side: number, k: number, lift = 0.5) {
  const first = Y.seating.length, density = Y.density;
  Y.density = 1;
  deck(Y, st, { d: DEPTH, lift, k, seated: true, open: true });
  Y.density = density;
  for (let i = first; i < Y.seating.length; i++) Object.assign(Y.seating[i]!, { s0, s1, side });
  const n = Math.max(1, Math.round(st.L / 8));
  for (let i = 0; i < n; i++) {
    const w = st.L / n;
    Y.g.f = frameOn(st, (i + 0.5) * w, 0, 0); Y.reserve(-w / 2 - 0.3, -DEPTH - 0.5, w / 2 + 0.3, 0.3);
  }
  Y.g.f = new Xf();
}

/** A strip `w` metres long beside the main route, centred on s. */
export function beside(out: Out, s: number, side: number, w: number, e: number, drop: number): Strip {
  return { L: w, dir: side > 0 ? 1 : -1, at: (u, d, h) => out(s - w / 2 + u, side, e + d, h), foot: () => -drop };
}

/** Loose groups of spectators on the footway behind the right barrier. */
export function onlookers(Y: Yard, out: Out) {
  const R = Y.rng;
  for (const [a, b] of FOOTWAY) {
    const st = beside(out, (a + b) / 2, -1, b - a, 2.6, 0);
    for (let u = 1; u < st.L - 2; u += R.r(4, 7)) {
      Y.g.f = frameOn(st, u, 0, 0.18);
      const n = 2 + Math.floor(R.r(0, 3));
      for (let i = 0; i < n; i++) Y.person(i * 0.8 - 1, 0, R.r(-0.7, 0.1), R.pick(['cheer', 'watch', 'clap', 'photo', 'cheer']), R.r(-0.5, 0.5), 'spectator');
    }
  }
  Y.g.f = new Xf();
}

/** The collision wall along the outer edge of the Sky Ledge. */
export function ledgeWall(t: Track) {
  const pi = t.data.paths.findIndex((p) => p.id === LEDGE.path);
  return pi < 0 ? undefined : t.data.walls.find((w) => w.path === pi && w.side < 0 && w.points.length > 1);
}

/** Whether a point lies in the kit's own barrier on that wall, which `ledgeEdge` replaces. */
export function inKitWall(t: Track) {
  const w = ledgeWall(t);
  if (!w) return null;
  const last = w.points[w.points.length - 1]!, end = t.locateOn(w.path, last.x, last.y, last.z).s;
  return (x: number, y: number, z: number) => {
    const l = t.locateOnFast(w.path, x, y, z), e = -l.offset - l.halfWidth, h = y - l.y;
    return l.s > 0.2 && l.s < end - 0.2 && e > -0.6 && e < 1.2 && h > 0.02 && h < 4.5;
  };
}

/** Dresses the collision wall along the outer edge of the Sky Ledge and seats spectators behind it. */
export function ledgeEdge(Y: Yard, t: Track, below: (x: number, z: number) => number) {
  const wall = ledgeWall(t);
  if (!wall) return;
  const pi = wall.path, P = wall.points, run = [0];
  for (let i = 1; i < P.length; i++) run.push(run[i - 1]! + Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.z - P[i - 1]!.z));
  const total = run[run.length - 1]!;
  // The wall's line every metre, with the direction away from the road.
  const line: { o: V; n: V }[] = [];
  for (let u = 0, i = 1; u <= Math.ceil(total); u++) {
    const m = Math.min(u, total);
    while (i < P.length - 1 && run[i]! < m) i++;
    const a = P[i - 1]!, b = P[i]!, len = Math.max(1e-6, run[i]! - run[i - 1]!), f = (m - run[i - 1]!) / len;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    line.push({ o: [mix(a.x, b.x, f), mix(a.y, b.y, f), mix(a.z, b.z, f)], n: [-dz, 0, dx] });
  }
  const edge = (s: number, d: number, h: number): V => {
    const u = clamp(s, 0, line.length - 1.001), i = Math.floor(u), f = u - i, A = line[i]!, B = line[i + 1]!;
    const at = (k: number) => mix(A.o[k]! + A.n[k]! * d, B.o[k]! + B.n[k]! * d, f);
    return [at(0), at(1) + h, at(2)];
  };
  const end = Math.min(LEDGE.s1, total);
  const c = edge(end / 2, 2, 0), drop = clamp(c[1] - below(c[0], c[2]), 1, 12);
  const strip = (a: number, b: number, d0: number): Strip => ({ L: b - a, dir: -1, at: (u, d, h) => edge(a + u, d0 + d, h), foot: () => -drop });
  const g = Y.g, R = Y.rng, st = strip(LEDGE.s0, end, 0), W = new Sweep(g, st), L = st.L;
  g.f = new Xf();
  // Precast blocks with joints, a few of them faced with boards.
  const blocks = (W: Sweep, L: number, first: number, tone: () => number) => {
    const n = Math.max(1, Math.round(L / 4)), w = L / n;
    for (let j = 0; j < n; j++) {
      const i = first + j, a = j * w + 0.02, b = a + w - 0.04;
      g.m(M.concrete, scaleHex(0x9c9a94, tone()));
      W.band(a, b, [0, -0.1], [0.01, 0.2], -1, 0, 0.65, 0.8, 4);
      W.band(a, b, [0.01, 0.2], [0.03, 0.9], -1, 0, 0.8, 1, 4);
      W.band(a, b, [0.03, 0.9], [0.08, 0.94], -0.5, 1, 1, 1, 4);
      W.band(a, b, [0.08, 0.94], [0.46, 0.94], 0, 1, 1, 1, 4);
      W.band(a, b, [0.46, 0.94], [0.52, -0.1], 1, 0, 1, 0.7, 4);
      if (i % 5 >= 1 && i % 5 < 4) W.prints('board', [0, 5, 3][Math.floor(i / 5) % 3]!, a + 0.3, b - 0.3, -0.01, 0.12, 0.86, 4, 0.2);
    }
    g.m(M.concrete, 0x6a6864); W.band(0, L, [0.05, -0.1], [0.08, 0.9], -1, 0, 0.7, 0.9);
    return n;
  };
  const n = blocks(W, L, 0, () => R.r(0.9, 1.05));
  // The rest of the wall, up to where it meets the main road's barrier.
  const tail = total - end, T = new Sweep(g, strip(end, total, 0));
  if (tail > 1) {
    blocks(T, tail, n, () => 1);
    g.m(S.asphalt, 0x5c5c5e); T.band(0, tail, [-0.2, 0.03], [0.6, 0.03], 0, 1);
    g.m(M['concrete-board'], 0x8a8882); T.band(0, tail, [0.6, -1.1], [0.6, 0.03], 1, 0, 0.6, 0.9);
  }
  g.m(M.concrete, 0xa8a6a0); W.end(0.02, 0, 0.5, -0.1, 0.92, 0.92, -1);
  if (tail > 1) T.end(tail - 0.02, 0, 0.5, -0.1, 0.92, 0.92, 1); else W.end(L - 0.02, 0, 0.5, -0.1, 0.92, 0.92, 1);
  // The deck that carries the wall, and its fascia.
  g.m(S.asphalt, 0x5c5c5e); W.band(0, L, [-0.2, 0.03], [1.3, 0.03], 0, 1);
  g.m(M['concrete-board'], 0x8a8882); W.band(0, L, [-0.2, -1.1], [-0.2, 0.03], -1, 0, 0.6, 0.9); W.band(0, L, [1.3, -1.1], [1.3, 0.03], 1, 0, 0.6, 0.9);
  for (let u = 4; u < L; u += 9) Y.lamp(st.at(u, -3, 4), 12, 12);
  // Rails over the gaps between terraces.
  let from = 0;
  LEDGE.terraces.forEach(([a, b], i) => {
    if (b > end) return;
    if (a - from > 0.5) W.rail(from, a, 1.2, 0.03, 1.05);
    from = b;
    const s0 = t.sampleAt(pi, a).mainS, s1 = t.sampleAt(pi, b).mainS;
    terrace(Y, strip(a, b, 1.1), s0, s1, -1, i + 1, 0.6);
  });
  if (L - from > 0.5) W.rail(from, L, 1.2, 0.03, 1.05);
}
