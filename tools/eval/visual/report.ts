import type { Pose } from '../../../src/debug/replay/visual/types';
import type { Finding, FrameStats } from './heuristics';
import type { Comparison, RegressLimits } from './regress';

export type Severity = 'high' | 'medium' | 'low';
export const SEVERITIES = ['low', 'medium', 'high'] as const;
export const severityOf = (s: number): Severity => (s >= 70 ? 'high' : s >= 45 ? 'medium' : 'low');

export interface Issue extends Omit<Finding, 'mask'> { rank: number; severity: Severity; view: string; pose: Pose; link: string; image?: string; alsoIn: string[] }
export interface ViewResult { name: string; pose: Pose; link: string; image: string; debug?: string; time?: string | number; weather?: string; trackS?: number; stats: FrameStats; issues: number; notes?: string[] }
export interface RegressResult extends Omit<Comparison, 'diff'> { view: string; pass: boolean; failures: string[]; image: string }
export interface Report {
  tool: 'visual'; version: 1; createdAt: string; commit: string | null;
  query: Record<string, string>; size: string; renderer: string; checks: string[]; at: number; sweep?: Pose[];
  summary: { views: number; issues: number; byKind: Record<string, number>; bySeverity: Record<string, number>; passed: boolean; exitCode: number };
  issues: Issue[]; views: ViewResult[]; sheets: string[];
  regression?: { baseline: string; limits: RegressLimits; failed: number; missing: string[]; results: RegressResult[] };
  errors: string[]; seconds: number;
}

/** Sort by score and fold repeats of the same fault seen from other views. */
export function rankIssues(list: Issue[]): Issue[] {
  const out: Issue[] = [];
  for (const i of [...list].sort((a, b) => b.score - a.score)) {
    const dup = out.find((o) => o.kind === i.kind && o.view !== i.view && o.world && i.world &&
      Math.hypot(o.world[0] - i.world[0], o.world[1] - i.world[1], o.world[2] - i.world[2]) < Math.max(6, (i.metrics.distance ?? 0) * 0.1) &&
      (o.kind === 'hole' || o.objects?.[0] === i.objects?.[0]));
    if (dup) { if (!dup.alsoIn.includes(i.view)) dup.alsoIn.push(i.view); } else out.push(i);
  }
  out.forEach((i, k) => (i.rank = k + 1));
  return out;
}

export const EXIT = { ok: 0, issues: 3, regression: 4 };
export function exitCode(issues: { severity: Severity }[], failOn: string, regFailed: number): number {
  if (regFailed > 0) return EXIT.regression;
  if (failOn === 'never') return EXIT.ok;
  const min = SEVERITIES.indexOf(failOn as Severity);
  if (min < 0) throw new Error(`--fail-on must be never|low|medium|high (got '${failOn}')`);
  return issues.some((i) => SEVERITIES.indexOf(i.severity) >= min) ? EXIT.issues : EXIT.ok;
}

const esc = (s: string) => s.replace(/\|/g, '\\|');
export function toMarkdown(r: Report): string {
  const L: string[] = [];
  const q = Object.entries(r.query).filter(([k]) => k !== 'vprobe' && k !== 'hud').map(([k, v]) => `${k}=${v}`).join('&');
  L.push('# Visual evaluation', '', `**${r.summary.passed ? 'PASS' : 'FAIL'}** · ${r.summary.views} views · ${r.summary.issues} issues (${SEVERITIES.slice().reverse().map((s) => `${r.summary.bySeverity[s] ?? 0} ${s}`).join(', ')})`, '');
  L.push(`Query \`${q || '(default)'}\` · ${r.size} · commit \`${r.commit?.slice(0, 10) ?? '?'}\` · checks: ${r.checks.join(', ') || 'none'} · ${r.seconds.toFixed(0)} s`, '');
  if (Object.keys(r.summary.byKind).length) {
    L.push('| Kind | Count |', '| --- | --- |', ...Object.entries(r.summary.byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`), '');
  }
  if (r.regression) {
    const g = r.regression;
    L.push('## Regression', '', `Baseline \`${g.baseline}\`: ${g.failed} of ${g.results.length} views failed. Limits: mean error ≤ ${g.limits.maxError}, changed ≤ ${(g.limits.maxChanged * 100).toFixed(2)}%, SSIM ≥ ${g.limits.minSsim}.`, '');
    L.push('| View | Mean error | Changed | SSIM | Result | Diff |', '| --- | --- | --- | --- | --- | --- |');
    for (const x of [...g.results].sort((a, b) => a.ssim - b.ssim)) L.push(`| ${x.view} | ${x.meanError.toFixed(2)} | ${(x.changed * 100).toFixed(2)}% | ${x.ssim.toFixed(3)} | ${x.pass ? 'ok' : `**FAIL** ${x.failures.join('; ')}`} | [diff](${x.image}) |`);
    if (g.missing.length) L.push('', `No baseline for: ${g.missing.join(', ')}`);
    L.push('');
  }
  L.push('## Issues', '');
  if (!r.issues.length) L.push('No issues found.', '');
  else {
    L.push('| # | Severity | Score | Kind | View | Summary | Objects |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const i of r.issues) L.push(`| ${i.rank} | ${i.severity} | ${i.score} | ${i.kind} | ${i.view} | ${esc(i.summary)} | ${esc((i.objects ?? []).slice(0, 2).join(i.kind === 'zfight' ? ' vs ' : ', '))} |`);
    L.push('', 'Crops show the raw close-up on the left and the annotation on the right. For pop-in the left side is the frame before the change.', '');
    for (const i of r.issues) {
      L.push(`### ${i.rank}. ${i.kind} (${i.severity}, ${i.score}): ${i.view}`, '', i.summary, '');
      L.push(`- Camera: \`${i.link}\``);
      if (i.world) L.push(`- Location: (${i.world.map((v) => v.toFixed(1)).join(', ')})`);
      if (i.objects?.length) L.push(`- Objects: ${i.objects.map((o) => `\`${o}\``).join(', ')}`);
      if (i.alsoIn.length) L.push(`- Also seen in: ${i.alsoIn.join(', ')}`);
      L.push('');
      if (i.image) L.push(`![${i.kind} ${i.view}](${i.image})`, '');
    }
  }
  if (r.sheets.length) L.push('## Contact sheets', '', ...r.sheets.flatMap((s) => [`![${s}](${s})`, '']));
  if (r.errors.length) L.push('## Game errors', '', ...r.errors.map((e) => `- ${e}`), '');
  L.push('## Views', '', '| View | Issues | Mean luma | Link |', '| --- | --- | --- | --- |');
  for (const v of r.views) L.push(`| [${v.name}](${v.image}) | ${v.issues}${v.notes?.length ? ` (${v.notes.join('; ')})` : ''} | ${v.stats.mean.toFixed(0)} | \`${v.link}\` |`);
  return L.join('\n') + '\n';
}
