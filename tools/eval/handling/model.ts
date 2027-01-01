/** Serializable results. Charts are data, so --compare can redraw any earlier run. */
import type { Pt } from './targets';

export type Status = 'pass' | 'miss' | 'info' | 'unsupported' | 'error';

export interface Metric {
  id: string;
  scenario: string;
  label: string;
  unit: string;
  /** Unmeasured values are null; `bound` marks a censored measurement ('>' = at least `value`). */
  value: number | null;
  bound?: '>' | '<';
  target?: number;
  lo?: number | null;
  hi?: number | null;
  confidence?: string;
  status: Status;
  note?: string;
}

export interface Series { name: string; pts: Pt[]; color?: number | string; markers?: boolean; dashed?: boolean }
/** Shaded acceptance region. Any omitted edge extends to the axis limit. */
export interface Zone { x0?: number; x1?: number; y0?: number; y1?: number; target?: number; axis?: 'x' | 'y' }
export interface Chart {
  id: string;
  title: string;
  x: string;
  y: string;
  series: Series[];
  zones?: Zone[];
  band?: { lo: Pt[]; hi: Pt[]; mid?: Pt[] };
  /** Vertical error bars at fixed x. */
  bars?: { x: number; lo: number; hi: number; target: number }[];
  xRange?: [number, number];
  yRange?: [number, number];
  yZero?: boolean;
  /** Keep 1:1 aspect. */
  equal?: boolean;
  /** Fixed x tick positions (category-like axes). */
  xTicks?: number[];
  yStep?: number;
  empty?: string;
}

export interface ScenarioResult { id: string; title: string; status: 'ok' | 'unsupported' | 'error'; note?: string; notes?: string[] }

export interface Results {
  tool: 'handling';
  schema: 1;
  meta: { label: string; time: string; commit?: string; controller: string; speedClass: string; racerId: string; kartId: string; targets: string; tolScale: number; seconds: number };
  summary: Record<Status, number>;
  scenarios: ScenarioResult[];
  metrics: Metric[];
  charts: Chart[];
}

export class Unsupported extends Error {}
