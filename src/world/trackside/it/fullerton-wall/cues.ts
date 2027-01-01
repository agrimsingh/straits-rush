// Cues that mark the glazed wall as a riding surface: a chevron band at riding height, lit edges and an entry pylon.
import { S, add, cell, face, mix, paint, type Rect, type V, type Yard } from '../causeway-c/pen';
import type { WallLine } from '../causeway-c/wall';

export const GUIDE = 0x9a86e0;
/** Lower and upper edge of the chevron band, and depth of the head beam. */
export const LO = 3.0, HI = 3.9, BEAM = 0.36;
const DARK = 0x2a2c34;

type Block = (Y: Yard, W: WallLine, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number) => void;

function print(Y: Yard, W: WallLine, r: Rect, u0: number, u1: number, v0: number, v1: number, o: number, em: number) {
  const q = W.out((u0 + u1) / 2), N: V = [-q[0], 0, -q[2]];
  Y.g.img(r, em, S.atlas, 0xc8c8c8);
  for (let i = 0; i < 3; i++) {
    const p = mix(u0, u1, i / 3), e = mix(u0, u1, (i + 1) / 3), s = mix(r[0], r[2], i / 3), t = mix(r[0], r[2], (i + 1) / 3);
    face(Y.g, W.at(p, o, v0), W.at(e, o, v0), W.at(e, o, v1), W.at(p, o, v1), N, 1, 1, [s, r[1], t, r[1], t, r[3], s, r[3]]);
  }
}

/** One bay of the riding band between u0 and u1. */
export function rideBand(Y: Yard, W: WallLine, block: Block, u0: number, u1: number) {
  const g = Y.g, { band } = W;
  paint(g, DARK, 0.5);
  block(Y, W, u0, u1, LO - 0.1, HI + 0.1, 0.0, 0.2);
  print(Y, W, cell('chev', 0), u0 + 0.08, u1 - 0.08, LO, HI, -0.006, 0.55);
  g.glow(GUIDE, 1.6);
  band(u0, u1, [[-0.012, HI + 0.02], [-0.012, HI + 0.09]], [], 4);
  band(u0, u1, [[-0.012, LO - 0.09], [-0.012, LO - 0.02]], [], 4);
}

/** Head beam carrying an unbroken guide light. */
export function headBeam(Y: Yard, W: WallLine) {
  const g = Y.g, { L, H, band } = W, y = H - BEAM;
  paint(g, DARK, 0.5);
  band(0, L, [[0.4, y], [-0.05, y], [-0.05, H], [0.4, H], [0.4, y]], [0.6, 0.85, 1, 1, 0.7], 4);
  g.glow(GUIDE, 1.8);
  band(0.1, L - 0.1, [[-0.06, y + 0.1], [-0.06, y + 0.22]], [], 4);
  band(0.1, L - 0.1, [[0.2, y - 0.01], [0.0, y - 0.01]], [], 4);
}

/** Lit pylon at the entry, broad enough to read from the approach. */
export function pylon(Y: Yard, W: WallLine, block: Block, foot: number) {
  const g = Y.g, { H, at } = W, D = W.back, deep = 0.9, o0 = -0.15;
  const s = (o: number, h: number, k: number) => add(at(0, o, h), D, k);
  paint(g, DARK, 0.5);
  block(Y, W, 0, 0.6, foot, H + 0.3, o0, deep);
  g.glow(GUIDE, 2.4);
  for (const o of [o0 + 0.08, deep - 0.22]) face(g, s(o, foot + 0.15, 0.02), s(o + 0.14, foot + 0.15, 0.02), s(o + 0.14, H + 0.15, 0.02), s(o, H + 0.15, 0.02), D);
  // Upward chevrons between the strips.
  const c = (o0 + deep) / 2, w = (deep - o0) / 2 - 0.3;
  g.glow(0xe4e0f4, 1.0);
  for (let y = foot + 0.6; y < H - 0.6; y += 1.6) for (const k of [-1, 1]) {
    face(g, s(c, y + 0.3, 0.02), s(c + k * w, y, 0.02), s(c + k * w, y + 0.22, 0.02), s(c, y + 0.52, 0.02), D);
  }
  g.glow(GUIDE, 2.2); W.band(0.2, 0.4, [[o0 - 0.01, foot + 0.15], [o0 - 0.01, H + 0.15]], [], 1);
  Y.glare(s(c, H, 0.3), 1.6, 0.3, GUIDE);
}
