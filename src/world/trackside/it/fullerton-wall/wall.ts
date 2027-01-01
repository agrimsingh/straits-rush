// A ridden wall of clear panels between steel posts, after the glazed noise barriers of
// expressways. It covers the same length and height as the opaque wall it replaces.
import { Geo } from '../../geo';
import { M, Rng, S, add, cell, cross, dot, face, mix, paint, part, scaleHex, sub, type Rect, type V, type Yard } from '../causeway-c/pen';
import type { WallLine } from '../causeway-c/wall';
import { BEAM, GUIDE, HI, LO, headBeam, pylon, rideBand } from './cues';

const TRIM = 0x7c8084, POST = 0x3a3d44, STONE = 0xb4b0a6;
/** Depth of the panes behind the riding line, top of the solid foot and width of a bay. */
const PANE = 0.12, FOOT = 1.0, BAY = 3.75;
const TINT: V = [0.3, 0.38, 0.42], FROST: V = [1.6, 1.7, 1.8], HAZE: V = [2.4, 2.2, 3.6];

/** A block standing between depths o0 (toward the road) and o1. */
function block(Y: Yard, W: WallLine, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number) {
  const { at, band } = W, g = Y.g;
  band(u0, u1, [[o1, v0], [o0, v0], [o0, v1], [o1, v1], [o1, v0]], [0.6, 0.85, 1, 1, 0.7], 4);
  for (const [u, D] of [[u0, W.back], [u1, W.fwd]] as const) face(g, at(u, o0, v0), at(u, o1, v0), at(u, o1, v1), at(u, o0, v1), D, 0.7, 0.9);
}

const inward = (W: WallLine, u: number): V => { const o = W.out(u); return [-o[0], 0, -o[2]]; };

/** Printed matter on the wall face. */
function skin(Y: Yard, W: WallLine, r: Rect, u0: number, u1: number, v0: number, v1: number, o: number, tone: number) {
  const g = Y.g, N = inward(W, (u0 + u1) / 2), n = 3;
  g.img(r, 0, S.atlas, tone);
  const [a, b] = W.flip ? [r[2], r[0]] : [r[0], r[2]];
  for (let i = 0; i < n; i++) {
    const p = mix(u0, u1, i / n), q = mix(u0, u1, (i + 1) / n), s = mix(a, b, i / n), t = mix(a, b, (i + 1) / n);
    face(g, W.at(p, o, v0), W.at(q, o, v0), W.at(q, o, v1), W.at(p, o, v1), N, 1, 1, [s, r[1], t, r[1], t, r[3], s, r[3]]);
  }
}

/** One quad in the glazing of the kit's fence material. */
function sheet(G: Geo, P: V[], N: V, col: V, uv: number[]) {
  const z = [0, 0, 0, 0], i = G.count;
  P.forEach((p, k) => { G.raw(p, N, uv[k * 2]!, uv[k * 2 + 1]!, col, [1, 0, 0, 0], z); G.lit.a[(i + k) * 2] = 1.2; });
  if (dot(cross(sub(P[1]!, P[0]!), sub(P[3]!, P[0]!)), N) >= 0) G.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  else G.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
}
/** Clear glass, kept inside one cell of the kit's glazing and away from its joints and frosted line. */
const clear = (G: Geo, P: V[], N: V, col: V) => sheet(G, P, N, col, [0.05, 2, 1.95, 2, 1.95, 5, 0.05, 5]);
/** Half-opaque frosting, held on the kit's frosted line. Only the glazing glows at night, so marks use it. */
const frost = (G: Geo, P: V[], N: V, col: V) => sheet(G, P, N, col, [1, 1, 1, 1, 1, 1, 1, 1]);

/** Draws the frame into the yard and returns the panes. */
export function glazedWall(Y: Yard, W: WallLine): Geo {
  const g = Y.g, R = new Rng(927), { L, H, at, band } = W;
  const n = Math.round(L / BAY), bw = L / n, G = new Geo();
  const a0 = FOOT + 0.1, a1 = LO - 0.1, b0 = HI + 0.1, b1 = H - BEAM;
  const quad = (u0: number, u1: number, v0: number, v1: number, o: number) => [at(u0, o, v0), at(u1, o, v0), at(u1, o, v1), at(u0, o, v1)];

  // Jointed precast foot in the pale concrete of the bridge parapet.
  for (let i = 0; i < n; i++) {
    const a = i * bw + 0.015, b = (i + 1) * bw - 0.015;
    g.m(M.concrete, scaleHex(STONE, R.r(0.93, 1.03)));
    band(a, b, [[-0.12, -0.6], [-0.12, 0.18], [-0.02, 0.4], [0, 0.45], [0, FOOT - 0.06], [0.05, FOOT], [0.4, FOOT], [0.45, FOOT - 0.06], [0.45, -0.6]], [0.5, 0.7, 0.85, 0.9, 1, 1, 1, 0.8, 0.5], 4);
    skin(Y, W, part(cell('skirt', 3), R.r(0, 0.4), 0, 1, 0.7), a, b, 0.45, FOOT - 0.06, -0.006, 0xe0e0e0);
  }
  g.flat(0x3a3a3a, 0.9); band(0, L, [[0.06, -0.6], [0.06, FOOT - 0.02]], [], 8);

  // Channel holding the panes, carrying the guide light.
  paint(g, TRIM, 0.45); band(0, L, [[0.04, FOOT], [0.04, FOOT + 0.1], [0.22, FOOT + 0.1], [0.22, FOOT]], [0.8, 1, 1, 0.7], 4);
  g.glow(GUIDE, 1.8); band(0.6, L - 0.2, [[0.03, FOOT + 0.01], [0.03, FOOT + 0.09]], [], 4);

  for (let i = 0; i <= n; i++) {
    const u = Math.min(L - 0.1, Math.max(0.1, i * bw)), major = i % 4 === 0 || i === n, hw = major ? 0.14 : 0.08;
    paint(g, POST, 0.45);
    block(Y, W, u - hw, u + hw, FOOT, b1, 0.02, major ? 0.4 : 0.26);
    if (major && i > 0) { g.glow(GUIDE, 1.6); band(u - 0.04, u + 0.04, [[0.01, FOOT + 0.15], [0.01, b1 - 0.1]], [], 1); }
    if (i === n) break;
    const u0 = i * bw, u1 = u0 + bw, c = u0 + bw / 2, N = inward(W, c), v = PANE - 0.02;
    rideBand(Y, W, block, u0, u1);
    clear(G, quad(u0, u1, a0, a1, PANE), N, TINT); clear(G, quad(u0, u1, b0, b1, PANE), N, TINT);
    // Frosted courses across the panes give the kart a visible surface around the band.
    for (const y of [a0 + 0.6, a0 + 1.2, b0 + 1.5, b0 + 2.1]) frost(G, quad(u0, u1, y, y + 0.12, v), N, FROST);
    // Dashed lane line above the band.
    for (let k = 0; k < 3; k++) { const a = u0 + 0.3 + k * 1.2; frost(G, quad(a, a + 0.7, b0 + 0.7, b0 + 0.88, v), N, HAZE); }
    if (i % 2 === 1) { Y.lamp(at(c, -1.8, FOOT + 1.6), 20, 9); Y.lamp(at(c, -1.8, H - 1), 16, 8); }
  }
  headBeam(Y, W);
  pylon(Y, W, block, FOOT);

  // Padded noses at both ends and a post closing the far one.
  for (const [u, D] of [[0, W.back], [L, W.fwd]] as const) {
    const s = (o: number, h: number, k: number) => add(at(u, o, h), D, k), q = W.out(u), N: V = [-q[0], 0, -q[2]];
    g.m(M.concrete, STONE); face(g, s(-0.12, -0.6, 0), s(0.45, -0.6, 0), s(0.45, FOOT, 0), s(-0.02, FOOT, 0), D, 0.6, 1);
    if (u > 0) { paint(g, TRIM, 0.5); block(Y, W, L - 0.2, L, FOOT, H, 0.02, 0.32); }
    const e = 0.3;
    for (let y = 0.05, k = 0; y < FOOT - 0.3; y += 0.45, k++) {
      g.m(S.rubber, k % 2 ? 0x9a2c24 : 0xb0b0ac);
      const y1 = y + 0.42;
      face(g, s(-0.1, y, e), s(0.45, y, e), s(0.45, y1, e), s(-0.1, y1, e), D, 0.75, 1);
      face(g, s(-0.1, y, 0), s(-0.1, y, e), s(-0.1, y1, e), s(-0.1, y1, 0), N, 0.7, 0.9);
      face(g, s(0.45, y, 0), s(0.45, y, e), s(0.45, y1, e), s(0.45, y1, 0), q, 0.7, 0.9);
      face(g, s(-0.1, y1, 0), s(0.45, y1, 0), s(0.45, y1, e), s(-0.1, y1, e), [0, 1, 0]);
    }
  }
  return G;
}
