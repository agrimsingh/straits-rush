import type { SpeciesId } from '../core/catalog';

export type Range = [number, number];
export type BedKind = 'tall' | 'kerb' | 'podium';

/** Where along and beside the route a row or bed runs. */
export interface Band {
  s0: number; s1: number;
  /** 1 left, -1 right. */
  side: 1 | -1;
  /** Metres outside the barrier searched for ground, nearest first. */
  e: Range;
  /** Accept mapped carriageway left outside the barrier. */
  tarmac?: boolean;
  /** Accept ground that a landmark or another layer cleared of trees. */
  claim?: boolean;
  /** Least distance from any route edge. */
  keep?: number;
  /** Run through the wide footprints of closed side streets and keep only a tight berth around posts. */
  through?: boolean;
  /** Largest height difference between the route and the ground beside it. Default 1.5. */
  step?: number;
}

export interface Row extends Band {
  species: SpeciesId[];
  h: Range;
  crown: Range;
  gap: number;
  /** Share of the gap kept clear of standing trees. Default 0.6. */
  clear?: number;
  /** Least distance from a facade as a share of the crown. Default 0.22. */
  wall?: number;
  /** Stand at `e[0]` without searching, for trunks set by hand. */
  fixed?: boolean;
  /** Metres above the ground, for trunks in raised beds. */
  lift?: number;
  /** Unevenness of the spacing as a share of the gap. Default 0.12. */
  loose?: number;
  /** Least distance from trunk to a lamp head, so lamps after dark don't wash the crown out. */
  lamp?: number;
  /** Model and heading (radians) chosen by hand for a single tree, in place of the seeded ones. */
  variant?: number;
  heading?: number;
  /** Light level 0..1 of a hand-set tree on the night circuit, which keeps the light on other trees unchanged. */
  beat?: number;
}

export interface Bed extends Band {
  kind: BedKind;
  /** Height in metres. */
  h: number;
  /** Depth in metres. */
  depth: number;
  /** Shortest run kept, in 2 m steps. Default 3. */
  least?: number;
}

export interface Stretch {
  id: string;
  rows: Row[];
  beds?: Bed[];
}
