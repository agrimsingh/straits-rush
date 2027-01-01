/** Finishes of the 1987 station. Pattern ids 64+ are drawn by the shader in dress.ts. */
import { P, type Surf, type V3 } from '../../kit/mesh';

export const Q = {
  platFloor: 64, hallFloor: 65, red: 66, enamel: 67, ceil: 68, troffer: 69, mallFloor: 70, steel: 72,
  goods: 73, leaf: 74, art: 75, plaster: 76, pave: 77, vent: 78, mallWall: 79, grass: 80, wood: 83,
  ribbed: 71, mallCeil: 81, slot: 82, spray: 84, frond: 85, hedge: 86, clad: 87, bronze: 88, mark: 89, lamp: 90, print: 91, soffit: 92,
  strap: 93, plinth: 94, truss: 95, polish: 96,
} as const;

export const F = {
  platFloor: { c: 0xc2b29c, p: Q.platFloor, r: 0.18 },
  hallFloor: { c: 0xb4ac9f, p: Q.hallFloor, r: 0.22 },
  mallFloor: { c: 0xb6b2aa, p: Q.mallFloor, r: 0.22 },
  red: { c: 0x8a5a48, p: Q.red, r: 0.3 },
  enamel: { c: 0xd0c2aa, p: Q.enamel, r: 0.36 },
  pier: { c: 0xd4c6ae, p: Q.enamel, r: 0.32 },
  enamelPlain: { c: 0xcbbb9f, r: 0.4 },
  ceil: { c: 0xaea290, p: Q.ceil, r: 0.3, m: 0.15 },
  mallCeil: { c: 0xb0b2b4, p: Q.mallCeil, r: 0.3, m: 0.2 },
  slot: { c: 0xb0b2b4, p: Q.slot, r: 0.4 },
  ribbed: { c: 0xc0bcb6, p: Q.ribbed, r: 0.3, m: 0.7 },
  soffit: { c: 0xb0a290, p: Q.soffit, r: 0.3, m: 0.6 },
  truss: { c: 0xb4aa9c, p: Q.truss, r: 0.28, m: 0.85 },
  lamp: { c: 0xd8d4cc, p: Q.lamp, r: 0.4, e: 1.6 },
  rib: { c: 0xa89a84, r: 0.4 },
  troffer: { c: 0xc4bdb2, p: Q.troffer, r: 0.4, e: 2.0 },
  steel: { c: 0xbab6b0, p: Q.steel, r: 0.3, m: 0.85 },
  satin: { c: 0xaeaaa4, p: Q.steel, r: 0.36, m: 0.75 },
  // Brushed cladding for escalators, kept matte enough to read as metal without a reflection probe.
  clad: { c: 0x8e8e8c, p: Q.steel, r: 0.4, m: 0.55 },
  rail: { c: 0xc8cacc, r: 0.3, m: 0.85 },
  handrail: { c: 0xa4a29c, r: 0.35, m: 0.6 },
  dark: { c: 0x2a2b2e, r: 0.45, m: 0.3 },
  black: { c: 0x141518, r: 0.5 },
  rubber: { c: 0x121212, r: 0.35 },
  white: { c: 0xd8d6d0, r: 0.35 },
  tread: { c: 0x9a9c9e, p: P.tread, r: 0.4, m: 0.6 },
  step: { c: 0x7a5446, p: Q.red, r: 0.45 },
  riser: { c: 0x5e3a30, r: 0.6 },
  soil: { c: 0x4a3020, p: P.concrete, r: 0.95 },
  vent: { c: 0xa8a49c, p: Q.vent, r: 0.5 },
  mallWall: { c: 0x9c988f, p: Q.mallWall, r: 0.25 },
  wood: { c: 0x8a6040, p: Q.wood, r: 0.5 },
  glass: { c: 0x2a3436, r: 0.05, e: 0.12 * 8 },
  frost: { c: 0x9fb8c0, r: 0.4, e: 0.08 },
  warm: { c: 0xfff0dc, p: P.glow, e: 3 },
  green: { c: 0x30e080, p: P.glow, e: 2.2 },
  redLamp: { c: 0xff3020, p: P.glow, e: 2.2 },
} satisfies Record<string, Surf>;

export const WARM: V3 = [1, 0.95, 0.88];
export const NEUTRAL: V3 = [0.99, 0.97, 0.95];
export const COOL: V3 = [1, 0.98, 0.96];
export const lit = (e = 0.8): Surf => ({ c: 0xffffff, p: P.sign, r: 0.35, e });
export const paper: Surf = { c: 0xffffff, p: P.sign, r: 0.5 };
