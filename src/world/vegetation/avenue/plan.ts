/**
 * Rows and beds per track, from the corridor planting survey (segment ids in the comments) and street photos.
 * Metres along the live route; `e` is measured outward from the barrier.
 */
import type { SpeciesId } from '../core/catalog';
import type { Band, Bed, Range, Row, Stretch } from './types';

type Opts = Partial<Band>;

const row = (s0: number, s1: number, side: 1 | -1, e: Range, species: SpeciesId[], h: Range, crown: Range, gap: number, o: Partial<Row> = {}): Row =>
  ({ s0, s1, side, e, species, h, crown, gap, ...o });
const one = (s: number, side: 1 | -1, e: Range, sp: SpeciesId, h: number, crown: number, o: Partial<Row> = {}): Row => row(s, s, side, e, [sp], [h, h], [crown, crown], 10, o);
const bed = (s0: number, s1: number, side: 1 | -1, e: Range, kind: Bed['kind'], h: number, depth: number, o: Partial<Bed> = {}): Bed =>
  ({ s0, s1, side, e, kind, h, depth, keep: 0.6, ...o });

/** Forecourts that landmark masks emptied and that mapped carriageway crosses. */
const OPEN: Opts = { claim: true, tarmac: true };
const NEAR: Partial<Row> = { ...OPEN, through: true, keep: 1.5, wall: 0.12 };
const LOW: Partial<Bed> = { ...OPEN, through: true, least: 2 };
const IN_BED: Partial<Row> = { fixed: true, lift: 0.3 };

export const PLANS: Record<string, Stretch[]> = {
  'river-run': [
    {
      // rr-09, South Canal Road. A clipped hedge runs before the OCBC steps, set back behind the onlookers on the corner
      // up to s 1982. Mature trees flank the portal and fill the gap past the tower, beyond the gantry.
      id: 'canal',
      rows: [
        one(1971, 1, [7.5, 7.5], 'yellow-flame', 12, 9.5, { ...NEAR, fixed: true }),
        one(2001, 1, [1.8, 2.8], 'yellow-flame', 14.5, 11.5, NEAR),
        one(2019, 1, [2.4, 3.6], 'mahogany', 15, 11, NEAR),
        one(2029, 1, [2.8, 3.8], 'yellow-flame', 14, 11, NEAR),
        row(2000, 2084, -1, [5, 12], ['hopea', 'sterculia'], [10, 12], [6.5, 8], 7, { clear: 0.7 }),
      ],
      beds: [
        bed(1958, 1984, 1, [5.2, 8], 'tall', 1.7, 2.2, LOW),
        bed(1986, 2006, 1, [0.8, 5], 'tall', 1.6, 2.2, LOW),
        bed(2006, 2056, 1, [0.8, 5], 'kerb', 1.4, 2.6, LOW),
      ],
    },
  ],
  'chinatown-sprint': [
    {
      // cs-02, Cross Street. The fitted streetscape owns the beds, so trunks rise out of them. The service block at
      // s 176–199 stands against the edge and a linkway runs behind the hedge before it. Past Amoy Street the darker
      // hopea fills the gaps between street lamps.
      id: 'cross',
      rows: [
        row(157, 169, 1, [1.1, 1.1], ['sterculia', 'hopea'], [11, 12.5], [6.5, 8], 6, { ...IN_BED, loose: 0.08 }),
        one(173.5, 1, [1.1, 1.1], 'hopea', 12, 8, IN_BED),
        one(173, -1, [5.2, 5.2], 'hopea', 12.5, 8, { fixed: true, lift: 0.25 }),
        row(214, 278, 1, [2.4, 6], ['hopea'], [11, 13], [7, 8.5], 6, { clear: 0.8, lamp: 4 }),
        row(212, 274, -1, [1.9, 3.4], ['hopea'], [11.5, 13], [7, 8.5], 5, { keep: 1.6, wall: 0.12, tarmac: true, loose: 0.15, clear: 1, lamp: 5 }),
      ],
    },
  ],
  'skyline-glide': [
    {
      // sg-05, Straits View beside Marina One: hedge and beds between kerb and podium, tall enough to show over the
      // barrier, with young trees above.
      id: 'straits',
      rows: [row(612, 744, -1, [1.8, 4], ['young-street-tree', 'hopea', 'sterculia'], [8.5, 10], [5, 6.2], 11, { ...OPEN, keep: 1.5, wall: 0.18, loose: 0.2 })],
      beds: [bed(596, 748, -1, [0.8, 5], 'podium', 1.3, 4.4, OPEN)],
    },
  ],
};
