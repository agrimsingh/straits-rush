// Plan positions in metres along the row (see ROW in kit.ts) and heights above ground.
// The OSM outline of 209 is a 4 m sliver; the real corner house has a full front bay and a chamfer,
// so it reaches 2.2 m into the side passage and 1.0 m into the 211 lot.
export const C0 = -6.2, C1 = 1.0, CH = 2.3;
export const B0 = C1, B1 = 18.15, BW = (B1 - B0) / 4;
export const U = [18.15, 22.73, 27.31, 31.8, 36.3];
export const BACK = -25.3;
export const ARC = 2.4;

export const H209 = { open: 3.55, f2: 4.9, f3: 8.85, eave: 12.75, top: 13.8 };
export const HB = { open: 3.75, top: 10.7 };
/** 219, 221, 223, 225: arcade head, wall top. */
export const HU = [{ open: 3.35, top: 7.25 }, { open: 3.25, top: 6.95 }, { open: 3.6, top: 9.5 }, { open: 3.5, top: 10.0 }];
