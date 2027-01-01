import type { Measured, Metric, Series, Status } from './suite';

export const fmt = (v: number): string => {
  if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  return String(Number(a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(3)));
};

export function fmtValue(v: Measured | Metric['target'], m?: Metric, isMeasured = false): string {
  if (v === null) return '–';
  if (typeof v === 'number') return fmt(v);
  if (Array.isArray(v)) {
    if (Array.isArray(v[0])) return isMeasured && m?.error != null ? `err ${m.error > 0 ? '+' : ''}${fmt(m.error)}` : `${v.length} pts`;
    if (v.length > 4) return isMeasured && m?.error != null ? `err ${m.error > 0 ? '+' : ''}${fmt(m.error)}` : `${v.length} values`;
    return (v as number[]).map(fmt).join(m?.mode === 'within' && !isMeasured ? ' to ' : ' / ');
  }
  return Object.entries(v).map(([k, x]) => `${k} ${fmt(x)}`).join(', ');
}

export function summarise(metrics: Metric[]): Record<Status, number> {
  const c: Record<Status, number> = { pass: 0, fail: 0, missing: 0, unmeasured: 0, pending: 0 };
  for (const m of metrics) c[m.status]++;
  return c;
}

export const isScored = (m: Metric) => m.status === 'pass' || m.status === 'fail' || m.status === 'missing';

/** Saved alongside metrics.json; feed it back with --compare. */
export interface SeriesFile {
  label: string;
  tuning: unknown;
  metrics: Metric[];
  series: Series;
}

export function toMarkdown(metrics: Metric[], info: Record<string, number | string>, label: string, cmp?: SeriesFile): string {
  const c = summarise(metrics);
  const other = new Map(cmp?.metrics.map((m) => [m.key, m]));
  const L = [`# Handling evaluation: ${label}`, '',
    `${c.pass} pass, ${c.fail} out of tolerance, ${c.missing} not measurable, ${c.unmeasured} unmeasured, ${c.pending} awaiting Stage B.`, '',
    'Error is the worst signed deviation; score is |error| / tolerance (above 1 fails).', ''];
  L.push(`| Metric | Measured |${cmp ? ` ${cmp.label} |` : ''} Target | Tol | Unit | Conf | Score | Result | Note |`);
  L.push(`|---|---|${cmp ? '---|' : ''}---|---|---|---|---|---|---|`);
  const order: Partial<Record<Status, number>> = { missing: 0, fail: 1, pass: 2 };
  for (const m of metrics.filter(isScored).sort((a, b) => order[a.status]! - order[b.status]!)) {
    const o = other.get(m.key);
    const ov = cmp ? ` ${o ? `${fmtValue(o.measured, o, true)} (${o.status})` : '–'} |` : '';
    const res = m.status === 'pass' ? 'pass' : `**${m.status}**`;
    L.push(`| ${m.key} | ${fmtValue(m.measured, m, true)} |${ov} ${fmtValue(m.target, m)} | ±${fmt(m.tol)} | ${m.unit} | ${m.confidence} | ${m.score === null ? '–' : m.score.toFixed(2)} | ${res} | ${m.note ?? ''} |`);
  }
  const rest = metrics.filter((m) => !isScored(m));
  if (rest.length) {
    L.push('', '## Not measured', '', '| Metric | Target | Status | Reason |', '|---|---|---|---|');
    for (const m of rest) L.push(`| ${m.key} | ${fmtValue(m.target)} ${m.unit} | ${m.status} | ${m.note ?? ''} |`);
  }
  L.push('', '## Extra readings', '', '| Reading | Value |', '|---|---|');
  for (const [k, v] of Object.entries(info)) L.push(`| ${k} | ${v} |`);
  return L.join('\n') + '\n';
}
