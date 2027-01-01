// One Raffles Place layout. Origin at the north-west corner of Tower 1; +X runs along its north face.
import { siteFrame, type P2 } from '../uob-plaza/shared-plan';

export const FRAME = siteFrame(-231, -206.2, 5);
export const H1 = 280, HLOW = 215, HBASE = 24, HPOD = 20;

/** High north-west triangle and lower south-east triangle of Tower 1. */
export const T1: P2[] = [[0, 0], [0, 41], [41.5, 0]];
export const T1LOW: P2[] = [[0, 41], [29.5, 41], [29.5, 11.86]];
export const T1FOOT: P2[] = [[0, 4], [0, 30], [11, 38], [22.5, 38], [22.5, 19], [29.5, 11.86], [41.5, 0], [34, 0], [34, 6], [12, 6], [12, 0], [4, 0]];
/** Roof garden trees: [x, z] on the high and low roofs, clear of the take-off run along x = 6. */
export const ROOF_TREES: P2[] = [[14, 3], [21, 3], [28, 3.2], [13.5, 12], [13.5, 22], [21, 16], [4, 33.5]];
export const LOW_TREES: P2[] = [[27, 22], [27, 28], [27, 34], [26, 38.5], [20, 38.5], [14, 38.5], [22, 32]];
/** Corner pier under the lower triangle. */
export const T1PIER: P2[] = [[25.5, 41], [29.5, 41], [29.5, 36.5], [25.5, 36.5]];

/** Tower 2 square, split along the NE–SW diagonal. */
export const SQ = { x0: -46, x1: 0, z0: -6, z1: 37 };
export const NE: P2 = [SQ.x1, SQ.z0], NW: P2 = [SQ.x0, SQ.z0], SW: P2 = [SQ.x0, SQ.z1], SE: P2 = [SQ.x1, SQ.z1];
export const T2SQ: P2[] = [NW, SW, SE, NE];
export const T2A: P2[] = [NE, SW, SE]; // taller half
export const T2B: P2[] = [NE, NW, SW];
/** 0 at the NE corner, 1 at the SW corner. */
export const along = (x: number, z: number) => ((NE[0] - x) * 46 + (z - NE[1]) * 43) / (46 * 46 + 43 * 43);
export const roofA = (x: number, z: number) => 209 - 37 * along(x, z);
export const roofB = (x: number, z: number) => 150 + 22 * along(x, z);

export const POD: P2[] = [[0, 41], [0, 85], [14.2, 85], [14.2, 117.4], [42, 117.4], [42, 38], [37, 32], [29.5, 32], [29.5, 41]];
