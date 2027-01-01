// The south bank of the Clarke Quay reach, west of Coleman Bridge, with the tall white promenade lamps of the real site.
// `stone` builds the long stepped granite embankment in front of the mall; `timber` faces the wall in mottled rubble
// under open white railings and moors a covered landing stage and a bumboat.
import type { CrowdSpot } from '../../../crowds/api';
import { Frame, Geo, UP, add, cross, lerp, lerp3, mul, norm, rng, shade, sub, type Mat, type V3 } from '../../geo';
import { frond, shrub } from '../../planting';
import { contact, trail } from '../../water/parts';
import { turned } from '../riverfix/marks';
import { M, Pen, shadeStrip } from '../stunts/kit';
import type { Look } from './flag';
import { pile } from './jetty';
import { C, K, bollard, railing } from './kit';

/** Water's edge from west to east, read from the ground layer's shore layout. */
const LINE: [number, number][] = [[-705.45, -733.04], [-701.14, -735.29], [-677.9, -742.92], [-658.86, -744.62], [-637.25, -742.14], [-611.1, -735.61], [-605.37, -739.88], [-599.44, -738.1]];
/** Heads of the city's stairs along LINE and the way they descend. */
const STAIRS: [number, number][] = [[14.66, 1], [59.32, -1]];
export const WATER = 1;
const TOP = 2.95, FACE = 0.3;

const ACC = [0];
for (let i = 1; i < LINE.length; i++) ACC.push(ACC[i - 1]! + Math.hypot(LINE[i]![0] - LINE[i - 1]![0], LINE[i]![1] - LINE[i - 1]![1]));
const END = ACC[ACC.length - 1]!;
const segN = (k: number): [number, number] => { const a = LINE[k]!, b = LINE[k + 1]!, l = ACC[k + 1]! - ACC[k]!; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
/** Mitred outward normals at each corner. */
const NRM = LINE.map((_, i) => {
  const a = segN(Math.max(0, i - 1)), b = segN(Math.min(LINE.length - 2, i));
  const x = a[0] + b[0], z = a[1] + b[1], k = 2 / (x * x + z * z);
  return [x * k, z * k] as [number, number];
});
const seg = (u: number) => { let k = 0; while (k < ACC.length - 2 && ACC[k + 1]! < u) k++; return k; };

/** Point `u` along the bank, `d` out over the water and `h` above it. */
export function at(u: number, d: number, h = 0): V3 {
  const k = seg(u), t = (u - ACC[k]!) / (ACC[k + 1]! - ACC[k]!), a = LINE[k]!, b = LINE[k + 1]!, m = NRM[k]!, n = NRM[k + 1]!;
  return [lerp(a[0], b[0], t) + lerp(m[0], n[0], t) * d, WATER + h, lerp(a[1], b[1], t) + lerp(m[1], n[1], t) * d];
}
const outAt = (u: number): V3 => { const n = segN(seg(u)); return [n[0], 0, n[1]]; };
/** Stations between a and b, keeping the corners. */
const cuts = (a: number, b: number, step = 6) => {
  const out = [a, ...ACC.filter((c) => c > a + 0.2 && c < b - 0.2), b], res = [a];
  for (let i = 1; i < out.length; i++) { const n = Math.ceil((out[i]! - out[i - 1]!) / step); for (let j = 1; j <= n; j++) res.push(lerp(out[i - 1]!, out[i]!, j / n)); }
  return res;
};
/** Rigid frame on the chord a..b: +x east along the bank, -z out over the water. */
function chord(a: number, b: number, d = 0, h = 0): Frame {
  const p = at(a, d, h), q = at(b, d, h), x = norm(sub(q, p));
  return new Frame(lerp3(p, q, 0.5), x, UP, cross(x, UP));
}

export interface Quay { near: Geo; far: Geo; decal: Geo; shade: Geo; people: CrowdSpot[]; boats: { x: number; z: number; heading: number }[] }

/** Solid following the bank between offsets d0 and d1, from h0 up to h1. */
function band(p: Pen, a: number, b: number, d0: number, d1: number, h0: number, h1: number, face: Mat, top: Mat = face, caps = true, v = 0) {
  const U = cuts(a, b, p.fine ? 4 : 12);
  for (let i = 0; i + 1 < U.length; i++) {
    const u = U[i]!, w = U[i + 1]!, n = outAt((u + w) / 2);
    p.quad(at(u, d1, h0), at(w, d1, h0), at(w, d1, h1), at(u, d1, h1), n, face, [u, h0 + v, w, h0 + v, w, h1 + v, u, h1 + v], 0.85, 1);
    p.quad(at(u, d1, h1), at(w, d1, h1), at(w, d0, h1), at(u, d0, h1), UP, top, [u, d1, w, d1, w, d0, u, d0]);
  }
  if (caps) for (const [u, s] of [[a, -1], [b, 1]] as const) {
    const t = mul(norm(sub(at(u + 0.2, 0), at(u - 0.2, 0))), s);
    p.quad(at(u, d0, h0), at(u, d1, h0), at(u, d1, h1), at(u, d0, h1), t, face, [d0, h0 + v, d1, h0 + v, d1, h1 + v, d0, h1 + v], 0.85, 1);
  }
}

const RUBBLE = K.rubble(0xb8ae9e), COPING = K.granite(0x6a665f, 0.6), GRANITE = K.granite(0xb2aca0, 0.42), TREAD = K.granite(0xbab4a8, 0.9);
const WHITE = M.coat(0xe2e2dc, 0.5), WOOD = M.wood(0x80644a), BEAM = M.beam(0x5e4a38), HULL = M.poly(0x3a3e42, 0.6);
const RISE = 0.36, GO = 0.72, LANDING = 1.6;
const STEP = K.granite(0x9c978e, -RISE);

/** One flight of granite steps along the bank, from a landing at the top down into the water. */
function flight(p: Pen, a: number, b: number) {
  const n = Math.ceil((TOP - 0.3) / RISE);
  p.use(0, 0, a);
  const v = RISE * 20 - TOP;
  band(p, a, b, -0.1, LANDING, TOP - RISE, TOP + 0.05, STEP, TREAD, true, v);
  for (let i = 1; i < n; i++) {
    const h = TOP - i * RISE, d0 = LANDING + (i - 1) * GO, d1 = d0 + GO, inset = i * 0.45;
    band(p, a + inset, b - inset, d0 - 0.05, d1, h - RISE, h, STEP, shade(STEP, 1.1), true, v);
    // The stepped ends, each a solid pier under its tread.
    for (const [u, s] of [[a + inset, 1], [b - inset, -1]] as const) band(p, Math.min(u, u + s * 0.45), Math.max(u, u + s * 0.45), -0.1, d0, -0.8, h, GRANITE, TREAD);
  }
  const last = LANDING + (n - 1) * GO, low = TOP - (n - 1) * RISE;
  band(p, a + (n - 1) * 0.45, b - (n - 1) * 0.45, last - 0.1, last, -0.8, low - RISE + 0.01, GRANITE, TREAD);
  // Stainless handrails down the flight.
  const k = Math.max(2, Math.round((b - a) / 13));
  for (let j = 0; j < k; j++) {
    const u = lerp(a + 6, b - 6, j / (k - 1));
    const P0 = at(u, LANDING - 0.1, TOP + 0.95), P1 = at(u, last - GO * 0.6, low + 0.95);
    p.bar(at(u, LANDING - 0.6, TOP + 0.95), P0, 0.06, 0.06, WHITE);
    p.bar(P0, P1, 0.06, 0.06, WHITE);
    for (const t of [0, 0.5, 1]) { const c = lerp3(P0, P1, t); p.bar(add(c, UP, -1.3), c, 0.05, 0.05, WHITE); }
  }
}
const footOf = () => { const n = Math.ceil((TOP - 0.3) / RISE); return { n, d: LANDING + (n - 1) * GO, h: TOP - (n - 1) * RISE }; };

export function buildQuay(look: Look): Quay {
  const Q: Quay = { near: new Geo(), far: new Geo(), decal: new Geo(), shade: new Geo(), people: [], boats: [] };
  const both = [new Pen(Q.near, WATER, 4, true), new Pen(Q.far, WATER, 4, false)];
  for (const p of both) p.use();
  const R = rng(look === 'timber' ? 41 : 77);
  const person = (c: V3, face: V3, pose: string, seat = 0) => {
    const heading = Math.atan2(-face[0], -face[2]) + (R() - 0.5) * 0.8;
    Q.people.push(seat ? { pos: { x: c[0], y: c[1], z: c[2] }, heading, pose, seatHeight: seat, pinned: true } : { pos: { x: c[0], y: c[1], z: c[2] }, heading, pose, pinned: true });
  };
  const stand = () => ['watch', 'photo', 'look', 'cheer', 'clap', 'lean', 'talk'][Math.floor(R() * 7)]!;
  const sit = () => (R() < 0.35 ? 'sitCheer' : 'sit');

  // Rubble facing and dark coping over the city's wall.
  for (const p of both) {
    band(p, 0.3, END, -0.1, FACE, -0.6, TOP - 0.22, RUBBLE);
    band(p, 0.3, END, -0.05, FACE + 0.1, TOP - 0.22, TOP + 0.04, COPING, COPING);
  }
  trail(Q.decal, cuts(0.5, END, 5).map((u) => at(u, FACE + 0.2)), 0.3, 0.8, 0.7);

  if (look === 'stone') {
    // The long stepped embankment in front of the mall, with its landing built over the city's stairs.
    const a = 8, b = 95, F = footOf();
    for (const p of both) {
      flight(p, a, b);
      railing(p, cuts(0.5, a, 8).map((u) => at(u, 0.12, TOP + 0.04)), 1.08, WHITE);
      railing(p, cuts(b, END, 8).map((u) => at(u, 0.12, TOP + 0.04)), 1.08, WHITE);
      for (const u of [a, b]) railing(p, [at(u, 0.12, TOP + 0.04), at(u, LANDING - 0.1, TOP + 0.04)], 1.08, WHITE);
    }
    trail(Q.decal, cuts(a + 3, b - 3, 5).map((u) => at(u, F.d + 0.1)), 0.3, 0.8, 0.8);
    // Sitters in loose groups.
    for (let u = a + 8; u < b - 8; u += 5 + R() * 6) {
      const m = 2 + Math.floor(R() * 4), i = 1 + Math.floor(R() * (F.n - 3));
      for (let j = 0; j < m; j++) {
        const k = Math.min(F.n - 2, i + (R() < 0.3 ? 1 : 0)), v = u + j * 0.95 + R() * 0.3;
        person(at(v, LANDING + k * GO + 0.12, TOP - (k + 1) * RISE), outAt(v), sit(), RISE);
      }
    }
    for (let j = 0; j < 8; j++) { const v = lerp(a + 4, b - 4, (j + R()) / 8); person(at(v, 0.9, TOP + 0.05), outAt(v), stand()); }
    for (const u of [12, 27, 42, 57, 72, 88]) for (const p of both) lamp(p, chord(u - 1, u + 1, 0.6, TOP));
    for (const u of [34, 80]) for (const p of both) lifeRing(p, chord(u - 1, u + 1, 0.5, TOP + 0.05));
  } else {
    const gaps: [number, number][] = STAIRS.map(([u, s]) => (s > 0 ? [u - 1.6, u] : [u, u + 1.6]));
    let r0 = 0.5;
    for (const [a, b] of [...gaps, [END, END] as [number, number]]) {
      if (a - r0 > 1) for (const p of both) railing(p, cuts(r0, a, 8).map((u) => at(u, 0.12, TOP + 0.04)), 1.08, WHITE);
      r0 = b;
    }
    // Stairs rebuilt around the city's own.
    for (const [u, s] of STAIRS) {
      const f0 = chord(u - 4, u + 4), f = s > 0 ? f0 : new Frame(f0.o, mul(f0.x, -1), UP, f0.z);
      for (const p of both) { stair(p, f); lifeRing(p, chord(u - s * 3.5 - 1, u - s * 3.5 + 1, 0.2, TOP + 0.04)); }
    }
    // Landing stage off the foot of the eastern stair, under a low shelter.
    const f = chord(30, 52, 0, 0), D0 = 1.0, D1 = 4.4, H = 0.55, X0 = -10, X1 = 10;
    const P = (x: number, y: number, d: number) => f.p(x, y, -d);
    for (const p of both) {
      p.use(0, 0, 6);
      const cz = -(D0 + D1) / 2, W = X1 - X0, Dp = D1 - D0;
      p.box(f, 0, H - 0.08, cz, W, 0.16, Dp, WOOD, 0.02);
      p.box(f, 0, 0.05, cz, W - 0.3, 0.7, Dp - 0.3, HULL);
      p.box(f, 0, H - 0.12, -D1 - 0.05, W, 0.18, 0.12, K.rubber);
      p.box(f, 0, H + 0.005, -D1 + 0.22, W - 0.4, 0.02, 0.14, M.mark(0xc8a040, 0.05));
      // Link to the stair foot.
      p.box(f, X1 + 1.6, H - 0.08, -1.6, 3.4, 0.16, 1.6, WOOD);
      railing(p, [P(X1 - 0.1, H, D1 - 0.1), P(X1 - 0.1, H, D0 + 1.5)], 1.05, WHITE);
      railing(p, [P(X1 - 0.1, H, D0 + 0.1), P(X0 + 0.1, H, D0 + 0.1), P(X0 + 0.1, H, D1 - 0.1), P(X0 + 5, H, D1 - 0.1)], 1.05, WHITE);
      railing(p, [P(X1 - 0.1, H, D1 - 0.1), P(X1 - 5, H, D1 - 0.1)], 1.05, WHITE);
      for (let x = X0 + 1.5; x < X1; x += 3) p.ring(f.child(x, H - 0.18, -D1 - 0.18), 0.28, 0.1, K.rubber);
      for (const x of [X0 + 5.5, X1 - 5.5]) bollard(p, f.child(x, H, -D1 + 0.4));
      for (const x of [X0 - 0.3, X1 + 0.3]) pile(p, P(x, 0, D1 - 0.3), f.x, mul(f.z, -1), M.coat(0x6a6e70), 2.4);
      canopy(p, f.child(1, H, cz + 0.1), 10, 2.6);
      lifeRing(p, f.child(X0 + 3, H, -D1 + 0.1));
      // A second, smaller stage further east where a bumboat lies.
      const g = chord(66, 80, 0, 0);
      p.box(g, 0, H - 0.08, -2.6, 14, 0.16, 2.4, WOOD, 0.02);
      p.box(g, 0, 0.05, -2.6, 13.7, 0.7, 2.1, HULL);
      railing(p, [g.p(-6.9, H, -1.5), g.p(6.9, H, -1.5), g.p(6.9, H, -3.7)], 1.05, WHITE);
      for (const x of [-7.3, 7.3]) pile(p, g.p(x, 0, -3.5), g.x, mul(g.z, -1), M.coat(0x6a6e70), 2.4);
    }
    contact(Q.decal, f.child(0, 0, -(D0 + D1) / 2), X1, (D1 - D0) / 2, 1.0, 1, 0.1);
    for (let j = 0; j < 12; j++) person(P(lerp(X0 + 1.5, X1 - 1.5, (j + R() * 0.7) / 12), H, lerp(D0 + 1.3, D1 - 0.7, R())), mul(f.z, -1), stand());
    const g = chord(66, 80, 0, 0);
    contact(Q.decal, g.child(0, 0, -2.6), 7, 1.2, 1.0, 1, 0.1);
    for (let j = 0; j < 4; j++) person(g.p(lerp(-5, 5, (j + R() * 0.6) / 4), H, -2.4), mul(g.z, -1), stand());
    moor(Q, g.p(2, 0, -6.1), g.x);
    for (const u of [8, 25, 40, 64, 80, 94]) for (const p of both) lamp(p, chord(u - 1, u + 1, 0.15, TOP));
  }
  for (const b of Q.boats) contact(Q.decal, Frame.at([b.x, WATER, b.z], b.heading), 1.9, 6.6, 1.0, 1, 0.5);

  // Low planted beds behind the walk.
  for (const [a, b] of [[66, 74], [84, 93]] as const) for (const p of both) {
    const f = chord(a, b, -5.2, TOP), W = b - a;
    p.water = -1000; p.use(0, 0, a);
    p.box(f, 0, 0.25, 0, W, 0.5, 1.6, GRANITE, 0.03);
    p.g.ext = [0, 0, 0, 0];
    const r = rng(a);
    for (let x = -W / 2 + 0.7; x < W / 2 - 0.4; x += p.fine ? 1.0 : 1.8) {
      if (p.fine && r() < 0.35) frond(p.g, f.p(x, 0.5, 0), 1.1, r, 6);
      else shrub(p.g, f.p(x, 0.45, (r() - 0.5) * 0.4), 0.65, 0.8 + r() * 0.3, r, r() < 0.3 ? 0xb04a78 : undefined, p.fine);
    }
    p.water = WATER; p.use();
    if (p.fine) shadeStrip(Q.shade, [f.p(-W / 2, 0, -0.8), f.p(W / 2, 0, -0.8)], [f.p(-W / 2, 0, -1.6), f.p(W / 2, 0, -1.6)], 0.8);
  }
  return Q;
}

function moor(Q: Quay, c: V3, dir: V3) { Q.boats.push({ x: c[0], z: c[2], heading: Math.atan2(-dir[0], -dir[2]) }); }

/** Stone stair along the wall, descending toward +x. */
function stair(p: Pen, f: Frame) {
  const low = 0.52, n = 13, go = 0.34, rise = (TOP - low) / n, D = 1.75;
  const blk = (x0: number, x1: number, h: number, k: number) => {
    p.use(0, 0, k);
    p.box(f, (x0 + x1) / 2, (h - 0.6) / 2, -D / 2, x1 - x0, h + 0.6, D, GRANITE);
  };
  blk(-1.7, 0, TOP + 0.06, 1);
  const step = p.fine ? 1 : 3;
  for (let i = 0; i < n - 1; i += step) blk(i * go, (i + step) * go, TOP - (i + step) * rise + 0.06, i);
  const e = (n - 1) * go;
  blk(e, e + 2.6, low, 20);
  // Rubble cheek under the flight.
  const z = -D - 0.03, q = (x: number, y: number) => f.p(x, y, z);
  p.quad(q(-1.7, -0.6), q(0, -0.6), q(0, TOP - 0.15), q(-1.7, TOP - 0.15), mul(f.z, -1), RUBBLE, [-1.7, -0.6, 0, -0.6, 0, TOP, -1.7, TOP]);
  p.quad(q(0, -0.6), q(e, -0.6), q(e, low - 0.1), q(0, TOP - 0.3), mul(f.z, -1), RUBBLE, [0, -0.6, e, -0.6, e, low, 0, TOP]);
  railing(p, [f.p(-1.6, TOP, -D + 0.1), f.p(0, TOP, -D + 0.1), f.p(e, low + 0.1, -D + 0.1)], 1.0, WHITE, 1.6);
  p.bar(f.p(-1.6, TOP + 1, -D + 0.1), f.p(-1.6, TOP + 1, 0), 0.07, 0.06, WHITE);
  p.bar(f.p(-1.6, TOP + 0.55, -D + 0.1), f.p(-1.6, TOP + 0.55, 0), 0.035, 0.045, WHITE);
  for (const x of [e + 0.6, e + 2]) p.ring(f.child(x, low - 0.1, -D - 0.1), 0.26, 0.1, K.rubber);
}

function lifeRing(p: Pen, f: Frame) {
  p.bar(f.p(0, 0, 0), f.p(0, 1.5, 0), 0.08, 0.08, WHITE);
  p.ring(f.child(0, 1.15, -0.1), 0.28, 0.075, M.poly(0xc8602e), M.poly(C.white));
}

/** Low pitched shelter on slim posts, as at the river cruise landings. */
function canopy(p: Pen, f: Frame, W: number, D: number) {
  const H = 2.6, roof = M.coat(0xa8694f, 0.6), post = M.coat(0x4a4e52), hw = W / 2, hd = D / 2 + 0.3;
  for (const x of [-hw + 0.3, 0, hw - 0.3]) for (const z of [-D / 2 + 0.2, D / 2 - 0.2]) p.bar(f.p(x, 0, z), f.p(x, H, z), 0.1, 0.1, post);
  for (const s of [-1, 1]) {
    const a = f.p(-hw - 0.2, H, s * hd), b = f.p(hw + 0.2, H, s * hd), c = f.p(hw + 0.2, H + 0.7, 0), d = f.p(-hw - 0.2, H + 0.7, 0);
    p.quad(a, b, c, d, f.d(0, 1, s * 0.5), roof);
    p.quad(a, b, c, d, f.d(0, -1, 0), BEAM, undefined, 0.6);
    p.bar(a, b, 0.08, 0.24, WHITE);
    p.tri(f.p(s * hw, H, -hd + 0.1), f.p(s * hw, H, hd - 0.1), f.p(s * hw, H + 0.68, 0), mul(f.x, s), M.coat(0xcfcac0, 0.6));
  }
  p.bar(f.p(-hw - 0.2, H + 0.72, 0), f.p(hw + 0.2, H + 0.72, 0), 0.14, 0.08, post);
  // Bench.
  p.box(f, 0, 0.44, 0.7, 3, 0.06, 0.45, WOOD);
  for (const x of [-1.2, 1.2]) p.box(f, x, 0.21, 0.7, 0.08, 0.42, 0.4, post);
}

/** Tall white promenade lamp with a short arm, as along the mall's embankment. */
function lamp(p: Pen, f: Frame) {
  turned(p, f, [[0.2, 0, WHITE], [0.15, 0.6, WHITE], [0.11, 0.7, WHITE], [0.08, 7.4, WHITE], [0.001, 7.5]], 8);
  p.bar(f.p(0, 7.3, 0), f.p(0, 7.5, -1.2), 0.08, 0.08, WHITE);
  p.box(f, 0, 7.48, -1.35, 0.3, 0.12, 0.7, WHITE);
  p.box(f, 0, 7.41, -1.35, 0.22, 0.03, 0.55, M.lamp(0xffe2b8, 0.8), 0, true);
}
