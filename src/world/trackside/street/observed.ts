// Surface and edge choices read from street photographs. Codes match GROUND in layout.ts.
// Lane paint comes from the roads markings plan.
import { SEGMENTS } from './segments';

export type Fence =
  | 'crowd' // galvanised crowd-control panels on feet
  | 'event' // red and white water-filled event barriers
  | 'lta' // green pedestrian railing with a top rail and balusters
  | 'twin' // two horizontal tubes on posts
  | 'civic' // stainless posts with three horizontal rails
  | 'heritage' // black cast posts with a brass-capped top rail
  | 'bridge' // slim steel rail on a concrete upstand
  | 'guard' // W-beam guardrail
  | 'bollard' // bollards joined by a single rail
  | 'dark' // near-black grille on a striped kerb
  | 'slat' // steel-framed modules of gapped timber slats
  | 'keep';

export interface Observed {
  striped?: boolean;
  ground?: number; groundL?: number; groundR?: number;
  fence?: Fence; fenceL?: Fence; fenceR?: Fence;
  /** Planting behind the edge; grass verges get a low hedge by default. */
  hedge?: string; hedgeL?: string; hedgeR?: string;
  /** Hold on to the carriageway running with the race where the route drifts away from it. */
  follow?: boolean;
  /** Hang banners on the rail even where the replaced barrier carried none. */
  banners?: boolean;
  /** No second carriageway or junction box inside the corridor. */
  single?: boolean;
  /** Edge treatment where the street crosses a bridge. */
  deckL?: Fence; deckR?: Fence;
}

const GRASS = 0, PAVE = 1, BRICK = 2;

const STREETS: Record<string, Observed> = {
  // kartaview-1881364953, kartaview-1881529545: event barriers on the left, crowd barriers on the right.
  'Raffles Avenue': { ground: PAVE, fence: 'crowd' },
  // mapillary-1673553144515931; on the bridge mapillary-1637077948437881, kartaview-1881628441.
  'Esplanade Drive': { ground: GRASS, fence: 'twin', deckL: 'keep', deckR: 'keep' },
  // kartaview-1881616617, mapillary-1095871700178900
  'Fullerton Road': { ground: GRASS, fenceL: 'guard', fenceR: 'dark' },
  // kartaview-1881574265; on the bridge kartaview-1881313801, kartaview-1881596281.
  'Bayfront Avenue': { follow: true, ground: GRASS, fence: 'twin', deckL: 'keep', deckR: 'keep' },
  // kartaview-1881387065: low concrete walls under the viaduct.
  'Raffles Boulevard': { ground: 4, fence: 'keep' },
  'Republic Boulevard': { fence: 'keep' },
  'Temasek Avenue': { fence: 'lta' },
  // kartaview-1877563033
  'South Canal Road': { ground: GRASS, fence: 'lta' },
  // kartaview-1880702777-f303
  'Upper Hokien Street': { ground: GRASS, fence: 'lta' },
  // mapillary-1700943635158552
  'Eu Tong Sen Street': { striped: true, ground: PAVE, fence: 'guard' },
  // kartaview-1877743145, kartaview-1879807721
  'Merchant Road': { striped: true, ground: GRASS, fence: 'dark' },
  // kartaview-1877758617
  'Cross Street': { ground: BRICK, fence: 'heritage' },
  'South Bridge Road': { ground: BRICK, fence: 'heritage' },
  // mapillary-1037687731386777-f154
  'Maxwell Road': { striped: true, ground: GRASS, fence: 'bollard' },
  'McCallum Street': { ground: PAVE, fence: 'slat' },
  // mapillary-1165062513013682
  'Robinson Road': { striped: true, groundL: GRASS, groundR: PAVE, fence: 'civic' },
  // kartaview-1880862601-f13
  'Cecil Street': { ground: GRASS, fence: 'civic' },
  // kartaview-1880778473-f9
  'Shenton Way': { striped: true, ground: GRASS, fence: 'twin', banners: true },
  // mapillary-904775302037809
  'Park Street': { ground: GRASS, fence: 'bollard' },
  // mapillary-1316991203242900
  'Straits View': { striped: true, ground: GRASS, fence: 'lta' },
  'Commerce Street': { ground: GRASS, fence: 'twin' },
  // kartaview-1880813529
  'Central Boulevard': { groundL: PAVE, groundR: GRASS, fence: 'civic' },
  'Raffles Quay': { ground: GRASS, fence: 'twin' },
};

const SPANS: { track: string; s: [number, number]; o: Observed }[] = [
  // mapillary-1796817847163012, mapillary-741316793230128
  { track: 'marina-night', s: [3980, 4370], o: { striped: true, ground: GRASS, fenceL: 'lta', fenceR: 'lta' } },
  // kartaview-1877571785: one continuous planted edge around the inside of the corner.
  { track: 'river-run', s: [110, 190], o: { ground: GRASS, fence: 'lta' } },
];

/** Choices for one side of one stretch. */
export function segmentAt(track: string, s: number): Observed {
  return SEGMENTS[track]?.find((x) => s >= x.s[0] && s < x.s[1]) ?? {};
}

export function observedFor(track: string, name: string, s: number): Observed {
  let o: Observed = STREETS[name] ?? {};
  for (const x of SPANS) if (x.track === track && s >= x.s[0] && s <= x.s[1]) o = { ...o, ...x.o };
  const { s: _, ...seg } = segmentAt(track, s) as Observed & { s?: unknown };
  return { ...o, ...seg };
}
