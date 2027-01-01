// Plan and heights of 228-234 South Bridge Road.
import { F } from './kit';

/** Bay edges from the Pagoda Street corner to the mosque. */
export const U = [0, 3.7, 8.75, 13.8, 18.89];
export const WINW = [1.5, 2.9, 2.9, 2.7];
export const ROWS: [number, number][] = [[5.5, 8.0], [9.3, 11.8]];
export const OPEN = 3.7, SILL = 5.4, TOP = 12.6, ARC = 2.4, REC = -0.5;
export const mid = (i: number) => (U[i] + U[i + 1]) / 2;

export const GLEN = 18.8, GTOP = 16.0;
export const GPROF: [number, number][] = [[0, 13.5], [1.2, 13.5], [7.6, 16.0], [14.0, 13.2], [18.8, 12.4]];

/** Blank gable wall over the mosque forecourt; s runs back from the street. */
export const GABLE = F(18.89, 0, 17.78, -18.77);
export const CHAMFER = F(-3.23, -5.77, 0, 0);
export const PAGODA = F(-4.03, -24.62, -3.23, -5.77);
