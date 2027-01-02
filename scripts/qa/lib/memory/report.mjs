// Plain-text report for scripts/qa/memory.mjs.
import { fmt, METRICS } from './rules.mjs';

const METHOD = {
  footprint: 'macOS footprint (joint "Summary Footprint" of both processes, shared memory counted once)',
  'footprint-sum': 'macOS footprint (sum of both processes; shared memory may count twice)',
  pss: 'Linux PSS (/proc/<pid>/smaps_rollup, summed)', rss: 'Linux RSS (/proc/<pid>/status, summed)',
};
export const methodName = (m) => METHOD[m] ?? m;

function table(head, rows, left = 1) {
  const all = [head, ...rows].map((r) => r.map((c) => String(c ?? '-')));
  const w = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const line = (r) => '  ' + r.map((c, i) => (i < left ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ').trimEnd();
  return [line(all[0]), line(w.map((n) => '-'.repeat(n))), ...all.slice(1).map(line)];
}

const val = (n, unit) => (n == null ? '-' : unit === 'MiB' ? fmt(n) : n.toFixed(1));
const signed = (n, unit) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${val(Math.abs(n), unit)}`;
const span = (s, unit) => (s.n > 1 ? `${val(s.min, unit)} to ${val(s.max, unit)}` : '-');

export const runName = (r, sides) => `${sides.length > 1 ? `${sides.find((s) => s.role === r.side).label} ` : ''}${r.warmup ? 'warm-up' : `run ${r.n}`}`;

export function runLine(r) {
  if (r.error) return `FAILED in ${r.failedIn ?? 'setup'}: ${r.error}${r.peak ? ` (highest so far ${fmt(r.peak)} MiB)` : ''}`;
  return `peak ${fmt(r.peak)} MiB in ${r.peakPhase} (renderer ${fmt(r.peakRenderer)}, GPU ${fmt(r.peakGpu)}), ${r.track} on ${r.tier}, load ${r.loadS}s, ${r.fps ?? '-'} fps`;
}

export function header(rep) {
  const o = ['Memory check: peak of Chrome renderer + GPU process, in MiB', ''];
  for (const s of rep.sides) o.push(`  ${rep.sides.length > 1 ? `${s.label}${s.label === s.role ? '' : ` (${s.role})`}` : 'Build'}: ${s.name}  ${s.query ? `?${s.query}` : '(plain URL, no query)'}`);
  o.push(`  Method: ${methodName(rep.method)}`);
  o.push(`  Sampled every ${rep.options.sampleMs / 1000}s; ${rep.options.raceSeconds}s of racing; window ${rep.options.window.join('x')}`);
  o.push(`  ${rep.options.runs} run${rep.options.runs > 1 ? 's' : ''}${rep.sides.length > 1 ? ' per build, alternating' : ''}${rep.options.warmup ? ', after a discarded warm-up' : ''}; quality ${rep.options.quality}`);
  return o.join('\n');
}

export function render(rep) {
  const o = ['', rep.method === 'footprint' ? 'Runs (MiB). Peak counts shared memory once, so it is below Renderer + GPU.' : 'Runs (MiB)'];
  const gc = rep.runs.some((r) => r.afterGc != null);
  o.push(...table(['Run', 'Peak', 'Renderer', 'GPU', 'Peak in', 'Race avg', ...(gc ? ['After GC'] : []), 'Tier', 'Load s', 'FPS', 'Result'],
    rep.runs.map((r) => [runName(r, rep.sides), fmt(r.peak), fmt(r.peakRenderer), fmt(r.peakGpu), r.peakPhase ?? '-', fmt(r.raceAvg), ...(gc ? [fmt(r.afterGc)] : []), r.tier ?? '-', val(r.loadS, 's'), val(r.fps, 'fps'), r.error ? 'failed' : r.warmup ? 'discarded' : 'ok'])));
  for (const r of rep.runs) if (r.error && r.warmup) o.push(`  ${runName(r, rep.sides)} failed in ${r.failedIn ?? 'setup'}: ${r.error}`);

  const env = rep.runs.find((r) => r.env);
  if (env) {
    const tracks = [...new Set(rep.runs.map((r) => r.track).filter(Boolean))];
    o.push('', `  ${env.browser}${env.headless ? ' headless' : ''}, viewport ${env.env.viewport.join('x')} @${env.env.dpr}x, ${env.env.cores} cores, ${fmt(rep.machine.memoryMiB)} MiB RAM`);
    if (env.env.gl) o.push(`  GPU: ${env.env.gl}`);
    const done = rep.runs.find((r) => r.path && !r.warmup && !r.error) ?? rep.runs.find((r) => r.path && !r.error);
    if (done?.sampleEvery) o.push(`  Readings every ${done.sampleEvery}s on average, longest gap ${Math.max(...rep.runs.filter((r) => !r.warmup && !r.error).map((r) => r.maxGap ?? 0), 0)}s`);
    if (done) o.push(`  Path: ${[...done.path, 'loading', 'race'].join(' > ')}${tracks.length ? ` on ${tracks.join(', ')}` : ''}`);
    const extra = [...new Set(rep.runs.flatMap((r) => r.extra ?? []))];
    if (extra.length) o.push(`  Extra screens passed: ${extra.join(', ')}`);
  }

  const [a, b] = rep.sides.map((s) => ({ ...s, ...rep.summary[s.role] }));
  if (b) {
    o.push('', `Comparison (${a.label}: ${a.ok}/${a.runs} runs, ${b.label}: ${b.ok}/${b.runs} runs; difference = ${b.label} - ${a.label})`);
    const rows = METRICS.filter(([k]) => rep.diff[k]).map(([k, name, unit]) => {
      const x = a.metrics[k], y = b.metrics[k], d = rep.diff[k];
      return [`${name} (${unit})`, val(x.median, unit), span(x, unit), val(y.median, unit), span(y, unit), signed(d.diff, unit), d.pct == null ? '-' : `${signed(d.pct, '%')}%`];
    });
    if (rows.length) o.push(...table(['Metric', `${a.label} median`, 'range', `${b.label} median`, 'range', 'Difference', 'Change'], rows));
    const d = rep.diff.peak;
    if (d) {
      o.push('', `  ${d.diff === 0 ? `${b.label} and ${a.label} have the same median peak.` : `${b.label} peaks ${fmt(Math.abs(d.diff))} MiB (${Math.abs(d.pct)}%) ${d.diff < 0 ? 'lower' : 'higher'} than ${a.label}.`}`);
      if (d.withinNoise) o.push('  The difference is smaller than the spread between runs; add runs before trusting it.');
      else if (a.ok < 2 || b.ok < 2) o.push('  One run per build gives no measure of noise.');
    } else o.push('  No comparison: one side has no completed runs.');
  } else if (a.ok > 1) {
    o.push('', `Summary of ${a.ok} runs`);
    o.push(...table(['Metric', 'Median', 'Range', 'Spread'], METRICS.filter(([k]) => a.metrics[k]).map(([k, name, unit]) => { const s = a.metrics[k]; return [`${name} (${unit})`, val(s.median, unit), span(s, unit), val(s.range, unit)]; })));
  } else if (a.ok === 1) {
    const r = rep.runs.find((x) => !x.warmup && !x.error);
    o.push(`  Peak by phase: ${Object.entries(r.phases).map(([k, v]) => `${k} ${fmt(v)}`).join(', ')}`);
  }

  o.push('');
  if (rep.budget === 'off') o.push('  Budget: not checked (--budget off)');
  for (const j of rep.verdict.judged) o.push(`  Budget${b ? ` for ${b.label}` : ''} (${j.tier}${rep.provisional ? ', provisional' : ''}): ${fmt(j.budget)} MiB; ${j.what} ${fmt(j.value)} MiB is ${Math.round((j.value / j.budget) * 100)}% of it`);
  for (const w of rep.verdict.warnings) o.push(`  WARN ${w}`);
  for (const f of rep.verdict.failures) o.push(`  FAIL ${f.message}`);
  o.push('', `MEMORY ${rep.verdict.status.toUpperCase()}${rep.verdict.failures.length ? `: ${rep.verdict.failures[0].message}${rep.verdict.failures.length > 1 ? ` (+${rep.verdict.failures.length - 1} more)` : ''}` : ''}`);
  return o.join('\n');
}
