// What each edge of the south carousel and the Colonial Garden carries, read off the photographs matched to that stretch.

/** Hard edge along the road. */
export type Edge = 'kerb' | 'kerblo' | 'strip' | 'walllo' | 'seatwall' | 'seatwood';
export type Rail = 'inox' | 'pairrail' | 'steelrail';
/** The composed group a stretch of edge holds. */
export type Piece = 'bed' | 'low' | 'bay' | 'seats' | 'island' | 'lady' | 'traveller' | 'sign' | 'way' | 'board' | 'post' | 'palm' | 'oval' | 'frangi' | 'topiary' | 'colonnade' | 'rocks';
export type Zone = 'web' | 'arrival' | 'colonial';

export interface Seg {
  a: number; b: number; piece: Piece; edge: Edge;
  rail?: Rail;
  /** Onlookers in a bay. */
  n?: number;
  /** What the `craft` variant puts here instead. */
  craft?: Partial<Omit<Seg, 'a' | 'b' | 'craft'>>;
}

const seg = (a: number, b: number, piece: Piece, edge: Edge, o: Partial<Seg> = {}): Seg => ({ a, b, piece, edge, ...o });
const bay = (a: number, b: number, n: number, edge: Edge = 'kerb', rail: Rail = 'inox'): Seg => seg(a, b, 'bay', edge, { n, rail, craft: { rail: 'steelrail' } });

/** Runs of edge. Bays stand where the scattered onlookers of this stretch gathered. */
export const RUNS: { side: 1 | -1; segs: Seg[] }[] = [
  {
    side: 1, segs: [
      // Web of Life: a timber railing before flowering shrubs and palms.
      seg(877, 888, 'palm', 'walllo', { rail: 'pairrail', craft: { piece: 'topiary', edge: 'seatwood', rail: undefined } }),
      bay(888, 896, 14, 'walllo', 'pairrail'),
      seg(896, 905, 'way', 'walllo', { rail: 'pairrail', craft: { piece: 'board', edge: 'seatwood', rail: undefined } }),
      // Arrival approach: a pale stone strip and a low seat wall with pebble seats.
      seg(905, 915, 'seats', 'strip', { craft: { piece: 'oval', edge: 'kerblo' } }),
      bay(915, 922, 9, 'walllo', 'inox'),
      seg(922, 933, 'island', 'walllo', { craft: { piece: 'seats', edge: 'strip' } }),
      seg(933, 944, 'lady', 'seatwall', { craft: { piece: 'colonnade', edge: 'seatwood' } }),
      seg(944, 954, 'traveller', 'seatwall', { craft: { piece: 'colonnade', edge: 'seatwood' } }),
      // Between the corner boards people watch behind a rail.
      bay(954, 960, 11, 'walllo', 'inox'),
      seg(960, 964, 'low', 'seatwall'),
      bay(964, 972.5, 11, 'walllo', 'inox'),
      seg(972.5, 976.5, 'low', 'seatwall'),
      bay(976.5, 985.5, 32, 'walllo', 'inox'),
      seg(985.5, 990, 'low', 'seatwall'),
      bay(990, 998.5, 15, 'walllo', 'inox'),
      seg(998.5, 1003, 'low', 'seatwall'),
      bay(1003, 1012.2, 28, 'walllo', 'inox'),
      // Colonial Garden: low pale kerbs and frangipani in raised beds, one group to each bay of the trellis.
      // Marina Bay Sands shows between the trunks on this side, so planting stays low.
      seg(1012.2, 1020.4, 'bed', 'walllo', { craft: { edge: 'seatwood' } }),
      bay(1020.4, 1028.7, 8, 'kerb', 'pairrail'),
      seg(1028.7, 1036.9, 'oval', 'kerb'),
      bay(1036.9, 1045.2, 8, 'kerb', 'pairrail'),
      seg(1045.2, 1053.4, 'sign', 'kerb', { craft: { piece: 'oval', edge: 'kerblo' } }),
      seg(1053.4, 1061.6, 'bed', 'kerb', { craft: { piece: 'sign', edge: 'walllo' } }),
      seg(1061.6, 1069.9, 'oval', 'kerb', { craft: { piece: 'bed', edge: 'seatwood' } }),
      seg(1069.9, 1078.1, 'low', 'kerb'),
    ],
  },
  {
    side: -1, segs: [
      // Wooded bank on the inside of the bend.
      seg(828, 840, 'palm', 'kerb', { rail: 'pairrail', craft: { piece: 'rocks', edge: 'walllo', rail: undefined } }),
      seg(840, 851, 'way', 'kerb', { rail: 'pairrail', craft: { piece: 'board', edge: 'walllo', rail: undefined } }),
      seg(851, 859, 'bed', 'kerb', { rail: 'pairrail', craft: { piece: 'topiary', edge: 'walllo', rail: undefined } }),
      bay(859, 872, 26, 'kerb', 'pairrail'),
      seg(872, 877, 'bed', 'kerb', { rail: 'pairrail', craft: { edge: 'walllo', rail: undefined } }),
      bay(877, 893, 48, 'kerb', 'pairrail'),
    ],
  },
  {
    side: -1, segs: [
      // Arrival approach: planted islands under low kerbs.
      seg(925, 936, 'sign', 'seatwall', { craft: { piece: 'way', edge: 'seatwood' } }),
      seg(936, 947, 'island', 'walllo', { craft: { piece: 'island', edge: 'seatwall' } }),
      seg(947, 957, 'lady', 'kerb', { craft: { piece: 'traveller', edge: 'walllo' } }),
      seg(957, 967, 'way', 'kerb', { craft: { piece: 'oval', edge: 'kerblo' } }),
      seg(967, 977, 'traveller', 'kerb', { craft: { piece: 'sign', edge: 'walllo' } }),
      bay(977, 991, 18, 'kerb', 'inox'),
      seg(991, 1004, 'palm', 'kerb', { craft: { piece: 'oval', edge: 'kerblo' } }),
      bay(1004, 1012.2, 9, 'kerb', 'inox'),
      seg(1012.2, 1020.4, 'frangi', 'kerb', { craft: { piece: 'palm', edge: 'walllo' } }),
      bay(1020.4, 1028.7, 8, 'kerb', 'pairrail'),
      seg(1028.7, 1036.9, 'way', 'kerb', { craft: { piece: 'board', edge: 'walllo' } }),
      seg(1036.9, 1045.2, 'oval', 'kerb', { craft: { piece: 'frangi', edge: 'walllo' } }),
      bay(1045.2, 1053.4, 10, 'kerb', 'pairrail'),
      seg(1053.4, 1061.6, 'palm', 'kerb', { craft: { piece: 'oval', edge: 'kerblo' } }),
      bay(1061.6, 1069.9, 6, 'kerb', 'pairrail'),
      seg(1069.9, 1078.1, 'frangi', 'kerb', { craft: { piece: 'way', edge: 'walllo' } }),
    ],
  },
];

/** The kit's foam blocks on the left give way to these edges here. */
export const FOAM: [number, number] = [877, 1016];

export const zoneAt = (s: number): Zone => (s < 912 ? 'web' : s < 1012 ? 'arrival' : 'colonial');

export interface Palette { low: string[]; mid: string[]; back: string[]; tall: string[] }
export const PAL: Record<Zone, Palette> = {
  // Flowering shrubs, loose shrubs and feather palms.
  web: { low: ['grass', 'lily', 'fern', 'shrubred'], mid: ['pink', 'fern', 'shrubred', 'cordyline', 'redfl', 'shrub'], back: ['shrub', 'alo', 'hedge', 'heli'], tall: ['oilpalm', 'cane'] },
  // Strappy cover, burgundy clumps, broad leaves and lady palm.
  arrival: { low: ['lily', 'grass', 'lilygold', 'shrubred'], mid: ['lily', 'shrubred', 'cordyline', 'fern', 'philo', 'lilygold'], back: ['lady', 'alo', 'hedge', 'lady', 'heli'], tall: ['rhapis', 'rhapis2', 'oilpalm'] },
  // Ferns, yellow-green cover and frangipani.
  colonial: { low: ['goldgrass', 'fern', 'grass', 'lilygold'], mid: ['fern', 'lilygold', 'cordyline', 'shrubgold', 'shrubred', 'mound'], back: ['shrub', 'mound', 'heli', 'hedge'], tall: ['frangi', 'oilpalm'] },
};

/** Height of the bed behind each edge, where the soil starts, the module length and its distant stand-in. */
export const EDGES: Record<Edge, { h: number; o: number; len: number; far?: [string, number] }> = {
  kerb: { h: 0.15, o: 0.28, len: 2 }, kerblo: { h: 0.08, o: 0.23, len: 2 }, strip: { h: 0.1, o: 1.0, len: 2 },
  walllo: { h: 0.29, o: 0.5, len: 2.4, far: ['f_wall', 0.7] }, seatwall: { h: 0.51, o: 0.5, len: 2.4, far: ['f_wall', 1.2] }, seatwood: { h: 0.51, o: 0.5, len: 2.4, far: ['f_wood', 1.2] },
};
export const RAILS: Record<Rail, [number, string]> = { inox: [2, 'f_inox'], pairrail: [2.4, 'f_rail'], steelrail: [2.4, 'f_rail'] };

export const FAR: Record<string, [string, number]> = {
  grass: ['f_grass', 1], goldgrass: ['f_grassg', 1], mondo: ['f_grass', 0.7], lily: ['f_grass', 1.2], lilygold: ['f_grassg', 1.2],
  brom: ['f_grassg', 0.8], bromred: ['f_ti', 0.5], cordyline: ['f_ti', 1], cordygold: ['f_grassg', 1.6], fern: ['f_fern', 1],
  philo: ['f_broad', 1], alo: ['f_alo', 1], heli: ['f_heli', 1], shrub: ['f_shrub', 1], mound: ['f_shrub', 0.95], shrubgold: ['f_gold', 1], shrubred: ['f_red', 1],
  ixora: ['f_ixora', 1], pink: ['f_pink', 1], redfl: ['f_redfl', 1], hedge: ['f_hedge', 1], lady: ['f_lady', 1], rhapis: ['f_lady', 1.35], rhapis2: ['f_lady', 1.5],
  frangi: ['f_hedge', 1.6], cane: ['f_lady', 1.8], topiary: ['f_hedge', 1.5],
  bromclump: ['f_grassg', 1.1], ember: ['f_ti', 0.8], cycad: ['f_cycad', 1], bigcycad: ['f_bigcycad', 1], oilpalm: ['f_oil', 1], traveller: ['f_traveller', 1], traveller2: ['f_traveller', 0.85],
  col: ['f_col', 1], rocks0: ['f_rock', 1.1], rocks2: ['f_rock', 0.9], rock1: ['f_rock', 0.9], rock0: ['f_rock', 0.65], rock2: ['f_rock', 0.5],
};
