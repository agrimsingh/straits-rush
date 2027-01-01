// Cues that mark the glazed wall as a riding surface: a curved concrete bank, chevron signs along the
// foot of the glazing and an entry pier carrying upward chevrons.
import type { Geo } from '../../../trackside/geo';
import { M, S, add, cell, face, paint, scaleHex, type Rect, type V, type Yard } from '../../../trackside/it/causeway-c/pen';
import type { WallLine } from '../../../trackside/it/causeway-c/wall';

/** Drawing helpers shared with the wall. */
export interface Kit {
  block(Y: Yard, W: WallLine, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number): void;
  skin(Y: Yard, W: WallLine, r: Rect, u0: number, u1: number, v0: number, v1: number, o: number, tone: number, em: number, flip: boolean): void;
  frost(G: Geo, P: V[], N: V, col: V): void;
}

export const GUIDE = 0x9a86e0;
/** Height and reach of the bank, and depth of the head beam. */
export const BANK = 1.0, REACH = 0.55, BEAM = 0.36;
/** Height of the signs, which rest on the base so The Helix stays in view, and of the line above the kart. */
const SIGN = 3.1, UPPER = 4.1;
const DARK = 0x2a2c34, LINE: V = [1.8, 1.9, 2.1];

const inward = (W: WallLine, u: number): V => { const o = W.out(u); return [-o[0], 0, -o[2]]; };
const quad = (W: WallLine, u0: number, u1: number, v0: number, v1: number, o: number) => [W.at(u0, o, v0), W.at(u1, o, v0), W.at(u1, o, v1), W.at(u0, o, v1)];

/** How far the bank reaches out from the riding face at height `y`. */
const reach = (y: number) => { const t = Math.max(0, 1 - y / BANK); return REACH * t * t; };

/** Curved concrete bank in precast modules, under a steel coping. */
export function bank(Y: Yard, W: WallLine, n: number, stone: number) {
  const g = Y.g, { L, band, at } = W, bw = L / n, k = 6;
  const prof: [number, number][] = [[-REACH, -0.6]];
  for (let j = 0; j <= k; j++) { const y = (BANK * j) / k; prof.push([-reach(y), y]); }
  prof.push([0.45, BANK], [0.45, -0.6]);
  const ao = [0.5, ...Array.from({ length: k + 1 }, (_, j) => 0.75 + (0.25 * j) / k), 1, 0.5];
  for (let i = 0; i < n; i++) {
    g.m(M.plaster, scaleHex(stone, 0.9 + ((i * 7) % 5) * 0.02));
    band(i * bw + 0.02, (i + 1) * bw - 0.02, prof, ao, 2);
  }
  g.flat(0x2a2a2c, 0.9); band(0, L, prof.slice(0, k + 2).map(([o, y]): [number, number] => [o + 0.05, y]), [], 8);
  for (const [u, D] of [[0, W.back], [L, W.fwd]] as const) {
    g.m(M.plaster, stone);
    for (let j = 0; j < k; j++) { const y0 = (BANK * j) / k, y1 = (BANK * (j + 1)) / k; face(g, at(u, -reach(y0), y0), at(u, 0.45, y0), at(u, 0.45, y1), at(u, -reach(y1), y1), D, 0.7, 0.9); }
    face(g, at(u, -REACH, -0.6), at(u, 0.45, -0.6), at(u, 0.45, 0), at(u, -REACH, 0), D, 0.5, 0.7);
  }
  paint(g, 0x8e9296, 0.45); band(0, L, [[-0.06, BANK - 0.04], [-0.06, BANK + 0.08], [0.4, BANK + 0.08]], [0.8, 1, 1], 4);
}

/** A framed chevron board centred on `c`. */
function sign(K: Kit, Y: Yard, W: WallLine, c: number, y: number, h: number) {
  const w = h * 2, a = y - h / 2, b = y + h / 2;
  paint(Y.g, DARK, 0.5); K.block(Y, W, c - w - 0.05, c + w + 0.05, a - 0.05, b + 0.05, 0.04, 0.2);
  K.skin(Y, W, cell('chev', 0), c - w, c + w, a, b, 0.032, 0xb8b8b8, 0.4, false);
}

/** Marks one bay: a chevron sign in every other one, joined by frosted lines. */
export function rideMarks(K: Kit, Y: Yard, W: WallLine, G: Geo, i: number, u0: number, u1: number, o: number) {
  const N = inward(W, (u0 + u1) / 2);
  const line = (y: number) => K.frost(G, quad(W, u0, u1, y - 0.05, y + 0.05, o), N, LINE);
  if (i % 2 === 0) sign(K, Y, W, (u0 + u1) / 2, SIGN, 0.6); else line(SIGN);
  line(UPPER);
}

/** Steel pier at the entry with upward chevrons over a hazard marker. */
export function pier(K: Kit, Y: Yard, W: WallLine) {
  const g = Y.g, { H, at } = W, D = W.back, o0 = -0.1, o1 = 0.95;
  const s = (o: number, h: number, k = 0.02) => add(at(0, o, h), D, k);
  paint(g, 0x6e7278, 0.5); K.block(Y, W, 0, 0.6, 0, H + 0.3, o0, o1);
  g.flat(DARK, 0.5); face(g, s(o0 + 0.1, 2.3), s(o1 - 0.1, 2.3), s(o1 - 0.1, H), s(o0 + 0.1, H), D);
  g.m(S.hazard, 0xc8a030, 0.15); face(g, s(o0 + 0.1, 0.9), s(o1 - 0.1, 0.9), s(o1 - 0.1, 2.1), s(o0 + 0.1, 2.1), D, 1, 1, [0, 0, 0.85, 0, 0.85, 1.2, 0, 1.2]);
  const c = (o0 + o1) / 2, w = (o1 - o0) / 2 - 0.2;
  g.glow(0xe4e0f4, 0.9);
  for (let y = 2.7; y < H - 0.8; y += 1.05) for (const k of [-1, 1]) face(g, s(c, y + 0.36, 0.03), s(c + k * w, y, 0.03), s(c + k * w, y + 0.26, 0.03), s(c, y + 0.62, 0.03), D);
  g.glow(GUIDE, 1.8);
  for (let y = 2.4; y < H - 0.6; y += 1.1) W.band(0.25, 0.35, [[o0 - 0.01, y], [o0 - 0.01, y + 0.7]], [], 1);
}
