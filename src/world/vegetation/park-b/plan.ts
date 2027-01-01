/**
 * Every tree beside Straits View (sg-05) on skyline-glide, one by one.
 * Stations, heights, crown widths and forms were judged by eye from street photos taken along the road.
 */

/** [s along the route, metres outside the barrier, model, height, crown width, turn]. */
export type ParkTree = [s: number, e: number, model: number, h: number, w: number, turn: number];

export interface Side {
  /** 1 left, -1 right. */
  side: 1 | -1;
  /** Existing trees between s0 and s1 and within `reach` metres of the barrier give way. */
  s0: number; s1: number; reach: number;
  trees: ParkTree[];
}

// Models: 0-4 young rain tree (1 open and fresh, 2 deep and dark, 3 younger, 4 wide and leaning), 5-8 hopea (8 thin).
// `turn` is where the heavier side of the crown points, in degrees: 0 toward the road, 90 ahead, 180 away.
export const PLAN: Side[] = [
  {
    // Left, the lawn side: three trees past the junction, open lawn to s 660, then a row about 14 m apart to the corner.
    side: 1, s0: 590, s1: 756, reach: 20,
    trees: [
      [614, 3.2, 0, 9.4, 7.8, 30],
      [627, 4.6, 2, 9.4, 7.0, 330],
      [639, 4.4, 3, 8.4, 6.0, 150],
      [665, 4.2, 1, 9.0, 6.8, 40],
      [679, 5.0, 0, 9.2, 7.0, 20],
      [693, 4.2, 2, 9.6, 7.2, 30],
      [707, 5.0, 4, 9.0, 7.4, 20],
      [721, 4.2, 1, 8.8, 6.6, 350],
      [735, 5.2, 0, 9.4, 7.2, 40],
    ],
  },
  {
    // Right, before the Marina One podium: one tree ahead of the driveway, slim hopea 12–18 m apart, stepping past s 668–673 where none fits, and a gap at the second entrance.
    side: -1, s0: 590, s1: 756, reach: 12,
    trees: [
      [600, 2.4, 6, 10.0, 5.0, 0],
      [629, 2.4, 5, 9.4, 4.6, 120],
      [643, 2.6, 6, 9.0, 4.2, 240],
      [657, 2.4, 5, 9.4, 4.6, 60],
      [675, 2.4, 8, 8.8, 4.2, 300],
      [687, 2.4, 5, 9.4, 4.6, 180],
      [699, 2.6, 6, 9.0, 4.2, 90],
      [716, 2.4, 7, 10.0, 5.6, 200],
      [741, 2.6, 5, 9.4, 4.6, 160],
    ],
  },
];
