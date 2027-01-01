// Suite contract and scoring. To add measurements (for example Stage B), write a Suite
// in tools/handling/suites/ and append it to the list in suites/index.ts.
import { applyBoost } from '../../../src/sim/kart/kart';
import type { BoostSource, DriftLevel, KartWorld } from '../../../src/sim/kart/types';
import type { Tuning } from '../../../src/sim/kart/tuning';
import { GAS, Rig, type RigOptions } from './rig';
import type { Confidence, Target, TargetSet, TargetValue } from './targets';

export type Pt = [number, number];
export type Series = Record<string, Pt[]>;
export type Measured = number | number[] | Pt[] | null;
export type Stage = 'A' | 'B';

export interface Suite {
  id: string;
  stage: Stage;
  /** Target keys this suite reports. */
  keys: string[];
  /** Partial tuning applied for this suite only, e.g. to enable advanced moves. */
  tuning?: unknown;
  /** Return false to report this suite's keys as pending. */
  enabled?: (t: Tuning) => boolean;
  measure(ctx: Ctx): void;
}

export type CompareMode = 'match' | 'within';

interface Recorded {
  value: Measured;
  mode: CompareMode;
  note?: string;
}

export class Ctx {
  readonly recorded = new Map<string, Recorded>();
  readonly derived = new Map<string, Target>();
  readonly skipped = new Map<string, string>();
  readonly series: Series = {};
  readonly info: Record<string, number | string> = {};
  private top?: number;

  constructor(readonly tuning: Tuning, readonly targets: TargetSet, readonly record = true) {}

  rig(world?: KartWorld, o: RigOptions = {}): Rig {
    return new Rig(world, { tuning: this.tuning, ...o });
  }
  /** Rig already cruising at the measured top speed. */
  cruising(world?: KartWorld, o: RigOptions = {}): Rig {
    return this.rig(world, { speed: this.topSpeed(), ...o });
  }
  /** Settle time long enough to reach steady speed. */
  settle(rig: Rig): number {
    rig.run(4);
    let prev = rig.k.speed;
    for (let i = 0; i < 60; i++) {
      rig.run(0.5, GAS);
      if (Math.abs(rig.k.speed - prev) < 1e-6) break;
      prev = rig.k.speed;
    }
    return rig.k.speed;
  }
  topSpeed(): number {
    if (this.top === undefined) this.top = this.settle(this.rig(undefined, { speed: this.tuning.speed.topSpeed * 0.9 }));
    return this.top;
  }
  /** Direct boost injection, only for mechanics with no input path. */
  boost(rig: Rig, seconds: number, source: BoostSource, level: DriftLevel = 0): void {
    applyBoost(rig.k, seconds, source, rig.events, level, rig.t);
  }

  set(key: string, value: Measured, note?: string): void {
    this.recorded.set(key, { value, mode: 'match', note });
  }
  /** The target is a [lo, hi] span; each measured value must fall inside it (plus tol). */
  setWithin(key: string, value: number | number[], note?: string): void {
    this.recorded.set(key, { value, mode: 'within', note });
  }
  /** A metric with a target computed from other targets. */
  setDerived(key: string, target: Target, value: Measured, note?: string): void {
    this.derived.set(key, target);
    this.set(key, value, note);
  }
  skip(key: string, reason: string): void {
    this.skipped.set(key, reason);
  }

  target(key: string): Target | undefined {
    return this.targets.params[key];
  }
  num(key: string, fallback: number): number {
    const v = this.target(key)?.value;
    return typeof v === 'number' ? v : fallback;
  }
  curve(key: string): Pt[] {
    const v = this.target(key)?.value;
    return Array.isArray(v) && Array.isArray(v[0]) ? (v as Pt[]) : [];
  }
  list(key: string, fallback: number[]): number[] {
    const v = this.target(key)?.value;
    return Array.isArray(v) && v.every((x) => typeof x === 'number') ? (v as number[]) : fallback;
  }
  plot(name: string, pts: Pt[], every = 1): void {
    if (!this.record) return;
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    this.series[name] = pts.filter((_, i) => i % every === 0 || i === pts.length - 1).map(([x, y]) => [r(x), r(y)]);
  }
}

export type Status = 'pass' | 'fail' | 'missing' | 'unmeasured' | 'pending';

export interface Metric {
  key: string;
  suite: string;
  stage: Stage;
  status: Status;
  measured: Measured;
  target: TargetValue;
  tol: number;
  unit: string;
  confidence: Confidence;
  mode: CompareMode;
  /** Largest signed error. */
  error: number | null;
  /** Worst |error| / tol; <= 1 passes. */
  score: number | null;
  derived?: boolean;
  /** The target differs on purpose from the research value; see overrides.json. */
  override?: boolean;
  note?: string;
}

const flat = (v: Measured | TargetValue): number[] => {
  if (v === null) return [];
  if (typeof v === 'number') return [v];
  if (Array.isArray(v)) return (v as (number | number[])[]).map((x) => (Array.isArray(x) ? x[1] : x));
  return Object.values(v);
};

export function score(value: Measured, target: TargetValue, tol: number, mode: CompareMode = 'match'): { error: number; score: number } | null {
  const m = flat(value);
  const t = flat(target);
  if (!m.length || !t.length || m.some((x) => !Number.isFinite(x))) return null;
  let errs: number[];
  if (mode === 'within') {
    const lo = Math.min(...t);
    const hi = Math.max(...t);
    errs = m.map((x) => (x < lo ? x - lo : x > hi ? x - hi : 0));
  } else {
    if (m.length !== t.length) return null;
    errs = m.map((x, i) => x - t[i]);
  }
  const error = errs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  const abs = Math.abs(error);
  return { error, score: abs < 1e-9 ? 0 : tol > 0 ? abs / tol : 99 };
}

/** Forward key prefixes owned by Stage B. */
export const STAGE_B_PREFIXES = ['slipstream.', 'chargeJump.', 'glide.', 'rail.', 'wall.', 'water.', 'stats.', 'speed.class', 'speed.expert', 'drift.expert', 'drift.classYaw', 'assist.', 'collision.rewind'];
/** Keys outside the kart simulation. */
export const OUT_OF_SCOPE: Record<string, string> = {
  'scale.': 'kart body dimensions live in the vehicle art',
  'camera.': 'camera is measured outside the kart sim',
  'input.': 'device input is outside the kart sim',
  'collision.hit': 'graded hits are tuned by the items layer',
  'feel.': 'animation, effects and audio cues are outside the kart sim',
};

const NO_FULL = 'not implemented: there is no full assist mode';
/** Stage B targets with nothing in the kart sim to measure. */
export const UNMEASURED: Record<string, string> = {
  'glide.durationTypical': 'depends on track layout',
  'glide.ringBoost': 'boost rings belong to the course runtime',
  'glide.span': 'glider dimensions live in the vehicle art',
  'rail.minWorthwhileLength': 'track design guidance; see the rail.saving80m reading',
  'water.gripFactor': 'road grip has no slip to compare with; see water.gripTime',
  'water.wakeHeight': 'not implemented: wakes are visual and have no height',
  'collision.rewindWindow': 'not implemented: there is no rewind',
  'assist.maxTierFull': NO_FULL,
  'assist.centreBias': NO_FULL,
  'assist.maxExtraYaw': 'second value needs a full assist mode; see the assist.maxYaw readings',
  'assist.maxSlowdown': 'not implemented: the assist only steers',
  'assist.brakeRelease': 'auto-accelerate is handled by device input',
  'assist.autoItemDelay': 'not implemented: the assist does not use items',
  'assist.toggleCooldown': 'not implemented: toggling has no cooldown',
};

export interface EvalResult {
  metrics: Metric[];
  series: Series;
  info: Record<string, number | string>;
  errors: { suite: string; message: string }[];
}

const round = (v: Measured): Measured => {
  const r = (x: number) => Math.round(x * 1e4) / 1e4;
  if (v === null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? r(v) : null;
  return (v as (number | Pt)[]).map((x) => (Array.isArray(x) ? [x[0], r(x[1])] : r(x))) as Measured;
};

export function evaluate(suites: Suite[], tuning: Tuning, targets: TargetSet, prep: (t: Tuning, s: Suite) => Tuning, record = true): EvalResult {
  const metrics: Metric[] = [];
  const res: EvalResult = { metrics, series: {}, info: {}, errors: [] };
  const seen = new Set<string>();
  /** Groups whose suite is switched off stay pending as a whole. */
  const off = new Set<string>();
  const base = (key: string, suite: string, stage: Stage, t: Target): Metric => ({
    key, suite, stage, status: 'unmeasured', measured: null, target: t.value, tol: t.tol, unit: t.unit, confidence: t.confidence,
    mode: 'match', error: null, score: null,
  });

  for (const suite of suites) {
    const t = prep(tuning, suite);
    if (suite.enabled && !suite.enabled(t)) {
      for (const key of suite.keys) off.add(key.split('.')[0]);
      continue;
    }
    const ctx = new Ctx(t, targets, record);
    let crash: string | null = null;
    try {
      suite.measure(ctx);
    } catch (e) {
      crash = e instanceof Error ? e.message : String(e);
      res.errors.push({ suite: suite.id, message: crash });
    }
    Object.assign(res.series, ctx.series);
    for (const [k, v] of Object.entries(ctx.info)) res.info[`${suite.id}.${k}`] = typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v;
    for (const key of new Set([...suite.keys, ...ctx.recorded.keys(), ...ctx.skipped.keys()])) {
      const target = targets.params[key] ?? ctx.derived.get(key);
      seen.add(key);
      if (!target) {
        const rec = ctx.recorded.get(key);
        if (rec) res.info[key] = JSON.stringify(round(rec.value));
        continue;
      }
      const m = base(key, suite.id, suite.stage, target);
      if (!targets.params[key]) m.derived = true;
      const skip = ctx.skipped.get(key);
      const rec = ctx.recorded.get(key);
      if (skip) m.note = skip;
      else {
        const sc = rec ? score(rec.value, target.value, target.tol, rec.mode) : null;
        m.mode = rec?.mode ?? 'match';
        m.measured = rec ? round(rec.value) : null;
        if (rec?.note ?? crash) m.note = rec?.note ?? crash!;
        if (sc) {
          m.error = Math.round(sc.error * 1e4) / 1e4;
          m.score = Math.round(sc.score * 1e3) / 1e3;
          m.status = sc.score <= 1 + 1e-9 ? 'pass' : 'fail';
        } else m.status = 'missing';
      }
      metrics.push(m);
    }
  }
  for (const [key, target] of Object.entries(targets.params)) {
    if (seen.has(key)) continue;
    const b = STAGE_B_PREFIXES.some((p) => key.startsWith(p));
    const m = base(key, key.split('.')[0], b ? 'B' : 'A', target);
    if (UNMEASURED[key] && !off.has(m.suite)) m.note = UNMEASURED[key];
    else if (b) {
      m.status = 'pending';
      m.note = 'awaiting a Stage B suite';
    } else {
      const o = Object.entries(OUT_OF_SCOPE).find(([p]) => key.startsWith(p));
      m.note = o ? o[1] : 'no measurement registered';
    }
    metrics.push(m);
  }
  return res;
}
