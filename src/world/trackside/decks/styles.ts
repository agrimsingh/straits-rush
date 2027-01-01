// How each kind of authored stretch is finished.
import { EDGE } from '../street/layout';

export const KIND = { bridge: 1, circuit: 2, road: 3 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
export const JOINT = { none: 0, finger: 1, sealed: 2, seam: 3 } as const;
/** Run-off and edge strip colours. */
export const SCHEME = { green: 0, blue: 1, slate: 2 } as const;
/** What runs along the foot of the barrier. */
export const DRAIN = { grate: 0, channel: 1, kerb: 2 } as const;
/** Markings painted in the lanes. */
export const LEGEND = { none: 0, arrow: 1, slow: 2 } as const;

/** Dimensions in metres. The shader repeats them. */
export const RELIEF = { kerbW: 0.3, kerbH: 0.025, grateEvery: 18, grateLen: 1.2, dashEvery: 9, jointHalf: 0.2 } as const;

export interface DeckStyle {
  kind: Kind;
  /** Metres from the corridor edge taken by the drain or kerb. */
  margin: number;
  drain: number;
  /** Width of the edge strip inside the margin. */
  strip: number;
  /** Deepest run-off outside a bend; 0 for none. */
  runoff: number;
  joint: number;
  /** Metres between joints. */
  span: number;
  scheme: number;
  /** Kerb-side paint of laned stretches, left and right: EDGE.double or EDGE.white. */
  edge: [number, number];
  legend: number;
}

export const DEFAULTS: Record<keyof typeof KIND, DeckStyle> = {
  bridge: { kind: KIND.bridge, margin: 0.4, drain: DRAIN.grate, strip: 0, runoff: 0, joint: JOINT.finger, span: 42, scheme: SCHEME.slate, edge: [EDGE.double, EDGE.white], legend: LEGEND.arrow },
  circuit: { kind: KIND.circuit, margin: 0.4, drain: DRAIN.channel, strip: 0.9, runoff: 2.6, joint: JOINT.sealed, span: 60, scheme: SCHEME.green, edge: [0, 0], legend: LEGEND.none },
  road: { kind: KIND.road, margin: 0.7, drain: DRAIN.kerb, strip: 0, runoff: 0, joint: JOINT.seam, span: 55, scheme: SCHEME.slate, edge: [EDGE.double, EDGE.double], legend: LEGEND.arrow },
};

/** Choices for known stretches, keyed by track and sample style. Later stretches of one style take later entries. */
const KNOWN: Record<string, Record<string, (Partial<DeckStyle> & { as: keyof typeof KIND })[]>> = {
  'marina-night': {
    'plaza-deck': [{ as: 'circuit', scheme: SCHEME.blue }],
    'landing-deck': [{ as: 'circuit' }],
    eventplaza: [{ as: 'circuit' }],
    skydeck: [
      { as: 'bridge', span: 50, legend: LEGEND.slow },
      // Bayfront Avenue has striped kerb stones beside its lanes.
      { as: 'bridge', span: 50, drain: DRAIN.kerb, margin: 0.7, joint: JOINT.sealed },
    ],
  },
  'river-run': {
    crestdeck: [{ as: 'bridge', span: 50, drain: DRAIN.channel, joint: JOINT.sealed, edge: [EDGE.double, EDGE.double], legend: LEGEND.none }],
  },
  'skyline-glide': {
    meadow: [{ as: 'circuit', joint: JOINT.seam, scheme: SCHEME.blue }],
  },
};

export function knownStyle(track: string, style: string, nth = 0): DeckStyle | null {
  const list = KNOWN[track]?.[style], k = list?.[Math.min(nth, list.length - 1)];
  return k ? { ...DEFAULTS[k.as], ...k } : null;
}

/** Spans left to the lookdev integrators who author them. */
const OWNED: Record<string, [number, number][]> = {
  'marina-night': [[0, 300], [480, 780], [1290, 1590]],
  'river-run': [[240, 540], [560, 860]],
  'skyline-glide': [[970, 1310]],
};
export const owned = (track: string, s: number) => !!OWNED[track]?.some(([a, b]) => s >= a && s <= b);
