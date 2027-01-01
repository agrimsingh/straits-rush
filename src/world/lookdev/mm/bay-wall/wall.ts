// A ridden wall of clear panes in a slim steel frame over a clad base and a pale concrete parapet
// like the one on Bayfront Bridge. It covers the length and height of the opaque wall it replaces
// and carries the spectator walkway on its head.
import { Geo } from '../../../trackside/geo';
import { COOL, M, Rng, S, add, cell, cross, dot, face, mix, paint, scaleHex, steel, sub, type Rect, type V, type Yard } from '../../../trackside/it/causeway-c/pen';
import type { WallLine } from '../../../trackside/it/causeway-c/wall';
import { BEAM, GUIDE, bank, pier, rideMarks, type Kit } from './cues';
import type { Cues } from './flag';

/** One way of drawing the wall body: its solid frame and the panes in the kit's glass. */
export interface Body { Y: Yard; panes?: Geo }
/** The opaque body and the open one that stands in its place, with any other build of it for live switching. */
export interface Bodies { solid: Body; open: Body; cues: Cues; others: [Cues, Body][] }

const STEEL = 0xa8acb0, TRIM = 0x7c8084, STONE = 0xd2d0c8, CLAD = 0xa4a8ac;
/** Depth of the panes behind the riding line and width of a bay. */
const PANE = 0.12, BAY = 4.06;
/** Back edge of the head beam, which meets the full walkway deck, and of the slimmer deck. */
const HEAD = 1.0, DECK = 2.15;
const TINT: V = [0.2, 0.25, 0.28], FROST: V = [1.6, 1.7, 1.8];

/** Top of the concrete parapet. */
const KERB = 1.0;
/** Height where the glazing starts. Glazing down to the parapet costs too much to draw what stands behind. */
const FOOT = 2.6;
/** Height of the frosted band and of the transom. */
const MARK = 3.5, TRANSOM = 4.7;

/** A block between depths o0 (toward the road) and o1. */
function block(Y: Yard, W: WallLine, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number) {
  const { at, band } = W, g = Y.g;
  band(u0, u1, [[o1, v0], [o0, v0], [o0, v1], [o1, v1], [o1, v0]], [0.6, 0.85, 1, 1, 0.7], 4);
  for (const [u, D] of [[u0, W.back], [u1, W.fwd]] as const) face(g, at(u, o0, v0), at(u, o1, v0), at(u, o1, v1), at(u, o0, v1), D, 0.7, 0.9);
}

const inward = (W: WallLine, u: number): V => { const o = W.out(u); return [-o[0], 0, -o[2]]; };

/** Printed matter on the wall face. */
function skin(Y: Yard, W: WallLine, r: Rect, u0: number, u1: number, v0: number, v1: number, o: number, tone: number, em = 0, flip = W.flip) {
  const g = Y.g, N = inward(W, (u0 + u1) / 2), n = 3;
  g.img(r, em, S.atlas, tone);
  const [a, b] = flip ? [r[2], r[0]] : [r[0], r[2]];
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
/** Clear glass, held inside one cell of the kit's glazing away from its joints and frosted line. */
const clear = (G: Geo, P: V[], N: V, col: V) => sheet(G, P, N, col, [0.05, 2, 1.95, 2, 1.95, 5, 0.05, 5]);
/** Half-opaque frosting, held on the kit's frosted line. */
const frost = (G: Geo, P: V[], N: V, col: V) => sheet(G, P, N, col, [1, 1, 1, 1, 1, 1, 1, 1]);

const KIT: Kit = { block, skin, frost };

/** A framed board on the panels. */
function board(Y: Yard, W: WallLine, r: Rect, u0: number, u1: number, v0: number, v1: number, o: number, em: number, flip = W.flip) {
  Y.g.flat(0x1e2024, 0.6); block(Y, W, u0 - 0.05, u1 + 0.05, v0 - 0.05, v1 + 0.05, o, o + 0.12);
  skin(Y, W, r, u0, u1, v0, v1, o - 0.01, 0xb8b8b8, em, flip);
}

/** Quiet sponsor boards: pale, charcoal and navy. */
const BOARDS = [1, 3, 0];

/** Light cladding panels filling a bay, in courses with dark joints. */
function panels(Y: Yard, W: WallLine, i: number, u0: number, u1: number, v0: number, v1: number, o = 0.2) {
  const g = Y.g, { band } = W, rows = Math.max(1, Math.round((v1 - v0) / 1.3)), ph = (v1 - v0) / rows, pw = (u1 - u0) / 2;
  g.flat(0x2a2c30, 0.8); block(Y, W, u0, u1, v0, v1, o + 0.03, o + 0.15);
  for (let j = 0; j < rows; j++) for (let k = 0; k < 2; k++) {
    const a = u0 + k * pw + 0.012, b = a + pw - 0.024, y0 = v0 + j * ph + 0.012, y1 = y0 + ph - 0.024;
    g.m(M.panel, scaleHex(CLAD, 0.95 + ((i * 7 + j * 3 + k * 5) % 5) * 0.02));
    band(a, b, [[o + 0.03, y0], [o, y0], [o, y1], [o + 0.03, y1]], [0.6, 0.9, 1, 1], 4);
  }
}

/** Draws the frame into the yard and returns the panes. With `slim` it also draws the walkway deck. */
export function glazedWall(Y: Yard, W: WallLine, slim = true, cues: Cues = 'plain'): Geo {
  const g = Y.g, R = new Rng(3407), { L, H, at, band } = W, cued = cues !== 'plain';
  const n = Math.round(L / BAY), bw = L / n, top = H - (cued ? BEAM : 0.2), G = new Geo();
  const rows = [FOOT + 0.1, TRANSOM, top];
  const quad = (u0: number, u1: number, v0: number, v1: number, o: number) => [at(u0, o, v0), at(u1, o, v0), at(u1, o, v1), at(u0, o, v1)];

  // Jointed precast parapet in the pale concrete of the bridge.
  if (cued) bank(Y, W, n, STONE);
  else for (let i = 0; i < n; i++) {
    const a = i * bw + 0.015, b = (i + 1) * bw - 0.015;
    g.m(M.plaster, scaleHex(STONE, R.r(0.94, 1.02)));
    band(a, b, [[-0.1, -0.6], [-0.1, 0.12], [-0.02, 0.3], [0, 0.6], [0, KERB - 0.05], [0.05, KERB], [0.4, KERB], [0.45, KERB - 0.06], [0.45, -0.6]], [0.5, 0.7, 0.88, 1, 1, 1, 1, 0.8, 0.5], 2);
    // Drain slots along the toe.
    g.flat(0x1c1c1e, 0.9); for (let u = a + 0.3; u < b - 0.3; u += 0.5) band(u, u + 0.22, [[-0.106, 0.02], [-0.106, 0.09]]);
  }
  if (!cued) { g.flat(0x3a3a3a, 0.9); band(0, L, [[0.06, -0.6], [0.06, KERB - 0.02]], [], 8); }

  // Channel holding the panes, carrying the guide light.
  paint(g, TRIM, 0.45); band(0, L, [[0.04, FOOT], [0.04, FOOT + 0.1], [0.36, FOOT + 0.1], [0.36, FOOT]], [0.8, 1, 1, 0.7], 4);
  for (let u = 0.5; u < L - 1.5; u += bw / 2) { g.glow(GUIDE, 1.3); band(u, u + bw / 2 - 0.8, [[0.03, FOOT + 0.025], [0.03, FOOT + 0.075]], [], 2); }

  for (let i = 0; i <= n; i++) {
    const u = Math.min(L - 0.1, Math.max(0.1, i * bw)), major = i % 4 === 0 || i === n;
    paint(g, STEEL, 0.45);
    const hw = major ? 0.075 : 0.045;
    block(Y, W, u - hw, u + hw, KERB, top, 0.06, major ? 0.36 : 0.28);
    if (i === n) break;
    const u0 = i * bw, u1 = u0 + bw, c = u0 + bw / 2, N = inward(W, c);
    // Clad base with chevrons in every fourth bay, unless the cues carry them higher up, and a sponsor between them.
    panels(Y, W, i, u0, u1, KERB, FOOT);
    const h = 0.84, w = h * 4, y = (KERB + FOOT) / 2;
    const put = (r: Rect, em: number, flip = W.flip) => board(Y, W, r, c - w / 2, c + w / 2, y - h / 2, y + h / 2, 0.12, em, flip);
    if (i % 4 === 0) { if (!cued) put(cell('chev', 0), 0.4, false); }
    else if (i % 4 === 2) put(cell('board', BOARDS[(i >> 2) % BOARDS.length]!), 0.2);
    for (let r = 0; r + 1 < rows.length; r++) {
      // Each pane carries its own tint.
      const k = R.r(0.7, 1.5);
      clear(G, quad(u0, u1, rows[r]!, rows[r + 1]!, PANE), N, [TINT[0] * k, TINT[1] * k, TINT[2] * k]);
    }
    // Frosted band at riding height.
    if (cued) rideMarks(KIT, Y, W, G, i, u0, u1, PANE - 0.02);
    else frost(G, quad(u0, u1, MARK - 0.04, MARK + 0.04, PANE - 0.02), N, FROST);
    // Floodlight spill on the parapet, and a low washer on every other bay.
    Y.lamp(at(c, -3, 1.6), 34, 10);
    if (i % 2 === 1) {
      g.flat(0x2c2f33); block(Y, W, c - 0.3, c + 0.3, FOOT, FOOT + 0.06, 0.0, 0.04);
      g.glow(COOL, 2); band(c - 0.25, c + 0.25, [[0.0, FOOT + 0.065], [0.04, FOOT + 0.065]], [], 1);
      Y.lamp(at(c, -1.8, FOOT + 1.6), 20, 9);
      Y.lamp(at(c, -1.8, H - 1), 16, 8);
    }
  }

  // Transom and the head beam that carries the front of the walkway.
  paint(g, STEEL, 0.45);
  const y = TRANSOM;
  for (let i = 0; i < n; i++) band(i * bw, (i + 1) * bw, [[0.18, y - 0.045], [0.07, y - 0.045], [0.07, y + 0.045], [0.18, y + 0.045], [0.18, y - 0.045]], [0.6, 0.85, 1, 1, 0.7], 4);
  paint(g, TRIM, 0.45);
  const head = slim ? 0.3 : HEAD;
  const lip = cued ? -0.04 : 0.04;
  band(0, L, [[head, top + (slim ? 0 : 0.05)], [lip, top], [lip, H + 0.15], [head, H + 0.15]], [0.6, 0.8, 1, 1], 4);
  for (let u = 1.0; u < L - 2; u += bw) { g.glow(GUIDE, 1.2); band(u, u + 1.4, [[lip - 0.01, top + 0.12], [lip - 0.01, top + 0.18]], [], 2); }

  if (slim) {
    // A slim deck just deep enough for the spectators, hung on tapered brackets from the posts.
    const y = H + 0.15, u0 = 1, u1 = L - 1;
    g.flat(0x55585c, 0.7); band(u0, u1, [[DECK, y], [DECK, y - 0.14], [head, y - 0.14]], [0.8, 0.8, 0.7], 4);
    g.m(S.planks, 0x6e6458); band(u0, u1, [[head, y], [DECK, y]], [], 4);
    paint(g, TRIM, 0.5);
    for (const [u, D] of [[u0, W.back], [u1, W.fwd]] as const) face(g, at(u, head, y - 0.14), at(u, DECK, y - 0.14), at(u, DECK, y), at(u, head, y), D, 0.7, 0.9);
    for (let i = 0; i <= n; i += 2) {
      const u = Math.min(u1 - 0.1, Math.max(u0 + 0.1, i * bw)), w = 0.05, lo = y - 0.14;
      for (const [k, D] of [[-w, W.back], [w, W.fwd]] as const) face(g, at(u + k, 0.2, lo - 0.5), at(u + k, DECK - 0.1, lo - 0.06), at(u + k, DECK - 0.1, lo), at(u + k, 0.2, lo), D, 0.8, 0.9);
      face(g, at(u - w, 0.2, lo - 0.5), at(u + w, 0.2, lo - 0.5), at(u + w, DECK - 0.1, lo - 0.06), at(u - w, DECK - 0.1, lo - 0.06), [0, -1, 0], 0.7, 0.7);
    }
    steel(g, 0xa4a8ac);
    const back = DECK - 0.05;
    for (const [h, r] of [[1.1, 0.03], [0.55, 0.02]] as const) g.tubeW([at(u0, back, y + h), at(u1, back, y + h)], r, 4);
    for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 21) g.tubeW([at(u, back, y), at(u, back, y + 1.1)], 0.028, 3);
    for (const u of [u0, u1]) for (const h of [1.1, 0.55]) g.tubeW([at(u, 0.2, y + h), at(u, back, y + h)], 0.025, 3);
  } else {
    // Slim posts under the back of the full walkway, one to every other bay.
    paint(g, TRIM, 0.5);
    const posts = Math.round(n / 2);
    for (let i = 0; i <= posts; i++) {
      const u = mix(1.4, L - 1.4, i / posts);
      g.tubeW([at(u, 3.4, -1), at(u, 3.4, H - 0.1)], 0.08, 6);
      g.tubeW([at(u, 3.4, H - 1.3), at(u, 2.3, H - 0.12)], 0.045, 5);
    }
  }

  // Ends: a padded nose and a slim post carrying the guide strip.
  if (cued) pier(KIT, Y, W);
  for (const [u, D] of [[0, W.back], [L, W.fwd]] as const) {
    if (cued && u === 0) continue;
    const s = (o: number, h: number, k: number) => add(at(u, o, h), D, k), q = W.out(u), N: V = [-q[0], 0, -q[2]];
    if (!cued) { g.m(M.plaster, STONE); face(g, s(-0.12, -0.6, 0), s(0.45, -0.6, 0), s(0.45, KERB, 0), s(-0.02, KERB, 0), D, 0.6, 1); }
    paint(g, TRIM, 0.5); block(Y, W, u === 0 ? 0 : L - 0.2, u === 0 ? 0.2 : L, KERB, H, 0.02, 0.34);
    face(g, s(lip, top, 0), s(head, top, 0), s(head, H + 0.15, 0), s(lip, H + 0.15, 0), D, 0.7, 0.9);
    const e = 0.3;
    for (let y = 0.05, k = 0; y < KERB - 0.3; y += 0.45, k++) {
      g.m(S.rubber, k % 2 ? 0x9a2c24 : 0xb0b0ac);
      const y1 = y + 0.42;
      face(g, s(-0.1, y, e), s(0.45, y, e), s(0.45, y1, e), s(-0.1, y1, e), D, 0.75, 1);
      face(g, s(-0.1, y, 0), s(-0.1, y, e), s(-0.1, y1, e), s(-0.1, y1, 0), N, 0.7, 0.9);
      face(g, s(0.45, y, 0), s(0.45, y, e), s(0.45, y1, e), s(0.45, y1, 0), q, 0.7, 0.9);
      face(g, s(-0.1, y1, 0), s(0.45, y1, 0), s(0.45, y1, e), s(-0.1, y1, e), [0, 1, 0]);
    }
    if (u === 0) { g.glow(GUIDE, 1.8); for (let y = KERB + 0.4; y < top - 0.8; y += 1.1) face(g, s(0.12, y, 0.02), s(0.22, y, 0.02), s(0.22, y + 0.7, 0.02), s(0.12, y + 0.7, 0.02), D); }
  }
  return G;
}
