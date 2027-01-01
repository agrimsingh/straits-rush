// Shared plan of One Upper Pickering, free of imports so the planting declaration can read it at runtime.
// s runs east along Upper Hokien Street from the west corner and d points out to the street. Heights are above GY.
export type P2 = [number, number];
export const GY = 4;
export const A: P2 = [-862.4, -336], B: P2 = [-826.7, -316.4];
export const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
export const T: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], N: P2 = [-T[1], T[0]];
export const on = (s: number, d: number): P2 => [A[0] + T[0] * s + N[0] * d, A[1] + T[1] * s + N[1] * d];
export const hash = (a: number, b: number, c = 0) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };

export const W = 33.3;
/** Floor, first soffit, podium roof, tower base and roof. */
export const FL = 0.18, G0 = 5.4, TOP = 27.4, Y0 = 35.5, Y1 = 89;
export const TIERS = 5, TH = (TOP - G0) / TIERS, BAND = 2.7;
/** Line of the round columns and of the deck wall behind the terraces, measured in from the outline. */
export const COL = 2.0, DECKW = 4.6;
/** Glazing of the ground storey and the west end of the enclosed lobby. */
export const GLZ = -4.6, LOB0 = 6.5, LOB1 = L - 3.6, LOBD = -12;

// ---- perimeter path of the terraces
export interface Station { s: number; d: number; ns: number; nd: number; u: number; side: number }
export const R = 4.6, IN = 0.2;
/** Closed path around the podium, left to right seen from outside. `side` 0 front, 1 east, 2 back, 3 west. */
export function path(step: number): Station[] {
  const s0 = IN, s1 = L - IN, d0 = -W + IN, d1 = -IN, out: Station[] = [];
  let u = 0;
  const run = (as: number, ad: number, bs: number, bd: number, ns: number, nd: number, side: number) => {
    const len = Math.hypot(bs - as, bd - ad), n = Math.max(1, Math.round(len / step));
    for (let i = 0; i < n; i++) { const t = i / n; out.push({ s: as + (bs - as) * t, d: ad + (bd - ad) * t, ns, nd, u: u + len * t, side }); }
    u += len;
  };
  const arc = (cs: number, cd: number, a0: number, side: number) => {
    const n = Math.max(2, Math.round((R * 1.57) / step * 1.5));
    for (let i = 0; i < n; i++) {
      const a = a0 - (i / n) * Math.PI / 2, ns = Math.cos(a), nd = Math.sin(a);
      out.push({ s: cs + ns * R, d: cd + nd * R, ns, nd, u: u + (i / n) * R * Math.PI / 2, side });
    }
    u += R * Math.PI / 2;
  };
  run(s0 + R, d1, s1 - R, d1, 0, 1, 0); arc(s1 - R, d1 - R, Math.PI / 2, 1);
  run(s1, d1 - R, s1, d0 + R, 1, 0, 1); arc(s1 - R, d0 + R, 0, 2);
  run(s1 - R, d0, s0 + R, d0, 0, -1, 2); arc(s0 + R, d0 + R, -Math.PI / 2, 3);
  run(s0, d0 + R, s0, d1 - R, -1, 0, 3); arc(s0 + R, d1 - R, Math.PI, 0);
  out.push({ ...out[0], u });
  return out;
}
export const PER = path(4).at(-1)!.u;

/** Outward offset of one course group: flat lobes joined by short eased steps. */
export function lobe(u: number, tier: number, g: number) {
  const cells = 16, x = (u / PER) * cells + hash(tier, g) * 3, i = Math.floor(x), f = x - i;
  const v = (k: number) => { const q = hash(((k % cells) + cells) % cells, tier * 7 + g, 3); return q < 0.28 ? -1.5 : q < 0.6 ? -0.4 : 0.8; };
  const e = Math.min(1, Math.max(0, (f - 0.72) / 0.28)), k = e * e * (3 - 2 * e);
  return v(i) + (v(i + 1) - v(i)) * k - (g === 0 ? 0.5 : 0);
}
export const tierY = (t: number) => G0 + t * TH;

/** Columns on the ground and through the terraces, as [s, d]. */
export const COLS: P2[] = [];
for (let i = 0; i <= 5; i++) COLS.push([COL + 1.2 + (i * (L - 2 * COL - 2.4)) / 5, -COL - 0.6]);
for (let i = 1; i <= 4; i++) for (const s of [COL + 0.6, L - COL - 0.6]) COLS.push([s, -COL - 0.6 - (i * (W - 2 * COL - 1.2)) / 4]);

/** Ground beds [s0, d0, s1, d1], all more than 3 m outside the track edge. */
export const BEDS: [number, number, number, number][] = [
  [9, -4.4, 19.8, -3.3], [26.6, -4.4, 35.5, -3.3], [3.2, -27, 5.8, -6], [L - 3.2, -26, L - 1.8, -9], [12, -1.9, 19.5, -1.0], [27, -1.9, 35, -1.0],
];

/** Notched plan of the tower, counter-clockwise seen from above in plan coordinates. */
export const PLAN: P2[] = [[3, -0.2], [13.5, -0.2], [13.5, -7.8], [30.5, -7.8], [30.5, -0.2], [L, -0.2], [L, -W], [3, -W]];
export const NF = 12, FH = (Y1 - Y0) / NF;
/** Planted balconies in the notch: [first floor, s0, s1, reach]. */
export const BALC: [number, number, number, number][] = [[2, 13.5, 23, 5], [5, 20, 30.5, 5.2], [8, 13.5, 24, 5]];
