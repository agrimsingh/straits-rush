/**
 * Further roadside trees missing from the race routes, from the corridor planting survey (segment ids in the comments)
 * and street photos. Authored streetscapes own the ground here, so every trunk is set by hand.
 */
import type { SpeciesId } from '../../core/catalog';
import type { Row, Stretch } from '../types';

const one = (s: number, side: 1 | -1, e: number, sp: SpeciesId, h: number, crown: number, lift: number): Row =>
  ({ s0: s, s1: s, side, e: [e, e], species: [sp], h: [h, h], crown: [crown, crown], gap: 10, fixed: true, tarmac: true, lift });

// rr-05, Eu Tong Sen Street. Three spreading trees rise from the hedge before the footbridge, clear of the flags.
const euTongSen: Stretch = {
  id: 'eutongsen',
  rows: [one(585, 1, 2.7, 'tembusu', 15, 11, 0.15), one(596, 1, 2.7, 'yellow-flame', 14.5, 11.5, 0.15), one(606.5, 1, 2.7, 'tembusu', 14, 10, 0.15)],
};

// rr-07, Merchant Road. Angsana close the row on the right, either side of the tree already standing at s 790.
const merchant: Stretch = {
  id: 'merchant',
  rows: [one(776, -1, 5, 'angsana', 16.5, 14, 0.1), one(804, -1, 5.5, 'angsana', 15.5, 13, 0.1)],
};

// cs-01, Cross Street at Telok Ayer station. Two rounded trees stand in the bed before the linkway and four fill gaps
// in the row opposite, between the street lamps.
const station: Stretch = {
  id: 'telok',
  rows: [
    { ...one(34.5, 1, 1, 'mahogany', 12, 9, 0.3), variant: 0, heading: 0 },
    { ...one(41, 1, 1, 'tembusu', 11, 8, 0.3), variant: 0, heading: 1 },
    one(37.5, -1, 1, 'hopea', 13.5, 9, 0.3), one(54, -1, 1, 'hopea', 14, 9.5, 0.3),
    one(96.5, -1, 1, 'hopea', 13, 8.5, 0.3), one(114, -1, 1, 'hopea', 13.5, 9, 0.3),
  ],
};

export const MORE: Record<string, Stretch[]> = {
  'river-run': [euTongSen, merchant],
  'chinatown-sprint': [station],
};
