// Plan positions in metres along the row (see ROW in kit.ts) and heights above ground.
/** Party walls from 247 to 265. */
export const U = [0, 5.11, 10.17, 14.7, 19.76, 24.87, 29.75, 34.5, 39.4, 44.36, 49.47];
export const mid = (i: number) => (U[i] + U[i + 1]) / 2;
export const BACK = -27.6;
export const ARC = 2.5;
export const WELL = 3.5;

/** Per unit: arcade head, front wall top, roof eave, ridge (equal to eave for a flat roof), depth of the front block, rear block top. */
export interface Unit { open: number; top: number; eave: number; ridge: number; len: number; rear: number; tile: string }
export const HU: Unit[] = [
  { open: 3.4, top: 12.2, eave: 11.6, ridge: 13.6, len: 12, rear: 10.0, tile: '#8a6658' },
  { open: 3.4, top: 12.2, eave: 11.6, ridge: 13.6, len: 12, rear: 10.0, tile: '#86665a' },
  { open: 3.6, top: 13.7, eave: 13.2, ridge: 13.2, len: 16, rear: 10.0, tile: '#86665a' },
  { open: 3.7, top: 16.2, eave: 16.2, ridge: 16.2, len: 16, rear: 10.0, tile: '#86665a' },
  { open: 3.6, top: 9.2, eave: 8.5, ridge: 10.4, len: 12, rear: 7.0, tile: '#8c6a5c' },
  { open: 3.5, top: 8.3, eave: 8.0, ridge: 10.0, len: 12, rear: 7.0, tile: '#846a60' },
  { open: 3.4, top: 8.4, eave: 8.2, ridge: 10.2, len: 12, rear: 7.4, tile: '#8a6a5c' },
  { open: 3.5, top: 8.5, eave: 8.1, ridge: 10.1, len: 12, rear: 7.4, tile: '#906c5c' },
  { open: 3.2, top: 6.7, eave: 6.7, ridge: 8.8, len: 11, rear: 6.6, tile: '#8e6a58' },
  { open: 3.6, top: 13.8, eave: 13.2, ridge: 13.2, len: 14, rear: 9.6, tile: '#8a6658' },
];

type H4 = [number, number, number, number];
type P2 = [number, number];
/** Window of half width w centred e from the middle of unit i. */
const W4 = (i: number, e: number, w: number, y0: number, y1: number): H4 => [mid(i) + e - w, y0, mid(i) + e + w, y1];
/** Upper windows of each unit. */
export const WINS: H4[][] = [
  [W4(0, -1.1, 0.55, 4.6, 7.0), W4(0, 1.1, 0.55, 4.6, 7.0), W4(0, -1.1, 0.55, 8.3, 10.9), W4(0, 1.1, 0.55, 8.3, 10.9)],
  [W4(1, -1.1, 0.55, 4.6, 7.0), W4(1, 1.1, 0.55, 4.6, 7.0), W4(1, -1.1, 0.55, 8.3, 10.9), W4(1, 1.1, 0.55, 8.3, 10.9)],
  [[5.4, 7.6], [9.4, 11.4]].flatMap(([a, b]) => [-1.25, 0, 1.25].map((e) => W4(2, e, 0.4, a, b))),
  [[5.8, 8.1], [10.1, 12.2], [13.8, 15.6]].flatMap(([a, b]) => [W4(3, -1.3, 0.3, a, b), W4(3, 0, 0.65, a, b), W4(3, 1.3, 0.3, a, b)]),
  [-1.45, 0, 1.45].map((e) => W4(4, e, 0.6, 5.2, 7.1)),
  [-1.3, 0, 1.3].map((e) => W4(5, e, 0.52, 4.5, 7.0)),
  [-1.0, 1.0].flatMap((e) => [W4(6, e, 0.42, 4.9, 6.3), W4(6, e, 0.42, 7.2, 7.8)]),
  [-1.3, 0, 1.3].map((e) => W4(7, e, 0.52, 4.8, 7.3)),
  [-1.05, 1.05].map((e) => W4(8, e, 0.6, 4.0, 6.3)),
  [W4(9, 0, 1.6, 5.8, 7.2)],
];
/** Recess of the front of 265 between its piers. */
export const REC265 = -0.7;

const mirror = (c: number, L: P2[]): P2[] => [...L, ...L.slice().reverse().map(([s, h]): P2 => [2 * c - s, h])];
/** Twin curved gable of 257. */
export function crown257(n = 8): P2[] {
  const a = U[5], c = mid(5), t = HU[5].top, L: P2[] = [[a, t + 0.5], [a + 0.4, t + 0.5], [a + 0.4, t + 0.25], [a + 0.7, t + 0.25]];
  for (let i = 0; i <= n; i++) { const u = i / n; L.push([a + 0.7 + (c - 0.2 - a - 0.7) * u, t + 0.3 + 0.6 * Math.sin(Math.PI * Math.pow(u, 1.5) * 0.85)]); }
  L.push([c - 0.2, t + 1.15]);
  return mirror(c, L);
}
/** Stepped deco gable of 259. */
export function crown259(): P2[] {
  const a = U[6], c = mid(6), t = HU[6].top;
  return mirror(c, [[a, t + 0.5], [a + 0.5, t + 0.5], [a + 0.5, t + 0.2], [c - 1.5, t + 0.2], [c - 1.5, t + 0.7], [c - 0.75, t + 0.7], [c - 0.75, t + 1.2]]);
}
/** Triangular gable of 261. */
export function crown261(): P2[] {
  const a = U[7], c = mid(7), t = HU[7].top;
  const L: P2[] = [[a, t + 0.4], [a + 0.4, t + 0.4], [a + 0.4, t + 0.15], [c - 1.4, t + 0.15]];
  return [...L, [c, t + 1.0], ...L.slice().reverse().map(([s, h]): P2 => [2 * c - s, h])];
}
