// What each stretch of Maxwell Road carries beside the kerb, read off the photographs matched to it.
// Side 1 is left. `e` is metres behind the barrier line.

export type Rim = 'kerb' | 'retain' | 'seat' | 'tall' | 'tallseat';

export interface Zone {
  side: 1 | -1; s0: number; s1: number;
  /** Edge of the kerbside strip, its depth and the height of its planting. */
  rim: Rim; strip: number; low: number;
  /** Drifts of the kerbside strip, one per `len` metres. `.` leaves a gap. */
  front: string[]; len: number;
  /** Drifts of the bed behind the onlookers, its depth and height. Empty leaves the ground as it is. */
  back: string[]; depth: number; high: number;
  /** Accents set in the back bed. */
  accents: string[];
  /** Steps of clipped hedge rising behind the back bed. */
  steps?: number;
  /** Edge of the back bed. */
  backRim?: Rim;
  /** How far the back bed is raised behind the onlookers. */
  rise?: number;
  /** Open railing before the onlookers. */
  rail?: boolean;
}

const z = (side: 1 | -1, s0: number, s1: number, o: Partial<Zone>): Zone => ({
  side, s0, s1, rim: 'kerb', strip: 1.25, low: 0.55, front: ['hg'], len: 4, back: [], depth: 2.2, high: 0.8, accents: [], rail: true, ...o,
});

export const ZONES: Zone[] = [
  // Before the URA Centre: blocks of clipped hedge, dark red shrubs and red flowers.
  z(1, 1200, 1268, { front: ['hg', 'dr', 'hg', 'di', 'dg', 'dr'], back: ['dg', 'dr', 'hg', 'di'], depth: 1.6, high: 0.9, accents: ['burgundy', 'mound', 'crinum'], rise: 0.3 }),
  // North-west wing of the MND Complex: a mixed bed over a low wall, terraced hedges behind.
  z(1, 1268, 1318, { rim: 'retain', strip: 1.35, low: 0.6, front: ['do', 'db', 'dy', 'do', 'dw', 'dr', 'dg'], len: 3, back: ['dy', 'do', 'db', 'dg'], depth: 2.4, high: 0.8, accents: ['canna', 'burgundy', 'heli', 'bushg'], steps: 2, backRim: 'seat', rise: 0.6 }),
  // The entrance porch stays open behind a low bed.
  z(1, 1318, 1344, { rim: 'retain', front: ['dw', 'do', 'dg', 'dy'], len: 3, back: ['dg', 'dw'], depth: 1.2, high: 0.7, accents: ['canna'], backRim: 'seat', rise: 0.4 }),
  // South-east wing.
  z(1, 1344, 1378, { rim: 'retain', strip: 1.35, low: 0.6, front: ['do', 'dg', 'do', 'dr', 'dy', 'do'], len: 3, back: ['dy', 'dg', 'do'], depth: 1.8, high: 0.8, accents: ['canna', 'burgundy', 'bushg'], steps: 1, backRim: 'seat', rise: 0.6 }),
  // Open ground before the park cut, with the tall palms.
  z(1, 1378, 1412, { rim: 'retain', strip: 1.35, low: 0.6, front: ['hg', 'dy', 'di', 'hg', 'db', 'dy'], len: 3.5, back: ['dg', 'dy', 'di', 'db'], depth: 3.4, high: 0.95, accents: ['bush', 'bushg', 'lady', 'burgundy', 'crinum'], backRim: 'seat', rise: 0.45 }),
  // Telok Ayer Park: loose shrubs over grass, turning to yellow-green hedge at the turn.
  z(1, 1436, 1482, { front: ['dg', 'dy', 'dg', 'db', 'dw', 'dg'], len: 3.5, back: ['dg', 'dy', 'db', 'dg', 'dw'], depth: 3.2, high: 1.0, rise: 0.35, accents: ['bush', 'bushg', 'mound', 'crinum', 'lady'], backRim: 'kerb' }),
  z(1, 1482, 1500, { front: ['hy', 'hy', 'hg'], back: ['hy', 'dg', 'hy'], depth: 2.6, high: 0.85, rise: 0.25, accents: ['bushg', 'bush'], backRim: 'kerb' }),

  // Opposite the URA Centre: a narrow strip of loose shrubs.
  z(-1, 1200, 1260, { strip: 1.15, low: 0.5, front: ['dg', 'hg', 'dg', 'dy'], back: ['dg', 'dw'], depth: 1.2, high: 0.65, accents: ['crinum', 'mound'] }),
  // The mouth of Peck Seah Street.
  z(-1, 1260, 1284, { strip: 1.15, low: 0.38, front: ['dg', 'db', 'dg', 'dw'], len: 3 }),
  // Under the angsana before Maxwell Chambers Suites: loose shrubs in patches.
  z(-1, 1284, 1434, { strip: 1.2, low: 0.5, front: ['dg', 'db', 'dg', 'dw', 'dg', 'dy'], len: 3.5, back: ['dg', '.', 'db', 'dg', '.'], depth: 1.5, high: 0.7, accents: ['crinum', 'fern', 'mound', 'lily'] }),
  // The hedged median, moved out to the edge of the widened track.
  z(-1, 1434, 1500, { strip: 1.25, low: 0.6, front: ['hg', 'ht', 'hg', 'hg', 'ht'], len: 6, back: ['hg', 'ht'], depth: 1.2, high: 0.75, backRim: 'kerb' }),
];

/** Tall palms before the park cut: [s, e, scale]. */
export const PALMS: [number, number, number][] = [[1398.5, 6.2, 1.25], [1402.5, 8.4, 1.45], [1405.5, 6.6, 1.3]];

export const RIMS: Record<Rim, { h: number; w: number; len: number }> = {
  kerb: { h: 0.2, w: 0.28, len: 2 }, retain: { h: 0.3, w: 0.3, len: 2.4 }, seat: { h: 0.48, w: 0.5, len: 2.4 },
  tall: { h: 1.2, w: 0.3, len: 2.4 }, tallseat: { h: 1.2, w: 0.5, len: 2.4 },
};

/** Distant stand-ins of the single plants. */
export const FAR: Record<string, [string, number]> = {
  grass: ['f_grass', 1], lily: ['f_grass', 1.2], lilygold: ['f_grassg', 1.2], cordyline: ['f_ti', 1], burgundy: ['f_burg', 1],
  fern: ['f_fern', 1], philo: ['f_broad', 1], alo: ['f_alo', 1], heli: ['f_heli', 1], canna: ['f_canna', 1], crinum: ['f_crinum', 1],
  drift: ['f_grass', 1.1], mound: ['f_mound', 1], bush: ['f_bush', 1], bushg: ['f_bushg', 1], lady: ['f_lady', 1], palm: ['f_palm', 1],
};
