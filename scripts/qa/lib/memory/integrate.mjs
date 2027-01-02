// Runs scripts/qa/memory.mjs on behalf of gate.mjs and readiness.mjs.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { finding, QA_DIR, run } from '../common.mjs';
import { EXIT, fmt, parseConfig } from './rules.mjs';

const CONFIG = 'scripts/qa/memory-budget.json';

/** The tree under test brings its own budget when it has one. */
const configOf = (root) => (existsSync(join(root, CONFIG)) ? join(root, CONFIG) : join(QA_DIR, 'memory-budget.json'));

/** Whether the gate runs the memory stage. `asked`: --memory or --only=memory. */
export function wantsMemory({ asked, quick, only = [], skip = [], inGate = false }) {
  if (skip.includes('memory')) return false;
  if (asked || only.includes('memory')) return true;
  return inGate && !quick && !only.length;
}

export function gateDefault(root) {
  try { return parseConfig(JSON.parse(readFileSync(configOf(root), 'utf8'))).inGate; } catch { return false; }
}

async function measure(root, file, args = []) {
  rmSync(file, { force: true });
  const r = await run(process.execPath, [join(QA_DIR, 'memory.mjs'), '--dist', join(root, 'dist'), '--config', configOf(root), '--json', file, '--quiet', ...args], { cwd: root, timeout: 3600000 });
  let rep = null;
  try { rep = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  return { r, rep: rep?.verdict ? rep : null };
}

const brief = (rep) => ({
  status: rep.verdict.status, method: rep.method, provisional: rep.provisional, judged: rep.verdict.judged, summary: rep.summary.candidate,
  runs: rep.runs.map(({ n, warmup, peak, peakRenderer, peakGpu, peakPhase, raceAvg, tier, track, loadS, fps, error }) => ({ n, warmup, peak, peakRenderer, peakGpu, peakPhase, raceAvg, tier, track, loadS, fps, error })),
});

/** Findings and summary for the gate. A check that cannot run is skipped unless it was asked for. */
export function gateResult({ code, out, timedOut }, rep, asked) {
  const f = (sev, rule, msg) => finding('memory', sev, rule, msg, { file: CONFIG, owner: 'perf' });
  if (timedOut) return { findings: [f('fail', 'memory-timeout', 'the memory check timed out')], summary: 'timed out' };
  if (code === EXIT.error || !rep) {
    const why = rep?.verdict.failures[0]?.message ?? (out.trim().split('\n').filter((l) => !l.includes('--help')).slice(-5).join('\n') || `exit ${code}`);
    return { skipped: !asked, findings: [f(asked ? 'fail' : 'info', 'memory-unavailable', why)], summary: asked ? 'could not run' : 'skipped: cannot measure here' };
  }
  const findings = [...rep.verdict.failures.map((x) => f('fail', x.rule, x.message)), ...rep.verdict.warnings.map((w) => f('info', 'memory-note', w))];
  const j = rep.verdict.judged[0];
  const summary = j ? `${j.what} ${fmt(j.value)} MiB of ${fmt(j.budget)} MiB on ${j.tier}${rep.provisional ? ' (provisional budget)' : ''}` : rep.verdict.failures[0]?.message ?? 'no budget';
  return { findings, summary, data: brief(rep) };
}

export async function memoryStage({ root, out, asked }) {
  const { r, rep } = await measure(root, join(out, 'memory.json'));
  return { ...gateResult(r, rep, asked), log: r.out };
}

/** One pinned run per tier for readiness.mjs. */
export async function memoryByTier(root, out, tiers) {
  const res = {};
  for (const [n, t] of tiers.entries()) {
    const { r, rep } = await measure(root, join(out, `memory-${t}.json`), ['--quality', t, '--runs', '1', ...(n ? ['--no-warmup'] : [])]);
    const x = rep?.runs.at(-1);
    res[t] = x && !x.error ? { peakMiB: x.peak, rendererMiB: x.peakRenderer, gpuMiB: x.peakGpu, raceAvgMiB: x.raceAvg, budgetMiB: rep.verdict.judged[0]?.budget ?? null, status: rep.verdict.status, track: x.track, method: x.method }
      : { status: 'error', error: x?.error ?? r.out.trim().split('\n')[0] };
  }
  return res;
}
