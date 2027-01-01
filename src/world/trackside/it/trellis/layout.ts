// Where the structures stand beside supertree-loop, after photographs of each stretch: the slatted shelter
// of the Canopy promenade and the moon gates and courts of the Chinese Garden.
import { COURTS, FRAMES, rel, type Frame } from '../../../lookdev/stretch/nature/plan';
import { add, lift, mix, mul, SCAN, type V } from '../garden/geo';
import type { Variant } from './gate';
import { mound } from './grow';
import { along, bed, canopy, marker, moonGate, plaza, planter, pond, seat, walk, type Run } from './kit';
import { dist, flat, frame, type F, type Piece, type World } from './site';

const PAVE: V = [0.8, 0.79, 0.77];

export function layout(W: World, v: Variant) {
  const more = v === 'sheltered';
  east(W, more); heritage(W, more);
}

/** Floor level with the feet of whoever stands there. */
function level(W: World, side: number, s0: number, s1: number, o = 2.5) {
  const n = Math.max(1, Math.ceil((s1 - s0) / 3)), ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, c = W.crowd(side, s - 3, s + 3, 8);
    ys.push(c.length ? Math.min(...c.map((q) => q.p[1])) : Math.max(W.on(s, side, o)[1], W.edge(s, side, 0)[1] - 0.3));
  }
  const sm = ys.map((_, i) => (ys[Math.max(0, i - 1)]! + ys[i]! * 2 + ys[Math.min(n, i + 1)]!) / 4);
  return (s: number) => { const f = Math.min(n - 1e-6, Math.max(0, ((s - s0) / (s1 - s0)) * n)), i = Math.floor(f); return sm[i]! + (sm[i + 1]! - sm[i]!) * (f - i); };
}

/** Planting along a run. */
function backing(S: Piece, r: Run, o: number, list: string[], o2: { gap?: number; k?: number; lit?: number; rows?: number; u0?: number; u1?: number; h?: number } = {}) {
  const R = S.R, gap = o2.gap ?? 1.3, u0 = o2.u0 ?? 0.3, u1 = o2.u1 ?? r.L;
  const at = (u: number, q: number, h = 0) => (o2.h !== undefined ? r.at(u, q, o2.h + h) : S.W.drop(r.at(u, q, 0), h));
  for (let row = 0; row < (o2.rows ?? 2); row++) for (let u = u0 + row * 0.6; u < u1; u += gap * R.r(0.8, 1.2)) {
    const name = R.next() < 0.8 ? list[Math.floor(u / 5 + row * 1.7) % list.length]! : R.pick(list);
    S.plant(name, at(u, o + row * 1.2 + R.r(-0.2, 0.3)), (o2.k ?? 1) * R.r(0.85, 1.2) * (1 + row * 0.15));
  }
  if (o2.lit) for (let u = u0 + 2; u < u1 - 1; u += 6) S.uplight(at(u, o - 0.7), at(u + 0.8, o + 0.8, 1.5), o2.lit, 6);
}

/** Frame on the highest ground around a spot. */
function stand(W: World, p: V, face: V, r = 3) {
  let y = W.ground(p[0], p[2], p[1]);
  for (const [a, b] of [[-r, -r], [r, -r], [r, r], [-r, r]] as const) y = Math.max(y, W.ground(p[0] + a, p[2] + b, y));
  return frame([p[0], y + 0.06, p[2]], face);
}

const POSES = ['cheer', 'clap', 'cheer', 'watch', 'photo', 'cheer', 'clap', 'watch'];
/** Spectators in rows under a run. */
function rows(S: Piece, r: Run, side: number, s0: number, u0: number, u1: number, os: number[], gap = 0.9) {
  os.forEach((o, i) => { for (let u = u0 + i * 0.4; u < u1; u += gap * S.R.r(0.8, 1.3)) {
    if (S.R.next() < 0.1 + i * 0.15) continue;
    const p = r.at(u, o + S.R.r(-0.15, 0.15), 0);
    if (!S.W.busy(p, 0.55)) S.W.person(p, S.W.face(s0 + u, side, 0.4), S.R.pick(POSES), S.R);
  } });
}

// ---------------------------------------------------------------- Canopy promenade
function east(W: World, more: boolean) {
  const green = ['shrub', 'ginger', 'philo', 'gold', 'shrub', 'alo'];
  // The shelter stands behind the planted edge, from the end of the east path over the bay at the fork.
  const s0 = more ? 451 : 450, s1 = more ? 482 : 480, o0 = 1.7, o1 = more ? 8.2 : 9.0, y0 = level(W, 1, s0, s1), y = (s: number) => y0(s) + 0.03;
  const S = W.piece('canopy', y((s0 + s1) / 2)), r = along(S, 1, s0, s1, y);
  W.clear(W.strip(1, s0 - 1, s1 + 1, 1.6, o1 + 1.2), S.floor, { trees: true, back: 7 });
  W.clear(W.strip(1, s0 - 0.5, 474.5, 1.5, o1 + 1), S.floor, { edge: true, low: false });
  W.clear(W.strip(1, s0 - 6, s0, 0.5, 6), S.floor, { edge: true, low: false, low0: 1.8 });
  S.deck(1, s0, s1, o0, o1, y, SCAN.setts, PAVE, 0.8);
  if (!more) canopy(S, r, o0 - 0.3, o1 + 0.2, 4.7, { long: true, sign: 2, pitch: -0.8, cols: [o0 + 1.5, o1 - 1.3], bay: 6.5, pits: [12, 23], slat: [0.25, 0.18, 0.13], girder: [0.12, 0.12, 0.13], light: [1.02, 1.0, 0.96], k: 1.05 });
  else canopy(S, r, o0 - 0.2, o1 + 0.2, 4.6, { sign: 4, pitch: -0.7, cols: [o0 + 1.1, o1 - 0.9], pits: [10, 20], k: 1.1 });
  rows(S, r, 1, s0, 7, 474 - s0, more ? [3.7, 4.6] : [4.3, 5.3], more ? 1.2 : 1.7);
  for (const u of [6.5, 17]) seat(S, r.at(u, o1 - 0.9, 0), mul(r.out(u), -1), 2.2, 0.6);
  // Raised planters close the back, as on the promenade.
  for (let u = 1; u + 6 < r.L; u += 10) {
    planter(S, r, u, u + 7, o1 + 0.1, o1 + 1.6, 0.5);
    backing(S, r, o1 + 0.8, ['fern', 'cycad', 'strap', 'gold'], { u0: u + 0.6, u1: u + 6.5, rows: 1, gap: 1.1, k: 0.9, h: 0.45, lit: 0.7 });
  }
  backing(S, r, o1 + 2.4, green, { lit: 0.8, k: 1.3 });
  for (let u = 3; u < r.L; u += 8) W.grow(u % 16 === 3 ? 'livistona' : 'cane', W.drop(r.at(u, o1 + 4.5, 0)), 0.95, u % 16 === 3 ? 0.9 : 0);
}

// ---------------------------------------------------------------- heritage gardens
const quad = (Fr: Frame, f0: number, f1: number, r0: number, r1: number) => [rel(Fr, f0, r0), rel(Fr, f1, r0), rel(Fr, f1, r1), rel(Fr, f0, r1)];
const local = (L: F, q: V): [number, number] => { const dx = q[0] - L.o[0], dz = q[2] - L.o[2]; return [dx * L.x[0] + dz * L.x[2], dx * L.z[0] + dz * L.z[2]]; };
const turn = (L: F) => Math.atan2(L.x[2], L.x[0]);
const CONC: V = [0.8, 0.79, 0.76];

/** Scholar rock lit from the front. */
function rock(S: Piece, p: V, from: V, name = 'scholar0', k = 1, lit = 1) {
  S.W.borrow(name, lift(p, -0.1), k);
  if (!lit) return;
  const h = (name === 'scholar0' ? 4 : 3) * k, f = add(p, flat(p, from), 2.4);
  S.W.spill.push({ pos: lift(f, 0.3), to: lift(p, h * 0.55), strength: 2.0 * lit, range: 9, cone: 0.6 });
  S.lamp(lift(f, 0.3), lift(p, h * 0.4), 0.4, 6);
}

/** Clipped mound in a mulched bed. */
function clipped(S: Piece, p: V, s: number, kind = 'murraya') {
  bed(S, p, s * 1.35, s * 1.15, S.R.r(0, 3), 0.06);
  mound(S, lift(p, 0.14), s, s * 0.72, kind);
}

/** Paved approach from the edge of the path. Returns a test for points on it. */
function approach(S: Piece, from: V, to: V, half = 1.8, code: number = SCAN.concrete, c: V = CONC) {
  const m = Math.max(2, Math.round(dist(from, to) / 1.2));
  walk(S, Array.from({ length: m + 1 }, (_, i) => mix(from, to, i / m)), half, code, c, 0.8);
  S.W.clear(S.W.wedge(from, to, half + 0.8, half + 0.5), to[1], { trees: true, edge: true, props: true });
  S.lamp(lift(mix(from, to, 0.5), 5), mix(from, to, 0.5), 0.5, 9, { cone: 0.4 });
  const dx = to[0] - from[0], dz = to[2] - from[2];
  return (q: V) => { const t = Math.max(0, Math.min(1, ((q[0] - from[0]) * dx + (q[2] - from[2]) * dz) / (dx * dx + dz * dz))); return dist(q, mix(from, to, t)) < half + 0.3; };
}

interface Court { near: number; from?: V; depth?: number; far?: number; close?: number; light?: number; front?: number; bamboo?: boolean; green?: number; eye?: V }

/** Moon gate with a paved forecourt and a court of bamboo, scholar rocks and clipped mounds behind. `near` is the side (+1 or -1 in x) toward the path. */
function gateCourt(W: World, name: string, L: F, k: number, o: Court) {
  const S = W.piece(name, L.o[1]), R = S.R, D = o.depth ?? 10, n = o.near, far = o.far ?? 1.5, close = o.close ?? 0.4, F0 = o.front ?? 3.5;
  const w = 4.2 * k, X = (x: number) => x * n, rot = turn(L);
  S.ambient = 0.45;
  const x0 = -w - (n < 0 ? close : far), x1 = w + (n > 0 ? close : far), cx = (x0 + x1) / 2, hw = (x1 - x0) / 2;
  W.clear(W.rect(L, x0 - 1.8, x1 + 1.8, -D - 1, 2.5), L.o[1], { trees: true, edge: true, props: true });
  const G = moonGate(S, L, k, { left: n < 0 ? close : far, right: n > 0 ? close : far, light: o.light, green: o.green ?? -n });
  plaza(S, L, cx, -D / 2 + 0.3, hw + 0.3, D / 2 + 0.6);
  plaza(S, L, 0, F0 * 0.55, 3.4 * k, F0 * 0.75 + 0.6, { code: SCAN.concrete, c: CONC, bands: false, y: 0.015, wob: 0.05 });
  const onWay = o.from ? approach(S, o.from, L(0, 0, F0 * 0.8)) : () => false;
  // Through the opening: an open walk past clipped mounds to a lit group of scholar rocks.
  const [ex, ez] = o.eye ? local(L, o.eye) : [0, 10], back = D - 2.4, pc = L((-ex / ez) * back - X(0.1), 0, -back);
  pond(S, pc, 2.0, 1.3, rot);
  rock(S, pc, L.o, 'scholar0', 0.8, 1.2); rock(S, add(pc, L.x, 1.3 * n), L.o, 'scholar1', 0.7, 0.6);
  S.lamp(L(0, 6, -D * 0.5), L(0, 0, -D * 0.55), 1.1, 10, { cone: 0.45 });
  S.lamp(L(0, 5, F0 + 2), L(0, 0, F0 * 0.6), 0.45, 9, { cone: 0.5, hard: 1 });
  for (const [x, z, s] of [[-2.6, -2.8, 0.85], [-3.5, -5.0, 1.05], [-1.9, -D + 1.8, 0.85], [3.3, -2.8, 0.85], [-0.9, -D + 0.9, 0.7]] as const) clipped(S, L(X(x), 0, z), s, R.next() < 0.3 ? 'duranta' : 'murraya');
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI * (0.05 + (0.9 * i) / 16), x = cx + Math.cos(a) * (hw + 1.0), p = W.drop(L(x, 0, -D / 2 - Math.sin(a) * (D / 2 + 1.3)));
    S.plant(i % 4 === 1 ? 'hedge' : i % 4 === 3 ? 'gold' : 'shrub', p, R.r(1.2, 1.6));
  }
  for (const sg of [-1, 1]) S.uplight(L(cx + sg * 2, 0, -D + 1.2), L(cx + sg * 2.6, 1.6, -D - 1.2), 0.7, 6, { show: false });
  if (o.bamboo !== false) W.grow('bamboo', W.drop(L(X(-w - far - 1.6), 0, -2.6)), 0.85, 0.8);
  for (const sg of [-1, 1]) for (let i = 0; i < 4; i++) {
    const x = sg * (3.1 * k + i * 0.85), p = W.drop(L(x, 0, 0.9 + (i % 2) * 0.5 - 0.035 * x * x));
    if (i % 2 === 0) mound(S, p, 0.6, 0.42); else S.plant(i === 1 ? 'grass' : 'fern', p, 1.0);
  }
  const e = n > 0 ? G.xl + 0.2 : G.xr - 0.2;
  S.plant('shrub', W.drop(L(e - n * 0.6, 0, -0.035 * e * e - 0.6)), 1.5);
  S.plant('shrub', W.drop(L(e - n * 0.2, 0, -0.035 * e * e + 0.6)), 1.1);
  /** Whether a point lies on the paving in front. */
  const paved = (q: V) => { const [x, z] = local(L, q); return Math.hypot(x / (3.6 * k), (z - F0 * 0.55) / (F0 * 0.75 + 0.9)) < 1 || onWay(q); };
  return { S, paved };
}

/** Beds along one side of the path, leaving the paving clear. */
function beds(S: Piece, side: number, s0: number, s1: number, o0: (s: number) => number, o1: number, list: string[], skip: (q: V) => boolean, gap = 0.85) {
  for (let s = s0; s < s1; s += gap * 1.3) for (let o = o0(s); o < o1; o += gap) {
    const q = S.W.on(s + S.R.r(-0.4, 0.4), side, o + S.R.r(-0.25, 0.25));
    if (skip(q) || S.W.busy(q, 0.7)) continue;
    S.plant(list[Math.floor(s / 3.5 + o / 2.2) % list.length]!, q, S.R.r(0.9, 1.25) * (o > 5 ? 1.2 : 1));
  }
}

function heritage(W: World, more: boolean) {
  const cam = W.at(1203, 0);
  // The gate on the inside of the bend, reached through the gap between two pens and kept low under the Supertrees.
  {
    const p = W.on(1230, 1, 7.8), L = stand(W, p, flat(p, add(cam, W.out(1220, 1), -6)));
    W.clear(quad(FRAMES.path, 24, 34, -4, 10), L.o[1], { props: true, trees: true });
    W.clear(W.strip(1, 1212, 1244, 3.2, 15), L.o[1], { trees: true, props: true, low: false });
    W.clear(W.strip(1, 1213, 1230, 0.3, 12), L.o[1], { trees: true, props: true, edge: true });
    W.clear(W.strip(1, 1229, 1243, 2.6, 12), L.o[1], { edge: true });
    // The feather flag at the end of the near pen would stand across the gate.
    W.clear(W.strip(1, 1209.5, 1214, -0.5, 2.4), L.o[1], { props: true, flag: true, low: false, low0: 1.15 });
    const from = W.edge(1224, 1, 0.2, 0.03);
    const { paved } = gateCourt(W, 'gate-a', L, more ? 1.0 : 0.92, { near: 1, from, depth: 9, far: more ? 2.6 : 1.6, close: 0.3, green: more ? 2 : -1, bamboo: more, eye: cam });
    const S = W.piece('gate-a-beds', L.o[1]);
    beds(S, 1, 1212, 1244, (s) => (s > 1229 ? 2.9 : 0.7), 12, ['fern', 'grass', 'cover', 'goldgrass', 'strap'], (q) => { const [x, z] = local(L, q); return (z < 0.7 && x > -8 && x < 6) || paved(q); });
    for (const [s, o, k] of [[1216.5, 3.2, 0.9], [1219.5, 6.5, 1.0], [1218.5, 10, 1.1], [1228.6, 2.2, 0.6]] as const) mound(S, W.on(s, 1, o), k, k * 0.7);
    for (const [s, o] of [[1215.5, 1.2], [1220.5, 4.2], [1227.8, 0.9], [1234, 3.2], [1217, 8]] as const) S.uplight(W.on(s, 1, o), W.on(s + 1.5, 1, o + 2, 0.8), 0.75, 6);
    // A waist-high marker takes the place of the wayfinding board that stood across the gate.
    marker(S, W.on(1219.6, 1, 1.5), W.face(1220, 1, 0.6), 4);
  }

  // Second court inside the bend, in place of the old wall.
  {
    const C = COURTS.west, eye = W.at(1257, 0), p = W.on(1282, 1, 8.4), G = stand(W, p, flat(p, add(eye, W.out(1262, 1), 3)));
    W.clear(quad(C, -3, 7, -11, 11), G.o[1], { props: true, trees: true });
    W.clear(W.strip(1, 1264, 1272, 12, 18), G.o[1], { trees: true, low: false });
    W.clear(W.strip(1, 1268, 1281, 0.3, 10), G.o[1], { trees: true, props: true, edge: true });
    W.clear(W.strip(1, 1265, 1269, -0.5, 2.4), G.o[1], { props: true, flag: true, low: false, low0: 1.15 });
    const from = W.edge(1273, 1, 0.2, 0.03);
    const { S, paved } = gateCourt(W, 'gate-w', G, more ? 1.1 : 1.05, { near: 1, from, depth: 8, far: more ? 3.0 : 2.0, close: more ? 1.0 : 0.6, front: 3.0, green: more ? 2 : -1, light: 1.15, eye });
    beds(S, 1, 1268, 1284, () => 0.6, 10, ['grass', 'fern', 'cover', 'goldgrass'], (z) => local(G, z)[1] < 0.7 || paved(z), 0.75);
    for (let s = 1274; s < 1282; s += 0.7) { const q = W.on(s, 1, 1.0 + S.R.r(0, 0.8)); if (!paved(q) && !W.busy(q, 0.5)) S.plant(S.R.pick(['fern', 'strap', 'grass']), q, 1.1); }
    rock(S, G(-5.2, 0, 2.8), eye, 'scholar1', 0.95, 0.8);
    for (const [x, z, k] of [[4.0, 3.6, 0.85], [5.2, 2.4, 1.0], [-3.9, 4.2, 0.8]] as const) {
      const q = W.drop(G(x, 0, z));
      if (!paved(q) && W.locate(q).outside > 1.5) mound(S, q, k, k * 0.7);
    }
    S.uplight(W.drop(G(3.6, 0, 5.4)), W.drop(G(4.6, 0, 3.0), 0.8), 0.7, 6);
    // Golden bamboo beside the gate, as in the photographs.
    W.grow('bamboo', W.drop(G(5.4, 0, -5.5)), 0.85, 1.0);
  }
}
