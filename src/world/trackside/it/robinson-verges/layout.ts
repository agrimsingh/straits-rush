// Where the event barriers on the left of Robinson Road give way to the planting of the matched photographs.
// `e` is metres behind the barrier line. Spans start and end on the 3 m joints of the barriers.

export const LOOKS = ['rail', 'posts', 'bare'] as const;
export type Look = (typeof LOOKS)[number];

export interface Span {
  s0: number; s1: number;
  /** Depth of the kerbside strip before onlookers and the height of its planting. */
  strip: number; low: number;
  /** Clumps of the kerbside strip, one kind per `len` metres. */
  front: string[]; len: number;
}

export const SPANS: Span[] = [
  // Loose green clumps along 112 and 108 Robinson Road (mapillary-1165062513013682, -2368845370615187, -1746181473601557).
  // The footway before s 1860 is bare paving.
  { s0: 1860, s1: 1908, strip: 1.6, low: 0.5, front: ['cg', 'cl', 'cg', 'cb', 'cl', 'ci'], len: 3 },
  // The narrow verge before the SIF Building, leaving room for the fitted palms and broken at the bins
  // (mapillary-2205675960825405, -1677349340842917, -4294803307479679).
  { s0: 1908, s1: 1938, strip: 1.15, low: 0.42, front: ['cl', 'cg', 'ci', 'cg', 'cl'], len: 3 },
  { s0: 1944, s1: 1962, strip: 1.15, low: 0.42, front: ['cg', 'cl', 'cb', 'cg'], len: 3 },
];

/** Posts, lamps and furniture standing in the beds: [s, e, clearance]. */
export const POSTS: [number, number, number][] = [
  [1868, 1, 0.55], [1877.5, 1, 0.35], [1879, 1, 0.4], [1890, 1, 0.35], [1911, 1, 0.4], [1926, 0.9, 0.6], [1943, 1, 0.4],
];

/** Nominal height and width of each row model. */
export const ROWS: Record<string, [number, number]> = { cg: [0.55, 1.2], cl: [0.55, 1.2], ci: [0.55, 1.2], cb: [0.55, 1.2], cs: [0.4, 1.2] };
