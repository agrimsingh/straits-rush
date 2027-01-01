// McCallum Street and Robinson Road on chinatown-sprint. Pure data, safe in Node.

export const SYSTEM = 'lookdev-stretch-robinson';
export const TRACK = 'chinatown-sprint';
export const S0 = 1740, S1 = 2040;
/** Our carriageway ends where the route leaves Robinson Road for the paved Lau Pa Sat forecourt. */
export const ROAD_END = 2018;

/** Straight sections in route metres. */
export const MCC = [1766, 1820] as const;
export const ROB = [1848, 2014] as const;
/** Bus bay of stop 03071 (Opp So Sofitel). */
export const BAY = [1958, 1984] as const;
/** Stop line before the Boon Tat Street junction. */
export const STOP = 2012;
/** Five lanes on Robinson Road, the leftmost a full-day bus lane. */
export const LANES = 5;

/** Lamp columns, route s and side, from the surveyed positions moved to the nearest kerb. */
export const LAMPS: [number, number][] = [[1764, -1], [1799, -1], [1824, -1], [1846, 1], [1879, 1], [1911, 1], [1943, 1], [1974, 1], [2005, 1]];

/** Runs of footway beside the route: [s0, s1, side, verge width]. Elsewhere the route crosses open junction. */
export const WALKS: [number, number, number, number][] = [
  [1768, 1789, 1, 1.4], [1801, 1846, 1, 0], [1846, 1907, 1, 1.4], [1907, 1984, 1, 0], [1984, 2014, 1, 1.1],
  [1740, 1785, -1, 0], [1799, 1823, -1, 0], [1849, 1914, -1, 0], [1963, 2018, -1, 0],
];
