// UOB Plaza layout in metres. Origin at the centre of Plaza One; local +X runs along the podium to Plaza Two.
import { diamond, four, octo, siteFrame, square, turn, union, type P2 } from './shared-plan';

export const FRAME = siteFrame(-310.4, -273.9, 5.3);
export const H1 = 280, H2 = 162;

// ---- Plaza One ----
export const S1 = 16.5, D1 = 23, S2 = 14, D3 = 19.6;
export const L = { lobby: 13, bay: 168, s1: 216, d1: 240, s2: 252, deck: 260 };
/** Half-octagon bay on the +X side, interrupted by the tip of the diagonal square. */
export const BAY = { front: 21.5, half: 6.6, flare: 9, at: 19.1, root: 7.2 };
const bayHead: P2[] = [[S1, -BAY.root], [S1, BAY.root], [BAY.at, BAY.flare], [BAY.front, BAY.half], [BAY.front, -BAY.half], [BAY.at, -BAY.flare]];
export const RINGS1 = {
  bay: union([square(S1), diamond(D1), ...four(bayHead)]),
  s1: union([square(S1), diamond(D1)]),
  d1: union([square(S2), diamond(D1)]),
  s2: union([square(S2), diamond(D3)]),
};

// ---- Plaza Two ----
export const T2: P2 = [107.5, -4.3];
export const M = { lobby: 12, tall0: 104, tall1: 112, oct: 120, d: 132, s: 144 };
export const A2 = 17.9, D2 = 19.5, S3 = 11.8, D4 = 15;
export const RINGS2 = {
  oct: union([octo(A2, 24.6), diamond(D2)]),
  d: union([square(S3), diamond(D2)]),
  s: union([square(S3), diamond(D4)]),
};
export const at2 = (r: P2[]) => turn(r, 0, T2[0], T2[1]);

// ---- Podium ----
// Measured from commons-137279416 and fitted inside the OSM outline w106193385.
export const POD = { x0: 26, x1: 88, z0: -20.3, z1: 30.3, soffit: 12, top: 21, upper: 26 };
/** Centres of the four paired piers that carry the podium. */
export const PIERS = { xw: 34.5, xe: 80, zn: POD.z0 + 2.2, zs: POD.z1 - 2.2, hw: 3.4, hd: 2 };
/** Open "city room" on the west half, between the west piers and the banking hall. */
export const PASS = { x0: PIERS.xw + PIERS.hw, x1: 57.5, mid: 47.5 };
export const POD2: P2[] = [[96, 12], [124, 4.5], [125.8, 4], [124.4, 33.4], [120.2, 36.5], [99.8, 36.2], [90, 30.3], [90, 24]];

/** Take-off deck on the roof of Plaza Two, in its own frame. */
export const DECK2 = { r: 11.6, from: 9.6, to: -9.6 };

/** Outline of the Plaza One base: the bays without the tip of the diagonal square. */
export const BASE1 = union([square(S1), ...four(bayHead)]);
/** Lobby floor heights and the half-width of each lift core. */
export const LOBBY1 = { core: 9.5, floor: 1.0 };
export const LOBBY2 = { core: 11, floor: 0.5 };

/** Size of the cut corners of the banking hall. */
export const CUT = 9;
/** Banking hall under the east half of the podium, with cut corners toward the city room. */
export const HALL: P2[] = [[PASS.x1 + CUT, POD.z0 + 1.6], [PASS.x1, POD.z0 + 1.6 + CUT], [PASS.x1, POD.z1 - 1.6 - CUT], [PASS.x1 + CUT, POD.z1 - 1.6], [POD.x1 - 1, POD.z1 - 1.6], [POD.x1 - 1, POD.z0 + 1.6]];
export const HALL_BOX: [number, number, number, number] = [PASS.x1, POD.z0 + 1.6, POD.x1 - 1, POD.z1 - 1.6];

/** Paved ground: the apron of Plaza One, the podium floor and the forecourt toward Boat Quay. */
export const GROUND: P2[] = [[-25, -12], [-12, -25], [14, -25], [22, -33], [96, -33], [96, 32.5], [14, 32.5], [12, 26], [-12, 26], [-25, 12]];
/** Raised granite planters with bamboo clumps: [x, z, w, d, rotY]. */
export const CLUMPS: [number, number, number, number, number][] = [
  [0, 23.6, 11, 1.8, 0], [-23.4, 0, 11, 1.8, Math.PI / 2],
  [-18.2, 12.6, 6, 1.6, Math.PI / 2], [12.6, 18.2, 6, 1.6, 0], [12.6, -18.2, 6, 1.6, 0],
  [T2[0] + 19.6, T2[1], 11, 1.8, Math.PI / 2], [T2[0], T2[1] - 19.6, 11, 1.8, 0], [T2[0] + 14.2, T2[1] - 14.2, 9, 1.8, Math.PI / 4],
];
/** Clipped hedges along the forecourt: [x, z, w, d]. */
export const BEDS: [number, number, number, number][] = [[-9, -24.2, 6, 1.1], [9, -24.2, 6, 1.1], [27, -24.5, 6, 1.1], [70, -24.5, 9, 1.1], [84, -24.5, 6, 1.1], [66, 31.6, 12, 1.0], [80, 31.6, 8, 1.0]];
/** Trees in square pits on the forecourt, after the OSM tree row. */
export const TREES: P2[] = [[24, -30.5], [33, -30.5], [63, -30.5], [72, -30.5], [81, -30.5], [90, -30.5]];
/** Lamp posts. */
export const POSTS: P2[] = [[-14.5, -21.5], [16, -24.2], [38, -30.5], [58, -30.5], [95, -32], [-23.5, 10], [70, 32.2], [T2[0] + 21.5, T2[1] - 9]];
