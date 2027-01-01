// Republic Plaza layout. Origin at the centre of Tower I, with its axis faces on local X and Z.
import { siteFrame, turn, type P2 } from '../uob-plaza/shared-plan';

export const FRAME = siteFrame(-231.6, 0.6, -1.9);
export const H = 280, A = 23, HPOD = 43, H2 = 96;
/** Half-width of an octagon with axis half-size a and diagonal distance d. */
export const half = (a: number, d: number) => d * Math.SQRT2 - a;
/** Octagon: axis faces at distance a, diagonal faces at distance d. */
export function octa(a: number, d: number): P2[] {
  const k = half(a, d);
  return [[k, -a], [-k, -a], [-a, -k], [-a, k], [-k, a], [k, a], [a, k], [a, -k]];
}

export const D0 = 28.3, D1 = 22, D2 = 19;
export const Y_LOW = 84, Y_MID = 108, Y_MIDTOP = 180, Y_TOP = 188, Y_SHOULDER = 264, Y_CAP = 268;
export const T0 = octa(A, D0), T1 = octa(A, D1), T2 = octa(A, D2);

/** Glass ziggurat: [axis half-size, diagonal distance, top]. */
export const CROWN: [number, number, number][] = [[20.4, 15.6, Y_CAP], [19.8, 15.1, 271.5], [18.3, 13.9, 275], [16.6, 12.7, H]];
export const DECK = octa(CROWN[3][0], CROWN[3][1]);

export const SITE: P2[] = [[-59.4, -38.1], [-25.6, -34.9], [-31.7, 28], [27.1, 34], [33.4, -27], [13, -29.1], [16.7, -64.7], [-56.1, -72.2]];

/** Tower II and the podium sit on the street grid, turned 5.4 degrees from Tower I. */
export const GRID_ROT = (-5.4 * Math.PI) / 180, G2: P2 = [-40.9, -53.6];
export const grid = (r: readonly P2[]): P2[] => turn(r, GRID_ROT, G2[0], G2[1]);
const S = 17;
function chamfer(s: number, c0: number, c1: number): P2[] {
  return [[-s + c0, -s], [-s, -s + c0], [-s, s - c1], [-s + c1, s], [s - c0, s], [s, s - c0], [s, -s + c1], [s - c1, -s]];
}
export const T_II = grid(chamfer(S, 8, 2.5));
export const T_II_TOP = grid(chamfer(S - 3, 7, 2));
/** Ten-storey podium along Malacca Street and its link to Tower I. */
export const PODIUM = grid([[-17, -17], [-17, 17], [55.8, 17], [55.8, -17]]);
/** Lower glazed link wrapping the north foot of Tower I. */
export const LINK: P2[] = [[-27, -42], [-27, -14], [8, -14], [14, -20], [14, -26], [10, -30], [10, -40]];
export const HLINK = 28;
export const NORTH_DOOR = -2;
