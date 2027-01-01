import type { Metric, Results } from './model';
import { unitText } from './plot';

export function fmt(v: number | null | undefined, unit = '') {
  if (v === null || v === undefined) return '–';
  if (unit === 'count') return String(Math.round(v * 10) / 10);
  if (unit === 'x') return v.toFixed(3);
  if (Number.isInteger(v)) return String(v);
  const a = Math.abs(v);
  return a === 0 ? '0' : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toFixed(3);
}
const shown = (m?: Metric) => (!m ? '–' : m.value === null ? (m.status === 'unsupported' || m.status === 'error' ? m.status : '–') : (m.bound ?? '') + fmt(m.value, m.unit));
const range = (m: Metric) => (m.lo == null && m.hi == null ? '' : m.lo === m.hi ? fmt(m.lo, m.unit) : m.hi == null ? `≥ ${fmt(m.lo, m.unit)}` : m.lo == null ? `≤ ${fmt(m.hi, m.unit)}` : `${fmt(m.lo, m.unit)} – ${fmt(m.hi, m.unit)}`);
const BADGE: Record<string, string> = { pass: '✅ pass', miss: '❌ miss', info: 'info', unsupported: '➖ unsupported', error: '💥 error' };
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** How much of the half-tolerance the error uses. */
const offBy = (m: Metric) => (m.value === null || m.target === undefined ? '' : `${m.value - m.target >= 0 ? '+' : '−'}${fmt(Math.abs(m.value - m.target), m.unit)}`);

export function report(r: Results, prev?: Results, images: { file: string; title: string }[] = []) {
  const { meta, summary: s } = r;
  const L: string[] = [];
  L.push(`# Handling evaluation: ${meta.label}`, '');
  L.push(`**${s.pass} pass · ${s.miss} miss** · ${s.unsupported} unsupported · ${s.error} errors · ${s.info} informational`, '');
  L.push(`Class \`${meta.speedClass}\` · racer \`${meta.racerId}\` · kart \`${meta.kartId}\` · controller \`${meta.controller}\`${meta.commit ? ` · commit \`${meta.commit}\`` : ''} · targets ${meta.targets}${meta.tolScale !== 1 ? ` (tolerance ×${meta.tolScale})` : ''}`, '');
  const old = new Map(prev?.metrics.map((m) => [m.id, m]));
  if (prev) {
    L.push(`Compared with **${prev.meta.label}**${prev.meta.commit ? ` (\`${prev.meta.commit}\`)` : ''}, class \`${prev.meta.speedClass}\`: ${prev.summary.pass} pass · ${prev.summary.miss} miss · ${prev.summary.unsupported} unsupported.`, '');
    const flipped = r.metrics.filter((m) => old.has(m.id) && old.get(m.id)!.status !== m.status);
    if (flipped.length) { L.push('## Status changes', ''); for (const m of flipped) L.push(`- \`${m.id}\`: ${old.get(m.id)!.status} → **${m.status}** (${shown(old.get(m.id))} → ${shown(m)})`); L.push(''); }
  }
  for (const im of images) L.push(`![${im.title}](${im.file})`, '');

  const head = `| Metric | Measured | Target | Accepted | Off by |${prev ? ' Previous | Change |' : ''} Result | Notes |`;
  const rule = `|---|--:|--:|--:|--:|${prev ? '--:|--:|' : ''}---|---|`;
  const row = (m: Metric) => {
    const u = m.unit && m.unit !== 'fraction' && m.unit !== 'count' ? ` ${unitText(m.unit)}` : '';
    const o = old.get(m.id);
    let cmp = '';
    if (prev) {
      const d = o?.value != null && m.value != null ? m.value - o.value : null;
      cmp = ` ${shown(o)} | ${d === null ? '' : Math.abs(d) < 5e-4 ? '=' : (d > 0 ? '+' : '−') + fmt(Math.abs(d), m.unit)} |`;
    }
    const note = [m.confidence && `${m.confidence} confidence`, m.note].filter(Boolean).join('; ');
    return `| ${cell(m.label)}<br>\`${m.id}\` | ${shown(m)}${m.value === null ? '' : u} | ${m.target === undefined ? '' : fmt(m.target, m.unit)} | ${range(m)} | ${m.lo == null && m.hi == null ? '' : offBy(m)} |${cmp} ${BADGE[m.status]} | ${cell(note)} |`;
  };
  const bad = r.metrics.filter((m) => m.status === 'miss' || m.status === 'error');
  if (bad.length) L.push('## Misses', '', head, rule, ...bad.map(row), '');
  L.push('## All measurements', '');
  for (const sc of r.scenarios) {
    L.push(`### ${sc.title}`, '');
    for (const n of sc.notes ?? []) L.push(`> ${n}`, '');
    L.push(head, rule, ...r.metrics.filter((m) => m.scenario === sc.id).map(row), '');
  }
  return L.join('\n');
}
