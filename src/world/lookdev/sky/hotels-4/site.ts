// NS Square under construction in late 2026, laid out from commons-203865003, -204006522, -204007179, -204007190
// and -204008739: a long back building on Raffles Avenue, a curved bowl of raked seating facing the bay, an open
// concrete frame on the east and a falsework tower under a cantilevered deck at the south-east corner.
import { Rng, pointInPoly, distToRing } from '../../../buildings/core/geom';
import { C, Q, bx, cabins, clutter, core, crawler, falsework, lamp, lattice, luffer, mass, mast, mobile, openFrame, pick, rail, ring, sides } from './parts';
import { F_ALL, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, S, WALLS, at, lerp, mix3 } from './pen';
import type { Frame, Hex, Pen, Vec2, Vec3 } from './pen';

export const NS_SQUARE = 'w1492514975';
export const CX = 670, CZ = -625;

/** Works boundary: the mapped plot joined to the reclaimed land on its bay side. */
export const SITE: Vec2[] = [
  [548, -712], [624, -712], [650, -722], [706, -719], [770, -715], [797, -695], [790, -662], [776, -640], [797, -616],
  [803, -600], [798, -522], [645, -514], [592, -517], [556, -540], [524, -594], [536, -640], [552, -668], [530, -688], [543, -704],
];
/** Shore edge that carries the sheet piles, west to east. */
const SHORE: Vec2[] = [[524, -594], [556, -540], [592, -517], [645, -514], [798, -522], [803, -600]];

/** Floodlights: x, height, z, reach, strength, warmth, and the level the mast stands on. */
export const LAMPS: [number, number, number, number, number, number, number][] = [
  [798, 10, -556, 30, 1.5, 0.05, 0.2], // flood on the falsework tower
  [756, 10, -525, 26, 1.1, 0.1, 0.2],
  [780, 10, -646, 22, 1.5, 0.15, 0.2], // east frame foot
  [782, 10, -700, 22, 1.7, 0.15, 0.2], // north-east corner
  [748, 11, -711, 20, 1.6, 0.15, 0.2], // fins
  [714, 11, -712, 20, 1.6, 0.15, 0.2], // colonnade
  [676, 11, -713, 20, 1.5, 0.1, 0.2],
  [640, 10, -712, 20, 1.6, 0.15, 0.2],
  [612, 10, -711, 20, 1.6, 0.25, 0.2],
  [722, 31, -694, 22, 1.4, 0.1, 24], // roof deck
  [652, 18, -701, 20, 1.6, 0.05, 12], // deck of the stepped run
  [716, 24, -622, 28, 1.8, 0.1, -1], // bowl
  [728, 26, -572, 26, 1.6, 0.1, -1],
  [630, 17, -668, 26, 1.8, 0.1, -1],
  [690, 10, -600, 24, 1.3, 0.2, 0.2],
  [600, 10, -640, 22, 1.2, 0.25, 0.2],
];

/** Runs of temporary lighting inside the frames, one storey each: centre x, height, z, half extents, strength, warmth. */
export const ZONES: [number, number, number, number, number, number, number, number][] = [
  [680, 9, -703, 13, 2.6, 5, 1.2, 0.05],
  [668, 3, -703, 8, 2.6, 5, 1.0, 0.1],
  [648, 9, -702, 10, 2.6, 5, 1.2, 0.15],
  [640, 3, -702, 8, 2.6, 5, 1.0, 0.1],
  [614, 7.5, -700, 8, 2.2, 5, 1.2, 0.2],
  [588, 2.6, -698, 9, 2.2, 5, 1.0, 0.4],
  [724, 9.2, -700, 12, 2.8, 5, 1.2, 0.15],
  [706, 15.7, -700, 7, 2.8, 5, 0.9, 0.2],
  [767, 9, -694, 5, 2.6, 9, 1.2, 0.1],
  [763, 3, -700, 8, 2.6, 5, 1.0, 0.1],
  [766, 9, -664, 5, 2.6, 10, 1.1, 0.1],
  [767, 3, -628, 5, 2.6, 10, 1.1, 0.3],
];

/** Outer edge of the seating bowl, west to south-east. */
const SPINE: Vec2[] = [[566, -682], [610, -690], [655, -692], [698, -688], [726, -676], [744, -656], [754, -630], [758, -606], [756, -582], [754, -560]];

interface St { x: number; z: number; nx: number; nz: number; s: number; t: number }

function spline(n: number): St[] {
  const pts: Vec2[] = [], m = SPINE.length;
  const g = (i: number) => SPINE[Math.max(0, Math.min(m - 1, i))]!;
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * (m - 1), k = Math.min(m - 2, Math.floor(u)), t = u - k;
    const cr = (j: 0 | 1) => {
      const a = g(k - 1)[j], b = g(k)[j], c = g(k + 1)[j], d = g(k + 2)[j];
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    };
    pts.push([cr(0), cr(1)]);
  }
  let s = 0;
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (i) s += Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]);
    return { x: p[0], z: p[1], nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l, s, t: i / n };
  });
}
/** Point `d` metres inward from the outer edge. */
const B = (P: Pen, q: St, d: number, h: number): Vec3 => P.p(q.x + q.nx * d, h, q.z + q.nz * d);

/** Height of the top row along the bowl: low in the west, rising along the east wing. */
const topAt = (t: number) => (t < 0.27 ? lerp(10, 14, t / 0.27) : t < 0.45 ? lerp(14, 23, (t - 0.27) / 0.18) : lerp(23, 33, (t - 0.45) / 0.55));
const DEPTH = 42, FOOT = 4.5;
const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];

/** Strip between two stations. */
function strip(P: Pen, a: St, b: St, d0: number, h0a: number, h0b: number, d1: number, h1a: number, h1b: number, v0: number, v1: number, out: Vec3) {
  P.quad({ p: B(P, a, d0, h0a), uv: [a.s, v0] }, { p: B(P, b, d0, h0b), uv: [b.s, v0] }, { p: B(P, b, d1, h1b), uv: [b.s, v1] }, { p: B(P, a, d1, h1a), uv: [a.s, v1] }, out);
}
const inward = (q: St): Vec3 => [q.nx, 0, q.nz];
const outward = (q: St): Vec3 => [-q.nx, 0, -q.nz];
const between = (a: St, b: St, k: number): St => ({ x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), nx: lerp(a.nx, b.nx, k), nz: lerp(a.nz, b.nz, k), s: lerp(a.s, b.s, k), t: lerp(a.t, b.t, k) });

/** Bank of seating climbing from (d0, low) to (d1, high), stepped in groups near the camera. */
function bank(P: Pen, a: St, b: St, d0: number, la: number, lb: number, d1: number, ha: number, hb: number, col: Hex, aux: number, seed: number) {
  const L = d0 - d1;
  if (P.lod > 0) { P.s(S.TIER, col, 1, aux, seed); strip(P, a, b, d0, la, lb, d1, ha, hb, 0, L, UP); return; }
  const n = Math.max(2, Math.round(L / 3));
  for (let i = 0; i < n; i++) {
    const k0 = i / n, k1 = (i + 1) / n, e0 = lerp(d0, d1, k0), e1 = lerp(d0, d1, k1);
    const a0 = lerp(la, ha, k0), b0 = lerp(lb, hb, k0), a1 = lerp(la, ha, k1), b1 = lerp(lb, hb, k1);
    const g = 0.45;
    P.s(S.CONC, '#77756f', 0.8, 1, seed);
    strip(P, a, b, e0, a0, b0, e0, lerp(a0, a1, g), lerp(b0, b1, g), 0, 1, inward(a));
    P.s(S.TIER, col, 1, aux, seed);
    strip(P, a, b, e0, lerp(a0, a1, g), lerp(b0, b1, g), e1, a1, b1, L * k0, L * k1, UP);
  }
}

function bowl(P: Pen) {
  const n = pick(P, 36, 26, 12), st = spline(n);
  const hAt = (q: St, d: number) => lerp(topAt(q.t), FOOT, d / DEPTH);
  const r = new Rng(404);
  const mid = 22, c1 = 18, rise = 4;
  for (let i = 0; i < n; i++) {
    const a = st[i]!, b = st[i + 1]!, t = (a.t + b.t) / 2;
    const sec = Math.floor(t * 12);
    const wing = t > 0.45, west = t < 0.15, bare = wing || west || sec === 4;
    const ta = topAt(a.t), tb = topAt(b.t);
    const ma = hAt(a, mid) + 1, mb = hAt(b, mid) + 1;
    const ua = Math.max(ta, ma + rise + 2.5), ub = Math.max(tb, mb + rise + 2.5);
    const U = (d: number, m: number, u: number) => lerp(u, m + rise, d / c1);

    // front wall of the lower tier
    P.s(sec % 3 === 1 ? S.SCAF : S.FRAME, sec % 3 === 1 ? C.galv : C.conc, 1, sec % 3 === 1 ? 0 : 2, 3);
    strip(P, a, b, DEPTH, -0.5, -0.5, DEPTH, FOOT, FOOT, 0, 5, inward(a));

    // lower tier
    const raw = (wing && (sec % 2 === 1 || sec === 11)) || sec === 0;
    if (raw && P.lod < 2) {
      P.s(S.DECK, '#7d7a74', 1, 0, 6); strip(P, a, b, DEPTH, FOOT - 1, FOOT - 1, mid, FOOT - 1, FOOT - 1, 0, DEPTH - mid, UP);
      P.s(S.SCAF, C.galv, 1, 1, 7); strip(P, a, b, mid + 6, FOOT - 1, FOOT - 1, mid + 6, ma - 1.5, mb - 1.5, 0, 8, inward(a));
      for (const k of P.lod ? [0] : [0, 0.5]) {
        const q = between(a, b, k), m = lerp(ma, mb, k);
        P.s(S.CONC, C.pale, 1.1, 0, 8); P.beam(B(P, q, DEPTH, FOOT), B(P, q, mid, m), 0.9, 1.2);
        P.beam(B(P, q, mid + 10, FOOT - 1), B(P, q, mid + 10, lerp(m, FOOT, 0.5)), 0.8, 0.8, inward(q));
      }
      P.s(S.STEEL, C.maroon);
      for (const k of [0.3, 0.7]) { const d = lerp(mid, DEPTH, k); P.beam(B(P, a, d, lerp(ma, FOOT, k) - 1), B(P, b, d, lerp(mb, FOOT, k) - 1), 0.5, 0.8); }
    } else {
      const tone: Hex = sec === 3 ? '#a3978a' : sec % 3 === 0 ? '#a5a39c' : C.pale;
      bank(P, a, b, DEPTH, FOOT, FOOT, mid, ma, mb, tone, sec === 3 ? 3 : 0, 1 + sec);
      // aisle walls and a vomitory
      if (P.lod < 2 && i % 2 === 0) { P.s(S.CONC, '#c0beb6', 1, 1); P.beam(B(P, a, DEPTH, FOOT + 0.5), B(P, a, mid, ma + 0.5), 0.5, 1.0); }
      if (P.lod < 2 && i % 3 === 1) {
        const p = between(a, b, 0.25), q = between(a, b, 0.75), d = mid + 9, h = lerp(ma, FOOT, 9 / (DEPTH - mid));
        P.s(S.CONC, C.conc, 1, 0, 2);
        strip(P, p, q, d, h + 2.4, h + 2.4, d - 6, h + 2.4, h + 2.4, 0, 6, UP);
        P.quad(B(P, p, d, h - 0.5), B(P, p, d - 6, h + 2.4), B(P, p, d, h + 2.4), B(P, p, d, h - 0.4), [p.x - q.x, 0, p.z - q.z]);
        P.quad(B(P, q, d, h - 0.5), B(P, q, d - 6, h + 2.4), B(P, q, d, h + 2.4), B(P, q, d, h - 0.4), [q.x - p.x, 0, q.z - p.z]);
        P.s(S.INNER, '#55534f', 1, 2, 9); strip(P, p, q, d, h - 0.5, h - 0.5, d, h + 2.4, h + 2.4, 0, 3, inward(a));
      }
    }

    // concourse and the riser under the upper tier
    P.s(S.DECK, '#86837d', 1, 0, 2); strip(P, a, b, mid, ma, mb, c1, ma, mb, 0, 4, UP);
    if (raw) { P.s(S.CONC, C.conc); strip(P, a, b, mid, FOOT - 1, FOOT - 1, mid, ma, mb, 0, 6, inward(a)); }
    P.s(S.FRAME, C.conc, 1, 2, 4 + sec); strip(P, a, b, c1, ma, mb, c1, ma + rise, mb + rise, 0, 5, inward(a));
    if (P.lod < 2) rail(P, B(P, a, mid, ma), B(P, b, mid, mb), 1.3, sec % 3 === 0 ? C.blue : '#c9a23a', sec % 3 === 0);
    if (P.lod === 0 && r.chance(0.6)) {
      const q = B(P, between(a, b, 0.5), mid - 2, (ma + mb) / 2);
      P.s(S.STEEL, r.pick([C.blue, C.timber, C.rebar, '#b8b6b0'])); P.blk(q[0], q[1] - P.gy, q[2], 4, r.range(0.6, 1.6), 1.8, Math.atan2(-a.nx, a.nz));
    }

    if (!bare) {
      bank(P, a, b, c1, ma + rise, mb + rise, 0, ua, ub, sec % 2 ? '#aeaca5' : C.pale, 1, 5 + sec);
      if (P.lod < 2) {
        P.s(S.CONC, '#c2c0b8', 1.1); P.beam(B(P, a, c1, ma + rise), B(P, b, c1, mb + rise), 0.6, 1.3);
        if (i % 2 === 0) P.beam(B(P, a, c1, ma + rise + 0.5), B(P, a, 0, ua + 0.5), 0.5, 1.0);
      }
    } else {
      // bare rakers over falsework
      const lowA = ma + 1, lowB = mb + 1;
      P.s(S.DECK, '#7a7771', 1, 0, 6); strip(P, a, b, c1, lowA, lowB, 0, lowA, lowB, 0, c1, UP);
      P.s(S.SCAF, C.galv, 1, 1, 7); strip(P, a, b, c1 - 5, lowA, lowB, c1 - 5, U(c1 - 5, ma, ua) - 1.2, U(c1 - 5, mb, ub) - 1.2, 0, 10, inward(a));
      if (P.lod === 2) { P.s(S.TIER, '#8a8680', 1, 2, 5); strip(P, a, b, c1, ma + rise, mb + rise, 0, ua, ub, 0, c1, UP); }
      else {
        const ext = wing ? 4 : 1.5;
        for (const k of P.lod ? [0, 0.5] : [0, 0.5]) {
          const q = between(a, b, k), m = lerp(ma, mb, k), u = lerp(ua, ub, k);
          P.s(S.CONC, '#c0beb7', 1.2, 0, 8);
          P.beam(B(P, q, c1 + 1, U(c1 + 1, m, u) - 0.3), B(P, q, -ext, U(-ext, m, u) - 0.3), 1.0, 1.7);
          if (k === 0 || P.lod === 0) {
            P.s(S.CONC, C.conc, 1, 0, 8);
            const stub = k === 0 ? 2.5 : 0.4;
            P.beam(B(P, q, 0, lowA), B(P, q, 0, u + stub), 1.2, 1.2, inward(q));
            P.beam(B(P, q, c1 * 0.5, lowA), B(P, q, c1 * 0.5, U(c1 * 0.5, m, u)), 1.0, 1.0, inward(q));
            if (P.lod === 0 && k === 0) { P.s(S.STEEL, C.rebar); P.beam(B(P, q, 0, u + 2.5), B(P, q, 0, u + 5), 0.5, 0.5, inward(q)); }
          }
        }
        P.s(S.STEEL, C.maroon, 1.2);
        for (const k of P.lod ? [0, 0.35, 0.7] : [-0.1, 0.12, 0.34, 0.56, 0.78, 0.98]) {
          const d = c1 * k;
          P.beam(B(P, a, d, U(d, ma, ua) - 1.6), B(P, b, d, U(d, mb, ub) - 1.6), 0.55, 1.0);
        }
        // precast rows already landed on some bays
        const done = t > 0.8 ? 0 : [0, 0.5, 0.75, 0.25, 0, 0.4][Math.floor(t * 32) % 6]!;
        if (done > 0) {
          const d = c1 * (1 - done);
          bank(P, a, b, c1, ma + rise + 0.6, mb + rise + 0.6, d, U(d, ma, ua) + 0.6, U(d, mb, ub) + 0.6, C.pale, 1, 9);
        }
        if (P.lod === 0 && wing) {
          P.s(S.CAGE, C.galv, 1.2, 0, i);
          P.both(B(P, a, c1 - 1.5, lowA), B(P, b, c1 - 1.5, lowB), B(P, b, c1 - 1.5, mb + rise), B(P, a, c1 - 1.5, ma + rise), [[a.s, 0], [b.s, 0], [b.s, 3], [a.s, 3]]);
        }
      }
    }
    // back of the bowl
    if (bare) {
      P.s(S.SCAF, C.galv, 1, 0, 10); strip(P, a, b, -0.5, -0.5, -0.5, -0.5, ma + 1, mb + 1, 0, ma + 1, outward(a));
      P.s(S.SCAF, '#8f9396', 0.8, 1, 11); strip(P, a, b, 5, ma, mb, 5, U(5, ma, ua) - 1.5, U(5, mb, ub) - 1.5, 0, 12, outward(a));
      if (P.lod < 2) {
        P.s(S.STEEL, C.maroon); P.beam(B(P, a, -0.6, ma + 1), B(P, b, -0.6, mb + 1), 0.6, 1.1);
        if (wing) {
          lattice(P, B(P, a, -3.5, U(-3.5, ma, ua) - 3), B(P, b, -3.5, U(-3.5, mb, ub) - 3), B(P, a, -3.5, U(-3.5, ma, ua)), B(P, b, -3.5, U(-3.5, mb, ub)), C.maroon, 1, 4, 1.1, 11);
          P.s(S.STEEL, C.maroon, 1.1); P.beam(B(P, a, 0, ua - 9), B(P, a, -3.5, U(-3.5, ma, ua) - 1.5), 0.6, 0.8);
        }
      }
    } else {
      P.s(S.FRAME, C.conc, 1, 0, 12); strip(P, a, b, 0, -0.5, -0.5, 0, ua, ub, 0, 18, outward(a));
      if (P.lod < 2) { P.s(S.CONC, C.conc); P.beam(B(P, a, 0, ua + 0.5), B(P, b, 0, ub + 0.5), 0.7, 1.8); }
    }
    // close the step between a finished and a bare bay
    const nb = (j: number) => { const tt = (j + 0.5) / n; return tt > 0.45 || tt < 0.15 || Math.floor(tt * 12) === 4; };
    for (const [q, j, o, m, u] of [[a, i - 1, -1, ma, ua], [b, i + 1, 1, mb, ub]] as [St, number, number, number, number][]) {
      if (bare || j < 0 || j >= n || !nb(j)) continue;
      P.s(S.CONC, C.conc, 1, 0, 14);
      P.quad({ p: B(P, q, 0, m), uv: [0, 0] }, { p: B(P, q, c1, m), uv: [c1, 0] }, { p: B(P, q, c1, m + rise), uv: [c1, rise] }, { p: B(P, q, 0, u), uv: [0, u - m] }, [q.nz * o, 0, -q.nx * o]);
    }
  }
  // end walls
  {
    const q = st[0]!, out: Vec3 = [-q.nz, 0, q.nx], t = topAt(q.t);
    P.s(S.SCAF, C.galv, 1, 0, 13);
    P.quad({ p: B(P, q, 0, -0.5), uv: [0, 0] }, { p: B(P, q, DEPTH, -0.5), uv: [DEPTH, 0] }, { p: B(P, q, DEPTH, FOOT), uv: [DEPTH, FOOT] }, { p: B(P, q, 0, t * 0.7), uv: [0, t * 0.7] }, out);
  }
  {
    // the south end of the wing stands over a full-height wall of falsework
    const q = st[n]!, out: Vec3 = [q.nz, 0, -q.nx], t = topAt(q.t), m = hAt(q, mid) + 1;
    const E = (d: number, h: number, o = 0): Vec3 => { const p = B(P, q, d, h); return [p[0] + out[0] * o, p[1], p[2] + out[2] * o]; };
    const face = (d0: number, h0: number, d1: number, h1: number, o: number, lo = -0.5) =>
      P.quad({ p: E(d0, lo, o), uv: [d0, lo] }, { p: E(d1, lo, o), uv: [d1, lo] }, { p: E(d1, h1, o), uv: [d1, h1] }, { p: E(d0, h0, o), uv: [d0, h0] }, out);
    P.s(S.SCAF, C.galv, 1, 0, 13);
    face(0, t - 1.5, c1, m + rise - 1.5, -0.6); face(c1, m - 0.5, mid, m - 0.5, -0.6); face(mid, m - 1.5, DEPTH, FOOT, -0.6);
    if (P.lod < 2) {
      P.s(S.CONC, '#c0beb7', 1.2, 0, 8);
      P.beam(E(c1 + 1, m + rise - 0.6), E(-4, lerp(t, m + rise, -4 / c1) - 0.3), 1.1, 1.8);
      P.beam(E(DEPTH, FOOT, 0), E(mid, m, 0), 1.0, 1.4);
      for (const d of [0, 9, 18, 27, 36]) {
        const h = d <= c1 ? lerp(t, m + rise, d / c1) + 2 : lerp(m, FOOT, (d - mid) / (DEPTH - mid)) + 1.5;
        P.s(S.CONC, C.conc, 1.1, 0, 8); P.beam(E(d, 0, 0.3), E(d, h, 0.3), 1.3, 1.3, inward(q));
        if (P.lod === 0) { P.s(S.STEEL, C.rebar); P.beam(E(d, h, 0.3), E(d, h + 3, 0.3), 0.6, 0.6, inward(q)); }
      }
      P.s(S.STEEL, C.maroon, 1.2);
      P.beam(E(-2, m + 1, 0.6), E(mid, m + 1, 0.6), 0.6, 1.1);
      P.beam(E(mid, m - 3, 0.6), E(DEPTH - 8, m - 3, 0.6), 0.6, 1.0);
      if (P.lod === 0) {
        P.s(S.CAGE, C.galv, 1.2, 0, 17);
        P.both(E(0, 0, 1.2), E(c1, 0, 1.2), E(c1, m + rise - 1.5, 1.2), E(0, t - 1.5, 1.2), [[0, 0], [c1, 0], [c1, m + rise - 1.5], [0, t - 1.5]]);
        P.both(E(c1, 0, 1.2), E(DEPTH - 6, 0, 1.2), E(DEPTH - 6, FOOT + 2, 1.2), E(c1, m - 1, 1.2), [[c1, 0], [DEPTH - 6, 0], [DEPTH - 6, FOOT + 2], [c1, m - 1]]);
      }
    }
  }
  // apron of low works in front of the bowl
  if (P.lod < 2) {
    for (let i = 0; i < n; i++) {
      const a = st[i]!, b = st[i + 1]!, sec = Math.floor(a.t * 12);
      if (b.t > 0.9) break;
      const w = DEPTH + 10 + (sec % 3) * 5;
      P.s(S.DECK, '#8a8780', 1, 0, 15); strip(P, a, b, w, 1.2, 1.2, DEPTH, 1.2, 1.2, 0, w - DEPTH, UP);
      P.s(S.CONC, '#8f8d87', 1, 0, 15); strip(P, a, b, w, -0.3, -0.3, w, 1.2, 1.2, 0, 1.5, inward(a));
      if (sec % 4 === 1) {
        P.s(S.SCAF, C.galv, 1, 0, 16); strip(P, a, b, DEPTH + 6, 1.2, 1.2, DEPTH + 6, 7, 7, 0, 6, inward(a));
        P.s(S.DECK, '#8a8780', 1, 0, 16); strip(P, a, b, DEPTH + 6, 7, 7, DEPTH, 7, 7, 0, 6, UP);
      } else if (P.lod === 0 || i % 2 === 0) {
        const q = B(P, between(a, b, 0.5), DEPTH + 5 + r.range(0, 5), 1.2);
        P.s(r.chance(0.5) ? S.CONC : S.STEEL, r.pick(['#b5b3ac', C.timber, C.rebar, C.blue, C.maroon]));
        P.blk(q[0], 1.2, q[2], r.range(3, 6), r.range(0.7, 2.2), 2, Math.atan2(-a.nx, a.nz));
      }
    }
  }
}

/** Back building along Raffles Avenue. s runs west from the north-east corner. */
function back(P: Pen) {
  const f = P.fr([772, -704], [572, -708]); // faces north
  const D = 15;
  // north-east corner: open frame wrapped in scaffold at its head
  openFrame(P, f, 0, 18, 0, D + 6, 3, 1, 21, 0, 2, 1);
  mass(P, f, 3, 15, 5, 16, 18, 23, S.SCAF, C.galv, 1, 22);
  if (P.lod < 2) {
    for (const d of [4, 10, 16]) lattice(P, Q(f, -2, 23, d), Q(f, 18, 23, d), Q(f, -2, 25.5, d), Q(f, 18, 25.5, d), C.maroon, 0, 3);
    P.s(S.STEEL, C.maroon); for (const s of [0, 8, 16]) P.beam(Q(f, s, 25.6, 2), Q(f, s, 25.6, 18), 0.5, 0.7);
    rail(P, Q(f, 0, 18, 0.2), Q(f, 18, 18, 0.2), 1.4, C.blue, true);
    clutter(P, f, 0, 18, 0, 6, 18, 5, 40);
  }

  // tall fins
  mass(P, f, 18, 34, 1.5, D, -0.5, 24, S.FRAME, C.conc, 2, 23);
  fins(P, f, 18, 34, 2, 28, 2.2, 1.5);

  // colonnade between bands of short fins
  openFrame(P, f, 34, 76, 1, D, 1, 0, 24, 0, 2 | 8);
  openFrame(P, f, 34, 76, 0.5, D, 2, 3, 25, 6, 2 | 8);
  mass(P, f, 34, 76, 1, D, 19, 24, S.FRAME, C.conc, 2, 26);
  fins(P, f, 34, 76, 2.5, 7, 2.4, 1.2);
  fins(P, f, 34, 76, 19, 25, 2.4, 1.2);
  fins(P, f, 62, 70, 19, 29, 2.2, 1.5);

  // middle run, stripped of its sheeting by late November
  openFrame(P, f, 76, 112, -1.5, D, 3, 0, 27, 0, 2, 1);
  openFrame(P, f, 76, 100, 6, D, 1, 2, 36, 18, 0, 1);
  // the run steps down toward the west
  openFrame(P, f, 112, 148, 0, D, 1, 0, 28, 0, 2);
  openFrame(P, f, 112, 136, 0, D, 1, 0, 38, 6, 2 | 8, 1);
  openFrame(P, f, 148, 172, 2, D + 2, 2, 2, 37, 0, 2, 1);
  openFrame(P, f, 172, 196, 4, D + 4, 1, 2, 29, 0, 2);
  // remnants of sheeting
  drape(P, f, 172, 184, 0, 6, -3.4, 31);
  if (P.lod < 2) {
    clutter(P, f, 34, 76, 0, D, 24, 18, 1); clutter(P, f, 76, 112, -1.5, 6, 18, 14, 2); clutter(P, f, 76, 100, 6, D, 23, 8, 41);
    clutter(P, f, 100, 112, 6, D, 18, 5, 42); clutter(P, f, 112, 136, 0, D, 12, 8, 3); clutter(P, f, 136, 148, 0, D, 6, 8, 49);
    clutter(P, f, 148, 172, 2, D, 10, 10, 50); clutter(P, f, 172, 196, 4, D, 5, 8, 4);
    rail(P, Q(f, 34, 24, 0.2), Q(f, 76, 24, 0.2), 1.3, C.blue, true);
    rail(P, Q(f, 76, 18, -1.3), Q(f, 112, 18, -1.3), 1.3, C.blue, true);
    rail(P, Q(f, 112, 12, 0.2), Q(f, 136, 12, 0.2), 1.2, '#c9a23a');
    rail(P, Q(f, 136, 6, 0.2), Q(f, 148, 6, 0.2), 1.3, C.blue, true);
    rail(P, Q(f, 148, 10, 2.2), Q(f, 172, 10, 2.2), 1.2, '#c9a23a');
    // columns and steel of the next lift
    for (let s = 140; s < 148; s += 7) {
      P.s(S.CONC, C.conc, 1.1); bx(P, f, s - 0.5, s + 0.5, 6, 10.5, 0.6, 1.6, WALLS | F_TOP);
      bx(P, f, s - 0.5, s + 0.5, 6, 10.5, 11, 12, WALLS | F_TOP);
      P.s(S.STEEL, C.maroon, 1.2); P.beam(Q(f, s, 10.8, 0), Q(f, s, 10.8, 14), 0.4, 0.7);
    }
    P.s(S.STEEL, C.maroon, 1.2); P.beam(Q(f, 136, 10.8, 11.5), Q(f, 148, 10.8, 11.5), 0.4, 0.7);
    for (let s = 152; s < 172; s += 8) {
      P.s(S.CONC, C.conc, 1.1); bx(P, f, s - 0.45, s + 0.45, 10, 12, 3, 3.9, WALLS | F_TOP);
      P.s(S.STEEL, C.rebar); bx(P, f, s - 0.25, s + 0.25, 12, 14, 3.2, 3.7, WALLS);
    }
    // roof steel waiting on the deck
    for (const s of [80, 88, 96]) lattice(P, Q(f, s, 23.2, 6), Q(f, s, 23.2, 15), Q(f, s, 25.4, 6), Q(f, s, 26, 15), C.maroon, 0, 2.6);
    P.s(S.CONC, C.conc);
    for (let s = 40; s < 74; s += P.lod ? 12 : 6) bx(P, f, s, s + 1, 24, 27.5, 11, 12, WALLS | F_TOP);
    P.s(S.STEEL, C.maroon); P.beam(Q(f, 39, 27.8, 11.5), Q(f, 72, 27.8, 11.5), 0.6, 0.8);
    // scaffold stair towers against the front
    falsework(P, f, 108, 114, -5, -1.5, 0, 16, 43, S.STEEL);
    falsework(P, f, 166, 171, -1.5, 2, 0, 9, 44, S.STEEL);
    // hoist mast
    lattice(P, Q(f, 90, 0, -3), Q(f, 90, 26, -3), Q(f, 91.6, 0, -3), Q(f, 91.6, 26, -3), '#c9a23a', 2, 1.8);
    lattice(P, Q(f, 90, 0, -3), Q(f, 90, 26, -3), Q(f, 90, 0, -1.5), Q(f, 90, 26, -1.5), '#c9a23a', 2, 1.8);
    P.s(S.CABIN, '#b8b8b4', 1, 0, 3); bx(P, f, 91.8, 95, 9, 11.6, -3.4, -1.7, F_ALL);
  }
  // cores rising behind the frame
  core(P, 668, -684, 11, 10, 30, 0.02, 31);
  core(P, 690, -684, 8, 9, 27, 0.02, 34);
  mass(P, P.fr([662, -672], [678, -672]), 0, 14, 0, 8, -0.5, 21, S.SCAF, C.galv, 0, 33, S.DECK);
  core(P, 712, -680, 9, 8, 29, 0.3, 35);
}

function fins(P: Pen, f: Frame, s0: number, s1: number, h0: number, h1: number, pitch: number, depth: number) {
  if (P.lod === 2) { P.s(S.FINS, C.pale, 1, 0, 3); P.rect(f, s0, h0, s1, h1, 0); return; }
  const n = Math.round((s1 - s0) / (P.lod ? pitch * 1.5 : pitch)), w = (s1 - s0) / n;
  P.s(S.CONC, '#a8a69f', 1.1, 1, 5);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * w;
    P.box(f, s - 0.25, h0, -depth - 0.3, s + 0.25, h1, 0.2, F_FRONT | F_LEFT | F_RIGHT | (P.lod ? 0 : F_TOP), 0.6);
  }
}

/** Remnant of debris sheeting hung in bays. */
function drape(P: Pen, f: Frame, s0: number, s1: number, h0: number, h1: number, o: number, seed: number) {
  const r = new Rng(seed), n = P.lod ? 1 : Math.max(1, Math.round((s1 - s0) / 4.5)), bw = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * bw, top = h1 + r.range(-0.5, 1), bot = h0 > 0 ? h0 + r.range(0, 2) : -0.3, q = o + r.range(0, 0.4);
    P.s(S.SHEET, C.sheet, 1.2, 0, seed + i);
    P.rect(f, a, bot, a + bw, top, q, { ao: [0.85, 1] });
    P.box(f, a, bot, q - 2, a + bw, top, q, F_LEFT | F_RIGHT | F_TOP, 0.7);
  }
}

/** Open concrete podium on the east side, stepping down toward the water. */
function east(P: Pen) {
  const f = P.fr([772, -612], [770, -682]); // faces east, s runs north
  openFrame(P, f, 0, 36, 0, 20, 2, 1, 41);
  openFrame(P, f, 36, 70, 0, 26, 3, 1, 42);
  openFrame(P, f, 8, 30, 8, 20, 1, 2, 43, 12);
  openFrame(P, f, 44, 64, 10, 28, 1, 2, 44, 18);
  const g = P.fr([792, -600], [774, -626]);
  mass(P, g, 0, 26, 0, 12, -0.5, 5, S.FRAME, C.conc, 2, 45);
  if (P.lod < 2) {
    clutter(P, f, 0, 36, 0, 8, 12, 12, 5); clutter(P, f, 36, 70, 0, 10, 18, 14, 6); clutter(P, f, 44, 64, 10, 28, 23, 10, 7);
    clutter(P, f, 8, 30, 8, 20, 17, 8, 47); clutter(P, g, 0, 26, 0, 12, 5, 10, 8);
    for (const [s0, s1, h] of [[0, 36, 12], [36, 70, 18]] as const) rail(P, Q(f, s0, h, 0.2), Q(f, s1, h, 0.2), 1.4, C.blue, true);
    rail(P, Q(g, 0, 5, 0.2), Q(g, 26, 5, 0.2), 1.4, C.blue, true);
    // roof truss springing over the upper deck
    for (let s = 46; s <= 62; s += P.lod ? 8 : 4) lattice(P, Q(f, s, 23, 30), Q(f, s, 27, 6), Q(f, s, 26.5, 30), Q(f, s, 28.6, 6), C.maroon, 1, 3.2, 1.1, 10);
    P.s(S.STEEL, C.maroon);
    for (const d of [8, 18, 28]) { const h = lerp(28.6, 26.5, (d - 6) / 24); P.beam(Q(f, 45, h, d), Q(f, 63, h, d), 0.5, 0.6); }
    P.s(S.CONC, C.pale); for (let s = 46; s <= 62; s += 8) bx(P, f, s - 0.5, s + 0.5, 18, lerp(23, 27, 22 / 24), 7.5, 8.5, WALLS);
    falsework(P, f, 60, 70, -3.5, 0, 0, 20, 46, S.STEEL, 4);
    falsework(P, f, 30, 38, -3.5, 0, 0, 14, 48, S.STEEL, 4);
  }
}

/** Falsework tower under the cantilevered deck at the south-east corner. */
function tower(P: Pen) {
  const f = P.fr([758, -536], [786, -540]); // faces south
  const W = 26, D = 38, H = 22;
  falsework(P, f, 0, W, 0, D, -0.5, H - 4, 51, 0);
  mass(P, f, 3, W - 3, 3, D - 3, H - 5, H + 1, S.SCAF, '#8d9194', 1, 57, 0);
  // deck rising toward the bay, its nose cut back on the west
  const o0 = -5, o1 = W + 9, e0 = -9, e1 = D + 2;
  const Y = (d: number) => H + 1 + ((e1 - d) / (e1 - e0)) * 3;
  const R = (s: number, d: number, up = 0) => Q(f, s, Y(d) + up, d);
  const nose = (s: number) => e0 + Math.max(0, (14 - s) / 19) * 9;
  const ctr = Q(f, W / 2, H, D / 2);
  // splayed head of the falsework
  const lo = [Q(f, 0, H - 5, 0), Q(f, W, H - 5, 0), Q(f, W, H - 5, D), Q(f, 0, H - 5, D)];
  const hi = [R(-3, -3.5), R(W + 4, -4), R(W + 4, D), R(-3, D)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, L = i % 2 ? D : W, m = mix3(lo[i]!, lo[j]!, 0.5);
    const uv: [number, number][] = [[0, 0], [L, 0], [L, 8], [0, 8]];
    if (P.lod === 0) { P.s(S.CAGE, C.galv, 1.3, 0, 52 + i); P.both(lo[i]!, lo[j]!, hi[j]!, hi[i]!, uv); }
    else { P.s(S.SCAF, C.galv, 1, 1, 52); P.quad({ p: lo[i]!, uv: uv[0] }, { p: lo[j]!, uv: uv[1] }, { p: hi[j]!, uv: uv[2] }, { p: hi[i]!, uv: uv[3] }, [m[0] - ctr[0], 0, m[2] - ctr[2]]); }
  }
  const panel = (s0: number, s1: number, d0a: number, d0b: number, d1: number, up: number, down = false) =>
    P.quad({ p: R(s0, d0a, up), uv: [s0, d0a] }, { p: R(s1, d0b, up), uv: [s1, d0b] }, { p: R(s1, d1, up), uv: [s1, d1] }, { p: R(s0, d1, up), uv: [s0, d1] }, down ? DOWN : UP);
  // decked in strips; the northern strips are still bare steel
  const cuts = [o0, 4, 14, 24, o1];
  const reach = [14, 24, 30, 18];
  for (let i = 0; i < 4; i++) {
    const a = cuts[i]!, b = cuts[i + 1]!, end = P.lod === 2 ? e1 : reach[i]!;
    P.s(S.DECK, i % 2 ? '#7a6a62' : '#6f7072', 1, i === 1 || i === 3 ? 4 : 2, 53 + i); panel(a, b, nose(a), nose(b), end, 1.2);
    P.s(S.DECK, '#5a3a38', 1.3, 3, 53); panel(a, b, nose(a), nose(b), end, 0.7, true);
  }
  P.s(S.STEEL, C.maroon, 1.3);
  const edge: [number, number][] = [[o0, nose(o0)], [14, e0], [o1, e0], [o1, e1], [o0, e1]];
  edge.forEach(([s, d], i) => {
    const [s2, d2] = edge[(i + 1) % 5]!, m = R((s + s2) / 2, (d + d2) / 2);
    P.quad(R(s, d, 0.1), R(s2, d2, 0.1), R(s2, d2, 1.4), R(s, d, 1.4), [m[0] - ctr[0], 0, m[2] - ctr[2]]);
    if (P.lod < 2) P.quad(R(s, d, 0.1), R(s2, d2, 0.1), R(s2, d2, 1.4), R(s, d, 1.4), [ctr[0] - m[0], 0, ctr[2] - m[2]]);
  });
  if (P.lod < 2) {
    P.s(S.STEEL, '#74393b', 1.3);
    const step = P.lod ? 5 : 2.5;
    for (let s = o0 + 1.5; s < o1; s += step) P.beam(R(s, nose(s), 0.3), R(s, e1, 0.3), 0.45, 1.2);
    for (let d = e0 + 8; d < e1; d += P.lod ? 9 : 6) P.beam(R(o0, d, 0.1), R(o1, d, 0.1), 0.6, 1.4);
    rail(P, R(14, e0, 1.4), R(o1, e0, 1.4), 1.2, '#c9a23a'); rail(P, R(o1, e0, 1.4), R(o1, 28, 1.4), 1.2, '#c9a23a');
    rail(P, R(o0, nose(o0), 1.4), R(14, e0, 1.4), 1.2, '#c9a23a');
    // material landed on the deck
    const r = new Rng(5);
    for (let i = 0; i < (P.lod ? 5 : 14); i++) {
      const s = r.range(2, 30), d = r.range(0, 20), q = R(s, d, 1.1);
      P.s(S.STEEL, r.pick([C.timber, C.rebar, C.blue, '#b8b6b0', C.maroon]));
      P.blk(q[0], q[1] - P.gy, q[2], r.range(2, 6), r.range(0.5, 1.4), r.range(1.2, 2.5), -0.14 + (i % 2) * 1.57);
    }
    // columns and rakers springing from the deck
    for (const [s, d, h] of [[8, 6, 5], [18, 6, 6], [28, 6, 6], [18, 18, 7], [28, 18, 7]] as const) {
      P.s(S.CONC, C.pale, 1.1); P.beam(R(s, d, 1), R(s, d, h), 1.1, 1.1, [1, 0, 0]);
      if (!P.lod) { P.s(S.STEEL, C.rebar); P.beam(R(s, d, h), R(s, d, h + 2.5), 0.5, 0.5, [1, 0, 0]); }
    }
    P.s(S.STEEL, C.maroon, 1.2); P.beam(R(18, 6, 7.2), R(28, 6, 7.2), 0.6, 0.9); P.beam(R(18, 18, 8.2), R(28, 18, 8.2), 0.6, 0.9);
    if (P.lod === 0) {
      // boarded lifts
      const w = sides(P, f, 0, W, 0, D);
      P.s(S.STEEL, '#8a8478', 1.2);
      for (const k of [0, 1]) for (let h = 6; h < H - 5; h += 6) P.box(w[k]!, 0, h, -0.9, w[k]!.len, h + 0.15, 0.1, F_FRONT | F_TOP | F_BOTTOM);
    }
  }

  // gabled red truss hall in front of the end of the wing
  const g = P.fr([724, -533], [748, -536]);
  const HD = 22;
  mass(P, g, 3, 21, 5, HD - 2, -0.5, 8, S.FRAME, C.conc, 4, 54, 0);
  P.s(S.STEEL, C.maroon, 1.2); bx(P, g, 0, 24, 8, 9.2, 0, HD, WALLS | F_BOTTOM);
  P.s(S.DECK, '#6f7072', 1, 2, 54); P.cap(ring(g, 0, 24, 0, HD), 9.2);
  if (P.lod === 2) { mass(P, g, 1, 23, 2, HD - 2, 9, 14, S.FINS, C.maroon, 1, 55, S.STEEL); return; }
  P.s(S.STEEL, C.maroon, 1.3);
  const st = P.lod ? 5 : 2.5;
  for (let d = 1; d <= HD - 0.9; d += st) {
    P.beam(Q(g, 1, 9, d), Q(g, 1, 13, d), 0.5, 0.5, [1, 0, 0]); P.beam(Q(g, 23, 9, d), Q(g, 23, 13, d), 0.5, 0.5, [1, 0, 0]);
    P.beam(Q(g, 1, 13, d), Q(g, 12, 18, d), 0.5); P.beam(Q(g, 23, 13, d), Q(g, 12, 18, d), 0.5);
    P.beam(Q(g, 1, 13, d), Q(g, 23, 13, d), 0.35);
    if (!P.lod) { P.rod(Q(g, 12, 13, d), Q(g, 12, 18, d), 0.18); P.rod(Q(g, 6, 13, d), Q(g, 6.5, 15.5, d), 0.15); P.rod(Q(g, 18, 13, d), Q(g, 17.5, 15.5, d), 0.15); }
  }
  for (const [s, h] of [[1, 13], [23, 13], [12, 18], [6.5, 15.5], [17.5, 15.5]] as const) P.beam(Q(g, s, h, 1), Q(g, s, h, HD - 1), 0.4);
  rail(P, Q(g, 0, 9.2, 0.2), Q(g, 24, 9.2, 0.2), 1.4, C.blue, true);
  P.s(S.CONC, C.pale); for (const s of [3, 21]) { const q = Q(g, s, 0, 1.5); P.col(q[0], 0, q[2], 0.7, 8, 8); }
}

/** Rows of stacked material in a laydown bay. */
function laydown(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, kind: number, seed: number) {
  const r = new Rng(seed);
  const [L, Wd, gap] = ([[8, 2.2, 1.2], [11, 1.6, 1.4], [6.1, 2.5, 0.8], [4, 3, 1.5], [10, 1.0, 1.6]] as const)[kind]!;
  const k = P.lod ? 2 : 1;
  for (let d = d0; d + Wd <= d1; d += (Wd + gap) * k) for (let s = s0; s + L <= s1; s += L + 2) {
    if (r.chance(0.22)) continue;
    const t = r.range(0.8, 2.4);
    if (kind === 0) { P.s(S.CONC, r.chance(0.5) ? '#b6b4ad' : '#a3a19a', 1, 1); bx(P, f, s, s + L, h, h + t, d, d + Wd); }
    else if (kind === 1) { P.s(S.STEEL, C.rebar); bx(P, f, s, s + L, h, h + t * 0.5, d, d + Wd); }
    else if (kind === 2) { P.s(S.CABIN, r.pick(['#5a6c80', '#7e5a50', '#73786c', '#a8a8a4', '#a08c60']), 1, 1, seed); bx(P, f, s, s + L, h, h + (r.chance(0.35) ? 5.2 : 2.6), d, d + Wd); }
    else if (kind === 3) { P.s(S.STEEL, r.pick([C.timber, C.timber, C.blue, '#b4b2ac', '#8d9194'])); bx(P, f, s, s + L, h, h + t * 0.7, d, d + Wd); }
    else { P.s(S.STEEL, r.chance(0.7) ? C.maroon : '#8d9194'); bx(P, f, s, s + L, h, h + t * 0.6, d, d + Wd); }
  }
}

function truck(P: Pen, x: number, z: number, ang: number, col: Hex, kind: number) {
  const dx = Math.cos(ang), dz = Math.sin(ang);
  if (kind === 2) { // excavator
    P.s(S.STEEL, '#3a3a3a'); P.blk(x, 0.2, z, 4.5, 1, 3.2, ang);
    P.s(S.STEEL, C.yellow); P.blk(x - dx * 0.4, 1.2, z - dz * 0.4, 3.6, 1.6, 2.8, ang);
    P.beam(P.p(x + dx, 2.4, z + dz), P.p(x + dx * 4, 5, z + dz * 4), 0.6, 0.8);
    P.beam(P.p(x + dx * 4, 5, z + dz * 4), P.p(x + dx * 6, 1, z + dz * 6), 0.5, 0.6);
    return;
  }
  P.s(S.STEEL, '#34363a'); P.blk(x, 0.2, z, 9, 1.1, 2.5, ang, WALLS);
  P.s(S.STEEL, col); P.blk(x + dx * 3.5, 1.1, z + dz * 3.5, 2.2, 2.2, 2.5, ang);
  if (kind === 0) { P.s(S.STEEL, '#c8c6c0'); P.beam(P.p(x - dx * 4, 2.6, z - dz * 4), P.p(x + dx * 2, 2.2, z + dz * 2), 2.1, 2.1); }
  else { P.s(S.STEEL, '#7a6a58'); P.blk(x - dx * 1.2, 1.3, z - dz * 1.2, 6.4, 1.6, 2.5, ang); }
}

/** Low works on the reclaimed land and the western yard. */
function yard(P: Pen) {
  P.s(S.YARD, '#8a847a', 1, 0, 1); P.cap(SITE, 0.25);

  // sheet piles and edge netting along the water
  let u = 0;
  for (let i = 0; i < SHORE.length - 1; i++) {
    const f = P.fr(SHORE[i]!, SHORE[i + 1]!);
    P.s(S.PILE, '#6a3a2c', 1, 0, i); P.rect(f, 0, -4, f.len, 0.9, 1.6, { u });
    P.s(S.CONC, '#77746e'); P.box(f, 0, 0.2, -1, f.len, 0.9, 1.6, F_TOP);
    if (P.lod < 2) {
      rail(P, at(f, 0, 0.9, 1.2), at(f, f.len, 0.9, 1.2), 1.5, i >= 3 ? C.blue : '#b8b6b0', i >= 3);
      if (P.lod === 0) {
        P.s(S.PILE, '#6e3c2c', 1, 1, i);
        for (let s = 2; s < f.len; s += 4.5) { const q = at(f, s, 0, 1.9); P.col(q[0], -4, q[2], 0.6, 1.0, 5); }
      }
    }
    u += f.len;
  }
  // pale hoarding behind the western shore
  const w = P.fr([594, -522], [700, -522]);
  P.s(S.CONC, '#b9b9b6', 0.8, 2, 3); P.rect(w, 0, 0, 90, 3.4, 0); P.quad(at(w, 90, 0, -0.1), at(w, 0, 0, -0.1), at(w, 0, 3.4, -0.1), at(w, 90, 3.4, -0.1));

  // basement works of the arena floor
  const a = P.fr([596, -556], [700, -556]);
  mass(P, a, 0, 100, 0, 64, -0.5, 1.0, S.CONC, '#9a9892', 0, 61);
  mass(P, a, 8, 44, 30, 60, 1.0, 5.5, S.FRAME, C.conc, 2, 62);
  falsework(P, a, 56, 84, 34, 58, 1.0, 7, 63);
  mass(P, a, 60, 96, 6, 26, 1.0, 3.2, S.CONC, '#a09e98', 0, 67);
  if (P.lod < 2) {
    // retaining walls and a grid of column starters
    P.s(S.CONC, '#aeaca6', 1, 0, 68);
    bx(P, a, 4, 52, 1, 3.6, 4, 4.7); bx(P, a, 4, 4.7, 1, 3.6, 4, 26); bx(P, a, 28, 28.7, 1, 3.0, 4, 20); bx(P, a, 48, 48.7, 1, 4.5, 30, 60);
    for (let s = 10; s < 52; s += P.lod ? 16 : 8) for (let d = 10; d < 26; d += 8) {
      P.s(S.CONC, C.conc, 1, 1); bx(P, a, s, s + 1.1, 1, 5, d, d + 1.1, WALLS | F_TOP);
      if (!P.lod) { P.s(S.STEEL, C.rebar); bx(P, a, s + 0.2, s + 0.9, 5, 7, d + 0.2, d + 0.9, WALLS); }
    }
    P.s(S.DECK, '#8a8780', 1, 4, 69); P.cap(ring(a, 30, 54, 6, 26), 1.08);
    P.s(S.DECK, '#8a8780', 1, 4, 70); P.cap(ring(a, 62, 80, 8, 24), 3.28);
    clutter(P, a, 8, 44, 30, 60, 5.5, 18, 13); clutter(P, a, 80, 96, 6, 26, 3.2, 8, 14); clutter(P, a, 56, 84, 34, 58, 7, 10, 15);
    rail(P, Q(a, 8, 5.5, 30.2), Q(a, 44, 5.5, 30.2), 1.3, C.blue, true);
    rail(P, Q(a, 60, 3.2, 6.2), Q(a, 96, 3.2, 6.2), 1.1, '#c9a23a');
    laydown(P, a, 86, 100, 32, 60, 1, 0, 71);
    // formwork over props for the next pour
    falsework(P, a, 12, 34, 36, 52, 5.5, 9, 72, 0);
    P.s(S.DECK, '#8a8780', 1, 4, 72); P.cap(ring(a, 11, 35, 35, 53), 9);
    P.s(S.STEEL, C.timber); bx(P, a, 11, 35, 8.7, 9, 35, 53, WALLS);
  }

  // site offices
  cabins(P, P.fr([556, -600], [580, -560]), 2, 5, 4, 2, 65);
  cabins(P, P.fr([604, -530], [650, -528]), 0, 6, 0, 2, 66);
  cabins(P, P.fr([560, -650], [556, -700]), 0, 4, 0, 2, 64);
  cabins(P, P.fr([548, -640], [556, -612]), 0, 4, 2, 2, 73);
  // western works: a low frame and a casting bed
  const wf = P.fr([566, -618], [588, -618]);
  mass(P, wf, 0, 20, 0, 16, -0.5, 5, S.FRAME, C.conc, 2, 74);

  if (P.lod < 2) {
    const L = (x: number, z: number, ang: number, len: number, dep: number, kind: number, seed: number) =>
      laydown(P, P.fr([x, z], [x + Math.cos(ang) * len, z + Math.sin(ang) * len]), 0, len, 0, dep, 0.2, kind, seed);
    L(648, -528, -0.03, 48, 12, 0, 81);
    L(700, -530, -0.05, 22, 12, 4, 82);
    L(540, -604, 0.3, 40, 16, 2, 83);
    L(572, -612, 0, 22, 22, 1, 84);
    L(598, -624, 0, 40, 10, 3, 85);
    L(790, -588, -1.57, 22, 10, 3, 86);
    L(786, -668, -1.4, 24, 10, 1, 87);
    L(576, -578, 0, 18, 16, 2, 88);
    L(570, -556, -0.5, 26, 10, 0, 89);
    L(640, -624, 0, 44, 12, 1, 90);
    L(704, -596, 0.1, 12, 30, 4, 91);
    L(786, -640, -1.9, 10, 8, 0, 92);
    L(700, -548, 0, 12, 8, 3, 93);
    L(556, -584, 1.0, 20, 10, 4, 94);
    clutter(P, wf, 0, 20, 0, 16, 5, 10, 75);
    clutter(P, a, 6, 28, 6, 26, 1, 10, 76);
    rail(P, Q(wf, 0, 5, 0.2), Q(wf, 20, 5, 0.2), 1.3, C.blue, true);
    const r = new Rng(77);
    const T: [number, number, number][] = [[620, -548, 0], [640, -549, 0.1], [672, -548, 3.1], [712, -548, 0], [592, -600, 1.5], [700, -590, 1.7], [702, -600, 1.6], [760, -526, 0], [708, -560, 1.4], [786, -660, 1.9], [556, -660, 1.4], [700, -612, 2.0], [590, -575, 1.6], [588, -640, 0.3], [660, -549, 0], [790, -560, 1.5], [792, -530, 0.4], [600, -548, 0.2]];
    T.forEach(([x, z, ang], i) => { if (!P.lod || i % 2 === 0) truck(P, x, z, ang, r.pick(['#c8c8c4', '#a83a30', '#3f6a9a', C.yellow]), i % 3); });
    // spoil heaps
    P.s(S.YARD, '#7a6a58', 1, 1, 2);
    for (const [x, z, s] of [[584, -604, 6], [650, -630, 5], [706, -612, 5], [578, -552, 4.5]] as const) if (pointInPoly(x, z, SITE) && distToRing(x, z, SITE) > 5) P.g.blob(x, P.gy, z, s, s * 0.45, s * 0.8, P.lod ? 6 : 9, 0.25, x, true);
  }
}

/** Hoarding with original murals under a covered walkway on Raffles Avenue. */
function frontage(P: Pen) {
  const runs: [Vec2, Vec2, boolean][] = [
    [[797, -616], [776, -640], false], [[776, -640], [790, -662], false], [[790, -662], [797, -695], false],
    [[797, -695], [770, -715], true], [[770, -715], [706, -719], true], [[706, -719], [650, -722], true],
    [[650, -722], [624, -712], true], [[624, -712], [548, -712], true], [[548, -712], [530, -688], false],
  ];
  let u = 0;
  for (const [a, b, cover] of runs) {
    const f = P.fr(a, b), H = 3.4;
    P.s(S.MURAL, '#d6d4ce', 1, cover ? 1 : 0, 1); P.rect(f, 0, -0.5, f.len, H, 0, { u, v: -0.5 });
    P.s(S.STEEL, '#7c7e80', 0.7); P.quad(at(f, f.len, -0.5, -0.1), at(f, 0, -0.5, -0.1), at(f, 0, H, -0.1), at(f, f.len, H, -0.1));
    if (cover && P.lod < 2) {
      P.s(S.STEEL, '#8e8c86', 1, 1); P.box(f, 0, H + 0.1, -0.2, f.len, H + 0.75, 2.6, F_FRONT | F_TOP | F_LEFT | F_RIGHT);
      P.s(S.LAMP, '#f2efe6', 0.5, 1); P.box(f, 0, H + 0.08, -0.2, f.len, H + 0.1, 2.6, F_BOTTOM);
      if (P.lod === 0) {
        P.s(S.STEEL, '#6e7072');
        for (let s = 1; s < f.len; s += 6) P.box(f, s - 0.1, 0, 2.3, s + 0.1, H + 0.1, 2.5, WALLS);
      }
    }
    u += f.len;
  }
}


// Tower cranes stand in the middle and on the western half with their jibs turned away from the Bayfront bridge,
// and lower crawler and mobile cranes serve the east wing, so only a few jib tips rise above the skyline seen
// from that bridge.
function cranes(P: Pen) {
  luffer(P, 704, -636, 40, -2.65, 48, 0.8);
  luffer(P, 652, -664, 48, -2.35, 56, 0.88);
  luffer(P, 616, -662, 42, 2.8, 50, 0.9);
  luffer(P, 646, -590, 42, 2.95, 50, 0.85);
  luffer(P, 600, -604, 50, -2.2, 52, 1.05);
  crawler(P, 688, -624, 0.9, 56, 1.0, C.yellow, 0.2);
  crawler(P, 704, -570, -0.4, 46, 1.0, '#c8c8c4', 0.2);
  crawler(P, 590, -640, 0.5, 54, 1.0, '#c8c8c4');
  crawler(P, 566, -700, 0.9, 46, 1.0, '#b8b4a8');
  crawler(P, 774, -589, 2.3, 36, 1.2, C.yellow, 0.2);
  mobile(P, 782, -668, -2.5, 40, 1.1);
  if (P.lod === 0) for (const [x, h, z, hx, hy, hz, , warm] of ZONES) {
    const L = Math.max(hx, hz), cnt = Math.max(1, Math.floor((L * 2) / 8 + 0.5));
    P.s(S.LAMP, warm > 0.25 ? '#ffe9cc' : '#eef3ff', 2.4);
    for (let i = 0; i < cnt; i++) {
      const u = -L + ((i + 0.5) * L * 2) / cnt;
      if (hx > hz) P.blk(x + u, h + hy * 0.55, z - 1.2, 1.6, 0.25, 0.3, 0, F_ALL);
      else P.blk(x + 1.2, h + hy * 0.55, z + u, 0.3, 0.25, 1.6, 0, F_ALL);
    }
  }
  for (const [x, h, z, , , , base] of LAMPS) {
    if (base >= 0) mast(P, Math.min(x, 796), h, z, base, x * 0.1);
    else if (P.lod < 2) lamp(P, P.p(x, h, z), 1.0, 3);
  }
}

export function site(P: Pen) {
  yard(P); frontage(P); bowl(P); back(P); east(P); tower(P); cranes(P);
}
