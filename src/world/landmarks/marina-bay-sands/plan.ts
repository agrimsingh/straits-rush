// Podium layout shared by meta and builder.
import type { Vec2 } from '../_kit/meta';
import { W, type P2 } from './layout';
import * as S from './site';

const mix2 = (a: Vec2, c: Vec2, t: number): P2 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];

export interface Hall { ring: Vec2[]; ribs: Vec2[][]; apron: Vec2[]; h: number[] }
// Heights include ~3 m so the visual crown reaches the peaks seen in photographs.
export const HALLS: Hall[] = [
  { ring: S.MICE, ribs: S.MICE_RIBS, apron: S.MICE_APRON, h: S.MICE_H.map((v) => v + 3) },
  { ring: S.CASINO, ribs: S.CASINO_RIBS, apron: S.CASINO_APRON, h: S.CASINO_H.map((v) => v + 3) },
  { ring: S.THEATRE, ribs: S.THEATRE_RIBS, apron: S.THEATRE_APRON, h: S.THEATRE_H.map((v) => v + 2) },
];
export const BASE = 17;
export const CAN_IN_Y = 20, CAN_OUT_Y = 13.5;

export function trackDist(p: Vec2) {
  let best = 1e9;
  const T = S.TRACK_MN;
  for (let i = 0; i < T.length - 1; i++) {
    const a = T[i], c = T[i + 1], dx = c[0] - a[0], dz = c[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t));
  }
  return best;
}

export const can = (i: number, t: number): P2 => {
  const k = Math.min(S.CAN_IN.length - 2, Math.floor(i)), f = i - k;
  return mix2(mix2(S.CAN_IN[k], S.CAN_OUT[k], t), mix2(S.CAN_IN[k + 1], S.CAN_OUT[k + 1], t), f);
};
// Quads of the two view corridors: south-west, south-east, north-east, north-west.
export const MOUTHS: P2[][] = [
  [W(642, -53), W(704, 41), W(722, 1), W(661, -97)],
  [W(713, -205), W(806, -131), W(813, -147), W(719, -225)],
];

export const ENTRANCES: { id: string; p: P2; out: P2 }[] = S.CAN_CUTS.map(([c0, c1], i) => {
  const p = can((c0 + c1) / 2, 0.56), q = can((c0 + c1) / 2, 0.4);
  return { id: i ? 'shoppes-north' : 'shoppes-main', p, out: [p[0] - q[0], p[1] - q[1]] as P2 };
});

export const DOME_C = W(509, -37), DOME_R = 14.5;
export const LINK_Y = 12;
export const LINK_A = W(746, -30), LINK_B = W(818, 1);
