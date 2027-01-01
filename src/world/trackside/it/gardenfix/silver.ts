// The Silver Garden verge: a low kerb, grey path bollards, open lawn and curving beds of low planting
// under the palms. Spectators stand on the lawn behind a planted strip.
import type { CrowdSpot } from '../../../crowds/api';
import { fbm } from '../../../lookdev/stretch/nature/site';
import type { Glow, Tree } from '../../../lookdev/trials/garden-a/span';
import { add, clamp, Geo, lift, mix, mul, norm, Rng, SCAN, type Lamp, type V } from '../garden/geo';
import { bench, endCap, LEAFY, M, P, sweep, WARM, type St } from '../garden/kit';
import type { Steps } from '../itperf/steps';
import { bed, BUFF, edging, grate, GREY, kerb, lectern, mulchRing, openRail, pathBollard, raceBoard, soil, stake, type Bed, type Flora } from './forms';

export type Fix = 'lawn' | 'rail';
export const NONE = 0, OPEN = 1, CROWD = 2, LOW = 3, BAY = 4;

export interface Chunk { near: Geo; far: Geo }
export interface Edge {
  fix: Fix; side: number; s0: number;
  cells: { kind: number; room: number; front: number; st: St }[];
  bays: [number, number, number][];
  kept: { i: number; o: number }[];
  posts: Set<number>;
  trees: Tree[];
  flora: Flora;
  chunk(s: number): Chunk;
  plant(c: Chunk, name: string, p: V, k: number, top?: number): void;
  lamp(p: V, I: number, r: number, o?: Partial<Lamp>): void;
  glows: Glow[];
  spots: CrowdSpot[];
  ground(x: number, z: number, y: number): number;
  nearTrunk(p: V, r: number): boolean;
  blocked(p: V): boolean;
  board(i: number, a: number, b: number): boolean;
  take(s0: number, s1: number, depth: number, kind: number): void;
}

const POSES = ['cheer', 'clap', 'cheer', 'watch', 'photo', 'cheer', 'clap', 'watch'];

export function* silverEdge(E: Edge): Steps {
  const { cells, side, s0, flora, fix } = E, N = cells.length, left = side > 0, railed = fix === 'rail';
  const R = new Rng(left ? 7301 : 4127);
  const both = (c: Chunk, f: (g: Geo, far: boolean, r: Rng) => void) => { const seed = Math.floor(R.next() * 1e6) + 1; f(c.near, false, new Rng(seed)); f(c.far, true, new Rng(seed)); };
  const cell = (i: number) => cells[clamp(Math.round(i), 0, N - 1)];
  /** Point `i` metres along this edge and `o` out, `h` above the ground. */
  const map = (i: number, o: number, h = 0): V => {
    const j = clamp(Math.floor(i), 0, N - 2), t = clamp(i - j), a = cells[j].st, b = cells[j + 1].st;
    return mix(P(a, o, a.g(o) + h), P(b, o, b.g(o) + h), t);
  };
  const facing = (q: St, k = 0.7) => norm(add(mul(q.f, -1), q.out, -k));
  const stations = (a: number, b: number, step: number) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, k) => cells[Math.round(a + ((b - a) * k) / n)].st); };
  const light = (c: Chunk, p: V, to: V, I = 4, r = 4.5) => {
    const d = norm([to[0] - p[0], to[1] - p[1], to[2] - p[2]]);
    stake(c.near, p, d);
    E.lamp(add(lift(p, 0.3), d, 0.25), I, r, { c: LEAFY, dir: d, cone: 0.35, soft: 1.2 });
  };

  // Where the ground lies well below the road, a level planted terrace carries the verge.
  const sunk = cells.map((c) => c.st.g(2) < -0.35);
  const busy = new Array<number>(N).fill(99);
  for (const [a, b] of E.bays) for (let i = a; i < b; i++) busy[i] = 0;
  for (const e of E.kept) busy[e.i] = Math.min(busy[e.i], e.o);
  const clearOf = (i: number, r: number) => { for (let d = -r; d <= r; d++) if (busy[Math.round(i) + d] < 99) return false; return true; };

  // ---- continuous kerb
  const KH = 0.12, KW = 0.42;
  for (let i = 0; i < N;) {
    if (!cells[i].kind) { i++; continue; }
    yield;
    let j = i; while (j < N && cells[j].kind && j - i < 24) j++;
    const a = i, b = Math.min(N - 1, cells[j]?.kind ? j : j - 1);
    if (b - a >= 2) {
      const c = E.chunk(s0 + (a + b) / 2), st = stations(a, b, 2);
      both(c, (g, far, r) => {
        kerb(g, r, st, 0.02, KW, KH, BUFF, far, -2.2);
        if (!far) for (let k = 3; k < st.length - 1; k += 6) grate(g, st[k], 0.1, KH, 0.8, 0.26);
      });
    }
    i = j;
  }

  // ---- bollards in a steady rhythm, staggered across the path
  const pitch = 7, bollards: number[] = [];
  for (let i = left ? 3 : 6; i < N - 1; i += pitch) {
    let k = i;
    if (E.posts.has(k) || [...E.posts].some((p) => k >= p - 1 && k < p + 4)) k = i + 4;
    const c0 = cells[k]; if (!c0?.kind || E.board(k, -2, 5)) continue;
    const q = c0.st, c = E.chunk(s0 + k), o = 0.75, p = P(q, o, Math.max(q.g(o), 0)), f = facing(q, 1.0);
    both(c, (g, far) => pathBollard(g, p, f, GREY, far));
    E.lamp(add(lift(p, 0.72), f, 0.35), 1.8, 4, { soft: 0.9, hard: 0.6 });
    E.glows.push({ p: add(lift(p, 0.72), f, 0.12), size: 0.3, k: 0.45, c: WARM });
    bollards.push(k);
  }
  const byBollard = (i: number, o: number) => o < 1.4 && bollards.some((b) => Math.abs(b - i) < 0.7);

  // ---- beds
  const kindsL = ['green', 'wine', 'white', 'deep', 'lime'], kindsR = ['deep', 'green', 'lime'];
  const makeBed = (a: number, L: number, front: number, depth: number, h: number, kinds: string[], edge: string[], opts: { rim?: boolean; accent?: string[]; wave?: number } = {}) => {
    const c = E.chunk(s0 + a + L / 2), ph = R.r(0, 40), wave = opts.wave ?? 0.5;
    const B: Bed = bed(L, (d, o) => map(a + d, o), (u) => front + wave * 0.5 * (fbm(u * L * 0.12 + ph, 3.1) - 0.3), (u) => depth * (0.8 + 0.5 * fbm(u * L * 0.15 + ph, 7.7)), Math.min(2.2, depth));
    const rim = opts.rim ? 0.28 : 0, base = rim ? 0.24 : 0.08;
    both(c, (g, far, r) => {
      if (rim) edging(g, r, B.outline(), rim, mul(BUFF, 0.95), far);
      soil(g, B, base, 0.12, far);
      flora.mass(g, r, B, base, h, kinds, far, 0.22, 0.98);
    });
    for (let d = 0.4; d < L - 0.3; d += 0.55) {
      const u = d / L, p = lift(B.at(u, R.r(0.05, 0.25)), base);
      if (!byBollard(a + d, front)) E.plant(c, edge[Math.floor(d / 3 + ph) % edge.length], p, R.r(0.8, 1.15));
    }
    if (opts.accent) for (let d = R.r(1.2, 2.5); d < L - 1.0; d += R.r(2.8, 4.5)) {
      const p = lift(B.at(d / L, R.r(0.55, 0.75)), base);
      if (!E.nearTrunk(p, 1.2)) E.plant(c, R.pick(opts.accent), p, R.r(0.85, 1.1), p[1] + 1.7);
    }
    for (let d = R.r(1.5, 3); d < L - 1; d += R.r(5, 7.5)) light(c, B.at(d / L, 0.02), lift(B.at(Math.min(1, (d + 1.2) / L), 0.7), 0.9), 6, 5.5);
    return B;
  };

  // ---- spectators on the lawn
  for (const [bi, [a, b, n]] of E.bays.entries()) {
    yield;
    const L = b - a, c = E.chunk(s0 + a + L / 2), cs = cells.slice(a, b), room = Math.min(...cs.map((q) => q.room)), depth = Math.min(room, 4.8);
    const deck = sunk.slice(a, b).some(Boolean);
    const front = railed ? 1.7 : 2.2;
    if (deck) {
      const st = stations(a, Math.min(N - 1, b), 2);
      both(c, (g) => {
        g.use(SCAN.grass, [0.9, 1.0, 0.85]); sweep(g, st, [[0.3, 0.06, 0.9], [depth, 0.06, 0.8]], 0.5);
        g.use(M.concrete, mul(BUFF, 0.7), 0.1); sweep(g, st, [[depth, 0.06, 0.7], [depth, -2.8, 0.4]]);
        endCap(g, st[0], 0.3, depth, -2.8, 0.06, -1); endCap(g, st[st.length - 1], 0.3, depth, -2.8, 0.06, 1);
      });
    } else if (railed) {
      const st = stations(a, Math.min(N - 1, b), 2.4);
      both(c, (g, far) => openRail(g, st, 1.15, (q) => q.g(1.15), far));
      for (let d = 0.4; d < L - 0.3; d += 0.7) if (!byBollard(a + d, 0.8)) E.plant(c, left ? 'liriope' : 'dianella', map(a + d, 0.85), R.r(0.65, 0.85));
    } else {
      // A narrow strip of low strappy planting between the kerb and the people.
      const B = bed(L + 2, (d, o) => map(a - 1 + d, o), () => 0.95, () => 0.9, 0.9);
      both(c, (g, far, r) => { soil(g, B, 0.06, 0.05, far); if (left) flora.mass(g, r, B, 0.05, 0.38, ['wine', 'green', 'lime'], far, 0.2, 0.95); });
      for (let d = 0.4; d < L + 1.7; d += left ? 0.9 : 0.5) if (!byBollard(a - 1 + d, 1.2)) E.plant(c, left ? 'liriope' : Math.floor(d / 4) % 2 ? 'dianella' : 'sedge', lift(B.at(d / (L + 2), left ? 0.15 : R.r(0.2, 0.8)), 0.06), R.r(0.75, 1.0));
    }
    if (railed && L >= 9 && bi % 2 === 0) {
      const q = cell(a + 2).st, p = map(a + 2.2, 1.25);
      both(c, (g) => raceBoard(g, p, facing(q, 2.5), bi));
    }
    // The same number of people as before, spread a little along the lawn.
    let placed = 0;
    const spread = deck ? 0 : 0.8, A0 = a - spread + 0.4, A1 = b + spread - 0.6, per = Math.max(3, Math.ceil(n / 2.2)), step = clamp((A1 - A0) / per, 0.6, 1.6);
    for (let row = 0; row < 7 && placed < n; row++) for (let d = A0 + (row % 2) * 0.35 + R.r(0, 0.3); d < A1 && placed < n; d += step * R.r(0.8, 1.25)) {
      const q = cell(d).st, o = Math.min(depth - 0.4, (deck ? 1.1 : front) + row * 0.8) + R.r(-0.15, 0.3);
      const p = map(d, o); if (deck) p[1] = Math.max(p[1], q.o[1] + 0.06);
      if (E.nearTrunk(p, 0.7)) continue;
      const aim = add(P(q, -6, 0), q.f, -5);
      E.spots.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(p[0] - aim[0], p[2] - aim[2]) + R.r(-0.3, 0.3), pose: R.pick(POSES) }); placed++;
    }
    for (let d = 2; d < L; d += 5) E.lamp(P(cell(a + d).st, 0.2, 1.2), 1.1, 3.5, { hard: 0.6 });
    // Planting behind the group, under the palms.
    if (!deck && room > 5.5 && (left || bi % 2 === 0)) {
      const back = Math.max(4.6, front + Math.ceil(n / per) * 0.8 + 1.0);
      if (!E.blocked(map(a + L / 2, back + 2))) makeBed(a, L, back, 1.8, 1.0, left ? kindsL : kindsR, ['crinum', 'dianella'], { accent: left ? ['crinum', 'cycad'] : ['agave', 'crinum'], wave: 0.4 });
    }
    E.take(s0 + a, s0 + b, deck ? depth : 1.8, deck ? OPEN : LOW);
  }

  // ---- stretches between the groups
  let nGap = 0;
  for (let i = 0; i < N;) {
    const free = (k: number) => cells[k].kind === OPEN || cells[k].kind === LOW;
    if (!free(i)) { i++; continue; }
    let j = i; while (j < N && free(j) && j - i < 22) j++;
    const a = i, b = j, L = b - a; i = j;
    if (L < 3) continue;
    yield;
    const room = Math.min(...cells.slice(a, b).map((q) => q.room)), c = E.chunk(s0 + a + L / 2), idx = nGap++;
    E.take(s0 + a, s0 + b, Math.min(room, 5.2) + 0.5, OPEN);
    const stood = E.kept.filter((e) => e.i >= a - 2 && e.i < b + 2);
    const boarded = E.board(a, 0, L + 4);
    if (sunk.slice(a, b).some(Boolean)) continue;
    let from = a + 0.8;
    const to = b - 0.8;
    const post = [...E.posts].find((p) => p >= a - 2 && p < b);
    if (post !== undefined && L >= 6) {
      const q = cell(post + 1.5).st, p = map(post + 1.5, 1.7), f = facing(q, 0.5);
      both(c, (g) => lectern(g, p, f, 3, 5 + (idx % 2)));
      E.lamp(add(lift(p, 1.3), f, 0.9), 1.0, 3.5, { c: [0.95, 0.97, 1.05] });
      for (let k = 0; k < 7; k++) E.plant(c, left ? 'ballW' : 'dianella', map(post + 0.2 + k * 0.45, 2.5 + (k % 2) * 0.5), R.r(0.8, 1.0));
      from = Math.max(from, post + 3.4);
    }
    const span = to - from;
    if (span < 2.5) continue;

    if (stood.length || boarded) {
      // Low cover in front of whoever stands here, and nothing tall before a corner board.
      const lim = Math.min(3.2, ...stood.map((e) => e.o - 0.6));
      if (span > 3) makeBed(from, span, 1.05, clamp(lim - 1.1, 0.9, 2.0), 0.45, left ? kindsL : kindsR, ['liriope', 'dianella'], { wave: 0.2, rim: railed });
      const back = Math.max(4.5, ...stood.map((e) => e.o + 1.3));
      if (!boarded && back < 7 && span > 4) makeBed(from, span, back, 2.0, 0.9, left ? kindsL : kindsR, ['crinum', 'dianella'], { accent: ['crinum', 'cycad'] });
      continue;
    }

    const D = Math.min(room - 1.2, 3.6);
    if (left) {
      // Curving beds of low shrubs and burgundy cover behind a ribbon of lawn.
      makeBed(from, span, 1.1, D, 1.0, kindsL, ['liriope', 'coverr', 'dianella'], { rim: railed, accent: ['crinum', 'flax', 'cycad'], wave: 0.6 });
    } else if (idx % 3 === 1 && span > 5) {
      // A bench on a small pad, backed by planting.
      const m = from + Math.min(span / 2, 3), q = cell(m).st, p = map(m, 1.9);
      both(c, (g, _f, r) => { g.use(M.cast, mul(BUFF, 0.85), 0.1).box(lift(p, -0.3), q.f, 3.2, 0.36, 1.6, { ch: 0.02 }); bench(g, r, lift(p, 0.06), mul(q.out, -1)); });
      E.lamp(lift(map(m, 0.8), 1.4), 0.9, 3.5);
      makeBed(from, span, 3.0, Math.max(1.2, Math.min(2.2, room - 3)), 0.85, ['green', 'white', 'deep'], ['dianella'], { wave: 0.3 });
    } else {
      // Open lawn with loose clumps of strappy grass and one island of planting set back.
      for (let d = from + R.r(0, 1); d < to; d += R.r(1.4, 2.6)) {
        const o = R.r(1.3, 2.4), n = 2 + Math.floor(R.next() * 3), kind = R.pick(['sedge', 'dianella', 'crinum']);
        for (let k = 0; k < n; k++) E.plant(c, kind, map(d + R.r(-0.6, 0.6), o + R.r(-0.3, 0.4)), R.r(0.8, 1.2));
      }
      if (span > 4) makeBed(from + 0.5, span - 1, 2.8, Math.max(1.4, Math.min(2.6, room - 2.8)), 0.8, kindsR, ['dianella', 'sedge'], { accent: ['agave', 'crinum'], wave: 0.8 });
    }
  }

  // ---- mulched circles and stake lights at the palms
  let last = -99;
  for (const t of E.trees.filter((q) => q.side === side && q.s > s0 + 2 && q.s < s0 + N - 2 && q.out > 2.5 && q.out < 9 && q.kind !== 'shrub').sort((p, q) => p.s - q.s)) {
    const i = t.s - s0; if (!cell(i).kind || sunk[clamp(Math.round(i), 0, N - 1)]) continue;
    const c = E.chunk(t.s), ph = R.r(0, 6), gr = (x: number, z: number) => E.ground(x, z, t.p[1]);
    if (E.blocked(t.p)) continue;
    yield;
    both(c, (g, far) => mulchRing(g, t.p, Math.min(1.5, t.out - 1.2), gr, far, ph));
    if (clearOf(i, 2)) for (let k = 0; k < 5; k++) { const a = ph + k * 1.26; const x = t.p[0] + Math.cos(a) * 0.9, z = t.p[2] + Math.sin(a) * 0.9; E.plant(c, left ? 'liriope' : 'dianella', [x, gr(x, z) + 0.05, z], R.r(0.8, 1.1)); }
    if (t.s - last > 9) {
      last = t.s;
      const q = cell(i).st, p = add(add(t.p, q.out, -1.6), q.f, -0.8); p[1] = gr(p[0], p[2]);
      light(c, p, lift(t.p, 1.2), 4, 4);
    }
  }
}
