// Markings read from photographs of particular stretches, where the survey is older or silent.
// Each entry names the photo it comes from. Positions are metres along the main route, and apply
// to the lanes running with the race. Lanes count from the kerb.

export interface Place {
  track: string;
  ref: string;
  /** Rows of arrows or words; '' leaves a lane bare. */
  rows?: [number, string[]][];
  /** Continuous (or broken) bus line. */
  solid?: [number, number];
  broken?: [number, number];
  /** Continuous dividers [s0, s1, boundary, double]; a negative boundary counts from the right. */
  dividers?: [number, number, number, boolean][];
  /** Hatched split [s0, s1, boundary, width at s1]. */
  split?: [number, number, number, number];
  /** Stop line with a crossing beyond it. */
  stop?: number;
  /** Carry the lanes on through a stretch the layout left open. */
  through?: [number, number];
  /** Leave a stretch free of lane paint and crossings. */
  bare?: [number, number];
  /** Drop continuous dividers. */
  dashes?: [number, number];
  /** Yellow box with one cross across the lanes [s0, s1, first lane, last lane + 1]. */
  junction?: [number, number, number, number];
  /** One-lane yellow box [s0, s1, lane]. */
  box?: [number, number, number];
  /** Diagonal yellow bars across the lanes. */
  bars?: [number, number];
  /** Bus stop zone in the kerb lane. */
  bay?: [number, number];
  /** Kerb paint [s0, s1, left code, right code]; -1 keeps the street's own. */
  kerb?: [number, number, number, number];
}

const T = 'through', DOUBLE = 1, WHITE = 2, ZIG2 = 4;

export const PLACES: Place[] = [
  // ---- marina-night
  { track: 'marina-night', ref: 'kartaview-1881364953, kartaview-1881373529', solid: [0, 130] },
  { track: 'marina-night', ref: 'kartaview-1881529545, kartaview-1881374137', rows: [[192, ['', T, T, 'through+right']]], broken: [131, 260], kerb: [170, 216, -1, DOUBLE] },
  { track: 'marina-night', ref: 'mapillary-1483854833213515, mapillary-1673553144515931', broken: [640, 715], kerb: [660, 715, ZIG2, 0] },
  { track: 'marina-night', ref: 'mapillary-1159997216741420', rows: [[726, ['BUS']]] },
  { track: 'marina-night', ref: 'mapillary-4756026368005637', stop: 1076, kerb: [1070, 1237, -1, WHITE] },
  { track: 'marina-night', ref: 'kartaview-1881574265', kerb: [2795, 3017, ZIG2, -1] },
  { track: 'marina-night', ref: 'kartaview-1881575305', rows: [[3490, ['SLOW', 'SLOW', 'SLOW']]] },
  { track: 'marina-night', ref: 'kartaview-1881449241', through: [3930, 3962], rows: [[3968, ['right', 'right']]] },
  { track: 'marina-night', ref: 'kartaview-1881369577-f201', rows: [[4125, [T, T]]] },
  { track: 'marina-night', ref: 'kartaview-1881528217-f272', broken: [4250, 4349] },
  // ---- river-run
  { track: 'river-run', ref: 'kartaview-1877571785', rows: [[90, ['left', 'left+through', T, T]]], junction: [95, 109, 0, 4], kerb: [70, 105, 0, -1] },
  // The zebra ahead of these is in the LTA survey and in kartaview-1877555449-f299.
  { track: 'river-run', ref: 'kartaview-1877555369-f299, kartaview-1877720345-f299', bars: [444, 451], rows: [[455, ['X-ING', 'X-ING']], [462, ['AHEAD', 'AHEAD']]] },
  { track: 'river-run', ref: 'kartaview-1877720409-f299', rows: [[490, ['left', 'left']]] },
  { track: 'river-run', ref: 'kartaview-1877563577', rows: [[720, [T, T, T]]] },
  // ---- skyline-glide
  { track: 'skyline-glide', ref: 'mapillary-904775302037809', bare: [290, 345] },
  { track: 'skyline-glide', ref: 'kartaview-1881323417', rows: [[1634, ['left+through', T, T]]] },
  { track: 'skyline-glide', ref: 'mapillary-1107312586462642', dashes: [4340, 4373] },
];
