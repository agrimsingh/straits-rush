import { Clearance, type ClearanceSpec } from '../kit/clearance';

/** Floats per cross-section in RaceRibbon.rows. */
export const ROW = 10;
export const R_X = 0, R_Y = 1, R_Z = 2, R_LX = 3, R_LZ = 4, R_SLOPE = 5, R_LEFT = 6, R_RIGHT = 7, R_HALF = 8, R_S = 9;

/**
 * One continuous stretch of race surface. Each row holds the centre of the asphalt top (x, y, z),
 * the unit vector to the left (lx, lz), rise per metre to the left, the extent to the left and to
 * the right (both positive), the racing half width and the distance along the route.
 */
export interface RaceRibbon {
  rows: number[];
  /** The last row repeats the first. */
  closed?: boolean;
  /** Trackside draws its own tarmac here: only clear the city beneath it. */
  cover?: boolean;
  /** Trackside rebuilt the real street here, with open edges. */
  street?: boolean;
  /** Linear colour of the trackside tarmac met at the first and at the last row, as r, g, b, r, g, b. */
  join?: number[];
}

export interface RaceSpec extends ClearanceSpec {
  race?: RaceRibbon[];
  /** Stretches under surfaces other teams laid over the route (`cover` masks). */
  covered?: RaceRibbon[];
  /** flat [x, y, z, ...] route points under the track's own overhead dressing */
  overhead?: number[];
  /** flat [x, z, ...] feet of the track's own lamp, sign and flag posts */
  posts?: number[];
}

/** Masks trackside lays under its own tarmac. */
export const isSurfaceMask = (owner: string) => owner.startsWith('track:') && owner.endsWith(':surface');

/** Clearance that also carries the race surface of the active session. */
export class RaceClearance extends Clearance {
  readonly race: readonly RaceRibbon[];
  readonly covered: readonly RaceRibbon[];
  readonly overhead: readonly number[];
  readonly posts: readonly number[];
  constructor(spec: Partial<RaceSpec> = {}) {
    super(spec);
    this.race = spec.race ?? [];
    this.covered = spec.covered ?? [];
    this.overhead = spec.overhead ?? [];
    this.posts = spec.posts ?? [];
  }
}

export const raceOf = (c: Clearance): readonly RaceRibbon[] => (c as RaceClearance).race ?? [];
