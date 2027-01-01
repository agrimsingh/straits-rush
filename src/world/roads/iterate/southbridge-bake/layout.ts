// What stands beside South Bridge Road and Robinson Road, from the corridor survey and street photos. Pure data.

export const TRACK = 'chinatown-sprint';
export const SPANS: [number, number][] = [[440, 690], [1860, 2040]];

type XZ = [number, number];
const unit = (x: number, z: number): XZ => { const l = Math.hypot(x, z); return [x / l, z / l]; };

/** Front of the row 247-265 at the party wall of No. 263; model z runs toward the road. */
const U247 = unit(-24.5, 42.6);
export const STOP_A = { x: -835.4 + U247[0] * 39.4, z: 61.8 + U247[1] * 39.4, ax: U247[0], az: U247[1] };

/** Route metre where the canopy of stop 03071 starts, and its length. */
export const STOP_B = 1964, STOP_B_LEN = 18;

/** Street front of the temple's south wing, from its upstream end; model z runs into the wall. */
const rot = (x: number, z: number, r: number): XZ => [x * Math.cos(r) + z * Math.sin(r), -x * Math.sin(r) + z * Math.cos(r)];
const wing = (u: number): XZ => { const [x, z] = rot(u, 0.3, 2.744428), [a, b] = rot(x - 10.25, z - 1.78, 1.447545); return [-846.37 + a, 41.91 + b]; };
const W0 = wing(0), W1 = wing(27.9), WD = unit(W1[0] - W0[0], W1[1] - W0[1]);
export const TAXI = { x: W0[0], z: W0[1], ax: WD[0], az: WD[1] };

/** Footprint kept clear of people: half length along x, half depth, and offset along x. */
export const ROOM: Record<string, [number, number, number?]> = {
  bollard: [0.35, 0.35], granite: [0.45, 0.45], bandpost: [0.35, 0.35], cones: [3.6, 0.4, 3.3],
  wheelie: [0.55, 0.5], wheelies: [0.95, 0.5, 0.37], cabinet: [0.8, 0.55], cabinets: [1.25, 0.6],
  bistro: [0.9, 0.45],
};

/** [model, a, side, metres behind the kerb, turn in radians]. */
export type Item = [string, number, 1 | -1, number, number?];

export const SOUTHBRIDGE: Item[] = [
  // Cross Street junction: signals and granite bollards.
  ['armL', 7.6, 1, 0.3, 0.3],
  ['granite', 1.2, 1, 1.6], ['granite', 4.6, 1, 0.5],
  ['sigR0', 7.5, -1, 1.0, -0.2],
  ['granite', 4.5, -1, 0.9], ['granite', 6.0, -1, 0.9], ['granite', 9.5, -1, 0.9], ['granite', 11.5, -1, 0.9], ['granite', 14.5, -1, 0.9],
  ['bin', 16.5, -1, 1.2], ['menu', 21.5, -1, 1.6], ['pot0', 23, -1, 1.8],
  // Mosque Street and the row from No. 209.
  ['st2', 28.6, -1, 0.9],
  ['oneway', 39.6, -1, 0.5], ['noped', 43.5, 1, 0.7], ['noped', 45.8, -1, 0.6],
  ['pot0', 44.8, 1, 1.4], ['wheelies', 37.5, 1, 1.3], ['menu', 41.8, 1, 1.3], ['hydrant', 51.5, 1, 0.8],
  ['wheelie', 55, 1, 1.2], ['pot1', 60.5, 1, 1.1], ['menu2', 62.5, 1, 1.1], ['wheelies', 67.5, 1, 1.0], ['pot2', 69.8, 1, 1.0],
  ['bin', 61, -1, 1.0], ['pot1', 80, -1, 1.3], ['wheelie', 84.5, -1, 1.2],
  // Mohamed Ali Lane.
  ['noentry6', 78.9, 1, 0.45, 0.3],
  // Past the Heritage Collection and the mouth of Pagoda Street.
  ['menu', 90.2, 1, 0.4], ['wheelie', 95.5, 1, 0.42], ['pot1', 97.2, 1, 0.4], ['menu2', 100.6, 1, 0.45], ['wheelie', 102.6, 1, 0.45],
  ['bistro', 110.5, 1, 0.6], ['bistro', 117.5, 1, 0.6], ['bistro', 120.5, 1, 0.6],
  ['st3', 93.4, -1, 0.8], ['cabinet', 92.6, -1, 4.5],
  ['bandpost', 95.2, -1, 1.5], ['bandpost', 96.7, -1, 1.5], ['bandpost', 98.2, -1, 1.5], ['bandpost', 99.7, -1, 1.5], ['bandpost', 101.2, -1, 1.5],
  ['noentry3', 103.6, -1, 0.7, -0.25], ['hydrant', 106, -1, 1.2], ['bin', 110.6, -1, 1.6], ['binb', 111.3, -1, 1.9],
  ['cones', 117.5, -1, 0.55],
  ['wheelie', 123.8, 1, 0.6], ['pot0', 127.6, 1, 0.6], ['pot2', 133.4, 1, 0.65], ['menu', 137.2, 1, 0.6], ['wheelie', 142.9, 1, 0.7],
  ['hydrant', 150.5, 1, 0.7], ['pot1', 153.2, 1, 0.75], ['bistro', 161.2, 1, 1.0], ['wheelie', 163.8, 1, 0.9],
  // Temple Street and the row from No. 252.
  ['stopsign', 155.6, -1, 1.6, -1.2], ['noentry4', 165.4, -1, 0.8, -0.25],
  ['wheelies', 169, -1, 2.6], ['menu', 171.5, -1, 2.4], ['noped', 175, -1, 0.8], ['pot0', 177, -1, 2.8], ['bin', 182, -1, 1.2],
  ['wheelie', 187.3, -1, 2.8], ['pot2', 191.5, -1, 2.8], ['menu2', 195, -1, 2.6], ['hydrant', 198, -1, 1.2],
  // Past the bus stop to the crossing at Smith Street.
  ['cabinet', 180.6, 1, 1.0, Math.PI], ['wheelie', 182.6, 1, 1.0], ['pot1', 187, 1, 1.0],
  ['armL', 189.5, 1, 0.5, 0.15], ['sigR', 193.5, -1, 0.8, -0.3],
  ['cabinets', 191.8, 1, 0.8, Math.PI], ['turnright', 200, 1, 1.2, -0.3], ['cabinet', 205.5, 1, 1.3, Math.PI], ['poi', 209.5, 1, 1.2, -0.5],
  ['armL', 213, 1, 1.2, -0.6],
];

/** Where the festival arch stands: a, d of its left column, span, and the lantern row it replaces. */
export const ARCH = { a: 26.2, d: 1.2, span: 17.4, row: 25 };

/** [model, s, side, metres outside the edge, turn]. */
export const ROBINSON: Item[] = [
  ['hydrant', 1868, 1, 1.0], ['noped', 1877.5, 1, 1.0], ['noped', 1879, -1, 1.0],
  ['lane', 1890, 1, 1.0], ['binb', 1899, -1, 1.8], ['bin', 1884, -1, 1.6],
  ['scramble', 1939, 1, 1.0], ['binb', 1940.4, 1, 1.9], ['bint', 1941.1, 1, 1.95],
  ['bollard', 1985.5, 1, 0.8], ['bollard', 1988.8, 1, 0.8], ['bollard', 1992.3, 1, 0.8], ['bollard', 1995.5, 1, 0.8],
  ['mrt', 1990.5, 1, 1.0], ['lane', 2001, 1, 1.0], ['binb', 1984.6, 1, 1.8],
  ['timing', 2011.5, 1, 1.6], ['sigT', 2016.5, 1, 2.2], ['sigTR', 2015, -1, 1.2],
  ['cabinet', 2018.5, 1, 4.5, Math.PI], ['bollard', 2013.5, 1, 1.2], ['bollard', 2014.8, 1, 1.4],
];

/** Walled beds on the left verge: [model, s0, s1, front, depth]. */
export const BEDS: [string, number, number, number, number][] = [
  ['run0', 1860.3, 1867, 0.55, 1.15], ['run1', 1869, 1876.8, 0.55, 1.15], ['run0', 1880, 1889.2, 0.55, 1.15], ['run1', 1890.8, 1906.5, 0.55, 1.15],
  ['run0', 1996.3, 2000.4, 0.5, 0.95], ['run1', 2001.6, 2004.4, 0.5, 0.95], ['run0', 2005.6, 2010.8, 0.5, 0.95],
];
/** Driveway of 80 Robinson, where the surveyed bollards stand. */
export const DRIVE: [number, number] = [1984, 1996.3];

/** Surveyed signals beyond the Boon Tat Street corner: [model, x, z]. */
export const FAR_SIGNALS: [string, number, number][] = [['sigL', -369.8, 286.9], ['sigLr', -346.9, 285.7]];

/** How the event barrier meets the furniture at (s, side): 'open' gives way to bollards, 'bare' drops its banner. */
export type Edge = 'open' | 'bare' | null;
export function edgeAt(open: boolean, s: number, side: number): Edge {
  if (side < 0) return null;
  if (s > 626.5 && s < 638.5) return open ? 'open' : 'bare';
  if (s > STOP_B - 1 && s < STOP_B + STOP_B_LEN + 1) return open ? 'open' : 'bare';
  if (s > 1960 && s < 2008) return 'bare';
  return null;
}
