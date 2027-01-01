// Plan of the rebuilt SkyPark deck, measured from aerial and drone photographs. Pure data.
// s runs north from the south tip, d east of the arc centreline; heights are metres above the deck.
import { rng } from '../_kit/pure';
import { CORES, edgeE, edgeW, POOL0, POOL1, stripD, STRIP_W } from './layout';

export type F = (s: number) => number;
export type Span = [number, number];

export const L = {
  /** Pool: inner edge, how far timber fingers reach into it, water height and the share of the edge given to fingers. */
  poolIn: -8.2, finger: 3.4, water: 0.42, fingers: 0.55,
  /** Share of pale lounger cushions. */
  pale: 0.85,
  palmH: 12,
  /** Long pavilion over tower 2 and its setback from the strip edge. */
  hall: [108, 188] as Span, hallBack: 3.4, hallH: 4.2,
  groveS: [58, 106] as Span, groveN: [190, 252] as Span, treeH: 9.5, treeGap: 5,
  coreH: 12.5,
};

/** Metres from the strip centre to its edge. */
export const HW = STRIP_W / 2;
export const west = (o: number): F => (s) => stripD(s) - HW - o;
export const eastOf = (o: number): F => (s) => stripD(s) + HW + o;

export const POOL_OUT = -18.4;
export const BASIN = (POOL1 - POOL0) / 3;
/** Height of the pool deck. */
export const DECK_UP = L.water + 0.1;
/** Inner edge of the pool walk. */
export const WALK = west(0.7);

export interface Piece { s0: number; s1: number; d: number; kind: 'finger' | 'bay' | 'steps' }
export interface Basin { s0: number; s1: number; pieces: Piece[] }

/** Inner edge of the open bay at the north end. */
const END_IN = -6.6;

/** Three basins. Each inner edge steps between open bays and timber fingers that reach into the water. */
export const BASINS: Basin[] = [0, 1, 2].map((i) => {
  const s0 = POOL0 + i * BASIN, s1 = s0 + BASIN - (i < 2 ? 1.2 : 0);
  const pieces: Piece[] = [];
  const steps = 2.6, len = s1 - s0 - 2 * steps;
  const n = 3, cell = len / n, fl = cell * L.fingers;
  pieces.push({ s0, s1: s0 + steps, d: L.poolIn, kind: 'steps' });
  for (let k = 0; k < n; k++) {
    const a = s0 + steps + k * cell, b0 = a + (cell - fl) / 2;
    // The water reaches in toward the walk at the north end.
    if (i === 2 && k === n - 1) { pieces.push({ s0: a, s1: a + cell, d: END_IN, kind: 'bay' }); continue; }
    pieces.push({ s0: a, s1: b0, d: L.poolIn, kind: 'bay' });
    pieces.push({ s0: b0, s1: b0 + fl, d: L.poolIn - L.finger, kind: 'finger' });
    pieces.push({ s0: b0 + fl, s1: a + cell, d: L.poolIn, kind: 'bay' });
  }
  pieces.push({ s0: s1 - steps, s1, d: i === 2 ? END_IN : L.poolIn, kind: 'steps' });
  return { s0, s1, pieces };
});

/** `open` beds keep low planting and a few palms, so the lift core behind stays in view. */
export interface Grove { s0: number; s1: number; d0: F; d1: F; y: number; side: number; open?: boolean }
export const BED = 0.55;
export const SOUTH_HALL: Span = [10, L.groveS[0] - 2];
export const SW_HALL: Span = [11, 34];
/** The parasol terrace ends short of the bow, which is bare observation deck. */
const TERRACE: Span = [L.groveN[1] + 2, 283];
const C1 = CORES[1].s;
/** Parasol cafe between the pool and the north core. */
const CAFE: Span = [POOL1 + 1.5, C1 - 12];
export const GROVES: Grove[] = [
  { s0: L.groveS[0], s1: L.groveS[1], d0: eastOf(1.0), d1: (s) => edgeE(s) - 1.0, y: BED, side: 1 },
  { s0: L.groveN[0], s1: L.groveN[1], d0: eastOf(1.0), d1: (s) => edgeE(s) - 1.0, y: BED, side: 1 },
  { s0: CORES[0].s + 12, s1: POOL0 - 1.2, d0: (s) => edgeW(s) + 1.2, d1: west(1.0), y: BED, side: -1, open: true },
  { s0: CAFE[0], s1: CAFE[1], d0: west(2.6), d1: west(1.0), y: 0.45, side: -1, open: true },
  { s0: C1 + 12, s1: 284, d0: (s) => edgeW(s) + 1.2, d1: west(4.2), y: BED, side: -1, open: true },
];

/** Race hardware that stands on the pool deck: the camera platform and a gantry leg. */
export const KEPT: Span[] = [[79.4, 83.6], [122.6, 125.6]];
export const kept = (s: number, pad = 0) => KEPT.some(([a, c]) => s > a - pad && s < c + pad);

/** Pergola runs along the walk, one to each basin. */
export const PERGOLAS: Span[] = [];
for (const B of BASINS) {
  const open = B.pieces.find((p) => p.kind === 'bay' && p.s1 - p.s0 > 8);
  let a = B.s0 + 3;
  const c = open ? open.s0 - 0.5 : B.s1 - 3;
  for (const [k0, k1] of KEPT) if (k0 > a && k1 < c) { if (k0 - a > 6) PERGOLAS.push([a, k0 - 0.6]); a = k1 + 0.6; }
  PERGOLAS.push([a, c]);
}
export const PERG_IN = west(1.1), PERG_D = 2.4;

/** Low planted strips. */
export interface Hedge { s0: number; s1: number; d0: F; d1: F; y0: number; y: number }
export const HEDGES: Hedge[] = [];
/** Parasols over tables: s, d, radius, cream. */
export interface Parasol { s: number; d: number; r: number; cream: boolean }
export const PARASOLS: Parasol[] = [];

export interface Plant { species: string; s: number; d: number; y: number; h: number; c?: number }
export interface Planter { s: number; d: number; r: number; y: number }
export const PLANTS: Plant[] = [];
export const PLANTERS: Planter[] = [];

{
  const R = rng('mbs-day-rebuild');
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  // The vegetation system drops trunks within 2 m of the route and shrubs within 1.5 m.
  // Groves keep an even share of each row, which holds their cost near that of the garden they replace.
  const owed = new Map<string, number>();
  let row = '', share = 1;
  const thin = (k: string, f: number) => { row = k; share = f; };
  const put = (species: string, s: number, d: number, y: number, h: number, c?: number, tall = false) => {
    const gap = Math.abs(d - stripD(s)) - HW;
    if (gap < (tall ? 2.7 : 1.9)) return;
    if (share < 1) { const o = (owed.get(row) ?? 0.6) + share; owed.set(row, o % 1); if (o < 1) return; }
    PLANTS.push({ species, s, d, y, h, c });
  };
  const palm = (s: number, d: number, y: number, h: number, c = 5.5) => put(R() < 0.75 ? 'foxtail-palm' : 'alexandra-palm', s, d, y, h, c + R(), true);

  // Poolside palms in stone planters on the fingers.
  const poolPalm = (s: number, d: number) => {
    if (kept(s, 1.2)) return;
    PLANTERS.push({ s, d, r: 0.65, y: DECK_UP });
    palm(s, d, DECK_UP + 0.45, L.palmH * (0.95 + R() * 0.2), 6.8);
    put('groundcover', s, d, DECK_UP + 0.5, 0.4, 1.4);
  };
  for (const B of BASINS) for (const p of B.pieces) {
    if (p.kind !== 'finger') continue;
    // Palms alternate between the water's edge and the walk, where their shade crosses the deck.
    for (let k = 0; k < 2; k++) {
      const s = p.s0 + (k ? 0.78 : 0.25) * (p.s1 - p.s0) + (R() - 0.5) * 0.6;
      poolPalm(s, k ? west(3.0)(s) : p.d + 1.2);
    }
  }
  for (const B of BASINS.slice(0, 2)) poolPalm(B.s1 + 0.6, west(3.0)(B.s1));

  // Rooftop trees stay below the lift cores: slim crowns over a palm understorey.
  const TREES = ['bucida', 'hero-small-tree', 'frangipani', 'sea-almond', 'bucida', 'hero-small-tree', 'frangipani'];
  const SHRUB = ['broadleaf-cluster', 'broadleaf-cluster', 'fern-clump', 'heliconia', 'broadleaf-cluster', 'ornamental-grass'];
  for (const G of GROVES) {
    const len = G.s1 - G.s0;
    const at = (s: number, u: number) => { const a = G.side > 0 ? G.d0(s) : G.d1(s), c = G.side > 0 ? G.d1(s) : G.d0(s); return a + (c - a) * u; };
    const width = G.d1((G.s0 + G.s1) / 2) - G.d0((G.s0 + G.s1) / 2);
    if (G.open) {
      if (width > 4) {
        const n = Math.max(2, Math.round(len / 6));
        for (let i = 0; i < n; i++) {
          const s = G.s0 + ((i + 0.5) / n) * len + (R() - 0.5) * 2;
          palm(s, at(s, i % 2 ? 0.3 : 0.62), G.y, 8.5 + R() * 3);
          if (i % 2 === 0) put('golden-cane-palm', s + 2.5, at(s, 0.75), G.y, 3 + R(), 3, true);
        }
        for (let s = G.s0 + 0.8; s < G.s1 - 0.6; s += 1.4) {
          thin('o1', 0.7); put(pick(['fern-clump', 'broadleaf-cluster', 'ornamental-grass', R() < 0.25 ? 'ixora' : 'fern-clump']), s, at(s, 0.1) + G.side * 0.4, G.y, 0.7 + R() * 0.4, 1.6);
          thin('o2', 0.6); put(pick(SHRUB), s + 0.7, at(s, 0.4 + R() * 0.15), G.y, 1.0 + R() * 0.6, 2.2);
          thin('o3', 0.5); put(pick(SHRUB), s, at(s, 0.78 + R() * 0.1), G.y, 1.2 + R() * 0.8, 2.4);
        }
        thin('', 1);
      } else for (let s = G.s0 + 0.6; s < G.s1 - 0.4; s += 1.1) {
        put(pick(['fern-clump', 'broadleaf-cluster', 'ornamental-grass', 'ixora']), s, Math.min(at(s, 0.6), west(2.0)(s)), G.y, 0.6 + R() * 0.35, 1.4);
      }
      continue;
    }
    const n = Math.max(2, Math.round(len / L.treeGap));
    for (let i = 0; i < n; i++) {
      const s = G.s0 + ((i + 0.5) / n) * len + (R() - 0.5) * 1.5;
      const end = Math.min(1, 0.75 + Math.min(s - G.s0, G.s1 - s) / 30);
      const sp = TREES[(i + Math.floor(G.s0)) % TREES.length], h = L.treeH * end * (0.85 + R() * 0.3);
      const small = sp === 'frangipani' || sp === 'bucida';
      thin('tree', 0.75); put(sp, s, at(s, 0.5 + R() * 0.25), G.y, small ? h * 0.75 : h, small ? 6 : 7, true); thin('', 1);
      const s2 = s + len / n / 2;
      if (s2 < G.s1 - 1) palm(s2, at(s2, 0.3 + R() * 0.45), G.y, 9 + R() * 3);
      thin('under', 0.5);
      if (width > 8 && R() < 0.7) put(pick(['frangipani', 'golden-cane-palm', 'macarthur-palm']), s + 1, at(s, 0.3), G.y, 3.8 + R() * 1.3, 3.6, true);
    }
    for (let s = G.s0 + 0.8; s < G.s1 - 0.6; s += 1.5) {
      thin('g1', 0.7); put(pick(['fern-clump', 'broadleaf-cluster', 'ornamental-grass', 'broadleaf-cluster', R() < 0.3 ? 'ixora' : 'fern-clump']), s, at(s, 0.12) + G.side * 0.3, G.y, 0.8 + R() * 0.5, 1.8);
      thin('g2', 0.6); put(pick(SHRUB), s + 0.7, at(s, 0.4 + R() * 0.15), G.y, 1.4 + R() * 1.0, 2.5);
      thin('g3', 0.4); if (width > 6) put(pick(['wild-scrub', 'broadleaf-cluster', 'golden-cane-palm', 'broadleaf-cluster']), s, at(s, 0.75 + R() * 0.12), G.y, 2 + R() * 1.3, 3);
    }
    thin('', 1);
  }
  // Palms behind the lift cores.
  for (const c of CORES) {
    for (let s = c.s - 6; s <= c.s + 9; s += 5) palm(s, -17.4, BED, 10 + R() * 3);
    for (let s = c.s - 10; s < c.s + 10; s += 1.6) put(pick(SHRUB), s, -17.4, BED, 1.3 + R() * 0.7, 1.8);
  }

  // East terrace: loose groups of parasols between planted islands.
  {
    const [a, c] = TERRACE, groups = Math.max(1, Math.round((c - a) / 13)), gl = (c - a) / groups;
    for (let g = 0; g < groups; g++) {
      const s0 = a + g * gl, s1 = s0 + gl - 3;
      HEDGES.push({ s0: s0 + 0.5, s1: s1 - 1.5, d0: eastOf(1.5), d1: eastOf(2.7), y0: -0.05, y: 0.45 });
      const spots: [number, number][] = g % 2 ? [[2.4, 5.2], [6.6, 5.6], [4.6, 8.8]] : [[2.6, 5.6], [7.0, 5.0], [4.4, 9.0], [8.6, 8.6]];
      spots.forEach(([u, o], i) => {
        const s = s0 + u + (R() - 0.5) * 0.8, d = eastOf(o + (R() - 0.5) * 0.6)(s);
        if (d > edgeE(s) - 2.0) return;
        PARASOLS.push({ s, d, r: 1.6 + R() * 0.35, cream: (g + i) % 4 === 3 });
      });
      const s = s1 + 1.5, d = eastOf(6.5)(s);
      PLANTERS.push({ s, d, r: 1.0, y: 0 });
      palm(s, d, 0.45, 6.5 + R() * 1.5);
      put('broadleaf-cluster', s + 0.3, d - 0.3, 0.5, 0.9, 1.8);
      put('fern-clump', s - 0.4, d + 0.3, 0.5, 0.7, 1.4);
    }
  }
  // Red parasols before the north core, as seen along the pool.
  for (const [u, d, cr] of [[6, -10.6, 0], [6.5, -15.2, 0], [10.2, -12.8, 0], [10.8, -16.4, 1], [14.5, -10.8, 0], [15, -15.2, 0], [19, -12.6, 0], [19.5, -16.2, 0]] as [number, number, number][]) {
    PARASOLS.push({ s: CAFE[0] + u, d, r: 1.8 + R() * 0.3, cream: !!cr });
  }
  for (const [u, d] of [[2.2, -8.4], [2.6, -17], [12.5, -8.2], [21.5, -8.6]]) {
    const s = CAFE[0] + u;
    PLANTERS.push({ s, d, r: 0.8, y: 0 });
    palm(s, d, 0.45, 9 + R() * 2.5);
    put('broadleaf-cluster', s, d, 0.5, 0.8, 1.6);
  }
  // A few on the west side before the launch.
  for (let s = 287; s < 304; s += 4.5) {
    const d = Math.min(west(3.2)(s), (west(1)(s) + edgeW(s)) / 2 - 0.5);
    if (d - edgeW(s) < 2.5) continue;
    PARASOLS.push({ s, d, r: 1.7, cream: R() < 0.2 });
  }
  // Planting along the foot of the long pavilion.
  for (let s = L.hall[0] + 1; s < L.hall[1] - 8; s += 12) HEDGES.push({ s0: s, s1: s + 7, d0: eastOf(1.6), d1: eastOf(2.7), y0: -0.05, y: 0.5 });
  for (const H of HEDGES) for (let s = H.s0 + 0.6; s < H.s1 - 0.4; s += 1.1) {
    put(pick(['ixora', 'fern-clump', 'broadleaf-cluster', 'ornamental-grass', 'broadleaf-cluster']), s, (H.d0(s) + H.d1(s)) / 2, H.y, 0.65 + R() * 0.35, 1.4);
  }
  // More palms in the bays between fingers, so a row runs the length of the pool.
  for (const B of BASINS) B.pieces.forEach((p, i) => {
    if (p.kind !== 'bay' || B.pieces[i + 1]?.kind !== 'finger') return;
    const s = p.s1 - 0.9, d = Math.min(west(2.9)(s), p.d + 0.75);
    if (stripD(s) - HW - d >= 2.7) poolPalm(s, d);
  });
}
