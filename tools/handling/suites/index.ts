import { applyTuning, defaultTuning, type Tuning } from '../../../src/sim/kart/tuning';
import { evaluate, type EvalResult, type Stage, type Suite } from '../lib/suite';
import { withOverrides, type Override, type TargetSet } from '../lib/targets';
import overrides from '../overrides.json';
import data from '../targets.json';
import { assistSuite } from './assist';
import { boost, launch } from './boost';
import { classSuite, statSuite } from './classes';
import { drift, speed, turn } from './drive';
import { flight, rest } from './extra';
import { shoveSuite } from './shove';
import { snakeSuite } from './snake';
import { stageBSuites } from './stage-b';
import { air, contact, surface } from './world';

export const allSuites: Suite[] = [speed, turn, drift, boost, launch, air, flight, surface, contact, shoveSuite, rest, ...stageBSuites, classSuite, statSuite, assistSuite, snakeSuite];
export const defaultTargets = data as unknown as TargetSet;
export const targetOverrides = overrides as Record<string, Override>;

export interface RunOptions {
  tuning?: Tuning;
  override?: unknown;
  targets?: TargetSet;
  only?: string[];
  stage?: Stage;
  record?: boolean;
}

export function cloneTuning(t: Tuning, ...overrides: unknown[]): Tuning {
  const c = JSON.parse(JSON.stringify(t)) as Tuning;
  for (const o of overrides) if (o) applyTuning(o, c);
  return c;
}

export function runEvaluation(o: RunOptions = {}): EvalResult {
  const suites = allSuites.filter((s) => (!o.only || o.only.includes(s.id)) && (!o.stage || s.stage === o.stage));
  const targets = withOverrides(o.targets ?? defaultTargets, targetOverrides);
  const res = evaluate(suites, cloneTuning(o.tuning ?? defaultTuning(), o.override), targets,
    // A user's override wins over a suite's own preparation.
    (t, s) => (s.tuning ? cloneTuning(t, s.tuning, o.override) : t), o.record ?? true);
  for (const m of res.metrics) {
    const why = targets.overridden[m.key];
    if (!why) continue;
    m.override = true;
    m.note = m.note ? `${why}; ${m.note}` : why;
  }
  if (o.stage) res.metrics = res.metrics.filter((m) => m.stage === o.stage);
  if (o.only) res.metrics = res.metrics.filter((m) => o.only!.includes(m.suite));
  return res;
}
