// The ridden wall with weathered, relieved bays.
import { COOL, M, S, add, cell, face, mix, paint, part, scaleHex, type Rect, type V, type Yard } from './pen';

export interface WallLine {
  L: number; H: number; flip: boolean; fwd: V; back: V;
  at(u: number, o: number, h: number): V;
  out(u: number): V;
  band(u0: number, u1: number, prof: [number, number][], ao?: number[], step?: number): void;
}

/** Map part of a cell onto a strip of the wall, readable from the road. */
function skin(Y: Yard, W: WallLine, r: Rect, u0: number, u1: number, v0: number, v1: number, o: number, em: number, tone: number, nu = 4, nv = 3, ao: (u: number, v: number) => number = () => 1, flip = W.flip) {
  const g = Y.g; g.img(r, em, S.atlas, tone);
  const q = W.out((u0 + u1) / 2), N: V = [-q[0], 0, -q[2]], base = g.b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv;
    g.vw(W.at(mix(u0, u1, s), o, mix(v0, v1, t)), N, mix(r[0], r[2], flip ? 1 - s : s), mix(r[1], r[3], t), ao(s, t));
  }
  const a = W.at(u0, o, v0), b = W.at(u1, o, v0), c = W.at(u0, o, v1);
  const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const ccw = cx * N[0] + cz * N[2] >= 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const p = base + j * (nu + 1) + i;
    if (ccw) g.quadIdx(p, p + 1, p + nu + 2, p + nu + 1); else g.quadIdx(p, p + nu + 1, p + nu + 2, p + 1);
  }
}

/** A block standing proud of the wall from depth o1 out to o0. */
function block(Y: Yard, W: WallLine, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number) {
  const { at, band } = W, g = Y.g;
  band(u0, u1, [[o1, v0], [o0, v0], [o0, v1], [o1, v1]], [0.5, 0.8, 1, 1], 3);
  for (const [u, D] of [[u0, W.back], [u1, W.fwd]] as const) face(g, at(u, o0, v0), at(u, o1, v0), at(u, o1, v1), at(u, o0, v1), D, 0.6, 0.85);
}

export function wornWall(Y: Yard, W: WallLine) {
  const g = Y.g, R = Y.rng, { L, H, at, band } = W, plated = Y.finish === 'steel';
  const n = Math.round(L / 6.2), bw = L / n, lo = 1.1, hi = H - 0.8, span = hi - lo, F = 0.36;
  const V_ = (px: number) => hi - (px / 512) * span;

  // Coved foot in jointed units.
  for (let i = 0; i < n * 2; i++) {
    const a = (i * bw) / 2 + 0.03, b = a + bw / 2 - 0.06;
    g.m(M.concrete, scaleHex(0x9c9a94, R.r(0.85, 1.05)));
    band(a, b, [[-0.2, -0.6], [-0.2, 0.2], [-0.04, 0.45], [-0.04, lo - 0.05], [0.02, lo], [0.5, lo]], [0.5, 0.65, 0.85, 1, 1, 0.7]);
    skin(Y, W, part(cell('skirt', 3), R.r(0, 0.4), 0, 1, 0.7), a, b, 0.45, lo - 0.05, -0.05, 0, 0xd0d0d0, 2, 1);
    // Forklift notches.
    g.flat(0x141416, 0.9); for (const q of [0.25, 0.75]) { const u = mix(a, b, q); band(u - 0.18, u + 0.18, [[-0.21, 0], [-0.21, 0.16]]); }
  }
  g.flat(0x1e1f22, 0.9); band(0, L, [[0.5, -0.6], [0.5, H]], [], 8);

  for (let i = 0; i < n; i++) {
    const a = i * bw, b = a + bw, c = a + bw / 2, u0 = a + 0.5, u1 = b;
    // Flanged stanchion with gussets and bolts.
    paint(g, plated ? 0x4a4f56 : 0x6e7378, 0.45);
    block(Y, W, a + 0.15, a + 0.35, lo, hi, 0.02, 0.5);
    block(Y, W, a, a + 0.5, lo, hi, -0.08, 0.04);
    paint(g, 0x3a3d42, 0.5); block(Y, W, a - 0.08, a + 0.58, lo, lo + 0.12, -0.14, 0.5);
    g.flat(0x2a2c30); for (let y = lo + 0.5; y < hi - 0.2; y += 0.9) for (const u of [a + 0.1, a + 0.4]) band(u - 0.04, u + 0.04, [[-0.09, y], [-0.09, y + 0.08]]);

    // Weathered face, darkened into the corners.
    const r = cell(plated ? 'plate' : 'bay', i * 3 + (i >> 2));
    const ao = (s: number, t: number) => 0.62 + 0.38 * Math.min(1, Math.min(s, 1 - s) * 5) * (t > 0.95 ? 0.6 : 1);
    skin(Y, W, r, u0, u1, lo, hi, F, 0.08, scaleHex(0xececec, R.r(0.92, 1.02)), 6, 5, ao);
    // Raised courses along the joints of the face.
    const joint = plated ? 0x5a5e64 : 0x8e8c86;
    if (plated) paint(g, joint, 0.4); else g.m(M.concrete, joint);
    for (const px of [110, 330]) block(Y, W, u0, u1, V_(px) - 0.07, V_(px) + 0.07, F - 0.1, F);
    // Moulded impact pads on alternate bays.
    if (i % 3 === 1) {
      const m = 4, pw = (u1 - u0 - 0.4) / m;
      for (let q = 0; q < m; q++) {
        const p = u0 + 0.2 + q * pw + 0.03, e = p + pw - 0.06, y = lo + 0.05;
        g.m(S.rubber, q % 2 ? 0x9a2c24 : 0xa8a8a4);
        band(p, e, [[F, y], [0.12, y], [0.08, y + 0.08], [0.08, y + 0.4], [0.13, y + 0.45], [0.08, y + 0.5], [0.08, y + 0.9], [0.13, y + 0.95], [0.08, y + 1.0], [0.08, y + 1.2], [0.14, y + 1.28], [F, y + 1.28]], [0.5, 0.7, 0.9, 1, 0.5, 1, 1, 0.5, 1, 1, 1, 0.8], 2);
        for (const [u, D] of [[p, W.back], [e, W.fwd]] as const) face(g, at(u, 0.1, y), at(u, F, y), at(u, F, y + 1.28), at(u, 0.1, y + 1.28), D, 0.6, 0.9);
      }
    } else if (plated) {
      // Bolted stiffeners.
      paint(g, 0x6a6e74, 0.4); for (let q = 1; q < 4; q++) { const u = mix(u0, u1, q / 4); block(Y, W, u - 0.05, u + 0.05, lo + 0.1, V_(330) - 0.1, F - 0.08, F); }
    }
    // Framed board on stand-offs.
    const y0 = V_(330) + 0.35, y1 = y0 + 1.4, p0 = u0 + 0.45, p1 = u1 - 0.45, chev = i % 2 === 0;
    g.flat(0x1e2024, 0.6); block(Y, W, p0 - 0.07, p1 + 0.07, y0 - 0.08, y1 + 0.08, 0.2, F);
    if (chev) skin(Y, W, cell('chev', plated ? 1 : 0), p0, p1, y0, y1, 0.19, 0.45, 0xb8b8b8, 3, 1, undefined, false);
    else skin(Y, W, cell('board', (i >> 1) + 2), p0, p1, y0, y1, 0.19, 0.25, 0xb8b8b8, 3, 1);
    // Conduit and a junction box under the coping.
    g.flat(0x55585c, 0.5); band(u0, u1, [[F, hi - 0.5], [F - 0.08, hi - 0.5], [F - 0.08, hi - 0.42], [F, hi - 0.42]], [], 7);
    if (i % 2) { g.flat(0x7a7e82, 0.5); block(Y, W, u0 + 0.3, u0 + 0.9, hi - 0.85, hi - 0.35, F - 0.18, F); }
    // Washer under the coping.
    g.flat(0x2c2f33); band(c - 0.7, c + 0.7, [[-0.3, hi - 0.14], [-0.3, hi], [F, hi]], [], 2);
    g.glow(COOL, 4); band(c - 0.6, c + 0.6, [[0.1, hi - 0.15], [-0.25, hi - 0.15]], [], 2);
    Y.lamp(at(c, -1.6, hi - 0.4), 28, 9);
  }
  // Coping girder with web stiffeners and a guide light.
  paint(g, plated ? 0x3c4046 : 0x6c7076, 0.45);
  band(0, L, [[0.5, hi], [-0.15, hi], [-0.15, hi + 0.12], [-0.05, hi + 0.12], [-0.05, H], [-0.15, H], [-0.15, H + 0.15], [1.0, H + 0.15], [1.0, -0.6]], [0.6, 0.8, 1, 0.7, 0.8, 1, 1, 1, 0.6], 4);
  for (let u = 0.4; u < L; u += 3.1) block(Y, W, u, u + 0.08, hi + 0.12, H, -0.14, -0.05);
  for (let u = 1.2; u < L - 2; u += 3.1) { g.glow(0x9a86e0, 1.6); band(u, u + 1.4, [[-0.06, hi + 0.42], [-0.06, hi + 0.54]], [], 2); }

  // End caps: a padded nose around a slim guide strip.
  for (const [u, D] of [[0, W.back], [L, W.fwd]] as const) {
    paint(g, 0x4a4e54, 0.5);
    face(g, at(u, -0.15, -0.6), at(u, 1.0, -0.6), at(u, 1.0, H + 0.15), at(u, -0.15, H + 0.15), D, 0.6, 1);
    const s = (o: number, h: number, k: number) => add(at(u, o, h), D, k);
    const q = W.out(u), inward: V = [-q[0], 0, -q[2]];
    for (let y = 0.1, k = 0; y < 3; y += 0.75, k++) {
      g.m(S.rubber, k % 2 ? 0x9a2c24 : 0xb0b0ac);
      const e = 0.35, y1 = y + 0.7;
      face(g, s(-0.1, y, e), s(0.95, y, e), s(0.95, y1, e), s(-0.1, y1, e), D, 0.75, 1);
      face(g, s(-0.1, y, 0), s(-0.1, y, e), s(-0.1, y1, e), s(-0.1, y1, 0), inward, 0.7, 0.9);
      face(g, s(0.95, y, 0), s(0.95, y, e), s(0.95, y1, e), s(0.95, y1, 0), q, 0.7, 0.9);
      face(g, s(-0.1, y1, 0), s(0.95, y1, 0), s(0.95, y1, e), s(-0.1, y1, e), [0, 1, 0]);
      face(g, s(-0.1, y, 0), s(0.95, y, 0), s(0.95, y, e), s(-0.1, y, e), [0, -1, 0], 0.5, 0.5);
    }
    g.flat(0x1e2024, 0.6); face(g, s(0.25, 2.4, 0.02), s(0.6, 2.4, 0.02), s(0.6, hi, 0.02), s(0.25, hi, 0.02), D);
    if (u === 0) { g.glow(0x9a86e0, 2.2); for (let y = 2.6; y < hi - 0.5; y += 1.1) face(g, s(0.34, y, 0.04), s(0.51, y, 0.04), s(0.51, y + 0.7, 0.04), s(0.34, y + 0.7, 0.04), D); }
  }
}
