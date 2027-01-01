/**
 * Every tree beside Commerce Street (sg-06) on skyline-glide, one by one.
 * Stations, heights, crown widths and forms were judged by eye from street photos taken along the road.
 * The race road is wider than the real one, so the trees stand a little taller than life.
 */

/** [s along the route, metres outside the barrier, model, height, crown width, turn]. */
export type SiteTree = [s: number, e: number, model: number, h: number, w: number, turn: number];

export interface Side {
  /** 1 left, -1 right. */
  side: 1 | -1;
  /** Existing trees between s0 and s1 and within `reach` metres of the barrier give way. */
  s0: number; s1: number; reach: number;
  trees: SiteTree[];
}

// Models: 0-3 and 8 kauri pine (agathis; 3 is the gappy, yellowish one and 8 a sapling), 4-7 flame tree (7 is the thin, open one).
// `turn` is where the heavier side of the crown points, in degrees: 0 toward the road, 90 ahead, 180 away.
export const PLAN: Side[] = [
  {
    // Left, the open side: single trees and pairs with long gaps between them, and open grass behind.
    side: 1, s0: 766, s1: 942, reach: 40,
    trees: [
      [777, 5.0, 5, 10.5, 8.4, 40],
      [794, 4.4, 6, 10.5, 7.0, 300],
      [801, 4.2, 0, 12.5, 4.0, 200],
      [817, 4.2, 2, 12.0, 3.7, 60],
      [843, 5.0, 1, 12.0, 4.6, 150],
      [851, 5.2, 7, 10.5, 5.2, 20],
      [877, 5.0, 4, 10.5, 9.0, 150],
      [900, 4.8, 5, 10.5, 8.0, 160],
      [920, 3.6, 2, 10.0, 3.0, 250],
    ],
  },
  {
    // Right, before Marina One: a closer row of kauri pines, broken at the two entrances.
    side: -1, s0: 764, s1: 925, reach: 11,
    trees: [
      [775, 3.8, 0, 12.0, 4.0, 0],
      [784, 4.0, 1, 12.5, 4.6, 120],
      [794, 3.8, 2, 12.5, 3.8, 240],
      [803, 4.0, 3, 11.0, 3.7, 60],
      [817, 3.8, 0, 13.0, 4.3, 300],
      [826, 4.0, 2, 12.0, 3.6, 90],
      [833, 4.2, 0, 11.0, 3.6, 120],
      [845, 4.0, 3, 11.5, 3.8, 200],
      [852, 3.8, 2, 12.0, 3.6, 330],
      [886, 4.0, 8, 9.5, 3.0, 30],
      [893, 3.8, 2, 11.5, 3.6, 160],
      [901, 4.0, 3, 10.5, 3.4, 280],
      [909, 4.4, 8, 9.0, 2.8, 100],
      [918, 4.4, 0, 10.5, 3.5, 220],
    ],
  },
];
