/**
 * Every tree beside Shenton Way (sg-01, sg-02) on skyline-glide, one by one.
 * Stations, heights, crown widths and forms were judged by eye from street photos taken along the road.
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

// Models: 0-1 mature kauri pine, 2-3 kauri pine, 4 young kauri pine, 5-6 river gum, 7-8 and 11 umbrella tree, 9-10 sea apple.
// `turn` is where the heavier side of the crown points, in degrees: 0 toward the road, 90 ahead, 180 away.
export const PLAN: Side[] = [
  {
    // Left, before OUE Downtown: kauri pines alternating with smaller river gums.
    side: 1, s0: 30, s1: 258, reach: 12,
    trees: [
      [37, 5.3, 6, 6.8, 3.7, 299],
      [42.5, 5.3, 2, 10.4, 3.2, 197],
      [48, 5.3, 10, 12.0, 5.5, 96],
      [70, 5.3, 10, 10.8, 5.0, 50],
      [76.5, 5.3, 6, 6.8, 3.7, 355],
      [84, 5.3, 6, 6.8, 3.7, 348],
      [89.5, 5.3, 3, 9.5, 3.1, 246],
      [98, 5.3, 2, 10.4, 3.2, 286],
      [106, 5.3, 5, 7.8, 4.2, 302],
      [114, 5.3, 3, 9.5, 3.1, 318],
      [122, 5.3, 6, 6.8, 3.7, 334],
      [143, 4.8, 2, 9.9, 3.0, 241],
      [160.5, 4.2, 5, 7.8, 4.2, 343],
      [171, 4.4, 2, 10.4, 3.2, 117],
      [185, 4.4, 6, 6.8, 3.7, 55],
      [192, 4.4, 2, 10.4, 3.2, 24],
      [204, 4.4, 3, 9.5, 3.1, 228],
      [212, 4.4, 6, 6.8, 3.7, 244],
      [219, 4.3, 3, 8.5, 2.7, 213],
      [223, 4.4, 5, 8.5, 4.7, 41],
      [231, 3.4, 3, 9.0, 2.9, 57],
      [242, 4.0, 6, 6.2, 3.3, 214],
      [247.5, 3.9, 5, 7.1, 3.9, 112],
      [253, 3.8, 6, 6.5, 3.5, 11],
    ],
  },
  {
    // Right: tall kauri pines up to Union Street, then young kauri pines and umbrella trees before V on Shenton.
    side: -1, s0: 30, s1: 258, reach: 13,
    trees: [
      [38, 5.8, 1, 14.2, 3.4, 346],
      [45, 5.8, 10, 12.0, 5.5, 315],
      [50.5, 5.8, 0, 15.3, 3.5, 213],
      [68, 5.4, 0, 16.1, 3.5, 316],
      [77, 5.4, 1, 15.0, 3.4, 19],
      [85.5, 5.4, 0, 15.3, 3.3, 58],
      [94, 5.4, 1, 14.2, 3.3, 98],
      [100, 5.6, 3, 10.0, 3.2, 20],
      [105, 4.6, 10, 12.0, 5.7, 0],
      [155, 2.6, 4, 6.5, 2.5, 85],
      [162, 3.8, 8, 7.4, 5.2, 0],
      [167.5, 2.6, 4, 6.8, 2.6, 312],
      [173, 3.8, 7, 7.8, 5.5, 20],
      [193, 3.8, 8, 7.4, 5.8, 340],
      [199.5, 3.2, 4, 7.1, 2.7, 16],
      [205.5, 4.0, 7, 7.8, 5.5, 0],
      [212, 3.4, 4, 7.4, 2.8, 244],
      [218, 4.2, 11, 7.2, 4.5, 60],
      [225, 3.4, 4, 7.1, 2.7, 135],
      [231.5, 4.2, 8, 7.8, 6.0, 320],
      [239, 3.6, 4, 6.8, 2.6, 73],
      [246, 4.2, 8, 7.2, 5.3, 40],
      [252.5, 3.6, 4, 7.1, 2.7, 347],
    ],
  },
];
