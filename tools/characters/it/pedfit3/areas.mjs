// Places measured for seats, open paving and the relief of the drawn ground. `box` is [x0, z0, x1, z1].
// `kept` areas take their seats and paving from ../pedfit2/seats.py. `deck` follows the deck of that landmark's bridge.
// `relief` areas only record how the drawn ground differs from the crowd's map.
import { AREAS as KEPT } from '../pedfit2/areas.mjs';

export const MORE = [
  { id: 'artscience', box: [610, -430, 790, -190] },
  { id: 'flyer', box: [1040, -750, 1230, -620] },
  { id: 'jubilee', box: [138, -655, 202, -452], deck: 'jubilee-bridge' },
  { id: 'waterfront', box: [60, -360, 180, -215] },
  { id: 'clifford', box: [20, -125, 110, 10] },
  { id: 'empress', box: [-260, -620, -20, -390] },
  { id: 'gallery', box: [-240, -890, -80, -690] },
  { id: 'market', box: [-345, -330, -240, -20] },
  { id: 'northboat', box: [-640, -720, -420, -560] },
  { id: 'robertson', box: [-1500, -850, -1200, -680] },
  { id: 'espwest', box: [195, -830, 270, -650] },
  { id: 'baysouth', box: [380, 40, 500, 200], relief: true },
];
export const AREAS = [...KEPT.map((a) => ({ ...a, kept: true })), ...MORE];
