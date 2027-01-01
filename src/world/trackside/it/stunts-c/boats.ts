// Moored spectator craft. Each is built in a frame at the water with its bow along +x and the course on +z.
import { M, S, cross, dot, sub, type G, type V, type Xf } from '../../../lookdev/stretch/dress/geo';
import { GALV, banner, lifebuoy, rail, type Build } from './kit';
import { X } from './material';
import { pile, pontoon } from './structures';

const WHITE = 0xdcdad4, TEAK = 0x9a7652, STEEL = 0xb4b8bc;

/** Smooth skin over (u, v) facing `out` at its middle. */
function skin(g: G, nu: number, nv: number, fn: (u: number, v: number) => V, out: V, su = 4, sv = 1) {
  const e = 0.02, n = cross(sub(fn(0.5 + e, 0.5), fn(0.5 - e, 0.5)), sub(fn(0.5, 0.5 + e), fn(0.5, 0.5 - e)));
  if (dot(n, out) >= 0) g.grid(nu, nv, fn, su, sv);
  else g.grid(nv, nu, (v, u) => fn(u, v), sv, su);
}
function face(g: G, a: V, b: V, c: V, d: V, out: V, uv?: number[]) {
  const f = g.f, flip = dot(cross(sub(b, a), sub(d, a)), out) < 0;
  if (flip) g.quadW(f.p(...b), f.p(...a), f.p(...d), f.p(...c), 1, 1, uv && [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]);
  else g.quadW(f.p(...a), f.p(...b), f.p(...c), f.p(...d), 1, 1, uv);
}
const pane = (g: G, a: V, b: V, c: V, d: V, out: V) => face(g.m(X.glass, 0xffffff, 0, 0.4), a, b, c, d, out, [0, 0, 1, 0, 1, 0.99, 0, 0.99]);

interface Hull { L: number; W: number; depth: number; sheer: number; stern?: number }

/** Hull with a raked stem. u runs from stern to bow, v from keel to gunwale. */
function hull(g: G, o: Hull, bands: [number, number, number][], n = 12) {
  const hl = o.L / 2, hw = o.W / 2, stern = o.stern ?? 0.85;
  const half = (u: number) => {
    const b = Math.max(0, (u - 0.5) / 0.5), t = Math.min(1, u / 0.25);
    return hw * Math.max(0.015, Math.pow(Math.max(0, 1 - Math.pow(b, 2.1)), 0.6)) * (stern + (1 - stern) * t * (2 - t));
  };
  const top = (u: number) => o.depth + o.sheer * Math.pow(Math.max(0, (u - 0.35) / 0.65), 2);
  const x = (u: number) => -hl + o.L * u;
  const at = (u: number, v: number, s: number, grow = 0): V => {
    const rake = Math.max(0, (u - 0.7) / 0.3) * (1 - v) * o.L * 0.1;
    return [x(u) - rake, -0.5 + (top(u) + 0.5) * v, s * (half(u) * (0.72 + 0.28 * Math.sqrt(v)) + grow)];
  };
  for (const [v0, v1, c] of bands) {
    g.m(X.gel, c);
    for (const s of [-1, 1]) skin(g, n, 1, (u, v) => at(u, v0 + (v1 - v0) * v, s), [0, 0, s], o.L, (v1 - v0) * 2);
    face(g, at(0, v0, -1), at(0, v0, 1), at(0, v1, 1), at(0, v1, -1), [-1, 0, 0]);
  }
  const deck = (v: number, u0 = 0, u1 = 1) => skin(g, n, 1, (u, w) => { const a = at(u0 + (u1 - u0) * u, v, 1); return [a[0], a[1], a[2] * (w * 2 - 1)]; }, [0, 1, 0], o.L * (u1 - u0), o.W);
  const edge = (v: number, s: number, grow = 0, lift = 0, u0 = 0, u1 = 1): V[] => Array.from({ length: n + 1 }, (_, i) => { const p = at(u0 + ((u1 - u0) * i) / n, v, s, grow); p[1] += lift; return p; });
  const y = (u: number, v: number) => -0.5 + (top(u) + 0.5) * v;
  return { at, half, top, x, y, deck, edge, u: (xx: number) => (xx + hl) / o.L };
}

/** Superstructure block with raked ends: [x0, x1] at the base, inset by r0 and r1 at the top. */
function house(g: G, x0: number, x1: number, w: number, y0: number, y1: number, r0: number, r1: number, col: number, glass = true, taper = 0.9) {
  const wt = w * taper, A = x0 + r0, B = x1 - r1;
  g.m(X.gel, col);
  for (const s of [-1, 1]) face(g, [x0, y0, s * w], [x1, y0, s * w], [B, y1, s * wt], [A, y1, s * wt], [0, 0, s]);
  face(g, [x1, y0, w], [x1, y0, -w], [B, y1, -wt], [B, y1, wt], [1, 0.3, 0]);
  face(g, [x0, y0, -w], [x0, y0, w], [A, y1, wt], [A, y1, -wt], [-1, 0.3, 0]);
  g.top(A, -wt, B, wt, y1);
  if (!glass) return;
  const P = (t: number, k: number, s: number, o = 0.02): V => {
    const a = x0 + r0 * t + 0.3, b = x1 - r1 * t - 0.3;
    return [a + (b - a) * k, y0 + (y1 - y0) * t, s * (w + (wt - w) * t + o)];
  };
  const n = Math.max(1, Math.round((x1 - x0) / 2.2));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) pane(g, P(0.3, i / n + 0.01, s), P(0.3, (i + 1) / n - 0.01, s), P(0.82, (i + 1) / n - 0.01, s), P(0.82, i / n + 0.01, s), [0, 0, s]);
  const F = (t: number, s: number, front: boolean): V => [front ? x1 - r1 * t + 0.03 : x0 + r0 * t - 0.03, y0 + (y1 - y0) * t, s * (w + (wt - w) * t) * 0.85];
  for (const fr of [true, false]) pane(g, F(0.3, -1, fr), F(0.3, 1, fr), F(0.85, 1, fr), F(0.85, -1, fr), [fr ? 1 : -1, 0.3, 0]);
}

function crowd(K: Build, f: Xf, x0: number, x1: number, y: number, z: number, gap = 0.8, fill = 0.8) {
  // People gather in loose groups.
  for (let x = x0; x <= x1;) {
    const n = 1 + K.rng.i(4);
    for (let k = 0; k < n && x <= x1; k++, x += gap * K.rng.r(0.75, 1.0)) if (K.rng.p(fill)) K.fan(f, x, y, z - K.rng.r(0, 0.35), false, K.rng.r(-0.5, 0.5));
    x += gap * K.rng.r(0.4, 1.8);
  }
}

/** Ensign on a staff. */
function ensign(g: G, x: number, y: number, z: number, h = 1.4) {
  g.m(X.galv, STEEL).rod([x, y, z], [x - 0.3, y + h, z], 0.025, 4);
  g.m(S.cloth, 0xb8322c).quad2([x - 0.3, y + h - 0.3, z], [x - 1.2, y + h - 0.4, z + 0.15], [x - 1.2, y + h - 0.1, z + 0.15], [x - 0.3, y + h, z]);
  g.m(S.cloth, 0xe0ded8).quad2([x - 0.24, y + h - 0.6, z], [x - 1.2, y + h - 0.7, z + 0.15], [x - 1.2, y + h - 0.4, z + 0.15], [x - 0.3, y + h - 0.3, z]);
}

/** Motor yacht with a flybridge and guests on the aft deck and foredeck. */
export function yacht(K: Build, f: Xf, L: number, i: number) {
  const g = K.g, d = K.fine, W = L * 0.3, hl = L / 2; g.f = d.f = f;
  const body = [WHITE, 0x26344a, WHITE, 0x8a8e92][i % 4], depth = L * 0.11;
  const H = hull(g, { L, W, depth, sheer: L * 0.04 }, [[0, 0.3, 0x2a2c30], [0.3, 0.36, 0x8a2a26], [0.36, 1, body]]);
  g.m(X.boards, TEAK); H.deck(0.97);
  for (const s of [-1, 1]) {
    d.m(X.galv, STEEL).tube(H.edge(1, s, -0.08, 0.7, 0.45, 0.97), 0.025, 4);
    for (let u = 0.5; u < 0.95; u += 0.1) { const p = H.at(u, 1, s, -0.08); d.rod(p, [p[0], p[1] + 0.7, p[2]], 0.02, 4); }
    for (let k = 0; k < 4; k++) { const u = 0.3 + k * 0.09; pane(d, H.at(u, 0.62, s, 0.02), H.at(u + 0.07, 0.62, s, 0.02), H.at(u + 0.07, 0.78, s, 0.02), H.at(u, 0.78, s, 0.02), [0, 0, s]); }
    // Fenders.
    for (const u of [0.2, 0.4, 0.6]) { const p = H.at(u, 0.75, s, 0.15); d.m(X.poly, 0xe0e0dc).ball(p[0], p[1], p[2], 0.14, 8, 2.2); }
  }
  const y = H.y(0.3, 0.97), w = W * 0.36;
  g.m(X.boards, TEAK).bx(-hl - 0.9, 0.3, -W * 0.4, -hl + 0.1, 0.42, W * 0.4, 0);
  house(g, -hl + L * 0.2, hl - L * 0.3, w, y - 0.05, y + 2.1, 0.2, L * 0.14, WHITE);
  g.m(X.gel, WHITE).bx(-hl + L * 0.1, y + 2.1, -w, hl - L * 0.3 - L * 0.13, y + 2.28, w, 0);
  // Flybridge with a hardtop.
  const fy = y + 2.28, fx0 = -hl + L * 0.18, fx1 = hl - L * 0.46;
  house(g, fx0, fx1, w * 0.9, fy, fy + 0.6, 0, 0.6, WHITE, false, 1);
  pane(g, [fx1 - 0.6, fy + 0.6, w * 0.85], [fx1 - 0.6, fy + 0.6, -w * 0.85], [fx1 - 1.1, fy + 1.1, -w * 0.8], [fx1 - 1.1, fy + 1.1, w * 0.8], [1, 0.5, 0]);
  g.m(X.gel, WHITE);
  for (const s of [-1, 1]) g.bar([fx0 + 0.6, fy + 0.5, s * w * 0.85], [fx0 + 1.4, fy + 2.1, s * w * 0.8], 0.25, 0.5);
  g.bx(fx0 + 0.8, fy + 2.1, -w * 0.9, fx1 - 0.6, fy + 2.25, w * 0.9, 0);
  d.m(X.gel, WHITE).ball(fx0 + 1.8, fy + 2.5, 0, 0.3, 10);
  g.m(X.poly, 0xcfc8b8).box(-hl + 0.6, y, 0, 0.6, 0.45, W * 0.7);
  g.box(hl - L * 0.24, H.y(0.76, 0.97), 0, 1.6, 0.25, W * 0.4);
  ensign(d, -hl + 0.2, y, 0);
  crowd(K, f, -hl + 1.3, -hl + L * 0.18, y, W * 0.3, 0.7, 0.9);
  crowd(K, f, fx0 + 0.8, fx1 - 1.4, fy, w * 0.6, 0.9, 0.8);
  for (let k = 0; k < 2; k++) K.fan(f, hl - L * 0.27 + k * 0.9, H.y(0.73 + k * 0.07, 0.97), W * 0.12);
}

/** Two-deck charter cruiser with open rails crowded along the course side. */
export function cruiser(K: Build, f: Xf, L: number, i: number) {
  const g = K.g, d = K.fine, W = L * 0.32, hl = L / 2; g.f = d.f = f;
  const body = [0x2c4a6a, 0x7e3a32, 0x2e5a52][i % 3];
  const H = hull(g, { L, W, depth: 1.3, sheer: 0.5, stern: 0.92 }, [[0, 0.3, 0x5a2a24], [0.3, 0.85, body], [0.85, 1, WHITE]]);
  g.m(X.boards, TEAK); H.deck(0.96);
  const y = H.y(0.3, 0.96), w = W / 2 - 0.15;
  for (const s of [-1, 1]) {
    g.m(S.rubber, 0x222224).tube(H.edge(0.86, s, 0.04), 0.09, 5);
    g.m(X.galv, WHITE).tube(H.edge(1, s, -0.1, 1.0), 0.04, 5);
    d.m(X.galv, WHITE).tube(H.edge(1, s, -0.1, 0.5), 0.025, 4);
    for (let u = 0.02; u < 1; u += 0.08) { const p = H.at(u, 1, s, -0.1); d.rod([p[0], p[1] - 0.1, p[2]], [p[0], p[1] + 1.0, p[2]], 0.03, 4); }
  }
  // Sheer stripe, portholes and fenders.
  for (const s of [-1, 1]) {
    g.m(X.gel, WHITE); skin(g, 12, 1, (u, v) => H.at(u, 0.6 + v * 0.05, s, 0.015), [0, 0, s]);
    for (let k = 0; k < 6; k++) { const p = H.at(0.25 + k * 0.08, 0.74, s, 0.01); d.in(f.at(p[0], p[1], p[2], s > 0 ? 0 : Math.PI), () => d.m(X.glass, 0xffffff, 0, 0.3).disc(0, 0, 0, 0.13, 10)); }
    for (const u of [0.15, 0.4, 0.65]) { const p = H.at(u, 0.75, s, 0.18); d.m(X.poly, 0xd8d8d2).ball(p[0], p[1], p[2], 0.16, 8, 2.2); }
  }
  const x0 = -hl + 2.6, x1 = hl - L * 0.24;
  house(g, x0, x1, w - 1.0, y, y + 2.4, 0, 0.5, WHITE, true, 1);
  g.m(X.boards, 0x8a6a4c).bx(x0 - 0.02, y, -(w - 0.98), x1 - 0.1, y + 0.6, w - 0.98, 12, 0.8);
  const uy = y + 2.6, ux0 = -hl + 0.6, ux1 = x1 + 0.6;
  g.m(X.gel, WHITE).bx(ux0, y + 2.4, -w, ux1, uy, w, 0);
  g.m(X.boards, TEAK).top(ux0 + 0.1, -w + 0.1, ux1 - 0.1, w - 0.1, uy + 0.01);
  g.m(X.gel, body).bx(ux0 - 0.01, y + 2.45, -w - 0.01, ux1 + 0.01, y + 2.55, w + 0.01, 12);
  for (const s of [-1, 1]) { rail(g, [ux0 + 0.1, s * (w - 0.1)], [ux1 - 0.1, s * (w - 0.1)], uy, 1.0, WHITE); g.m(X.gel, WHITE).rod([ux0 + 0.3, y, s * (w - 0.3)], [ux0 + 0.3, y + 2.4, s * (w - 0.3)], 0.08, 6); }
  for (const x of [ux0 + 0.1, ux1 - 0.1]) rail(g, [x, -w + 0.1], [x, w - 0.1], uy, 1.0, WHITE);
  // Wheelhouse and a canvas awning aft of it.
  house(g, ux1 - 3.4, ux1 - 0.5, 1.4, uy, uy + 2.1, 0, 0.4, WHITE, true, 0.95);
  g.m(X.galv, STEEL).rod([ux1 - 2.2, uy + 2.1, 0], [ux1 - 2.4, uy + 3.6, 0], 0.05, 5);
  d.m(X.gel, WHITE).box(ux1 - 2.4, uy + 3.0, 0, 0.25, 0.15, 1.4, 0);
  const ax0 = ux0 + 1.5, ax1 = ux1 - 4.2, aw = w - 0.9;
  g.m(X.galv, STEEL);
  for (const x of [ax0, (ax0 + ax1) / 2, ax1]) for (const s of [-1, 1]) g.rod([x, uy, s * aw], [x, uy + 2.3, s * aw], 0.05, 5);
  g.m(S.cloth, i % 2 ? 0xcfc6b0 : 0x3a5470).grid(6, 4, (u, v) => [ax0 - 0.2 + (ax1 - ax0 + 0.4) * u, uy + 2.3 + 0.35 * Math.sin(v * Math.PI), (v * 2 - 1) * (aw + 0.2)], ax1 - ax0, aw * 2, true);
  g.m(X.beam, 0x7a5a40).box((ax0 + ax1) / 2, uy, 0, ax1 - ax0 - 1, 0.45, 0.8);
  for (const k of [0.25, 0.6]) lifebuoy(d, ux0 + (ux1 - ux0) * k, uy + 0.6, w - 0.02);
  banner(g, K.img('board', K.brand(i)), -2, uy + 0.15, 1.6, uy + 1.0, w - 0.05, 0.02);
  ensign(d, -hl + 0.2, y, 0);
  crowd(K, f, -hl + 0.8, x1, y, w - 0.45, 0.75, 0.85);
  crowd(K, f, ux0 + 0.6, ux1 - 0.6, uy, w - 0.5, 0.75, 0.85);
  crowd(K, f, ax0, ax1, uy, -0.9, 1.4, 0.6);
}

/** Sailing yacht at anchor with furled sails. */
export function sailer(K: Build, f: Xf, L: number, i: number) {
  const g = K.g, d = K.fine, W = L * 0.32, hl = L / 2; g.f = d.f = f;
  const H = hull(g, { L, W, depth: 1.05, sheer: 0.25, stern: 0.8 }, [[0, 0.36, 0x2a3440], [0.36, 0.82, WHITE], [0.82, 0.9, [0x2c4a6a, 0x8a3a30, 0x3a6a5a][i % 3]], [0.9, 1, WHITE]], 10);
  g.m(X.boards, TEAK); H.deck(0.97);
  const y = H.y(0.4, 0.97);
  house(g, -hl * 0.25, hl * 0.45, W * 0.27, y - 0.05, y + 0.6, 0.1, 0.8, WHITE);
  g.m(X.poly, 0xc8c0b0); for (const s of [-1, 1]) g.box(-hl * 0.58, y, s * W * 0.25, L * 0.25, 0.4, 0.5);
  const mx = hl * 0.15, mh = L * 0.95;
  g.m(X.galv, STEEL).rod([mx, y + 0.5, 0], [mx, y + mh, 0], 0.09, 6);
  g.m(S.cloth, 0x2c4466).tube([[mx, y + 2.1, 0], [mx - L * 0.2, y + 2.1, 0], [mx - L * 0.42, y + 2.0, 0]], (t) => 0.22 - 0.1 * t, 6);
  d.m(X.galv, GALV);
  d.rod([mx, y + mh, 0], [hl - 0.1, H.top(1), 0], 0.015, 3); d.rod([mx, y + mh, 0], [-hl + 0.1, y, 0], 0.015, 3);
  for (const s of [-1, 1]) { d.rod([mx, y + mh * 0.8, 0], [mx - 0.3, y, s * W * 0.48], 0.015, 3); d.tube(H.edge(1, s, -0.05, 0.6, 0.05, 0.95), 0.015, 3); }
  for (let k = 0; k < 4; k++) K.fan(f, -hl * 0.8 + k * 0.75, y, (k % 2 ? 0.2 : -1) * W * 0.25 + (k % 2 ? 0.5 : 0), k % 2 === 0, k % 2 ? 0 : 0.6);
  K.fan(f, hl * 0.6, H.y(0.8, 0.97), 0.2);
}

/** Hospitality barge: an open lower deck and a shaded upper terrace. `f` is the centre of its near edge. */
export function barge(K: Build, f: Xf, L: number, D: number, i: number) {
  const g = K.g, d = K.fine, h = L / 2, y = pontoon(K, f, L, D, { barge: true, y: 1.0 });
  g.f = d.f = f;
  for (const sx of [-1, 1]) pile(K, f, sx * (h - 1.5), -D - 0.35, y + 2);
  g.f = d.f = f;
  rail(g, [-h + 0.15, -0.15], [h - 0.15, -0.15], y, 1.05, WHITE); rail(g, [-h + 0.15, -D + 0.15], [h - 0.15, -D + 0.15], y, 1.05, WHITE);
  for (const sx of [-1, 1]) rail(g, [sx * (h - 0.15), -0.15], [sx * (h - 0.15), -D + 0.15], y, 1.05, WHITE);
  // Glazed saloon set back from the front promenade.
  const x0 = -h + 3.2, x1 = h - 1.2, zf = -1.8, zb = -D + 0.6, uy = y + 2.8;
  g.m(X.boards, 0x8a6a4c).bx(x0, y, zb, x1, y + 0.5, zf, 12, 0.8);
  g.bx(x0, y + 2.3, zb, x1, uy - 0.25, zf, 12);
  const n = Math.round((x1 - x0) / 2), bw = (x1 - x0) / n;
  for (let k = 0; k < n; k++) {
    const a = x0 + k * bw;
    pane(g, [a + 0.06, y + 0.5, zf - 0.05], [a + bw - 0.06, y + 0.5, zf - 0.05], [a + bw - 0.06, y + 2.3, zf - 0.05], [a + 0.06, y + 2.3, zf - 0.05], [0, 0, 1]);
    pane(g, [a + 0.06, y + 0.5, zb + 0.05], [a + bw - 0.06, y + 0.5, zb + 0.05], [a + bw - 0.06, y + 2.3, zb + 0.05], [a + 0.06, y + 2.3, zb + 0.05], [0, 0, -1]);
  }
  for (const [x, s] of [[x0, -1], [x1, 1]]) pane(g, [x, y + 0.5, zf], [x, y + 0.5, zb], [x, y + 2.3, zb], [x, y + 2.3, zf], [s, 0, 0]);
  g.m(M['steel-dark'], 0x2e3236);
  for (let k = 0; k <= n; k++) for (const z of [zf - 0.05, zb + 0.05]) g.box(x0 + k * bw, y + 0.5, z, 0.1, 1.8, 0.12, 12);
  // Upper deck.
  const u0 = -h + 1.0, u1 = h - 0.6, uf = -0.9, ub = -D + 0.4;
  g.m(M.paint, WHITE).bx(u0, uy - 0.25, ub, u1, uy, uf, 0);
  g.m(X.boards, TEAK).top(u0 + 0.1, ub + 0.1, u1 - 0.1, uf - 0.1, uy + 0.01);
  g.m(M['steel-dark'], 0x2e3236);
  const posts = Math.round((u1 - u0) / 4.5);
  for (let k = 0; k <= posts; k++) { const x = u0 + 0.2 + ((u1 - u0 - 0.4) * k) / posts; g.box(x, y, uf - 0.2, 0.18, uy - y - 0.25, 0.18, 12); g.box(x, uy, ub + 0.2, 0.14, 3.0, 0.14, 12); if (k % 2 === 0 || k === posts) g.box(x, uy, uf - 0.3, 0.12, 2.5, 0.12, 12); }
  rail(g, [u0 + 0.1, uf - 0.1], [u1 - 0.1, uf - 0.1], uy, 1.05, WHITE); rail(g, [u0 + 0.1, ub + 0.1], [u1 - 0.1, ub + 0.1], uy, 1.05, WHITE);
  for (const x of [u0 + 0.1, u1 - 0.1]) rail(g, [x, uf - 0.1], [x, ub + 0.1], uy, 1.05, WHITE);
  // Shade sails between the posts.
  g.m(S.cloth, K.L.cloth);
  for (let k = 0; k < posts; k++) {
    const a = u0 + 0.2 + ((u1 - u0 - 0.4) * k) / posts, b = a + (u1 - u0 - 0.4) / posts, tw = k % 2 ? 1 : -1;
    g.grid(3, 3, (u, v) => [a + (b - a) * u, uy + 2.5 + 0.5 * (1 - v) + tw * (u - 0.5) * 0.5 * (0.3 + v), ub + 0.2 + (uf - ub - 0.5) * v], b - a, uf - ub, true);
  }
  // Stair at the end.
  d.m(X.galv, GALV);
  for (const x of [-h + 0.3, -h + 1.0]) d.bar([x, y, -0.8], [x, uy, -D + 1.2], 0.06, 0.2);
  for (let k = 1; k < 12; k++) { const q = k / 12; d.box(-h + 0.65, y + (uy - y) * q, -0.8 + (-D + 2) * q, 0.7, 0.04, 0.3, 0); }
  const nb = Math.max(1, Math.floor((u1 - u0) / 7));
  for (let k = 0; k < nb; k++) { const c = u0 + ((u1 - u0) * (k + 0.5)) / nb; banner(g, K.img('board', K.brand(i + k)), c - 1.8, uy - 0.75, c + 1.8, uy + 0.15, uf + 0.03, 0.02); }
  for (const x of [-h + 4, h - 3]) lifebuoy(d, x, y + 0.6, -0.08);
  crowd(K, f, -h + 1.6, h - 0.8, y, -0.6, 0.7, 0.85);
  crowd(K, f, -h + 2, h - 1, y, -1.3, 1.3, 0.6);
  crowd(K, f, u0 + 0.6, u1 - 0.6, uy, uf - 0.55, 0.7, 0.9);
  crowd(K, f, u0 + 1, u1 - 1, uy, uf - 1.4, 1.1, 0.7);
  crowd(K, f, u0 + 1.5, u1 - 1.5, uy, ub + 1.2, 2, 0.6);
}
