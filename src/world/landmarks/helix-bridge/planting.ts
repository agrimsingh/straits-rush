// Keep trees and palms out of the drive links and stairs.
import { ORIGIN, RAMPS, range, STAIR_N, STAIR_S, v2r, wayP } from './layout';

export default {
  frame: { origin: ORIGIN, rotationY: 0 },
  clearances: [
    ...RAMPS.map((r) => ({ corridor: range(0, r.len, 5).map((d) => v2r(wayP(r, d))), halfWidth: 8, affects: 'trees' })),
    ...[STAIR_N, STAIR_S].map((fl) => ({ corridor: [v2r(fl[0].a), v2r(fl[fl.length - 1].b)], halfWidth: 6, affects: 'trees' })),
  ],
};
