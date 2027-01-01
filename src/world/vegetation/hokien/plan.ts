/**
 * Every tree on Upper Hokien Street (rr-03, rr-04) on river-run, one by one.
 * Heights, crown widths and forms were judged by eye from street photos taken along the road.
 */

/** [s of the standing trunk, model, height, crown width, turn]. */
export type Fit = [s: number, model: number, h: number, w: number, turn: number];
export interface Side { side: 1 | -1; trees: Fit[] }

// Models: 0-2 tall oval, 3-5 fuller and rounder, 6 looser, 7 broad, 8 young and slim.
// `turn` is where the heavier side of the crown points, in degrees: 0 toward the road, 90 ahead, 180 away.
export const PLAN: Side[] = [
  {
    // Left, before Fook Hai and Hong Lim Market: tall crowns that lean out over the bays.
    side: 1,
    trees: [
      [303, 0, 11.2, 6.6, 10], [309.4, 2, 11.8, 6.8, -15], [315.9, 1, 11.4, 6.6, 20], [325.1, 0, 11.8, 7.2, -10],
      [329.7, 6, 11.0, 6.5, 25], [338.7, 2, 12.0, 7.2, 0], [343.1, 1, 11.2, 6.5, -20], [350.1, 3, 10.8, 6.8, 15],
      [361, 8, 9.0, 5.3, 0], [371, 0, 11.6, 6.8, -10], [378.1, 2, 12.0, 7.0, 15], [385, 1, 11.4, 6.8, -20],
      [392, 6, 11.2, 7.0, 10], [401.9, 0, 11.6, 7.2, 0], [406.6, 4, 10.8, 6.3, 20], [413.2, 1, 11.2, 6.6, -15],
      [419.9, 6, 10.8, 6.6, 10], [427.1, 3, 10.4, 6.6, -10],
    ],
  },
  {
    // Right, along the hotel wall and then the podium before the linkway.
    side: -1,
    trees: [
      [304.6, 3, 9.9, 6.4, 0], [309, 4, 10.3, 6.1, 20], [321, 0, 10.9, 6.8, -10], [332, 3, 10.1, 6.4, 15],
      [338, 1, 10.7, 6.6, -15], [347, 5, 9.7, 6.4, 10], [350.8, 4, 10.3, 6.3, -20], [359.4, 3, 10.1, 6.6, 0],
      [363.2, 0, 10.7, 6.4, 20], [372.1, 5, 9.5, 6.3, -10], [386.5, 3, 10.1, 6.8, 0], [395.7, 1, 10.7, 6.8, 15],
      [399.4, 4, 10.3, 6.1, -20], [408.5, 0, 10.9, 7.0, 10], [414.7, 3, 10.3, 6.6, -10], [418.7, 2, 11.1, 6.8, 20],
      [427.7, 7, 11.3, 7.9, 0], [430.9, 4, 10.5, 6.3, -15], [448, 0, 10.2, 6.3, 0], [457.5, 3, 9.5, 6.2, 15],
      [461.5, 4, 9.7, 5.6, -15], [467.7, 5, 9.1, 5.8, 10], [477, 8, 8.6, 4.9, -20], [483, 8, 8.2, 4.6, 180],
    ],
  },
];

/** Tone of the crowns, matched to the photographs. */
export const TONE = { gain: 1.25, sat: 0.95, core: 1.6, cut: 0.03, sun: 0.72, bark: 0.8, tint: [1, 1, 1.1] as [number, number, number] };
