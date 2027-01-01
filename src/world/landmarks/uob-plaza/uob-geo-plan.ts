// Remeasured massing of UOB Plaza, in the frame of plan.ts.
// Storey and bay counts from commons-137279416, commons-59219332, commons-174423607 and the OSM parts.
import { diamond, four, octo, square, union, type P2 } from './shared-plan';

// ---- Plaza One: 4 m storeys ----
export const F1 = 4;
/** lobby head, top of the two-storey base, foot of the fins, double-height row, bay top, three setbacks, crown deck. */
export const G1 = { lobby: 13, base: 24, fin: 128, tall: 156, bay: 172, s1: 216, d1: 244, s2: 256, deck: 264 };
export const Q1 = { s1: 16.5, d1: 23.3, s2: 14.3, d3: 20.4 };
/** Half-octagon bay on the +X side: five windows across the front. */
export const BAY1 = { front: 21.5, half: 7.4, flare: 10, at: 18.9, root: 9.2 };
const head: P2[] = [[Q1.s1 - 1, -BAY1.root + 0.4], [Q1.s1 - 1, BAY1.root - 0.4], [BAY1.at, BAY1.flare], [BAY1.front, BAY1.half], [BAY1.front, -BAY1.half], [BAY1.at, -BAY1.flare]];
export const R1 = {
  bay: union([square(Q1.s1), ...four(head)]),
  s1: union([square(Q1.s1), diamond(Q1.d1)]),
  d1: union([square(Q1.s2), diamond(Q1.d1)]),
  s2: union([square(Q1.s2), diamond(Q1.d3)]),
};

// ---- Plaza Two: 3.7 m storeys ----
export const F2 = 3.7;
const B2 = 25;
export const G2 = { lobby: 9, base: B2, fin: B2 + 18 * F2, tall: B2 + 23 * F2, oct: B2 + 26 * F2, d: 136.4, s: 147.8 };
export const Q2 = { a: 17.9, o: 24.7, d2: 19.4, s3: 11.6, d4: 15.2 };
export const R2 = {
  oct: octo(Q2.a, Q2.o),
  d: union([square(Q2.s3), diamond(Q2.d2)]),
  s: union([square(Q2.s3), diamond(Q2.d4)]),
};

// ---- Podium frontage ----
/** Marks read by the daylight layer on podium stone and on street-level surfaces. */
export const PART = { trim: 1, cap: 2, screen: 3, bow: 4 };
export const MARK = { beam: 1, column: 2 };
/** Depth of the modelled podium skin, setback of the top floor, top of the links, half width of the bowed bay, roof screen. */
export const FRONT = { skin: 0.65, inset: 2.4, link: 22.4, bow: 10, screen: 27.2, screenIn: 5 };
