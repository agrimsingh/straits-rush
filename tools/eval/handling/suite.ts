import { airScenarios, raceScenarios } from './air';
import { Ctx, Suite, type Scenario } from './context';
import { driftScenarios } from './drift';
import { driveScenarios } from './drive';
import { contactScenarios, effectScenarios } from './effects';
import { Unsupported, type Chart, type Metric, type Results, type ScenarioResult, type Status } from './model';
import type { RigConfig } from './rig';
import type { Targets } from './targets';

export const SCENARIOS: Scenario[] = [...driveScenarios, ...driftScenarios, ...effectScenarios, ...airScenarios, ...raceScenarios, ...contactScenarios];

export function pick(ids: string[] = []): Scenario[] {
  for (const id of ids) if (!SCENARIOS.some((s) => s.id === id)) throw new Error(`unknown scenario '${id}'. Known: ${SCENARIOS.map((s) => s.id).join(', ')}`);
  return ids.length ? SCENARIOS.filter((s) => ids.includes(s.id)) : SCENARIOS;
}

/** Run scenarios, containing failures so one broken mechanic never stops the rest. */
export function runSuite(cfg: RigConfig, T: Targets, ids: string[] = [], onEach?: (r: ScenarioResult, m: Metric[]) => void) {
  const suite = new Suite(cfg, T);
  const scenarios: ScenarioResult[] = [], metrics: Metric[] = [], charts: Chart[] = [];
  let fatal: unknown;
  try { suite.calibrate(); } catch (e) { fatal = e ?? new Error("unknown failure"); }
  for (const sc of pick(ids)) {
    const c = new Ctx(suite, sc.id);
    const res: ScenarioResult = { id: sc.id, title: sc.title, status: 'ok' };
    try { if (fatal) throw fatal; sc.run(c); } catch (e) {
      c.metrics = []; c.charts = [];
      res.status = e instanceof Unsupported ? 'unsupported' : 'error';
      res.note = (e as Error)?.message ?? String(e);
      c.metrics.push({ id: `${sc.id}.scenario`, scenario: sc.id, label: sc.title, unit: '', value: null, status: res.status, note: res.note });
      c.charts.push({ id: `${sc.id}.none`, title: sc.title, x: '', y: '', series: [], empty: `${res.status === 'error' ? 'Error' : 'Unsupported'}: ${res.note}` });
    }
    if (c.notes.length) res.notes = c.notes;
    scenarios.push(res); metrics.push(...c.metrics); charts.push(...c.charts);
    onEach?.(res, c.metrics);
  }
  const summary: Record<Status, number> = { pass: 0, miss: 0, info: 0, unsupported: 0, error: 0 };
  for (const m of metrics) summary[m.status]++;
  return { summary, scenarios, metrics, charts };
}

export function isResults(r: any): r is Results {
  return r?.tool === 'handling' && Array.isArray(r.metrics) && Array.isArray(r.charts);
}
