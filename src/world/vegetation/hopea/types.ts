export type V3 = [number, number, number];

/** Crown habits of the Hopea on Bayfront Avenue. */
export type Habit = 'egg' | 'spire' | 'vase' | 'broad' | 'open';

/** One tree set by hand beside the route. */
export interface Tree {
  /** Metres along the route, side (1 left, -1 right) and metres outside the barrier. */
  s: number; side: 1 | -1; e: number;
  /** Height, crown width and clear trunk in metres. */
  h: number; w: number; clear: number;
  habit: Habit;
  /** Metres the crown leans toward the road. */
  lean?: number;
  /** Metres the shade this tree throws reaches further over the road. */
  cast?: number;
  /** Leaf density multiplier. */
  dense?: number;
  /** Stands behind the front row and is drawn with less detail. */
  back?: boolean;
  seed: number;
}

export interface Look {
  /** Multipliers on the traced light's sun, sky and bounce, and on saturation. */
  sun?: number; sky?: number; bounce?: number; sat?: number;
  /** Size of the leaf cards and how many there are. */
  card?: number; cards?: number;
  /** Share of the finer, sparser leaf cards. */
  fine?: number;
  /** Size of the clusters that cast shade. */
  shade?: number;
  /** How much light the leaves hold back. */
  depth?: number;
}

export interface Plan {
  trees: Tree[];
  /** [x, z] of city trees taken out. */
  drop: [number, number][];
  look?: Look;
}
