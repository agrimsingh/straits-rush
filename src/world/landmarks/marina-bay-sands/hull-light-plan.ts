// Where the night-only lights and lit columns of the SkyPark stand. Pure data, laid out after night photographs:
// continuous warm canopies over the restaurants, red parasol lights toward the bow, uplit palms on the garden side
// and a pair of V columns at each end of every tower.
import { rng } from '../_kit/pure';
import { GARDEN, PERGOLAS } from './garden';
import { CORES, DECK, edgeE, edgeW, HALF, P, PAV_SW, PAVILIONS, POOL0, POOL1, rotAt, section, TOP, TOWERS, type P3 } from './layout';

export type C3 = [number, number, number];
/** 0 point lamp, 1 canopy band, 2 uplit palm, 3 column. */
export type CardKind = 0 | 1 | 2 | 3;
export interface Card { kind: CardKind; p: P3; n: P3; w: number; h: number; col: C3; k: number }

/** lmInfo.z of a card: kind and half width (or lean, for columns) in one number. */
export const cardCode = (c: Card) => -(200 + 100 * c.kind + 50 + c.w);

const WARM: C3 = [1, 0.72, 0.42], PALE: C3 = [1, 0.86, 0.64], AMBER: C3 = [1, 0.6, 0.28], RED: C3 = [1, 0.3, 0.28];
const LEAF: C3 = [0.95, 0.78, 0.36], STEEL: C3 = [0.84, 0.88, 1];

export function hullCards(lod: number): Card[] {
  const out: Card[] = [];
  const R = rng('hull-light-plan');
  const out_ = (s: number, side: number): P3 => { const a = -rotAt(s); return [Math.cos(a) * side, 0, Math.sin(a) * side]; };
  // Seen from below, anything set back on the deck hides behind the rim, so the lights sit just inside it.
  const at = (s: number, side: number, y: number, inset = 0.5) => P(s, (side < 0 ? edgeW(s) : edgeE(s)) - side * inset, DECK + y);
  const add = (kind: CardKind, s: number, side: number, y: number, w: number, h: number, col: C3, k: number) =>
    out.push({ kind, p: at(s, side, y), n: out_(s, side), w, h, col, k: Math.min(1, k) });
  const step = lod === 2 ? 1.7 : 1;

  const band = (s0: number, s1: number, side: number, y: number, h: number, k: number, col = WARM) => {
    const n = Math.max(1, Math.round((s1 - s0) / 8)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) add(1, s0 + (i + 0.5) * w, side, y, w / 2 + 0.05, h, col, k * (0.8 + 0.3 * R()));
  };
  const row = (s0: number, s1: number, side: number, y: number, gap: number, k: number, skip = 0.15, col?: C3, r = 0.6) => {
    for (let s = s0; s <= s1; s += gap * step) {
      const t = R(), v = R(), j = R();
      if (R() < skip) continue;
      add(0, s + (j - 0.5) * gap * 0.3, side, y + (v - 0.5) * 0.4, 0, r, col ?? (t < 0.55 ? WARM : t < 0.8 ? PALE : AMBER), k * (0.55 + 0.5 * v));
    }
  };

  // Bay side, south to north.
  band(PAV_SW[0] - 4, PAV_SW[1] + 2, -1, 1.0, 2.6, 0.95);
  row(CORES[0].s - 10, CORES[0].s + 10, -1, 2.0, 3, 0.8);
  row(58, POOL0, -1, 1.8, 3.5, 0.7);
  for (const [s0, s1] of PERGOLAS) band(s0, s1, -1, 1.2, 1.8, 0.75, PALE);
  for (let s = POOL0 + 2; s < POOL1 - 2; s += 4.0 * step) {
    if (PERGOLAS.some(([a, c]) => s > a - 1 && s < c + 1)) continue;
    const v = R();
    if (v < 0.25) continue;
    add(0, s, -1, 1.5 + R() * 0.8, 0, 0.6, v < 0.7 ? WARM : PALE, 0.45 + 0.7 * R());
  }
  row(CORES[1].s - 10, CORES[1].s + 10, -1, 1.8, 3, 0.8);
  row(POOL1 + 2, CORES[1].s - 11, -1, 3.0, 3.4, 0.75, 0.1, RED, 0.8);
  row(CORES[1].s - 8, CORES[1].s + 8, -1, 3.8, 4, 0.6, 0.2, RED, 0.7);
  row(268, 286, -1, 3.0, 3.6, 0.7, 0.15, RED, 0.8);
  band(270, 312, -1, 1.0, 1.8, 0.9, PALE);
  row(290, 316, -1, 3.6, 3.4, 0.8, 0, RED, 0.8);

  // Garden side.
  for (const [s0, s1] of PAVILIONS) band(s0, s1, 1, 1.0, 3.0, 0.9);
  band(150, 200, 1, 1.0, 2.4, 0.8);
  band(96, 124, 1, 1.0, 2.0, 0.65);
  row(74, 256, 1, 1.6, 5, 0.55, 0.35);
  row(288, 316, 1, 1.8, 3.6, 0.7, 0.15);
  GARDEN.forEach((g, i) => {
    if (g.kind === 'shrub' || i % (lod === 2 ? 3 : 2)) return;
    const side = g.d < 0 ? -1 : 1;
    if (side < 0 && (g.s > 215 || g.s < 60)) return;
    add(2, g.s, side, 0.8, 2.6, side > 0 ? 5.5 : 4.2, LEAF, 0.5 + 0.4 * R());
  });

  // V columns at both ends of each tower, opening along the hull.
  for (const t of TOWERS) {
    const c = section(t, TOP);
    for (const side of [-1, 1]) for (const e of [-1, 1]) {
      const s = t.s + (side > 0 ? t.shift : 0) + e * (HALF - 5);
      const d = side < 0 ? c[0] + 3.5 : c[3] - 3.5;
      for (const o of [-1, 1]) out.push({ kind: 3, p: P(s, d, TOP + 0.8), n: out_(s, side), w: o * 3.2, h: 7.6, col: STEEL, k: 1 });
    }
  }
  return out;
}

/** Corners of a card and its triangles, counter-clockwise seen from outside. */
export function cardShape(kind: CardKind): { v: [number, number][]; i: number[] } {
  if (kind === 0) return { v: [[0, -1], [1, 0], [0, 1], [-1, 0]], i: [0, 1, 2, 0, 2, 3] };
  // A trunk under a drooping crown of fronds.
  if (kind === 2) return {
    v: [[-0.12, 0], [0.12, 0], [0.12, 0.6], [0.9, 0.5], [1, 0.72], [0.45, 0.95], [0, 1], [-0.45, 0.95], [-1, 0.72], [-0.9, 0.5], [-0.12, 0.6], [0, 0.7]],
    i: [0, 1, 2, 0, 2, 10, 11, 2, 3, 11, 3, 4, 11, 4, 5, 11, 5, 6, 11, 6, 7, 11, 7, 8, 11, 8, 9, 11, 9, 10, 11, 10, 2],
  };
  return { v: [[-1, 0], [1, 0], [1, 1], [-1, 1]], i: [0, 1, 2, 0, 2, 3] };
}
