// Layout corrections read from photographs of particular places. Keyed by the first geo id of an edge.
import type { RoadEdge } from '../kit/types';

/** A corner where a side street leaves a main road, with a dropped plain kerb, bollards and beds either side. */
export interface CornerSite {
  side: string; sideSg: 1 | -1;
  main: string; mainSg: 1 | -1;
  /** station on the side street of the kerb inlet, and the extent of the bed behind it */
  inlet: number; sideBed: [number, number]; sideDepth: number;
  /** station on the main road where its bed begins */
  mainBed: number;
}

export const CORNER_SITES: CornerSite[] = [
  // Murray Street at Tanjong Pagar Road
  { side: 'w255921843:0', sideSg: -1, main: 'w481596165:0', mainSg: 1, inlet: 10.4, sideBed: [9.6, 22], sideDepth: 1.5, mainBed: 8.6 },
];

export const cornerSite = (a: RoadEdge, b: RoadEdge) =>
  CORNER_SITES.find((q) => (a.geo[0] === q.side && b.geo[0] === q.main) || (b.geo[0] === q.side && a.geo[0] === q.main));

/** The kerb side of `e` that belongs to a corrected corner. */
export function siteSide(e: RoadEdge, sg: number): { q: CornerSite; main: boolean } | null {
  const g = e.geo[0];
  for (const q of CORNER_SITES) {
    if (g === q.side && sg === q.sideSg) return { q, main: false };
    if (g === q.main && sg === q.mainSg) return { q, main: true };
  }
  return null;
}

/** Kerbsides photographed with a hedged footway and striped kerb where the map has neither. */
export const WALK_SITES: Record<string, 1 | -1> = {
  // Raffles Quay leaving the Cross Street junction
  'w74735250:0': 1,
};

/** Northern Bayfront Avenue, whose median is a narrow strip of burgundy shrubs. */
const NARROW_MEDIAN = new Set(['w667468498:0', 'w667468497:0', 'w667468497:1', 'w627708719:0', 'w479284867:0', 'w160588642:0']);
export const hasNarrowMedian = (e: RoadEdge) => NARROW_MEDIAN.has(e.geo[0]);
/** Asphalt added outside each median kerb for a gap of `gap` metres. */
export const medianTrim = (gap: number) => Math.min(0.6, Math.max(0, (gap - 1.3) / 2));

/** Esplanade Bridge and Bayfront Bridge, whose central dividers are bare concrete. */
const PAVED_MEDIAN = new Set(['w1313321640:0', 'w35037538:0', 'w35037537:0', 'w528539591:0', 'w528539591:1', 'w160588637:0', 'w160588639:0', 'w763513331:0']);
export const hasPavedMedian = (e: RoadEdge) => PAVED_MEDIAN.has(e.geo[0]);
