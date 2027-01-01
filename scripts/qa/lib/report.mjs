const RANK = { fail: 0, warn: 1, info: 2 };
export const sortFindings = (fs) => [...fs].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
export const verdict = (fs) => (fs.some((f) => f.severity === 'fail') ? 'fail' : fs.some((f) => f.severity === 'warn') ? 'warn' : 'pass');
export const cell = (s, n = 300) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return (t.length > n ? t.slice(0, n) + '…' : t).replace(/\|/g, '\\|'); };
export const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map((x) => cell(x ?? '')).join(' | ')} |`)].join('\n');
const code = (s) => (s ? `\`${s}\`` : '');
export const findingsTable = (fs) => (fs.length ? table(['#', 'Severity', 'Team', 'Stage', 'Rule', 'Where', 'Finding'], fs.map((f, i) => [i + 1, f.severity, f.owner, f.stage, f.rule, [code(f.file), f.case, code(f.commit)].filter(Boolean).join(' '), f.message])) : 'No findings.');

export function markdown(r) {
  const o = [`# QA gate: ${r.status.toUpperCase()}`, '', `${r.ref} @ \`${r.commit.slice(0, 10)}\`${r.dirty ? ' (uncommitted changes)' : ''} · ${r.mode} mode · ${(r.ms / 1000).toFixed(1)}s · ${r.startedAt}`, '', `${r.counts.fail} failures, ${r.counts.warn} warnings, ${r.counts.info} notes.`, '', '## Stages', '',
    table(['Stage', 'Status', 'Time', 'Summary'], r.stages.map((s) => [s.name, s.status, `${(s.ms / 1000).toFixed(1)}s`, s.summary])), '', '## Findings', '', findingsTable(r.findings)];
  const d = r.data;
  if (d.browser?.sheet) o.push('', '## Contact sheet', '', `![contact sheet](${d.browser.sheet})`);
  if (d.sim?.results?.length) o.push('', '## Headless races', '', table(['Track', 'Races', 'Length m', 'Lead m', 'Median m', 'Stalled', 'Deterministic', 'ms / sim s', 'Events'], d.sim.results.map((s) => [s.track + (s.stub ? ' (stub)' : ''), s.races, s.length, s.leadM, s.medianM, s.stalled, s.deterministic, s.msPerSimSec, s.error ?? Object.entries(s.events).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ')])));
  if (d.browser?.cases?.length) o.push('', '## Browser matrix', '', `${d.browser.renderer ?? ''} · ${d.browser.server ?? ''}`, '', table(['Case', 'Status', 'fps', 'p95 ms', 'Max ms', 'Long', 'Draws', 'Tris', 'Time s'], d.browser.cases.map((c) => [c.shot ? `[${c.name}](${c.shot})` : c.name, c.status, c.timing?.fps, c.timing?.p95Ms, c.timing?.maxMs, c.timing?.long, c.perf?.drawCalls, c.perf?.triangles, c.ms !== undefined ? (c.ms / 1000).toFixed(1) : ''])));
  const leak = d.browser?.cases?.find((c) => c.leak)?.leak;
  if (leak) o.push('', '### Restart samples', '', table(Object.keys(leak[0]), leak.map(Object.values)));
  if (d.memory?.runs?.length) o.push('', '## Process memory', '', table(['Run', 'Tier', 'Track', 'Peak MiB', 'Renderer MiB', 'GPU MiB', 'Race avg MiB', 'Result'], d.memory.runs.map((r) => [r.warmup ? 'warm-up' : r.n, r.tier, r.track, r.peak, r.peakRenderer, r.peakGpu, r.raceAvg, r.error ?? 'ok'])));
  if (d.size) o.push('', '## Size', '', `${(d.size.gzipBytes / 1048576).toFixed(2)} MB gzipped, ${(d.size.rawBytes / 1048576).toFixed(2)} MB raw, ${d.size.files} files. Largest: ${d.size.largest.map((f) => `\`${f.file}\` ${(f.bytes / 1024).toFixed(0)} KB`).join(', ')}.`);
  if (d.modules?.length) o.push('', '## Discovered modules', '', table(['Kind', 'Id', 'Slot', 'Stub', 'Team', 'File'], d.modules.map((m) => [m.kind, m.id ?? m.types?.join(','), m.slot, m.stub ? 'yes' : '', m.owner, code(m.file)])));
  return o.join('\n') + '\n';
}
