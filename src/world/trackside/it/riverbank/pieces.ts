// Larger set pieces fitted to single photographs of the river banks.
import { add, Bank, Fr, lift, M, norm, rng, sub4, TOP, UP, WATER, type Strip, type V } from './kit';
import { buoy, COPING, COURSE, FOOT, lifeRing, person, PLASTER, railLine, RUBBLE, RUBBLE2, SEAT, seatRow, STRING, tyres, WHITE, type Site } from './parts';
import { T } from './rects';

const LO = FOOT - TOP;
const DROP = TOP - (WATER + 0.45);
const POSES = ['watch', 'cheer', 'clap', 'photo', 'lean', 'talk'] as const;

/** Onlookers spread over a patch of deck. */
export function crowd(S: Site, f: Fr, x0: number, x1: number, z0: number, z1: number, n: number, y = 0.1, seed = 1, face: V = f.out) {
  const R = rng(seed * 31 + x0);
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + R.r(0.2, 0.8))) / n;
    person(S, f.p(x, y, R.r(z0, z1)), norm(add(face, f.x, R.r(-0.5, 0.5))), R.pick(POSES));
  }
}

/** Masonry mass with a dark coping and a pale string course. */
function mass(S: Site, f: Fr, x0: number, x1: number, z0: number, z1: number, strip: Strip, y = 0.1, course = true) {
  const g = S.g;
  g.ink(0xffffff, S.tone, 0.9); g.block(f, x0, LO, z0, x1, y - 0.26, z1, strip, f.o[0], 0.85, 1, 2, LO);
  g.ink(0xffffff, 1.0, 0.85); g.block(f, x0 - 0.12, y - 0.26, z0 - 0.12, x1 + 0.12, y, z1, COPING, 0, 0.8, 1.1, 2, y - 0.36);
  g.use(M.deck, 0x55534f, 0.85);
  g.q(f.p(x0 - 0.12, y - 0.26, z0 - 0.12), f.p(x1 + 0.12, y - 0.26, z0 - 0.12), f.p(x1 + 0.12, y - 0.26, z1), f.p(x0 - 0.12, y - 0.26, z1), [0, -1, 0], 0.5);
  if (course) {
    g.ink(0xffffff, 1.0, 0.85); g.block(f, x0 - 0.07, y - 0.7, z0 - 0.07, x1 + 0.07, y - 0.44, z1, STRING, 0, 0.9, 1.08, 2, y - 0.8);
  }
}

export interface FlightOpts { dir: number; x: number; z0: number; z1: number; run?: number; foot?: number; strip?: Strip; rail?: number; heavy?: boolean; inner?: boolean; tread?: number; y?: number; drop?: number}

/** Flight of steps leaving x in direction `dir`, between depths z0 (river side) and z1. Returns the x of its far end. */
export function flight(S: Site, f: Fr, o: FlightOpts): number {
  const g = S.g, run = o.run ?? 5.4, foot = o.foot ?? 3, n = 13, go = run / n, y0 = o.y ?? 0.1, drop = o.drop ?? DROP, strip = o.strip ?? RUBBLE2;
  const X = (a: number, b: number): [number, number] => (o.dir > 0 ? [o.x + a, o.x + b] : [o.x - b, o.x - a]);
  for (let i = 1; i <= n; i++) {
    const [a, b] = X((i - 1) * go, i === n ? run + foot : i * go), y = y0 - (drop * i) / n;
    g.ink(0xffffff, S.tone * 0.9, 0.9); g.block(f, a, LO, o.z0, b, y - 0.1, o.z1, strip, i * 0.7, 0.8, 1, 2, LO);
    g.use(M.deck, o.tread ?? 0xa8a398, 0.85, 0.95 + (i % 3) * 0.05);
    g.box(f, a - 0.03, y - 0.12, o.z0 - 0.05, b + 0.03, y, o.z1, 0.85, 1.1, 2);
  }
  const P = (a: number, y: number, z: number) => f.p(o.x + a * o.dir, y, z);
  const col = o.rail ?? WHITE;
  railLine(S, P(0, y0, o.z0 + 0.15), P(run, y0 - drop, o.z0 + 0.15), col, 1.0, o.heavy);
  if (o.inner) railLine(S, P(0, y0, o.z1 - 0.15), P(run, y0 - drop, o.z1 - 0.15), col, 1.0, o.heavy);
  return o.x + o.dir * (run + foot);
}

function bollard(S: Site, p: V) {
  S.g.use(M.metal, 0x34373a, 0.6, 1, 0.3);
  S.g.g.round(p, [[0.18, 0], [0.14, 0.35], [0.22, 0.45], [0.01, 0.55]], 8);
}

function creeper(S: Site, f: Fr, x: number, y: number, z: number, w: number, h: number, flip = false) {
  S.c.ink(0xffffff, 1.2, 0.95);
  S.c.card(f.p(x - w / 2, y - h, z), f.p(x + w / 2, y - h, z), h, flip ? sub4(T.creeper, 1, 0, 0, 1) : T.creeper, 0.9, 1.1, false, norm(add(f.out, UP, 0.6)));
}

/**
 * Ferry landing after North Boat Quay: a rubble pier, a broad stair with red rails coming down its flank,
 * a life buoy on the rail, tyres at the foot and creepers on the cheek. `f` on the wall face at quay level.
 */
export function ferryPier(S: Site, f: Fr, w: number, depth: number, dir = -1, rail = 0xb85a48) {
  const g = S.g, hw = w / 2, y = 0.1;
  mass(S, f, -hw, hw, -depth, 0.6, RUBBLE);
  g.use(M.deck, 0x6c6964, 0.85); g.box(f, -hw - 0.12, y, -depth - 0.12, hw + 0.12, y, 0.8, 1, 1, 15);
  const sw = Math.min(2.4, depth - 0.2), run = 6, foot = 3.6;
  const end = flight(S, f, { dir, x: dir * hw, z0: -sw, z1: 0.4, run, foot, strip: RUBBLE, rail, inner: false, tread: 0x9a968c });
  const P = (x: number, z: number) => f.p(x * dir, y, z);
  railLine(S, P(-hw + 0.25, 0.4), P(-hw + 0.25, -depth + 0.25), WHITE, 1.05, true);
  railLine(S, P(-hw + 0.25, -depth + 0.25), P(hw - 0.25, -depth + 0.25), WHITE, 1.05, true);
  railLine(S, P(hw - 0.25, -depth + 0.25), P(hw - 0.25, -sw + 0.15), WHITE, 1.05, true);
  railLine(S, P(hw - 0.25, -sw + 0.15), P(hw, -sw + 0.15), rail);
  // Inner rail of the stair, standing off the wall.
  railLine(S, P(hw, 0.1), lift(P(hw + run, 0.1), -DROP), rail);
  buoy(S, f.p(dir * (hw + 1.6), y - (DROP * 1.6) / run + 0.75, -sw - 0.05), f.out, 0.34);
  tyres(S, f, [dir * (hw + run + 0.6), dir * (hw + run + foot - 0.8)], y - DROP - 0.15, -sw, 0.42);
  tyres(S, f, [-hw * 0.55, hw * 0.5], -2.2, -depth, 0.4);
  for (const a of [0.9, foot - 1]) bollard(S, f.p(dir * (hw + run + a), y - DROP, -sw + 0.5));
  // Grating on the foot landing.
  g.use(M.metal, 0x8a8c8e, 0.5, 1, 0.4);
  const gx = dir * (hw + run + foot / 2); g.box(f, gx - 0.5, y - DROP, -sw + 0.3, gx + 0.5, y - DROP + 0.02, -0.2);
  creeper(S, f, dir * (hw + 1.3), -0.3, -sw - 0.08, 2.4, 2.2);
  creeper(S, f, dir * (hw + 3.0), -1.1, -sw - 0.08, 1.8, 1.6, true);
  creeper(S, f, -dir * (hw - 1.5), -0.2, -depth - 0.16, 2.6, 2.3);
  lifeRing(S, f, -dir * hw * 0.3, -depth + 0.1);
  return end;
}

/** Stone viewing landing of the Parliament bank, with heavy cast rails and a stair down its flank. */
export function civicLanding(S: Site, f: Fr, w: number, depth: number, dir = -1, people = 6) {
  const g = S.g, hw = w / 2, y = 0.12;
  mass(S, f, -hw, hw, -depth, 0.6, RUBBLE2, y);
  g.use(M.deck, 0x7c6a62, 0.85); g.box(f, -hw - 0.12, y, -depth - 0.12, hw + 0.12, y, 0.8, 1, 1, 15);
  const sw = 2.4, run = 5.4, foot = 3.2;
  flight(S, f, { dir, x: dir * hw, z0: -sw, z1: 0.4, run, foot, strip: RUBBLE2, heavy: true, inner: true, tread: 0xa4a4a0, y });
  const P = (x: number, z: number) => f.p(x * dir, y, z), e = 0.3;
  railLine(S, P(-hw + e, 0.4), P(-hw + e, -depth + e), WHITE, 1.05, true);
  railLine(S, P(-hw + e, -depth + e), P(hw - e, -depth + e), WHITE, 1.05, true, [0.4, 1]);
  railLine(S, P(hw - e, -depth + e), P(hw - e, -sw + 0.15), WHITE, 1.05, true);
  tyres(S, f, [dir * (hw + run + 0.8), dir * (hw + run + foot - 0.8)], y - DROP - 0.15, -sw, 0.36);
  lifeRing(S, f, -dir * (hw - 1.4), -depth + 0.12);
  crowd(S, f, -hw + 0.9, hw - 0.9, -depth + 0.75, -depth + 1.6, people, y, 3);
  return dir * (hw + run + foot);
}

/** Onlookers along a stretch of quay, in loose groups. */
export function onlookers(S: Site, B: Bank, s0: number, s1: number, d0: number, d1: number, every = 5, y = TOP + 0.05) {
  const R = rng(s0 * 3 + d0);
  for (let s = s0 + R.r(0.5, every); s < s1 - 0.5; s += R.r(every * 0.6, every * 1.4)) {
    const n = 1 + R.i(3);
    for (let i = 0; i < n; i++) {
      const q = Math.min(s1 - 0.3, s + i * R.r(0.7, 1.1)), o = B.n(q);
      person(S, B.p(q, R.r(d0, d1), y), norm([o[0] + R.r(-0.5, 0.5), 0, o[2] + R.r(-0.5, 0.5)]), R.pick(POSES));
    }
  }
}

/** Low white garden wall with piers, standing before the planting already on the bank. */
export function gardenWall(S: Site, B: Bank, s0: number, s1: number, d: number, h = 0.8, y = TOP) {
  if (s1 - s0 < 2) return;
  const g = S.g, w = 0.35, top = y + h;
  g.ink(0xffffff, 1.45, 0.9, 0.12);
  g.band(B, s0, s1, [d, y - 0.2], [d, top - 0.1], PLASTER, 0.05, 0.85, 1.05);
  g.use(M.deck, 0xdcd8d0, 0.85, 1.15);
  g.band(B, s0, s1, [d - 0.08, top - 0.12], [d - 0.08, top], undefined, 0, 0.95, 1.1);
  g.band(B, s0, s1, [d, top - 0.12], [d - 0.08, top - 0.12], undefined, 0, 0.55);
  g.band(B, s0, s1, [d - 0.08, top], [d + w, top]);
  g.ink(0xffffff, 1.2, 0.9);
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) g.cap(B, s, d, d + w, y - 0.2, top, dir, PLASTER, 0, 0.9);
  const n = Math.max(1, Math.round((s1 - s0) / 5));
  for (let i = 0; i <= n; i++) {
    const f = B.frame(s0 + ((s1 - s0) * i) / n, d, y);
    g.ink(0xffffff, 1.3, 0.9, 0.08); g.block(f, -0.26, -0.2, -0.16, 0.26, h + 0.15, w + 0.05, PLASTER, 0.3, 0.85, 1.05, 2, -0.2);
    g.use(M.deck, 0xdcd8d0, 0.85, 1.15); g.box(f, -0.33, h + 0.15, -0.23, 0.33, h + 0.28, w + 0.12, 1, 1, 32);
  }
}

/**
 * Compact landing of big weathered granite blocks before the museum: stepped tiers on a dark plinth,
 * half flights let into them and a railed stair down one flank.
 */
export function blockLanding(S: Site, f: Fr, w: number, depth: number, dir = 1, sitters = 6) {
  const g = S.g, hw = w / 2, n = 6, low = -DROP - 0.05, top = 0.1, rise = (top - low) / (n - 1);
  const plinth = 0.9, tread = (depth - plinth - 0.6) / (n - 1);
  const R = rng(w * 7);
  // Plinth.
  g.ink(0x9a968c, S.tone, 0.9); g.block(f, -hw - 0.3, LO, -depth, hw + 0.3, low - 0.08, 0.5, COURSE, 3, 0.8, 1, 2, LO - 1.2);
  g.use(M.deck, 0x8a867c, 0.85); g.box(f, -hw - 0.32, low - 0.1, -depth - 0.02, hw + 0.32, low, 0.5, 0.9, 1.05, 2);
  const flights = [-hw * 0.45, hw * 0.4];
  for (let i = 1; i < n; i++) {
    const z = -depth + plinth + (i - 1) * tread, y0 = low + (i - 1) * rise, y1 = y0 + rise, inset = (n - 1 - i) * 0.0;
    // Each tier is laid from separate blocks standing a little proud of one another.
    let x = -hw + inset;
    while (x < hw - inset - 0.01) {
      let L = R.r(0.9, 1.7); if (hw - inset - x - L < 0.6) L = hw - inset - x;
      const dz = R.r(-0.04, 0.04), v = seatRow(R.i(4)), u = R.r(0, 18);
      g.ink(0xffffff, S.tone * R.r(0.9, 1.12), 0.9);
      const t = sub4(SEAT.t, u / SEAT.w, v / SEAT.h, (u + L) / SEAT.w, (v + 0.42) / SEAT.h);
      g.q(f.p(x, y0, z + dz), f.p(x + L, y0, z + dz), f.p(x + L, y1 - 0.05, z + dz), f.p(x, y1 - 0.05, z + dz), f.out, 0.72, 1.08, t, norm(add(f.out, UP, 0.4)));
      g.use(M.deck, 0x9a968e, 0.85, R.r(0.95, 1.1));
      g.q(f.p(x, y1 - 0.05, z + dz - 0.02), f.p(x + L, y1 - 0.05, z + dz - 0.02), f.p(x + L, y1, z + dz - 0.02), f.p(x, y1, z + dz - 0.02), f.out, 1.05, 1.15);
      g.q(f.p(x, y1, z + dz - 0.02), f.p(x + L, y1, z + dz - 0.02), f.p(x + L, y1, i < n - 1 ? z + tread + 0.05 : 0.6), f.p(x, y1, i < n - 1 ? z + tread + 0.05 : 0.6), UP, 1.1, 0.8);
      x += L;
    }
    // Flanks.
    g.ink(0xffffff, S.tone * 0.95, 0.9);
    g.block(f, -hw, low, z, hw, y1, 0.5, COURSE, i * 2, 0.8, 1.05, 3, low - 1.0);
    // Half steps.
    g.use(M.deck, 0xa8a398, 0.85);
    for (const fx of flights) g.box(f, fx - 1.1, y0, z - tread / 2, fx + 1.1, y0 + rise / 2, z + 0.05, 0.75, 1.1, 2);
  }
  for (const fx of flights) railLine(S, f.p(fx, low, -depth + plinth - tread / 2), f.p(fx, top, -depth + plinth + (n - 2) * tread + 0.2), 0xc8ccd0, 0.95, false, [1]);
  // Railed stair down the flank.
  const sx = dir * (hw + 0.3);
  g.ink(0xffffff, S.tone, 0.9); g.block(f, Math.min(sx, sx - dir * 0.4), LO, -2.2, Math.max(sx, sx - dir * 0.4), top, 0.5, COURSE, 0, 0.8, 1, 2, LO);
  flight(S, f, { dir, x: sx, z0: -2.2, z1: 0.4, run: 5.2, foot: 2.5, strip: COURSE, y: top, drop: top - low });
  for (let k = 0; k < sitters; k++) {
    let x = R.r(-hw + 1, hw - 1); if (flights.some((q) => Math.abs(q - x) < 1.6)) x += 3 * (x > 0 ? -1 : 1);
    const i = 2 + R.i(n - 2), z = -depth + plinth + (i - 1) * tread;
    person(S, f.p(x, low + i * rise - 0.42, z + 0.12), f.out, R() < 0.4 ? 'sitCheer' : 'sit', 0.42);
  }
}

/**
 * Stone stair along a quay face, built to read from down the river: a projecting head landing, broad pale treads
 * over a darker cheek and a dressed string following the flight. `f` on the wall face at quay level.
 */
export function quayStair(S: Site, f: Fr, dir: number, o: { depth?: number; run?: number; strip?: Strip; rail?: number; tread?: number; head?: number } = {}) {
  const g = S.g, depth = o.depth ?? 2.8, run = o.run ?? 6, foot = 2.6, head = o.head ?? 2.4, strip = o.strip ?? RUBBLE2, y = 0.1;
  const X = (a: number, b: number): [number, number] => (dir > 0 ? [a, b] : [-b, -a]);
  const [h0, h1] = X(-head, 0);
  mass(S, f, h0, h1, -depth, 0.6, strip, y, false);
  g.use(M.deck, 0x6c6964, 0.85); g.box(f, h0 - 0.12, y, -depth - 0.12, h1 + 0.12, y, 0.8, 1, 1, 15);
  const n = 12, go = run / n, rise = DROP / n;
  for (let i = 1; i <= n; i++) {
    const [a, b] = X((i - 1) * go, i === n ? run + foot : i * go), t = y - i * rise;
    g.ink(0xffffff, S.tone * 0.7, 0.9); g.block(f, a, LO, -depth, b, t - 0.12, 0.4, strip, i * 0.8, 0.8, 1, 2, LO);
    g.use(M.deck, o.tread ?? 0xc4beb2, 0.85, 1.05 + (i % 2) * 0.08);
    g.box(f, a - 0.04, t - 0.14, -depth - 0.06, b + 0.04, t, 0.4, 1.0, 1.15, 2);
  }
  const P = (a: number, yy: number, z = -depth + 0.15) => f.p(a * dir, yy, z);
  // Dressed string under the nosings.
  g.use(M.deck, 0xb4aea2, 0.85, 1.1);
  const z = -depth - 0.07;
  g.q(P(0, y - 0.75, z), P(run, y - DROP - 0.75, z), P(run, y - DROP - 0.4, z), P(0, y - 0.4, z), f.out, 0.9, 1.1);
  const col = o.rail ?? WHITE;
  railLine(S, P(-head + 0.15, y, 0.3), P(-head + 0.15, y), col);
  railLine(S, P(-head + 0.15, y), P(0, y), col);
  railLine(S, P(0, y), P(run, y - DROP), col);
  railLine(S, P(0, y, -0.1), P(run, y - DROP, -0.1), col, 1.0, false, [0.55, 1]);
  tyres(S, f, [dir * (run + 0.7), dir * (run + foot - 0.7)], y - DROP - 0.12, -depth, 0.34);
  bollard(S, P(run + 1.2, y - DROP, -depth + 0.45));
}
