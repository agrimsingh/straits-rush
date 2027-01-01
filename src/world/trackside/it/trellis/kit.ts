// The slatted shelter and moon gates after those beside the paths of Gardens by the Bay.
import { add, clamp, cross, len, lift, mix, mul, norm, pbr, PLAIN, SCAN, SIGN, sub, UP, type V } from '../garden/geo';
import { bench, cell, totem, IRON, M, WARM } from '../garden/kit';
import { clump, trail } from './grow';
import { COOL, flat, frame, type F, type Piece } from './site';

const MAT = { plaster: pbr('plaster-weathered'), paint: pbr('paint') };
const PLUM: V = [0.09, 0.05, 0.075], MAROON: V = [0.12, 0.025, 0.03], RENDER: V = [0.44, 0.435, 0.42];

/** A run of structure: `u` metres along, `o` across (away from the path), `h` up. */
export interface Run { L: number; at(u: number, o: number, h: number): V; f(u: number): V; out(u: number): V }
export function along(S: Piece, side: number, s0: number, s1: number, y: (s: number) => number): Run {
  const W = S.W, L = s1 - s0, n = Math.max(1, Math.ceil(L)), st = W.stations(side, s0, s1, L / n, y);
  const q = (u: number) => {
    const f = clamp((u / L) * n, 0, n - 1e-6), i = Math.floor(f), t = f - i, a = st[i]!, b = st[i + 1]!;
    const o = mix(a.o, b.o, t), ex = u < 0 ? u : u > L ? u - L : 0;
    return { o: ex ? add(o, a.f, ex) : o, out: norm(mix(a.out, b.out, t)), f: norm(mix(a.f, b.f, t)) };
  };
  return { L, at: (u, o, h) => { const p = q(u); return [p.o[0] + p.out[0] * o, p.o[1] + h, p.o[2] + p.out[2] * o]; }, f: (u) => q(u).f, out: (u) => q(u).out };
}
const line = (r: Run, u0: number, u1: number, o: number, h: number | ((u: number) => number), step = 1.5) => {
  const n = Math.max(1, Math.ceil((u1 - u0) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const u = u0 + ((u1 - u0) * i) / n; return r.at(u, o, typeof h === 'number' ? h : h(u)); });
};
const bays = (L: number, step: number) => { const n = Math.max(1, Math.round(L / step)); return Array.from({ length: n + 1 }, (_, i) => (L * i) / n); };

/** Nearest clear footing along a run. */
function footing(S: Piece, r: Run, u: number, o: number) {
  for (const d of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) if (!S.W.busy(r.at(u + d, o, 0), 0.4)) return u + d;
  return u;
}

/** Column on a bolted base plate. */
function column(S: Piece, a: V, b: V, r: number, c: V) {
  const g = S.g;
  g.use(M.paint, c, 0.5);
  g.tube([0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => mix(lift(a, -0.6), b, t)), r, 10, (i) => (i ? 1 : 0.6));
  g.use(M.steel, IRON, 0.5).lathe(a, [[r * 1.9, -0.1], [r * 1.9, 0.03], [r, 0.04]], 10);
  g.lathe(a, [[r * 1.15, 0.03], [r * 1.15, 0.16], [r, 0.18]], 10);
}

interface Roof { k?: number; pitch?: number; cols?: number[]; bay?: number; slat?: V; post?: V; light?: V; step?: number; sign?: number; pits?: number[]; long?: boolean; girder?: V }

/**
 * Slatted shelter after the one on the Canopy promenade: slim plum columns, some leaning, under dark steel
 * girders and an open field of timber slats, with small downlights.
 */
export function canopy(S: Piece, r: Run, o0: number, o1: number, H: number, o: Roof = {}) {
  const g = S.g, R = S.R, D = o1 - o0, pitch = o.pitch ?? -0.6, Y = (q: number) => H + ((q - o0) / D) * pitch;
  const cols = o.cols ?? [o0 + 1.0, o1 - 1.0], k = o.k ?? 1, slat = o.slat ?? [0.24, 0.15, 0.1], post = o.post ?? [0.1, 0.045, 0.08], lc = o.light ?? [1.08, 1.0, 0.86];
  const frameC: V = o.girder ?? [0.07, 0.065, 0.07];
  const us = bays(r.L - 2.6, o.bay ?? 6).map((u) => u + 1.3);
  const gird = cols.length === 1 ? [o0 + D * 0.3, o0 + D * 0.72] : cols;
  us.forEach((u, i) => {
    cols.forEach((c, j) => {
      const uu = footing(S, r, u, c), lean = (i + j) % 2 === 1 ? (j ? -0.7 : 0.7) : 0;
      column(S, r.at(uu, c + lean, 0), r.at(uu, c, Y(c) - 0.15), 0.085, post);
      g.use(M.paint, frameC, 0.5); S.beam(r.at(uu, c, Y(c) - 0.3), r.at(uu, c, Y(c) - 0.14), 0.24, 0.24, { ch: 0.01 });
    });
    // Cross girder, tapering to the eaves.
    g.use(M.paint, frameC, 0.5);
    S.rib([0, 0.15, 0.5, 0.85, 1].map((t) => r.at(u, o0 + 0.05 + (D - 0.1) * t, Y(o0 + D * t) - 0.02 + 0.06 * Math.abs(t - 0.5) * 2)), r.f(u), 0.1, (t) => 0.14 + 0.16 * Math.min(1, Math.sin(t * Math.PI) * 1.6));
  });
  // Longitudinal girders with a lower flange.
  for (const c of gird) {
    g.use(M.paint, frameC, 0.5);
    S.rib(line(r, 0.1, r.L - 0.1, c, Y(c) - 0.04), UP, 0.26, 0.07);
    S.rib(line(r, 0.1, r.L - 0.1, c, Y(c) - 0.17), UP, 0.03, 0.2);
  }
  // Slim edge members.
  g.use(M.paint, o.girder ?? [0.1, 0.095, 0.1], 0.5);
  if (!o.long) {
    for (const c of [o0, o1]) S.rib(line(r, 0, r.L, c, Y(c) + 0.16), UP, 0.2, 0.07);
    for (const u of [0, r.L]) S.beam(r.at(u, o0, Y(o0) + 0.16), r.at(u, o1, Y(o1) + 0.16), 0.07, 0.2);
  } else {
    // Long slats on cross purlins, their ends staggered at each girder.
    const ends = [0, ...us.slice(1, -1), r.L], step = o.step ?? 0.27, n = Math.round(D / step);
    for (let u = 0.6; u < r.L - 0.3; u += 1.5) if (us.every((q) => Math.abs(q - u) > 0.5)) S.beam(r.at(u, o0 + 0.15, Y(o0) + 0.04), r.at(u, o1 - 0.15, Y(o1) + 0.04), 0.06, 0.1, { ch: 0, caps: false, seg: 3 });
    for (let j = 0; j <= n; j++) {
      const q = o0 + 0.08 + ((D - 0.16) * j) / n, y = Y(q) + 0.14;
      for (let i = 0; i < ends.length - 1; i++) {
        const a = i === 0 ? (j % 2) * 0.45 : ends[i]! + 0.05 + (j % 2) * 0.2, b = i === ends.length - 2 ? r.L - ((j + 1) % 2) * 0.45 : ends[i + 1]! - 0.05 - ((j + 1) % 2) * 0.2;
        g.use(M.timber, mul(slat, R.r(0.8, 1.15)), 0.15);
        S.rib(line(r, a, b, q, y, 1.6), UP, 0.1, 0.15);
      }
    }
  }
  // Open slats across the run, broken at each girder.
  const step = o.step ?? 0.3, cuts = [o0 + 0.03, ...gird, o1 - 0.03];
  if (!o.long) for (let u = 0.22; u < r.L - 0.1; u += step) for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i]! + 0.06, b = cuts[i + 1]! - 0.06;
    if (b - a < 0.2) continue;
    g.use(M.timber, mul(slat, R.r(0.72, 1.22)), 0.15);
    S.beam(r.at(u, a, Y(a) + 0.17), r.at(u, b, Y(b) + 0.17), 0.15, 0.13, { ch: 0, seg: 2.2, caps: false, ao0: 1, ao1: 0.65 });
  }
  for (let i = 0; i < us.length - 1; i++) {
    const u = (us[i]! + us[i + 1]!) / 2;
    gird.forEach((c, j) => {
      const p = r.at(u + (j ? 1.2 : -1.2), c, Y(c) - 0.27);
      g.use(M.steel, IRON, 0.5); g.lathe(p, [[0.1, 0], [0.1, 0.09]], 8);
      S.downlight(p, H, 1.15 * k, lc, 0.09);
      S.glow(lift(p, -0.1), 0.55, 0.3, lc);
      // Light thrown back from the paving shows the slats in pools.
      S.lamp(r.at(u + (j ? 1.2 : -1.2), c, 1.2), r.at(u + (j ? 1.2 : -1.2), c, H), 0.85 * k, H + 1.5, { c: lc, cone: 0.55, leaf: 0.6 });
    });
    S.lamp(r.at(u, o0 - 2.5, 1.8), r.at(u, o0 + 1, H * 0.9), 0.25 * k, 9, { c: lc, cone: 0.3 });
  }
  S.lamp(r.at(-3, o0 + D * 0.4, 1.5), r.at(1, o0 + D * 0.4, H), 0.4 * k, 9, { c: lc, cone: 0.2 });
  if (o.sign !== undefined) {
    const u = us[0]! + 2.4, c = gird[0]! + 1.3;
    board(S, frame(r.at(u, c, 0), norm(add(mul(r.f(u), -1), r.out(u), -0.45))), o.sign, 2.0, 4);
  }
  for (const u of o.pits ?? []) {
    const p = r.at(u, gird[gird.length - 1]! - 1.3, 0);
    g.use(M.cast, [0.3, 0.3, 0.29], 0.1).lathe(p, [[0.85, -0.1], [0.85, 0.08], [0.7, 0.08], [0.7, 0.0]], 16);
    g.use(SCAN.mulch, [1.2, 1.1, 1.0]).lathe(p, [[0.7, 0.05], [0.01, 0.07]], 16);
    S.plant('cycad', lift(p, 0.05), 1.1);
    for (let i = 0; i < 4; i++) S.plant('fern', [p[0] + Math.cos(i * 1.6) * 0.4, p[1] + 0.05, p[2] + Math.sin(i * 1.6) * 0.4], 0.7);
    S.uplight(add(p, r.f(u), -0.5), lift(p, 1.2), 0.7, 4, { show: false });
  }
}

// ---------------------------------------------------------------- Chinese Garden
/**
 * Moon gate of the Chinese Garden: a tall keyhole opening under a concentric crown that sweeps down into
 * the wings, a deep maroon reveal, pierced round windows and small planted bosses. The wall bows in plan.
 */
export function moonGate(S: Piece, L: F, k = 1, o: { left?: number; right?: number; bow?: number; light?: number; windows?: boolean; green?: number } = {}) {
  const g = S.g, T = 0.32 * k, R0 = 2.0 * k, Y0 = 1.9 * k, R1 = 2.62 * k, H = 2.35 * k, bow = o.bow ?? 0.07, lk = o.light ?? 1;
  const xl = -(4.2 * k + (o.left ?? 1)), xr = 4.2 * k + (o.right ?? 1);
  const Z = (x: number) => -bow * x * x * 0.5;
  const P = (x: number, y: number, z: number) => L(x, y, z + Z(x));
  const N = (x: number, s: number): V => norm(add(mul(L.z, s), L.x, s * bow * x));
  const crown = (x: number) => {
    const c = Math.abs(x) < R1 ? Y0 + Math.sqrt(R1 * R1 - x * x) : -9, q = 2.3 * k;
    const cc = Math.abs(x) < R1 ? c : Y0 - (Math.abs(x) - R1) * 3, h = Math.max(q - Math.abs(cc - H), 0) / q;
    return Math.max(cc, H) + h * h * q * 0.25;
  };
  // Below its centre the opening narrows a little, then drops straight.
  const a0 = -0.42, yk = Y0 + R0 * Math.sin(a0), xk = R0 * Math.cos(a0);
  const hi = (x: number) => Y0 + Math.sqrt(Math.max(0, R0 * R0 - x * x)), lo = (x: number) => Math.max(yk, Y0 - Math.sqrt(Math.max(0, R0 * R0 - x * x)));
  const ao = (y: number) => 0.6 + 0.4 * clamp(y / 1.0);
  const slab = (a: number, b: number, b0: number, b1: number, t0: number, t1: number) => {
    const n = Math.max(1, Math.ceil(Math.max(t0 - b0, t1 - b1) / 0.4));
    for (const s of [1, -1]) {
      const i0 = g.count;
      for (let i = 0; i <= n; i++) {
        const ya = b0 + ((t0 - b0) * i) / n, yb = b1 + ((t1 - b1) * i) / n;
        g.vert(P(a, ya, s * T), N(a, s), a * 0.6, ya * 0.6, ao(ya)); g.vert(P(b, yb, s * T), N(b, s), b * 0.6, yb * 0.6, ao(yb));
      }
      g.grid(i0, n + 1, 2);
    }
  };
  const win = o.windows !== false, wx = 3.3 * k, wy = 0.9 * k, wr = 0.46 * k, cw = 0.6 * k;
  const xs: number[] = [xl, xr, -R0, R0, -xk, xk];
  for (let x = xl; x < xr; x += 0.3) xs.push(x);
  for (let i = 1; i < 40; i++) xs.push(-R0 * Math.cos((i / 40) * Math.PI));
  if (win) xs.push(-wx - cw, -wx + cw, wx - cw, wx + cw);
  xs.sort((a, b) => a - b);
  const white = () => g.use(MAT.plaster, RENDER, 0.05), red = () => g.use(MAT.paint, MAROON, 0.35);
  white();
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i]!, b = xs[i + 1]!, m = Math.abs((a + b) / 2);
    if (b - a < 1e-3) continue;
    if (m < R0) { slab(a, b, hi(a), hi(b), crown(a), crown(b)); if (m > xk) slab(a, b, -0.8, -0.8, lo(a), lo(b)); }
    else if (win && Math.abs(m - wx) < cw) { slab(a, b, wy + cw, wy + cw, crown(a), crown(b)); slab(a, b, -0.8, -0.8, wy - cw, wy - cw); }
    else slab(a, b, -0.8, -0.8, crown(a), crown(b));
  }
  // Thin maroon coping.
  red();
  const top: V[] = []; for (let i = 0; i <= 90; i++) { const x = xl + ((xr - xl) * i) / 90; top.push(P(x, crown(x) + 0.015, 0)); }
  S.rib(top, L.z, T * 2 + 0.03, 0.05);
  // Reveal.
  const edge: [number, number][] = [[xk, -0.2], [xk, yk * 0.5], [xk, yk]];
  for (let i = 1; i < 56; i++) { const a = a0 + ((Math.PI - 2 * a0) * i) / 56; edge.push([Math.cos(a) * R0, Y0 + Math.sin(a) * R0]); }
  edge.push([-xk, yk], [-xk, yk * 0.5], [-xk, -0.2]);
  const inward = (i: number): [number, number] => { const [x, y] = edge[i]!; if (y < yk - 1e-6) return [-Math.sign(x), 0]; const l = Math.hypot(x, y - Y0); return [-x / l, -(y - Y0) / l]; };
  const ring = (d: number, z: number) => edge.map(([x, y], i) => { const [a, b] = inward(i); return P(x - a * d, y - b * d, z); });
  const A = ring(0, T), B = ring(0, -T), i0 = g.count;
  edge.forEach((_, i) => { const [a, b] = inward(i), n = norm(add(mul(L.x, a), UP, b)); g.vert(A[i]!, n, i * 0.25, 0); g.vert(B[i]!, n, i * 0.25, T * 2); });
  g.grid(i0, edge.length, 2);
  for (const s of [1, -1]) S.rib(ring(0.02, s * (T + 0.008)), L.z, 0.03, 0.06, false);
  for (const sg of [-1, 1]) {
    const xe = sg < 0 ? xl : xr;
    white(); g.quad(P(xe, -0.8, T), P(xe, -0.8, -T), P(xe, crown(xe), -T), P(xe, crown(xe), T), mul(L.x, sg), 0.7, 1);
    if (win) {
      const M2 = 24, cx = sg * wx, q = (i: number, r: number, z: number) => { const a = (i / M2) * 6.2832; return P(cx + Math.cos(a) * r, wy + Math.sin(a) * r, z); };
      const sq = (i: number) => { const a = (i / M2) * 6.2832; return cw / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) + 0.01; };
      white();
      for (const s of [1, -1]) {
        const b = g.count;
        for (let i = 0; i <= M2; i++) for (const rr of [wr, sq(i)]) { const a = (i / M2) * 6.2832, x = cx + Math.cos(a) * rr, y = wy + Math.sin(a) * rr; g.vert(P(x, y, s * T), N(x, s), x * 0.6, y * 0.6, ao(y)); }
        g.grid(b, M2 + 1, 2);
      }
      red();
      for (let i = 0; i < M2; i++) g.quad(q(i, wr, T), q(i + 1, wr, T), q(i + 1, wr, -T), q(i, wr, -T), norm(sub(P(cx, wy, 0), q(i, wr, 0))));
      for (const s of [1, -1]) S.rib(Array.from({ length: M2 + 1 }, (_, i) => q(i, wr + 0.025, s * (T + 0.008))), L.z, 0.03, 0.07, false);
    }
    // Bosses holding small plants.
    for (const [bx, by] of sg < 0 ? [[2.5, 1.15], [4.05, 0.75]] : [[2.55, 1.35], [2.85, 0.95]]) {
      const x = sg * bx! * k, y = by! * k, n = N(x, 1), c = P(x, y, T);
      g.use(MAT.paint, MAROON, 0.3).tube([c, add(c, n, 0.04), add(c, n, 0.06)], (i) => [0.12, 0.11, 0.07][i]!, 10);
      clump(S, add(c, n, 0.08), [0.05, 0.05, 0.05], 4, 0.17);
    }
    // Climbers spill over the wing.
    if (o.green === sg || o.green === 2) {
      for (let x = 2.9 * k; x < Math.abs(xe) + 0.4; x += 0.45) {
        const X = sg * x, y = crown(clamp(X, xl, xr)), t = clamp((x - 2.9 * k) / 1.6);
        clump(S, P(X, y + 0.05, 0.15), [0.55, 0.28 + 0.2 * t, 0.55], 18, 0.45);
        for (let j = 0; j < 2; j++) trail(S, P(X + S.R.r(-0.25, 0.25), y - 0.1, T + 0.25), S.R.r(0.4, 0.9) + t * S.R.r(0.2, 0.8));
      }
      S.uplight(P(sg * 4.2 * k, 0, 1.6), P(sg * 4.2 * k, 2.2 * k, 0.3), 0.5 * lk, 5, { cone: 0.6, hard: 0.5 });
    }
    // Grazing light low on each pier; the crown falls off into the dusk.
    S.uplight(P(sg * 2.5 * k, 0, 1.3), P(sg * 2.3 * k, 2.2 * k, 0), (sg < 0 ? 0.62 : 0.5) * lk, 6, { c: WARM, cone: 0.8, leaf: 0.7 });
    S.lamp(P(sg * (xk - 0.3), 0.15, 0), P(sg * R0, Y0 + 1.0 * k, 0), 0.6 * lk, 5.5, { c: WARM, cone: 0.55 });
    S.lamp(P(sg * 2.6 * k, 0.2, -1.4), P(sg * 2.1 * k, 2.8 * k, 0), 0.3 * lk, 6, { c: WARM, cone: 0.6 });
  }
  S.lamp(L(0, 6 * k, 8), L(0, 2.8 * k, 0), 0.09 * lk, 15, { c: COOL, cone: 0.3 });
  return { xl, xr };
}

/** Irregular pond in a low stone rim. */
export function pond(S: Piece, c: V, rx: number, rz: number, rot = 0) {
  const g = S.g, n = 20, ph = S.R.r(0, 6), cs = Math.cos(rot), sn = Math.sin(rot);
  const P = (i: number, e: number, y: number): V => {
    const a = (i / n) * 6.2832, w = 1 + 0.12 * Math.sin(a * 3 + ph) + 0.06 * Math.sin(a * 5), x = Math.cos(a) * (rx * w + e), z = Math.sin(a) * (rz * w + e);
    return [c[0] + x * cs - z * sn, c[1] + y, c[2] + x * sn + z * cs];
  };
  for (let i = 0; i < n; i++) {
    const out = flat(c, P(i, 0, 0));
    g.use(PLAIN, [0.015, 0.02, 0.022], 1).quad(lift(c, 0.12), P(i, 0, 0.12), P(i + 1, 0, 0.12), lift(c, 0.12), UP);
    g.use(M.granite, mul([0.22, 0.22, 0.22], S.R.r(0.85, 1.15)), 0.2);
    g.quad(P(i, 0.3, -0.6), P(i + 1, 0.3, -0.6), P(i + 1, 0.3, 0.22), P(i, 0.3, 0.22), out, 0.5, 1);
    g.quad(P(i, 0, 0.22), P(i + 1, 0, 0.22), P(i + 1, 0.3, 0.22), P(i, 0.3, 0.22), UP);
    g.quad(P(i, 0, 0.1), P(i + 1, 0, 0.1), P(i + 1, 0, 0.22), P(i, 0, 0.22), mul(out, -1));
  }
}

/** Oval bed of mulch with a low kerb. */
export function bed(S: Piece, c: V, rx: number, rz: number, rot = 0, h = 0.12) {
  const g = S.g, n = 16, ph = S.R.r(0, 6), cs = Math.cos(rot), sn = Math.sin(rot);
  const P = (i: number, e: number, y: number): V => {
    const a = (i / n) * 6.2832, w = 1 + 0.1 * Math.sin(a * 3 + ph), x = Math.cos(a) * rx * w * e, z = Math.sin(a) * rz * w * e;
    return [c[0] + x * cs - z * sn, c[1] + y, c[2] + x * sn + z * cs];
  };
  for (let i = 0; i < n; i++) {
    const out = flat(c, P(i, 1, 0));
    g.use(SCAN.mulch, [1.3, 1.2, 1.1]).quad(P(i, 1, h), P(i + 1, 1, h), P(i + 1, 0.5, h + 0.12), P(i, 0.5, h + 0.12), norm(add(UP, out, 0.3)), 0.7, 0.7, 0.6);
    g.quad(P(i, 0.5, h + 0.12), P(i + 1, 0.5, h + 0.12), lift(c, h + 0.15), lift(c, h + 0.15), UP, 0.7, 0.7, 0.6);
    g.use(M.cast, [0.2, 0.2, 0.19], 0.1).quad(P(i, 1, -0.5), P(i + 1, 1, -0.5), P(i + 1, 1, h + 0.03), P(i, 1, h + 0.03), out, 0.5, 1);
  }
}

// ---------------------------------------------------------------- furniture
/** Lit wayfinding board between two posts. */
function board(S: Piece, L: F, way: number, y = 2.1, rows = 3) {
  const g = S.g, h = 0.42, top = y + rows * h, B = frame(L.o, mul(L.z, -1));
  g.use(M.paint, PLUM, 0.5);
  for (const x of [-0.66, 0.66]) g.tube([L(x, -0.4, 0), L(x, top + 0.1, 0)], 0.045, 8);
  g.use(M.paint, [0.03, 0.04, 0.1], 0.4); S.beam(L(-0.62, (y + top) / 2, 0), L(0.62, (y + top) / 2, 0), 0.08, top - y + 0.06, { ch: 0.01 });
  for (const Q of [L, B]) for (let i = 0; i < rows; i++) {
    const a = top - (i + 1) * h + 0.01, b = a + h - 0.02;
    g.use(SIGN, [0.8, 0.8, 0.8]).panel(Q(-0.6, a, 0.05), Q(0.6, a, 0.05), Q(0.6, b, 0.05), Q(-0.6, b, 0.05), cell('way' + ((way + i) % 8)));
  }
  S.lamp(L(0, y + 0.4, 0.8), null, 0.2, 3.5, { c: COOL });
}

export function seat(S: Piece, p: V, face: V, len_ = 2.2, sit = 0.4) {
  bench(S.g, S.R, p, face, len_);
  const L = frame(p, face);
  for (const x of [-0.5, 0.5]) if (S.R.next() < sit) S.W.person(L(x, 0, 0), L.z, S.R.next() < 0.5 ? 'sitCheer' : 'sit', S.R, 0.47);
}

/** Waist-high garden marker. */
export function marker(S: Piece, p: V, face: V, way: number) {
  totem(S.g, p, face, 2, way, 3);
  S.lamp(add(lift(p, 1.1), face, 0.8), null, 0.25, 4, { c: COOL });
}

/** Paved walk along a centre line. */
export function walk(S: Piece, pts: V[], half: number, code: number = SCAN.concrete, c: V = [0.9, 0.88, 0.85], k = 0.4) {
  const g = S.g, side = pts.map((_, i) => norm(cross(flat(pts[Math.max(0, i - 1)]!, pts[Math.min(pts.length - 1, i + 1)]!), UP)));
  const rows = pts.map((p, i) => [-1, 0, 1].map((s) => add(p, side[i]!, s * half)));
  let acc = 0; const accs = pts.map((p, i) => (acc += i ? len(sub(p, pts[i - 1]!)) : 0));
  g.use(code, c, 0.1); S.sheet(rows, UP, (i, j) => [accs[i]! * k, j * half * k], (_, j) => (j === 1 ? 1 : 0.8));
  g.use(M.cast, [0.2, 0.2, 0.19], 0.05);
  for (let i = 0; i < pts.length - 1; i++) for (const [j, s] of [[0, -1], [2, 1]] as const) g.quad(lift(rows[i]![j]!, -0.8), lift(rows[i + 1]![j]!, -0.8), rows[i + 1]![j]!, rows[i]![j]!, mul(side[i]!, s), 0.5, 0.9);
}

/** Free-form paved court in a frame, with a low kerb and angular pale bands. */
export function plaza(S: Piece, L: F, cx: number, cz: number, rx: number, rz: number, o: { code?: number; c?: V; bands?: boolean; wob?: number; y?: number } = {}) {
  const g = S.g, R = S.R, n = 36, rings = 5, ph = R.r(0, 6), wob = o.wob ?? 0.08, y = o.y ?? 0;
  const E = (a: number) => 1 + wob * Math.sin(a * 3 + ph) + wob * 0.5 * Math.sin(a * 5 + ph * 2);
  const Q = (a: number, t: number): [number, number] => [cx + Math.cos(a) * rx * E(a) * t, cz + Math.sin(a) * rz * E(a) * t];
  const at = (a: number, t: number, h = y) => { const [x, z] = Q(a, t); return L(x, h, z); };
  g.use(o.code ?? SCAN.setts, o.c ?? [0.5, 0.5, 0.51], 0.1);
  const b = g.count;
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= n; i++) {
    const [x, z] = Q((i / n) * 6.2832, Math.max(0.01, j / rings));
    g.vert(L(x, y, z), UP, x * 0.8, z * 0.8, j === rings ? 0.8 : 0.95);
  }
  g.grid(b, rings + 1, n + 1);
  g.use(M.cast, [0.2, 0.2, 0.19], 0.1);
  const c0 = L(cx, y, cz);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, a1 = ((i + 1) / n) * 6.2832, p = at(a, 1), q = at(a1, 1), out = flat(c0, p);
    g.quad(lift(p, -1), lift(q, -1), lift(q, 0.04), lift(p, 0.04), out, 0.5, 0.9);
    g.quad(lift(at(a, 0.97), 0.04), lift(at(a1, 0.97), 0.04), lift(q, 0.04), lift(p, 0.04), UP);
  }
  if (o.bands === false) return;
  g.use(SCAN.pebble, [1.15, 1.13, 1.08], 0.1);
  const inside = (x: number, z: number) => { const dx = (x - cx) / rx, dz = (z - cz) / rz; return Math.hypot(dx, dz) < E(Math.atan2(dz, dx)) * 0.93; };
  for (let x = cx - rx + 1; x < cx + rx - 0.8; x += R.r(2.4, 3.4)) {
    let px = x, pz = cz - rz, d = 1;
    while (pz < cz + rz) {
      const nx = px + d * R.r(0.5, 1.0), nz = pz + R.r(1.2, 2.0);
      if (inside(px, pz) && inside(nx, nz)) {
        const A = L(px, y + 0.012, pz), B = L(nx, y + 0.012, nz), s = mul(norm(cross(sub(B, A), UP)), 0.14);
        g.quad(add(A, s, -1), add(A, s, 1), add(B, s, 1), add(B, s, -1), UP, 1, 1, 0.8);
      }
      px = nx; pz = nz; d = -d;
    }
  }
}

/** Raised planter along a run: a cast concrete wall with a coping, filled with soil. */
export function planter(S: Piece, r: Run, u0: number, u1: number, o0: number, o1: number, h: number, c: V = [0.26, 0.25, 0.23]) {
  const g = S.g;
  g.use(M.cast, c, 0.1);
  for (const q of [o0 + 0.1, o1 - 0.1]) S.rib(line(r, u0, u1, q, h / 2 - 0.3, 1.5), UP, h + 0.6, 0.2);
  for (const u of [u0 + 0.1, u1 - 0.1]) S.beam(r.at(u, o0, h / 2 - 0.3), r.at(u, o1, h / 2 - 0.3), 0.2, h + 0.6);
  g.use(M.cast, mul(c, 1.2), 0.15);
  for (const q of [o0 + 0.1, o1 - 0.1]) S.rib(line(r, u0 - 0.03, u1 + 0.03, q, h + 0.03, 1.5), UP, 0.07, 0.28);
  for (const u of [u0 + 0.1, u1 - 0.1]) S.beam(r.at(u, o0, h + 0.03), r.at(u, o1, h + 0.03), 0.28, 0.07);
  g.use(SCAN.mulch, [1.2, 1.1, 1.0]);
  const A = line(r, u0, u1, o0 + 0.2, h - 0.06, 1.5), B = line(r, u0, u1, o1 - 0.2, h - 0.06, 1.5);
  S.sheet(A.map((p, i) => [p, B[i]!]), UP, (i, j) => [i, j], () => 0.7);
}
