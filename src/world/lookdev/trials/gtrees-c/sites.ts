// Where the hero garden trees stand on supertree-loop. Each takes the place of the kit tree standing there.
// Between them the authored palm stands keep their ground.
import type { Form } from './grow';

export interface Site { x: number; y: number; z: number; form: Form; h: number; w: number; /** Strength of its uplights; 0 leaves it dim. */ light: number; seed?: number; /** Lopsidedness of the crown, 0 to 1. */ uneven?: number; /** Share of the crown held back from the path. */ trim?: number; /** Scale on the light reaching the lobes outside the main beam. */ other?: number }

type Shape = Pick<Site, 'uneven' | 'trim' | 'other'>;
const S = (x: number, y: number, z: number, form: Form, h: number, w: number, light: number, seed: number, shape?: Shape): Site => ({ x, y, z, form, h, w, light, seed, ...shape });

export const SITES: Site[] = [
  // Cloud Forest turn and the east garden path.
  S(1529.19, 6.78, -121.14, 'tembusu', 12.4, 11.8, 1, 0), // s 274
  S(1513.86, 4.00, -93.02, 'almond', 12.8, 13.4, 0.7, 1), // s 287
  S(1549.50, 6.21, -70.48, 'rain', 13.4, 18.1, 1, 2), // s 317
  S(1535.00, 6.28, -45.91, 'angsana', 13.5, 15.0, 1, 3), // s 338
  // Held back from the path so the Golden Garden supertrees stay in view.
  S(1508.07, 4.26, -22.68, 'angsana', 11.5, 13.0, 1, 4, { trim: 0.4 }), // s 366
  // Narrower and a little lower, so their crowns stay below the main grove's supertrees.
  S(1464.09, 4.43, -18.66, 'angsana', 12.6, 12.5, 1, 7, { trim: 0.45 }), // s 405
  S(1441.00, 4.00, -11.00, 'rain', 12.5, 14.0, 1.1, 61, { trim: 0.5 }), // s 428
  S(1436.84, 4.73, -44.50, 'angsana', 13.0, 14.0, 0.9, 12, { uneven: 0.5, other: 0.4 }), // s 430
];
