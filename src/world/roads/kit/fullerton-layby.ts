// The lay-by loop in front of Clifford Pier, traced from the LTA kerb survey in the corridor frame of
// kit/fullerton.ts. Its southern half is drawn in a little to stay clear of the pier's footprint.
import { isFitted } from './fullerton';
import { lerp, smooth } from './geom';
import type { RoadEdge } from './types';

type Line = [number, number][];

const LOOP = new Set(['w750530409:0', 'w750530408:0', 'w670667890:0']);
/** True for one of the three service edges that carry traffic round the lay-by. */
export const isLayby = (e: RoadEdge) => LOOP.has(e.geo[0]) && isFitted(e);
/** The edge that owns the authored surface of the whole loop. */
export const ownsLayby = (e: RoadEdge) => e.geo[0] === 'w750530408:0' && isFitted(e);

/** Where the outer kerb leaves and rejoins the main carriageway. */
export const LAYBY_N = 46, LAYBY_S = -47;
/** Ends of the planted island. */
export const ISLAND_N = 27, ISLAND_S = -37.5;

/** Outer kerb, south to north. */
const OUTER: Line = [[-47, 21], [-46.6, 23], [-45.6, 25.2], [-44, 26.8], [-41.5, 28], [-38, 28.6], [-32, 28], [-25.5, 27.4], [-23, 28.4], [-19, 30.2], [-14, 31.8], [-8, 32.4], [2.6, 31.9], [11.3, 29.2], [44, 17.4], [46, 16]];
/** Island width outward from the main kerb, south to north. */
const ISLAND: Line = [[-37.5, 0.5], [-37.1, 1.5], [-36.2, 2.4], [-34.5, 2.9], [-28, 3.1], [-22, 4.3], [-16, 6.4], [-10, 7.6], [-2, 7.8], [5, 7.3], [10.3, 6.6], [14, 5.6], [25.6, 1.9], [26.4, 1.5], [26.85, 0.9], [27, 0.3]];
/** The boarding pad on the island. */
export const PAD: [number, number] = [-21, -2];

function sample(l: Line, u: number) {
  if (u <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++) if (u <= l[i][0]) return lerp(l[i - 1][1], l[i][1], (u - l[i - 1][0]) / (l[i][0] - l[i - 1][0]));
  return l[l.length - 1][1];
}

/** Corridor v of the outer kerb; `main` is the v of the main carriageway's kerb at u. */
export const laybyOuter = (u: number, main: number) => lerp(main, Math.max(main, sample(OUTER, u)), smooth(LAYBY_N, LAYBY_N - 6, u) * smooth(LAYBY_S, LAYBY_S + 0.8, u));
/** Corridor v of the island's far kerb. */
export const islandOuter = (u: number, main: number) => main + sample(ISLAND, u);
