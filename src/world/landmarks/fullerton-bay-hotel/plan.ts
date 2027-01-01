// Plan of The Fullerton Bay Hotel and Clifford Pier. Local +x runs east into Marina Bay, +z south.
import type { Vec2, Vec3 } from '../_kit/meta';

export const FRAME = { origin: [60, 4, -65] as Vec3, rotationY: -Math.atan(0.051) };

export interface Rect { x0: number; x1: number; z0: number; z1: number }
export const R = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });
export const ring = (r: Rect, g = 0): Vec2[] => [[r.x0 - g, r.z0 - g], [r.x1 + g, r.z0 - g], [r.x1 + g, r.z1 + g], [r.x0 - g, r.z1 + g]];
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export const WATER = -3, PILE = -8, DECK = 0.15;

/** Hotel: seven guest levels under a glazed crown. */
export const H = { storey: 3.4, levels: 7, slab: 0.44, depth: 2.3, crown: 23.95, roof: 26.45, flare: 2.2, flareE: 1.2 };
export const HOTEL = R(-26, 36.4, 22.5, 65.5);
export const lvl = (i: number) => DECK + i * H.storey;
/** Inset of the flared faces at height y. */
export const inset = (y: number, f: number) => f * Math.max(0, Math.min(1, (H.roof - y) / (H.roof - DECK)));

export type Side = 'n' | 's' | 'e' | 'w';
export interface Face { side: Side; o: Vec2; d: Vec2; n: Vec2; rot: number; L: number }
const SIDES: Record<Side, (r: Rect) => [Vec2, Vec2, Vec2, number, number]> = {
  s: (r) => [[r.x0, r.z1], [1, 0], [0, 1], 0, r.x1 - r.x0],
  e: (r) => [[r.x1, r.z1], [0, -1], [1, 0], Math.PI / 2, r.z1 - r.z0],
  n: (r) => [[r.x1, r.z0], [-1, 0], [0, -1], Math.PI, r.x1 - r.x0],
  w: (r) => [[r.x0, r.z0], [0, 1], [-1, 0], -Math.PI / 2, r.z1 - r.z0],
};
export const faceOf = (r: Rect, side: Side): Face => { const [o, d, n, rot, L] = SIDES[side](r); return { side, o, d, n, rot, L }; };
export const at = (f: Face, s: number, y: number, o = 0): Vec3 => [f.o[0] + f.d[0] * s + f.n[0] * o, y, f.o[1] + f.d[1] * s + f.n[1] * o];
export const dirOf = (f: Face, s: number, y: number, o: number): Vec3 => [f.d[0] * s + f.n[0] * o, y, f.d[1] * s + f.n[1] * o];

/** One hotel elevation: a run of balcony bays between glazed ends. */
export interface Elev extends Face {
  i: number;
  /** Balcony run along the face, measured at roof level. */
  s0: number; s1: number; bays: number; pitch: number;
  /** Lowest balcony level. */
  first: number;
  /** Inset at deck level of the left end, right end and the face itself. */
  in0: number; in1: number; lean: number;
  lower: 'pool' | 'porch' | 'glass' | 'core';
}
const elev = (i: number, side: Side, s0: number, s1: number, bays: number, first: number, lower: Elev['lower'], in0: number, in1: number, lean: number): Elev =>
  ({ ...faceOf(HOTEL, side), i, s0, s1, bays, pitch: (s1 - s0) / bays, first, lower, in0, in1, lean });
const W = HOTEL.z1 - HOTEL.z0;
export const ELEVS: Elev[] = [
  elev(0, 'e', 1.9, W - 1.9, 8, 0, 'pool', H.flare, H.flare, H.flareE),
  elev(1, 'n', 11, 11 + 6 * 4.9, 6, 3, 'porch', H.flareE, 0, H.flare),
  elev(2, 's', 2.5, 2.5 + 11 * 4.5, 11, 4, 'glass', 0, H.flareE, H.flare),
  elev(3, 'w', 12, 31, 1, 0, 'core', H.flare, H.flare, 0),
];
export const E = Object.fromEntries(ELEVS.map((e) => [e.side, e])) as Record<Side, Elev>;
/** Ends of the tapered elevation at height y. */
export const ends = (e: Elev, y: number): [number, number] => [inset(y, e.in0), e.L - inset(y, e.in1)];
export const atE = (e: Elev, s: number, y: number, o = 0): Vec3 => at(e, s, y, o - inset(y, e.lean));
/** Porch recess under the north bays, over a raised platform. */
export const PORCH = { depth: 9, beam: 2.0, cols: [0.25, 0.52, 0.79], floor: 2.7 };
/** Limestone core on the Collyer Quay side, rising into the roof pavilion. */
export const CORE = R(-27.6, -11, HOTEL.z0 + 12, HOTEL.z0 + 31);
export const CORE_TOP = H.roof + 4.6;

// Grounds around the hotel.
export const APRON = R(-28, 40.5, 21.2, 67.2);
/** Stepped bays of the raised platform in front of the porch, east to west. */
export const PODIUM = [R(16, 25.4, 17.6, 26), R(6.5, 16, 16.4, 26), R(-4, 6.5, 15.6, 26)];
export const LANDING = R(4, 27, 13.6, 21.2);
export const LANDING_Y = -0.9;
// Link between pier and hotel: glazed hall, lower north section, stone end and rear block.
export const LINK = R(-15, -6.5, -13, 16);
export const LINK_Y = 7.2;
export const LINK_N = R(-16, -10.5, -23, -13);
export const LINK_S = R(-15, -8.5, 16, 25);
export const LINK_REAR = R(-23, -15, -23, 25);
export const TERRACE = R(-10.5, -0.4, -17, 21.2);

// Clifford Pier.
export const PZ = -38;
export const PIER = R(-27, 31, PZ - 15, PZ + 15);
/** Blank white wall closing each arcade at its west end. */
export const TAIL = R(-32, -27, PIER.z0, PIER.z1);
export const P = { spring: 1.45, rise: 3.05, wall: 5.0, eave: 5.75, over: 1.0, half: 10.2, roofEave: 6.85, ridge: 11.4, apex: 12.1, gable: 27.2, roof0: -34, aisle: 3.6, sideBays: 10, endBays: 5 };
export const DECKR = R(-14, 41.5, -61, -17);
export const PORTAL = R(-36, -27, PZ - 14, PZ + 14);
export const PORTAL_Y = { arch: 7.6, spring: 1.6, canopy: 4.9, top: 10.6, open: 8.2 };
export const WINGS = [R(-36.6, -30.8, PZ - 26, PZ - 14), R(-36.6, -30.8, PZ + 14, PZ + 29.5)];
export const CANOPY = R(-43.5, -36, PZ - 14.5, PZ + 14.5);
/** Landing that joins the jetty to the north. */
export const JETTY = R(24.7, 31.3, -63.4, -61);
export const FORECOURT = R(-37, -14, -64.5, -8);
export const FOUNTAIN: Vec2 = [-48.5, PZ];
/** Half extents of the fountain island. */
export const ISLE = { x: 2.8, z: 5.2 };
/** Outline of the island at scale k. */
export const isle = (k = 1, n = 24): Vec2[] => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
  return [FOUNTAIN[0] + Math.sign(c) * Math.abs(c) ** 0.7 * ISLE.x * k, FOUNTAIN[1] + Math.sign(s) * Math.abs(s) ** 0.8 * ISLE.z * k];
});
/** Terrain removed so that water shows under the decks. */
export const CUTS = [R(-12, 46, -63.2, -13), R(-10, 44, -13, 69.5)];
/** Land-side fill closing the gap left by the cut. */
export const FILL = [R(-24, -9.5, -14, 22), R(-16, -11.5, -64, -14)];

// Rooftop and planting layout, shared with planting.ts.
export const RY = H.roof - 0.2;
export const ROOF_BEDS: Rect[] = [R(-9, 22, 24, 25.8), R(14, 22, 62, 63.8), R(-22, -13, 25, 31), R(-8, 20, 55.5, 57), R(19.5, 22.5, 36, 52)];
export const ROOF_TREES: Vec2[] = [[-6, 29], [7, 28.5], [21, 40], [21, 48], [-17, 28], [18, 62.9]];
export const HEDGE = R(-1.6, -0.6, -16.5, 20.5);
/** Frangipani in pots along the pier deck. */
export const DECK_TREES: Vec2[] = [[-21.4, -55.2], [-15.2, -55.4], [-9.4, -55.1], [-3.6, -55.5], [2.2, -55.2], [13.6, -55.4], [39.6, -18.8], [13.6, -20.8]];
/** Potted shrubs along the deck edges: x, z, kind (0 green, 1 flowering). */
export const POTS: [number, number, number][] = (() => {
  const out: [number, number, number][] = [];
  const run = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.floor(Math.hypot(x1 - x0, z1 - z0) / 3.1);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, r = hash(x * 3 + z);
      if (r > 0.25) out.push([x, z, r < 0.7 ? 1 : 0]);
    }
  };
  run(-12, -60.2, 23, -60.2); run(33, -60.2, 38, -60.2); run(40.7, -56, 40.7, -22); run(2, -17.8, 38, -17.8);
  return out;
})();
export const BUBBLER: Vec2 = [15.2, -3.2];
