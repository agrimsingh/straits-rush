// The launch run: a braced ramp, its flanks and the tower-framed cradle that throws karts skyward.
import { Frame, UP, add, cross, len, lerp, lerp3, mul, norm, shade, sub, v3, type Mat, type V3 } from '../../geo';
import { blocks, cushion } from './edges';
import { K, TEAL, type B, type Yard } from './kit';
import { camTower, gantry, mast, trussRun } from './rigs';
import type { Site } from './site';

export const RAMP0 = 1723;

/** Point on the flight path `d` metres along it, with its frame (+z backward). */
export function flight(S: Site) {
  const tr = S.t.data.transfers[0]!, pts = tr.points.map(v3), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
  const total = cum[cum.length - 1]!;
  const at = (d: number): Frame => {
    let i = 1;
    while (i < pts.length - 1 && cum[i]! < d) i++;
    const a = pts[Math.max(0, i - 2)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    return Frame.along(lerp3(pts[i - 1]!, pts[i]!, Math.max(0, Math.min(1, (d - cum[i - 1]!) / (cum[i]! - cum[i - 1]!)))), sub(b, a));
  };
  return { tr, at, total, pts };
}

/** Where the kit's guide hoops hang along the flight. */
export function hoops(S: Site): { c: V3; dir: V3; R: number }[] {
  const tr = S.t.data.transfers[0]!, pts = tr.points.map(v3), R = Math.max(5.5, Math.min(8, tr.halfWidth)), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
  const out: { c: V3; dir: V3; R: number }[] = [];
  for (let d = 50; d < cum[cum.length - 1]! - 20; d += 40) {
    let i = 1;
    while (i < pts.length - 1 && cum[i]! < d) i++;
    const dir = norm(sub(pts[i]!, pts[i - 1]!)), up = norm(cross(cross(dir, UP), dir));
    out.push({ c: add(pts[i - 1]!, up, R * 0.75), dir, R: R * 0.8 });
  }
  return out;
}

/** Truss ring in the xy plane of f. */
export function trussRing(b: B, f: Frame, R: number, w: number, m: Mat, led: number, n = 32, pads?: number) {
  const N = b.fine ? n : Math.max(12, n >> 1);
  const P = (i: number, r: number, z: number) => { const a = (i / N) * Math.PI * 2; return f.p(Math.cos(a) * r, Math.sin(a) * r, z); };
  const loop = (r: number, z: number) => Array.from({ length: N + 1 }, (_, i) => P(i, r, z));
  const r = Math.max(0.04, w * 0.09);
  for (const [rr, z] of [[R, w / 2], [R, -w / 2], [R + w, w / 2], [R + w, -w / 2]] as const) b.g.sweepTube(loop(rr, z), b.fine ? r : r * 1.6, m, b.fine ? 5 : 3);
  for (let i = 0; i < N; i++) {
    for (const z of b.fine ? [w / 2, -w / 2] : [0]) b.g.tube(P(i, i % 2 ? R : R + w, z), P(i + 1, i % 2 ? R + w : R, z), r * 0.6, r * 0.6, m, 3);
    if (b.fine && i % 2 === 0) b.g.tube(P(i, R + w, -w / 2), P(i, R + w, w / 2), r * 0.6, r * 0.6, m, 3);
  }
  b.g.sweepTube(loop(R - r * 1.5, w / 2), r * 1.5, K.led(led, 1.3), b.fine ? 5 : 3);
  if (pads !== undefined) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8, c = Math.cos(a), s = Math.sin(a);
    const rad = f.d(c, s, 0), tan = f.d(-s, c, 0), g = new Frame(f.p(c * (R + w / 2), s * (R + w / 2), 0), tan, rad, f.z);
    b.box(g, 0, 0, 0, R * 0.32, w + 0.25, w + 0.25, K.block(i % 2 ? pads : 0xd8d6ce), 0.06, true);
  }
}

export function buildLaunch(y: Yard, S: Site) {
  const F = flight(S), end = F.tr.s0 - 2.6, foot = S.t.data.paths[0]!.anchors['ramp-foot'] ?? 1744;
  const clad = y.look.clad;
  const G = (p: V3) => S.env.ground(p[0], p[2], 4);
  const drop = (p: V3) => Math.max(0, p[1] - G(p));

  // ---- Edges of the ramp.
  for (const side of [1, -1]) {
    for (let s = RAMP0, i = 0; s < end - 1; s += 32, i++) {
      const l = S.edge(s, Math.min(end, s + 32), side);
      y.draw(s / 40, 100 + i * 2 + side, (b) => {
        if (clad) cushion(b, l, { h: 1.05, d: 0.6, group: 6, alt: 2, boards: i + (side > 0 ? 0 : 2), every: 4, seed: i });
        else blocks(b, l, { h: 1.1, d: 0.58, group: 6, alt: 2, boards: i * 2 + (side > 0 ? 0 : 1), every: 8, seed: i * 3 });
      });
    }
    // Chase strips along the inner foot of the barrier carry the boost cue.
    const l = S.edge(RAMP0 + 2, end, side, 0, 4);
    y.draw(44, 7 + side, (b) => {
      const n = Math.floor(l.length / 4);
      for (let i = 0; i < n; i++) {
        const a = i * 4 + 0.3, c = a + 3.4, top = clad ? 1.05 : 1.1;
        b.bar(l.at(a, 0.3, top + 0.05), l.at(c, 0.3, top + 0.05), 0.22, 0.1, b.k.iron, l.o(a));
        b.quad(l.at(a + 0.1, -0.015, 0.98 - (clad ? 0.05 : 0)), l.at(c - 0.1, -0.015, 0.98 - (clad ? 0.05 : 0)), l.at(c - 0.1, -0.015, 1.04 - (clad ? 0.05 : 0)), l.at(a + 0.1, -0.015, 1.04 - (clad ? 0.05 : 0)), mul(l.o(a), -1), K.led(TEAL, 1.2));
        b.quad(l.at(a + 0.1, 0.24, top + 0.105), l.at(c - 0.1, 0.24, top + 0.105), l.at(c - 0.1, 0.36, top + 0.105), l.at(a + 0.1, 0.36, top + 0.105), UP, K.led(TEAL, 1.0));
      }
    });

    // ---- Flank: a service walkway on scaffold, or clad bays.
    const s0 = foot + 4, bay = 3, n = Math.floor((end - s0) / bay), e0 = 0.7, e1 = 3.0;
    y.clear.push({ ring: [...S.edge(s0, end, side, 0.5, 10).pts, ...S.edge(s0, end, side, 5, 10).pts.reverse()].map((p): [number, number] => [p[0], p[2]]), y: 4, trees: true });
    for (let c0 = 0; c0 < n; c0 += 8) y.draw((s0 + c0 * bay) / 40, 200 + c0 + side, (b) => {
      const k = b.k, at = (i: number, e: number, h = -0.25) => S.out(s0 + i * bay, side, e, h);
      const dn = (p: V3, h = 0): V3 => [p[0], G(p) + h, p[2]];
      for (let i = c0; i < Math.min(n, c0 + 8); i++) {
        const A = at(i, e0), Bq = at(i + 1, e0), C = at(i + 1, e1), D = at(i, e1), o = norm(sub(D, A));
        const hgt = drop(D);
        b.quad(A, Bq, C, D, UP, clad ? K.ply(0x7d6a52) : K.grate(), [i * bay, 0, i * bay + bay, 0, i * bay + bay, e1 - e0, i * bay, e1 - e0]);
        b.quad(A, Bq, C, D, [0, -1, 0], k.iron);
        b.girder(add(D, UP, -0.2), add(C, UP, -0.2), 0.2, 0.4, k.main);
        b.rail(D, C, k.galv, 1.1);
        if (hgt < 0.5) continue;
        const lifts = Math.max(1, Math.round(hgt / 2));
        if (clad) {
          // Tensioned skins between exposed columns.
          const idx = (Math.floor(i / 2) + (side > 0 ? 0 : 3)) % b.art.boards.length;
          b.bar(dn(D), D, 0.25, 0.25, k.second);
          const lo = Math.max(G(D) + 0.3, D[1] - 2.6), fwd = side > 0;
          const p0: V3 = [D[0], lo, D[2]], p1: V3 = [C[0], Math.max(G(C) + 0.3, C[1] - 2.6), C[2]];
          b.quad(p0, p1, add(C, UP, -0.4), add(D, UP, -0.4), o, K.skin(b.art.tones[idx]!), [0, 0, bay, 0, bay, 2, 0, 2], 0.8, 1);
          b.quad(dn(at(i, e0)), dn(at(i + 1, e0)), Bq, A, o, K.hole);
          if (hgt > 1.6 && i % 2 === 0 && i + 2 <= n) {
            const E = at(i + 2, e1 + 0.03), D2 = at(i, e1 + 0.03), yb = Math.min(D2[1], E[1]) - 1.7;
            const [L0, L1] = fwd ? [E, D2] : [D2, E];
            b.printQ([L0[0], yb, L0[2]], [L1[0], yb, L1[2]], [L1[0], yb + 1.25, L1[2]], [L0[0], yb + 1.25, L0[2]], b.art.boards[idx]!);
          }
          if (lo > G(D) + 0.6) b.t(dn(D, 0.2), p1, 0.05, k.galv);
        } else {
          for (const [P, Q] of [[D, C], [A, Bq]] as const) {
            if (P === A && !b.fine) continue;
            b.t(dn(P), P, 0.05, k.galv, 5);
            for (let j = 0; j < lifts; j++) {
              const u0 = j / lifts, u1 = (j + 1) / lifts, g0 = dn(P, 0.3), g1 = dn(Q, 0.3);
              b.t(lerp3(g0, P, u0), lerp3(g1, Q, u0), 0.035, k.galv, 4);
              if ((i + j) % 2 === 0) b.t(lerp3(g0, P, u0), lerp3(g1, Q, u1), 0.03, k.galv, 4);
            }
          }
          b.t(add(A, UP, -0.1), add(D, UP, -0.1), 0.04, k.galv, 4);
          b.quad(dn(at(i, 0.2)), dn(at(i + 1, 0.2)), at(i + 1, 0.2), at(i, 0.2), o, K.coat(0x1e2023, 0.9));
        }
      }
    });
    // A few crew on the walkway.
    for (const s of side > 0 ? [1772, 1798] : [1784]) y.person(S.beside(s, side, 2.3, 0.5, true).child(0, -0.25, 0), 0, 0, 0, s === 1798 ? 'work' : 'watch');
  }

  // ---- Gate at the foot of the run.
  const gate = (s: number, h: number, cell: boolean, seed: number, twin = false) => {
    const f = S.across(s), x = S.hw(s) + 1.9;
    const dl = drop(f.p(-x, 0, 0)), dr = drop(f.p(x, 0, 0));
    for (const sg of [-1, 1]) { const g = f.child(sg * x, -(sg < 0 ? dl : dr), 0); y.reserve(g, -1, -1.2, 1, 1.2, true); }
    y.draw(s / 40, seed, (b) => gantry(b, f, { xl: x, xr: x, h, dl, dr, leg: 0.8, cell: cell ? b.art.launch : undefined, signal: cell ? TEAL : undefined, twin }));
  };
  gate(RAMP0 + 9, 7.2, true, 11);

  // ---- Rising frames up the ramp.
  if (clad) {
    // Cantilevered ribs carrying chase boards, growing toward the lip.
    for (let i = 0; i < 5; i++) {
      const s = foot + 8 + i * 12, H = 5.8 + i * 0.7;
      y.draw(s / 40, 300 + i, (b) => {
        for (const side of [1, -1]) {
          const f = S.beside(s, side, 1.6, 0, true), d = drop(f.o);
          b.ballast(f, 0, -d - 0.1, 0, 1.4, 0.8, 1.4);
          b.girder(f.p(0, -d + 0.7, -0.3), f.p(0, H, -0.3), 0.4, 0.6, b.k.main, f.z);
          b.girder(f.p(0, H - 0.3, -0.5), f.p(0, H + 0.6, 3.4), 0.35, 0.5, b.k.main);
          b.girder(f.p(0, H - 2.4, -0.3), f.p(0, H + 0.1, 1.8), 0.2, 0.25, b.k.second, f.x);
          b.girder(f.p(0, -d + 0.7, -2.2), f.p(0, H * 0.55, -0.4), 0.25, 0.3, b.k.second, f.x);
          b.ballast(f, 0, -d - 0.1, -2.2, 1, 0.8, 1);
          const g = f.child(0, 0, 0, -side * Math.PI / 2);
          b.box(g, side * 1.9, H - 0.75, 0, 3.0, 1.0, 0.16, b.k.iron, 0, true);
          b.print(g, side * 1.9, H - 0.75, 0.09, 2.8, 0.8, b.art.up);
          b.box(f, 0, 1.6, -0.3, 0.7, 2.4, 0.9, K.block(b.k.blockB), 0.06);
          b.flood(f, 0, H + 0.1, 3.2, 1);
        }
      });
    }
  } else {
    // A lighting truss down each flank and one open portal.
    for (const side of [1, -1]) {
      const feet: V3[] = [], ins: V3[] = [], ds: number[] = [];
      for (let s = foot + 6; s <= end - 8; s += 15) { const p = S.out(s, side, 3.6); feet.push(p); ins.push(norm(sub(S.out(s, side, 2.6), p))); ds.push(drop(p)); }
      y.draw(44, 400 + side, (b) => trussRun(b, feet, ins, 6.5, ds, 3.5));
    }
  }
  // Count-down masts.
  [50, 25].forEach((d, i) => {
    const s = end - d - 6;
    for (const side of [1, -1]) { const f = S.beside(s, side, 2.2, 1.2, true).child(0, -0.25, 0); y.draw(s / 40, 50 + i, (b) => mast(b, f, 3.6, b.art.count[i + 2]!, 1.5)); }
  });

  buildCradle(y, S, F, end);
}

function buildCradle(y: Yard, S: Site, F: ReturnType<typeof flight>, end: number) {
  const clad = y.look.clad, key = 100;
  const G = (p: V3): V3 => [p[0], S.env.ground(p[0], p[2], 4), p[2]];
  const base = S.across(end), W = F.tr.halfWidth + 0.8;
  const LEN = clad ? 46 : 54, step = 6, n = Math.round(LEN / step);
  // Stations along the flight, starting at the lip.
  const st = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? base : F.at((i / n) * LEN - 2)));
  const flat = (f: Frame, x: number, h: number): V3 => { const r = norm([f.x[0], 0, f.x[2]]); return [f.o[0] + r[0] * x, f.o[1] + h, f.o[2] + r[2] * x]; };
  const ok = (p: V3, r = 1) => !S.env.blocked(p[0], 4, p[2], r);
  // Keep the footprint clear.
  {
    const L = st.map((f) => flat(f, -W - 9, 0)), R = st.map((f) => flat(f, W + 6, 0)).reverse();
    y.clear.push({ ring: [...L, ...R].map((p): [number, number] => [p[0], p[2]]), y: 4, trees: true });
  }

  y.draw(key, 900, (b) => {
    const k = b.k, steel = clad ? k.main : K.coat(0xa9adb0, 0.5), acc = clad ? K.coat(k.accent, 0.5) : k.second;
    const deckM = K.sheet(0x4a4e54, 0.8);
    for (let i = 0; i < n; i++) {
      const A = st[i]!, C = st[i + 1]!;
      // Guide deck under the flight line.
      const c0 = C.p(-W, -0.12, 0), c1 = C.p(W, -0.12, 0);
      for (let j = 0; j < 6; j++) {
        const x0 = lerp(-W, W, j / 6), x1 = lerp(-W, W, (j + 1) / 6);
        b.use(W / 3, step, i * 7 + j);
        b.quad(A.p(x0, -0.12, 0), A.p(x1, -0.12, 0), C.p(x1, -0.12, 0), C.p(x0, -0.12, 0), A.y, j === 0 || j === 5 ? K.tread(0x74787c) : shade(deckM, 0.9 + 0.2 * ((i * 3 + j) % 5) / 4), [0, 0, W / 3, 0, W / 3, step, 0, step]);
      }
      b.use();
      b.quad(A.p(-W, -0.6, 0), A.p(W, -0.6, 0), C.p(W, -0.6, 0), C.p(-W, -0.6, 0), mul(A.y, -1), k.iron);
      // Painted and lit chevrons up the middle, rails either side.
      for (const sg of [-1, 1]) {
        const tip = lerp3(C.p(0, -0.09, 0), A.p(0, -0.09, 0), 0.2), tail = lerp3(A.p(sg * 3, -0.09, 0), C.p(sg * 3, -0.09, 0), 0.35), fw = mul(A.z, -0.9);
        b.quad(tail, tip, add(tip, fw), add(tail, fw), A.y, K.mark(TEAL, 1.6));
        for (const x of b.fine ? [3.8, 5.4] : [4.6]) {
          b.bar(A.p(sg * x, 0.0, 0), C.p(sg * x, 0.0, 0), 0.5, 0.22, k.iron, A.x);
          b.bar(A.p(sg * x, 0.14, 0), C.p(sg * x, 0.14, 0), 0.16, 0.08, k.alu, A.x);
        }
        if (b.fine) b.bar(A.p(sg * 3.4, -0.08, 0), A.p(sg * 5.8, -0.08, 0), 0.3, 0.1, k.galv);
        // Edge girders.
        const x = sg * (W + 0.3);
        if (clad) {
          b.bar(A.p(x, -0.5, 0), C.p(x, -0.5, 0), 0.6, 2.0, steel, A.x, i === n - 1);
          b.quad(A.p(x - sg * 0.31, -0.1, 0), C.p(x - sg * 0.31, -0.1, 0), C.p(x - sg * 0.31, 0.4, 0), A.p(x - sg * 0.31, 0.4, 0), mul(A.x, -sg), K.hazard(k.accent2, 1.2), [i * step, 0, i * step + step, 0, i * step + step, 0.5, i * step, 0.5]);
          b.quad(A.p(x + sg * 0.31, -1.3, 0), C.p(x + sg * 0.31, -1.3, 0), C.p(x + sg * 0.31, 0.3, 0), A.p(x + sg * 0.31, 0.3, 0), mul(A.x, sg), K.skin(k.accent), [0, 0, step, 0, step, 1.6, 0, 1.6]);
        } else {
          b.truss(A.p(x + sg * 0.4, -1.0, 0), C.p(x + sg * 0.4, -1.0, 0), 1.2, steel, A.y, 2.0, 0.1);
          b.bar(A.p(x, 0.2, 0), C.p(x, 0.2, 0), 0.4, 0.5, acc, A.x);
        }
        b.bar(A.p(x, 0.55, 0), C.p(x, 0.55, 0), 0.2, 0.1, K.led(TEAL, 1.4), A.x);
        // Side hoops: half frames rising from the girders.
        if (!clad && i % 2 === 1) {
          // Open side frames leave the skyline clear.
          const h = 4.5 + i * 0.4, X = x + sg * 0.6, p0 = C.p(X, -0.5, 0), p1 = C.p(X + sg * 0.8, h * 0.65, 0), p2 = C.p(X - sg * 0.6, h, 0);
          b.truss(p0, p1, 0.8, steel, C.z, 0.8, 0.07); b.truss(p1, p2, 0.7, steel, C.z, 0.7, 0.06);
          b.t(add(p0, C.x, -sg * 0.5), add(p1, C.x, -sg * 0.5), 0.08, K.led(TEAL, 1.3), 4);
          b.t(add(p1, C.x, -sg * 0.5), add(p2, C.x, -sg * 0.5), 0.08, K.led(TEAL, 1.3), 4);
          if (i >= 3) b.t(p1, st[i - 1]!.p(X, 0.2, 0), 0.1, acc, 5);
        }
        // Full portals over the cradle, clear of the chase camera.
        if (clad && (i === 1 || i === 5)) {
          const h = 10.5, X = x + sg * 0.6, p0 = C.p(X, -0.5, 0), p1 = C.p(X, h - 2.5, 0), p2 = C.p(X - sg * 2.5, h, 0), p3 = C.p(0, h, 0);
          const mem = (u: V3, v: V3) => (clad ? b.girder(u, v, 0.5, 0.9, steel, C.z) : b.truss(u, v, 0.9, steel, C.z, 0.9, 0.07));
          mem(p0, p1); mem(p1, p2); mem(p2, p3);
          const q0 = C.p(X - sg * 0.55, 0.6, 0), q1 = C.p(X - sg * 0.55, h - 2.7, 0), q2 = C.p(X - sg * 2.7, h - 0.55, 0), q3 = C.p(0, h - 0.55, 0);
          for (const [u, v] of [[q0, q1], [q1, q2], [q2, q3]] as const) b.t(u, v, 0.09, K.led(TEAL, 1.3), 4);
          b.box(C, X, h - 2.5, 0, 1.2, 1.2, 1.2, acc, 0.05, true);
          if (i >= 3) b.t(C.p(X, h - 3, 0), st[i - 1]!.p(X, 0.2, 0), 0.12, acc, 5);
        }
      }
      if (i === n - 1) b.quad(C.p(-W, -0.6, 0), C.p(W, -0.6, 0), c1, c0, mul(C.z, -1), K.hazard(k.accent2, 1));
      // Cross girder.
      b.girder(A.p(-W, -1.0, 0), A.p(W, -1.0, 0), 0.4, 0.7, steel);
    }
    // Bents down to the ground.
    let prev: V3[] | null = null;
    for (let i = 0; i <= n; i += 2) {
      const A = st[i]!, row: V3[] = [];
      for (const sg of [-1, 1]) {
        const top = flat(A, sg * (W - 0.5), -1.6);
        let ft = G(flat(A, sg * (W + 1.5), 0));
        if (!ok(ft)) ft = G(flat(A, sg * (W - 1.5), 0));
        row.push(top, ft);
        const f = Frame.at(ft, S.heading(end));
        b.ballast(f, 0, -0.2, 0, 2.4, 1.2, 2.4);
        b.shadow(ft, 2.5);
        if (clad) b.g.tube(add(ft, UP, 1), top, 0.55, 0.45, steel, b.fine ? 10 : 6);
        else b.truss(add(ft, UP, 1), top, 1.3, steel, f.z, 1.3, 0.1);
        if (prev) {
          const j = sg < 0 ? 0 : 2, pt = prev[j]!, pf = prev[j + 1]!;
          b.t(add(pf, UP, 1.2), top, 0.14, acc, 5);
          if (!clad) b.t(add(ft, UP, 1.2), pt, 0.14, acc, 5);
          b.t(lerp3(pf, pt, 0.5), lerp3(ft, top, 0.5), 0.12, steel, 5);
        }
      }
      b.girder(row[0]!, row[2]!, 0.5, 0.9, steel);
      const hgt = row[0]![1] - row[1]![1];
      if (hgt > 8) {
        const m0 = lerp3(row[1]!, row[0]!, 0.5), m1 = lerp3(row[3]!, row[2]!, 0.5);
        b.t(m0, m1, 0.18, steel, 6); b.t(m0, row[2]!, 0.12, acc, 5); b.t(m1, row[0]!, 0.12, acc, 5);
      }
      prev = row;
    }
  });

  // ---- Towers flanking the lip, joined over the flight line.
  const tx = W + 5.2, tz = 2, H = clad ? 24 : 26, gy = G(base.o)[1] - base.o[1];
  const right = ok(base.p(tx, 0, tz), 3) ? tx : W + 3.2;
  for (const sg of [-1, 1]) {
    const x = sg * (sg > 0 ? right : tx), f = base.child(x, gy, tz);
    y.reserve(f, -4, -4, 4, 16, true);
    y.draw(key, 910 + sg, (b) => tower(b, f, H, sg));
    y.person(f, -sg * 0.6, 10.1, 2.3, 'watch', -sg * 0.8);
  }
  y.draw(key, 920, (b) => {
    const k = b.k, yb = gy + H - 5, xl = -tx, xr = right, cx = (xl + xr) / 2;
    if (!clad) {
      // Cantilevered signal arms; the view between the towers stays open.
      for (const sg of [-1, 1]) {
        const x0 = sg > 0 ? xr : xl, x1 = x0 - sg * 7, yA = gy + 17;
        b.truss(base.p(x0, yA, tz), base.p(x1, yA, tz), 0.9, K.coat(0xa9adb0, 0.5), UP, 1.1, 0.07);
        b.g.tube(base.p(x0, gy + H - 1, tz), base.p(x1, yA + 0.5, tz), 0.06, 0.06, k.iron, 4);
        b.box(base, (x0 + x1) / 2 - sg * 0.8, yA, tz + 0.55, 5.2, 1.5, 0.14, k.iron, 0, true);
        b.print(base, (x0 + x1) / 2 - sg * 0.8, yA, tz + 0.63, 5.0, 1.3, b.art.up, 0.1, 0.4);
        b.signals(base, (x0 + x1) / 2 - sg * 0.8, yA - 1.4, tz + 0.3, 3, TEAL, 0.9);
      }
      for (const sg of [-1, 1]) b.g.tube(base.p(sg > 0 ? xr : xl, gy + H - 1, tz), st[n]!.p(sg * (W + 0.5), 0.3, 0), 0.07, 0.07, k.iron, 4);
      return;
    }
    if (clad) {
      b.bar(base.p(xl, yb, tz), base.p(xr, yb, tz), 2.2, 3.2, k.main, base.z);
      b.bar(base.p(xl, yb - 1.7, tz), base.p(xr, yb - 1.7, tz), 2.3, 0.3, K.coat(k.accent), base.z);
    } else {
      b.truss(base.p(xl, yb, tz), base.p(xr, yb, tz), 2.4, K.coat(0xa9adb0, 0.5), UP, 3.0, 0.16);
      b.box(base, cx, yb, tz + 1.3, 17.4, 2.4, 0.2, k.iron, 0, true);
    }
    const z = tz + (clad ? 1.13 : 1.42);
    b.print(base, cx, yb, z, 17, 2.125, b.art.launch, 0.1, 0.4);
    b.signals(base, cx, yb - 2.4, tz + 0.6, 5, TEAL, 1.1);
    for (const x of [-2.2, 2.2]) b.t(base.p(cx + x, yb - 1.5, tz + 0.6), base.p(cx + x, yb - 2, tz + 0.6), 0.08, k.iron, 4);
    // Stays from the tower heads to the cradle.
    for (const sg of [-1, 1]) for (const i of [5, n]) {
      const top = base.p(sg > 0 ? xr : xl, gy + H - 1, tz), to = st[Math.min(n, i)]!.p(sg * (W + 0.5), 0.3, 0);
      b.g.tube(top, to, 0.07, 0.07, k.iron, 4);
      if (b.fine) b.g.tube(lerp3(top, to, 0.9), lerp3(top, to, 0.95), 0.14, 0.14, k.alu, 5);
    }
  });

  // Camera platform on the open left side.
  const cf = base.child(-tx - 1, gy, 24);
  if (!S.env.blocked(cf.o[0], 4, cf.o[2], 2)) camTower(y, key, cf.child(0, 0, 0, Math.PI / 2 + 0.5), 9, { w: 3, crew: true, skirt: 2, roof: clad, seed: 21 });

  // ---- Guide hoops up the flight.
  hoops(S).forEach((h, i) => y.draw(200 + i, 950 + i, (b) => {
    const f = Frame.along(h.c, h.dir);
    trussRing(b, f, h.R + 0.6, 0.7, b.k.alu, TEAL, 28, clad ? b.k.accent : b.k.accent);
  }));
}

/** One launch tower. `sg` is the side it stands on; +z faces the approach. */
function tower(b: B, f: Frame, H: number, sg: number) {
  const k = b.k, steel = k.clad ? k.main : K.coat(0xa9adb0, 0.5), acc = k.clad ? K.coat(k.accent, 0.5) : k.second;
  b.ballast(f, 0, -0.3, 0, 6, 1.8, 6);
  b.shadow(f.o, 5);
  b.box(f, 0, 1.6, 0, 4.6, 0.3, 4.6, k.iron);
  const half = (h: number) => lerp(2.0, 1.1, h / H);
  const C = (i: number, h: number) => { const w = half(h); return f.p((i === 0 || i === 3 ? -1 : 1) * w, h, (i < 2 ? 1 : -1) * w); };
  const n = Math.round(H / 4);
  for (let i = 0; i < 4; i++) b.g.tube(C(i, 1.7), C(i, H), 0.32, 0.22, steel, b.fine ? 8 : 5, true);
  for (let j = 0; j < n; j++) {
    const h0 = lerp(1.8, H, j / n), h1 = lerp(1.8, H, (j + 1) / n);
    for (let i = 0; i < 4; i++) {
      b.t(C(i, h1), C((i + 1) % 4, h1), 0.13, steel, 5);
      if (k.clad && j < 2) continue;
      b.t(C(i, h0), C((i + 1) % 4, h1), 0.1, j % 2 ? acc : steel, 4);
      if (b.fine || !k.clad) b.t(C((i + 1) % 4, h0), C(i, h1), 0.1, j % 2 ? acc : steel, 4);
      if (b.fine) { const p = C(i, h1); b.g.tube(add(p, UP, -0.3), add(p, UP, 0.3), 0.4, 0.4, k.iron, 8, true); }
    }
  }
  if (k.clad) {
    // Clad shaft with a climbing chevron.
    const top = lerp(1.8, H, 2 / n);
    for (let i = 0; i < 4; i++) {
      const a = C(i, 1.8), c = C((i + 1) % 4, 1.8), d = C((i + 1) % 4, top), e = C(i, top);
      const o = norm(sub(lerp3(a, c, 0.5), f.p(0, 1.8, 0)));
      b.use(4, top - 1.8);
      b.quad(a, c, d, e, o, K.skin(k.accent), [0, 0, 4, 0, 4, top - 1.8, 0, top - 1.8], 0.7, 1);
      b.use();
    }
    const g = new Frame(f.p(0, 5.6, half(5.6) + 0.25), UP, mul(f.x, -1), f.z);
    b.box(g, 0, 0, -0.15, 6, 2.2, 0.3, k.iron, 0, true);
    b.panel(g, 0, 0, 0.01, 5.8, 2.0, K.chase(TEAL, 1.0));
  } else {
    // Light strip up the inner face.
    for (const i of sg > 0 ? [0, 3] : [1, 2]) b.t(add(C(i, 4), f.x, -sg * 0.4), add(C(i, H - 6), f.x, -sg * 0.4), 0.1, K.led(TEAL, 1.3), 4);
  }
  // Service deck.
  const py = 10, w = half(py) + 1.3;
  b.box(f, 0, py, 0, w * 2, 0.2, w * 2, K.grate(), 0, true);
  const R: [number, number][] = [[-w, w], [w, w], [w, -w], [-w, -w]];
  R.forEach(([x, z], i) => { const [x1, z1] = R[(i + 1) % 4]!; b.rail(f.p(x, py + 0.1, z), f.p(x1, py + 0.1, z1)); b.t(f.p(x * 0.55, py - 2.5, z * 0.55), f.p(x, py - 0.1, z), 0.08, steel, 4); });
  b.panel(f, 0, py + 0.6, w + 0.05, w * 2, 0.9, K.skin(k.accent2), false, true);
  b.print(f, 0, py + 0.6, w + 0.07, 4.2, 0.85, b.art.boards[sg > 0 ? 1 : 2]!);
  b.ladder(f, 0, -half(6) - 0.5, 1.7, py);
  // Raking back stay.
  const back = f.child(sg * 1.5, 0, 13);
  b.ballast(back, 0, -0.3, 0, 3.6, 1.6, 3.6);
  b.shadow(back.o, 3);
  const top = f.p(0, H * 0.62, half(H * 0.62));
  if (k.clad) b.g.tube(back.p(0, 1.2, 0), top, 0.6, 0.45, steel, b.fine ? 10 : 6);
  else b.truss(back.p(0, 1.2, 0), top, 1.2, steel, f.x, 1.2, 0.1);
  for (const u of [0.35, 0.65]) { const p = lerp3(back.p(0, 1.2, 0), top, u); b.t(p, [f.p(0, 0, half(10))[0], p[1], f.p(0, 0, half(10))[2]], 0.14, acc, 5); }
  // Head with beacon and floods.
  b.box(f, 0, H + 0.2, 0, 3, 0.4, 3, k.iron, 0.05, true);
  b.g.tube(f.p(0, H, 0), f.p(0, H + 6, 0), 0.2, 0.06, k.alu, 6);
  b.g.tube(f.p(0, H + 6, 0), f.p(0, H + 6.6, 0), 0.3, 0.3, K.led(0xff3a2a, 1.6), 8, true);
  const g = f.child(0, H - 9, 0, -sg * Math.PI / 2 + sg * 0.5);
  for (const x of [-1, 0, 1]) b.flood(g, x * 1.1, 0, half(H - 9) + 0.6, 1.3);
  b.bar(g.p(-1.8, 0.5, half(H - 9) + 0.5), g.p(1.8, 0.5, half(H - 9) + 0.5), 0.15, 0.15, shade(steel, 0.8));
}
