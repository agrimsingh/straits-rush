// What each stretch from Marina Meadows to the launch ramp carries, read from photographs of the roads around it.
import type { Kind, Side, Stretch } from '../edgeday/plan';
import type { Variant } from './flag';

export interface Look {
  plan: Stretch[];
  /** Edge of the Meadow Line beside the main route. */
  cut: Side;
  /** Colour of crowd barriers before and after the junction. */
  crowdCol: [number, number];
  lead: number; tail: number;
  cover: number;
  /** Height of the cable fence over the corner walls, 0 for none. */
  fence: number;
}

const PALE = [8, 10, 12, 13];
const GALV = 0xffffff, GREEN = 0x2a4634, OCHRE = 0xc09a30;
const side = (kind: Kind, col: number, top: number): Side => ({ kind, col, top, skins: PALE });
/** The island between the two routes. */
export const ISLE = side('sill', GREEN, 0.7);
/** Where the meadow gives way to the junction with Bayfront Avenue. */
export const JUNCTION = 1562;
/** The authored Bayfront stretch, its kerb height and its crowd bays: s0, s1, side. */
export const BAY = 1626, KERB = 0.23;
export const BAYS: [number, number, number][] = [[1626, 1646, 1], [1626, 1654, -1], [1680, 1696, -1], [1690, 1723, 1]];
/** Stretches of the main edge with a dense crowd behind them. */
export const CROWDS: [number, number, number][] = [[1360, 1400, 1], [1558, 1580, 1], [1608, 1626, 1], [1328, 1372, -1], [1560, 1626, -1]];
/** Crowd beside the Meadow Line, in main-route metres. */
export const CUT_CROWDS: [number, number, number][] = [[1330, 1362, 1], [1378, 1400, -1]];

/** Quiet boards for the corner walls. */
export const SIGNS = [1, 2, 5, 0, 3, 6];

// The green barred railing that rings Marina Meadows, and yellow crowd barriers on Bayfront Avenue.
const RAILED: Look = {
  lead: 6, tail: 4, cover: 0.25, fence: 0, crowdCol: [GALV, OCHRE], cut: side('bars', GREEN, 1.0),
  plan: [
    { id: 'meadow', s0: 1312, s1: JUNCTION, L: side('bars', GREEN, 1.05), R: side('bars', GREEN, 1.05) },
    { id: 'junction', s0: JUNCTION, s1: BAY, L: side('tube', GALV, 1.0), R: side('tube', GALV, 1.0) },
    { id: 'bayfront', s0: BAY, s1: 1800, L: side('tube', GALV, 0.85), R: side('tube', GALV, 0.85) },
  ],
};
export const PLANS: Record<Variant, Look> = {
  // Bare precast corners.
  railed: RAILED,
  // Cable fencing over the corner walls, as on the city circuit.
  fenced: { ...RAILED, fence: 3.0 },
};
