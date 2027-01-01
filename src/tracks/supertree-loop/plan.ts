// Look plan for Canopy Afterglow. The trackside kit draws the road, standard barriers and lamps; this
// file tunes those choices and says where the track's own planting and set-piece lighting take over.
import type { TrackSample } from '../../sim/track/types';
import type { DressingLayer, DressingMeta, StyleHints, TracksideOptions } from '../../world/trackside/types';
import spec from './track.json';

/** 'planter' replaces the kit barrier with a planted stone wall, 'kerb' with a low kerb and open planting; 'bed' plants behind the kit's. */
export type EdgeKind = 'planter' | 'kerb' | 'bed' | 'none';
export interface Look { left: EdgeKind; right: EdgeKind; plants: string[] }

export const LOOKS: Record<string, Look> = {
  shore: { left: 'none', right: 'planter', plants: ['ixora', 'broadleaf-cluster', 'heliconia', 'ti-plant', 'fern-clump'] },
  gardenpath: { left: 'kerb', right: 'kerb', plants: ['broadleaf-cluster', 'fern-clump', 'ornamental-grass', 'heliconia', 'ti-plant'] },
  grove: { left: 'bed', right: 'bed', plants: ['fern-clump', 'broadleaf-cluster', 'ornamental-grass', 'ti-plant'] },
  carousel: { left: 'none', right: 'bed', plants: ['ornamental-grass', 'ixora', 'broadleaf-cluster'] },
  heritage: { left: 'kerb', right: 'kerb', plants: ['broadleaf-cluster', 'fern-clump', 'ornamental-grass', 'ti-plant', 'ixora'] },
  lakecross: { left: 'none', right: 'none', plants: [] },
  silverpath: { left: 'kerb', right: 'kerb', plants: ['ornamental-grass', 'fern-clump', 'ixora', 'broadleaf-cluster'] },
  canopyramp: { left: 'none', right: 'none', plants: [] },
  grind: { left: 'none', right: 'none', plants: [] },
  lawncut: { left: 'kerb', right: 'kerb', plants: ['ornamental-grass', 'fern-clump', 'broadleaf-cluster'] },
};

export const lookOf = (q: TrackSample): Look => LOOKS[q.style] ?? LOOKS.canopyramp;
export const edgeOf = (q: TrackSample, side: number): EdgeKind => (side > 0 ? lookOf(q).left : lookOf(q).right);

/** Stretches of the main path that the lookdev team dresses. The track keeps its earlier dressing there. */
export const HELD: [number, number][] = [[520, 820], [1096, 1342]];
export const held = (mainS: number, pad = 0) => HELD.some(([a, b]) => mainS > a - pad && mainS < b + pad);
/** The Garden Cut runs through a held stretch. */
export const heldOn = (path: { id: string }, q: TrackSample) => path.id === 'cut' || held(q.mainS);

/** Edges redrawn outside the held stretches: an open kerb inside the carousel, lawn flush with the
 * Silver Garden's concrete and a low lit timber edge on the boardwalk. */
export type NewEdge = EdgeKind | 'flush' | 'deck';
export function newEdge(q: TrackSample, side: number): NewEdge {
  if (q.style === 'carousel') return side > 0 ? 'bed' : 'kerb';
  if (q.style === 'silverpath') return 'flush';
  if (q.style === 'lakecross') return 'deck';
  return edgeOf(q, side);
}

/** Shape of the embankment beside a stretch: level shoulder, greatest reach, depth of mulched bed and crown height. */
export interface Bank { flat: number; reach: number; bed: number; crown: number; lift: number; flush?: boolean }
const BED: Bank = { flat: 3.2, reach: 13, bed: 5, crown: 0.35, lift: 0.1 };
const BANKS: Record<string, Bank> = {
  gardenpath: BED, carousel: { ...BED, bed: 3.5 },
  // The kit draws its road 3 cm up and the bank mesh sits 4 cm up, so this meets the concrete flush.
  silverpath: { flat: 6, reach: 16, bed: 0, crown: 0.12, lift: -0.015, flush: true },
  lakecross: { flat: 3, reach: 14, bed: 0, crown: 0.3, lift: 0.0 },
};
export const bankOf = (q: TrackSample): Bank | undefined => (held(q.mainS, 4) ? undefined : BANKS[q.style]);

/** A planting scheme: continuous bed segments, loose clumps at the front and back, and taller accents. */
export interface Scheme { beds: [string, number][]; front: string[]; back: string[]; tall: string[]; open?: number }
const SCHEMES: Record<string, Scheme> = {
  // Lush tropical understorey around Cloud Forest and the Golden Garden.
  golden: { beds: [['bed-layered', 3], ['hero-bed', 0], ['bed-layered', 4]], front: ['fern-clump', 'groundcover'], back: ['broadleaf-cluster', 'heliconia', 'ti-plant'], tall: ['golden-cane-palm', 'red-sealing-wax-palm', 'travellers-palm'] },
  // Open lawn with drifts of grass on the south side.
  carousel: { beds: [['hero-bed', 2], ['bed-layered', 4]], front: ['ornamental-grass', 'groundcover'], back: ['ixora', 'ornamental-grass'], tall: ['foxtail-palm', 'frangipani'], open: 0.45 },
  // Frangipani and clipped green in the Colonial Garden.
  colonial: { beds: [['hero-bed', 2], ['bed-layered', 4]], front: ['groundcover', 'fern-clump'], back: ['hibiscus', 'broadleaf-cluster'], tall: ['frangipani', 'frangipani', 'alexandra-palm'] },
  silverpath: { beds: [], front: [], back: [], tall: ['fan-palm'] },
};
export function schemeOf(q: TrackSample): Scheme | undefined {
  if (held(q.mainS)) return undefined;
  if (q.style === 'gardenpath') return q.mainS > 1000 ? SCHEMES.colonial : SCHEMES.golden;
  return SCHEMES[q.style];
}

/** Main-path stretch taken by the planted steel trellis. */
export const PERGOLA = { from: { at: 'sw', plus: 34 }, to: { at: 'w2', plus: 6 } };

const base = spec.meta.dressing as unknown as DressingMeta;
export const TRUNKS: [number, number, number][] = base.exclude ?? [];

// The Gardens' paths run open into their planting and are lit from low bollards and slim poles among the trees.
const OPEN: StyleHints = { kerbs: 'none', suppress: ['barriers', 'markers', 'lights'] };

const TUNE: Record<string, StyleHints> = {
  gardenpath: OPEN,
  shore: { suppress: ['lights'] },
  // Foam on the outside of the carousel, as temporary race hardware.
  carousel: { surface: 'asphalt', barrierLeft: 'foam', impact: 'foam', kerbs: 'none', suppress: ['lights'] },
  // Small dark grey bricks, as in the Chinese Garden.
  heritage: { ...OPEN, theme: undefined, surface: 'brick', shoulder: 'brick' },
  silverpath: { ...OPEN, theme: undefined, surface: 'asphalt', shoulder: 'asphalt' },
  // Dark decking. setpieces.ts builds the painted balustrade and the line of light along it.
  canopyramp: { surface: 'steel', suppress: ['barriers', 'markers', 'lights', 'markings'] },
  lawncut: { ...OPEN, surface: 'grass' },
  // Unrailed decking on timber piles, as on the lake boardwalks. verges.ts marks its edges.
  lakecross: { ...OPEN, structure: 'trestle', shoulder: 'timber' },
};

export function dressing(): DressingMeta {
  const styles: Record<string, StyleHints> = {};
  for (const [id, h] of Object.entries(base.styles ?? {})) {
    const t = TUNE[id] ?? {};
    styles[id] = { ...h, ...t, suppress: [...new Set<DressingLayer>([...(h.suppress ?? []), 'props', ...(t.suppress ?? [])])] };
  }
  return {
    accent: '#8a6a70',
    styles,
    // The track draws its own clutter and cut chevrons.
    auto: { ...base.auto, props: false, clutter: false, cutMarks: false },
    spans: [
      ...(base.spans ?? []),
      // A planted wall takes the place of the hedge on the shore.
      { from: { at: 'grid', plus: -20 }, to: { at: 'cf', plus: -50 }, side: 'right', suppress: ['barriers', 'markers'] },
      { ...PERGOLA, suppress: ['gantries', 'lights'] },
      // Past the held grove stretch the inside of the carousel opens up behind a low kerb.
      { from: HELD[0][1], to: { at: 'sw', plus: 36 }, shoulder: 'asphalt', suppressRight: ['barriers', 'markers'] },
      // The slow stretch of the Garden Cut shows as trodden earth.
      { path: 'cut', from: 0, to: 55, surface: 'dirt' },
    ],
    // The stand moves past the pergola, to the lakeside of the run into the Garden Cut.
    stands: [{ at: { at: 'w2', plus: 36 }, side: 'left', length: 40, rows: 7, roof: true }],
  };
}

/** Calmer colours measured against night photos of the Gardens: grey paths, dark setts and weathered decking. */
export const PALETTE: NonNullable<TracksideOptions['palette']> = {
  asphalt: 0x66686c, light: 0xfff0e0, foam: [0x6a6a66, 0xa8a49c],
  surfaces: { brick: 0x4a4b4e, steel: 0x46484c, timber: 0x6a5448, grass: 0x46523a, dirt: 0x665a50, paving: 0x6e6c6a },
};
