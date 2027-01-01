/** Shapes shared by the recorder, workers, aggregation and reports. */

export const INCIDENT_KINDS = ['stuck', 'fall', 'respawn', 'wallHit', 'hit', 'bump', 'hazard', 'backslide'] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];

/** [x, z, s, kart, t, value?] */
export type Spot = number[];
export type IncidentSpots = Partial<Record<IncidentKind, Spot[]>>;

export interface RunOptions {
  /** Sim seconds of racing before giving up; 0 picks a limit from the track length. */
  maxSeconds: number;
  /** Seconds after the winner before trailing karts are cut off; < 0 is automatic. */
  cutoff: number;
  /** Seconds over which the effect of an item use is measured. */
  itemWindow: number;
  /** Metres a kart must lead by for a derived overtake. */
  overtakeMargin: number;
  /** Seconds without progress before a derived stuck episode. */
  stuckSeconds: number;
  sections: number;
}

export const DEFAULT_RUN: RunOptions = { maxSeconds: 0, cutoff: -1, itemWindow: 5, overtakeMargin: 3, stuckSeconds: 4, sections: 0 };

export interface Job {
  id: number;
  track: string;
  index: number;
  seed: number | string;
}

export interface JobSpec {
  run: RunOptions;
  config: Record<string, any>;
  karts?: number;
}

export interface KartRecord {
  id: number;
  name: string;
  racer: string;
  kart: string;
  start: number;
  place: number;
  finished: boolean;
  time: number | null;
  laps: number[];
  distance: number;
}

/** [t, x, z, s, kart, places] */
export type Pass = number[];

export interface ShortcutPass { id: string; kart: number; time: number; took: boolean; share: number; trouble: number; partial?: boolean }
export interface ItemGet { item: string; place: number }
/** gain: places gained over the window (null if cut short). run: [start s, metres covered, seconds] over that window. */
export interface ItemUse { item: string; kart: number; place: number; t: number; back?: boolean; gain: number | null; run?: [number, number, number] }
export interface ItemHit { source: string; item: string | null; victim: number; by: number | null; blocked: boolean }

export type RaceEnd = 'complete' | 'cutoff' | 'timeout' | 'ended' | 'crash';

export interface RaceRecord {
  track: string;
  index: number;
  seed: number | string;
  end: RaceEnd;
  error?: string;
  /** Seconds of racing simulated. */
  duration: number;
  simSeconds: number;
  laps: number;
  karts: KartRecord[];
  events: Record<string, number>;
  incidents: IncidentSpots;
  stuckDerived: Spot[];
  overtakes: Pass[];
  overtakesDerived: Pass[];
  shortcuts: ShortcutPass[];
  items: { gets: ItemGet[]; uses: ItemUse[]; hits: ItemHit[] };
  /** For each progress checkpoint: [leader time, mean gap, last gap]. */
  spread: (number[] | null)[];
}

export interface Section { name: string; s0: number; s1: number }
export interface ShortcutInfo { id: string; s0: number; s1: number; span: number; length: number; requires?: string }
export interface OutlineRoute { route: string; pts: number[][]; /** per point: [x, z, lx, lz, rx, rz, s] */ }

export interface TrackInfo {
  id: string;
  name: string;
  layout: string;
  length: number;
  loop: boolean;
  laps: number;
  speedClass: string;
  itemsOn: boolean;
  hooks: string[];
  sections: Section[];
  shortcuts: ShortcutInfo[];
  hazards: string[];
  outline: OutlineRoute[];
  bounds: [number, number, number, number];
  cell: number;
  gw: number;
  gh: number;
  bins: number;
}

/** Per-race accumulators that stay out of the JSONL. */
export interface RaceAcc {
  /** Per s-bin: [seconds, metres advanced, speed*seconds, backward seconds, passes-ish trouble time] x bins. */
  bins: number[];
  /** Flat [cellIndex, samples, speedSum, ...] */
  grid: number[];
  /** Sampled paths, flat [x, z, ...] with NaN-free breaks encoded as separate arrays. */
  lines: number[][];
}

export const BIN_STRIDE = 4;
export const SPREAD_STEPS = 20;

export interface JobResult { id: number; record: RaceRecord; acc: RaceAcc | null; wallMs: number; info?: TrackInfo }

export const r1 = (v: number) => Math.round(v * 10) / 10;
export const r2 = (v: number) => Math.round(v * 100) / 100;
export const r3 = (v: number) => Math.round(v * 1000) / 1000;
