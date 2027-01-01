// Compares metrics with design targets and across paired runs.
import { ITEMS } from '../../items/catalog';
import type { Metrics } from './metrics';
import table from './targets.json';

interface Target { id: string; path?: string; ratio?: string; role?: string; stat?: string; min?: number; max?: number; items?: string; when?: string[]; class?: string; relaxed?: (number | null)[]; expert?: (number | null)[] }

export interface Check { metric: string; value: number; target: string; status: 'pass' | 'low' | 'high' }
export const ROUTE_SHARE = [0.2, 0.8];
const T = table as Target[];

export const pick = (m: unknown, path: string): number | null => {
  const v = path.split('.').reduce<any>((o, k) => o?.[k], m);
  return typeof v === 'number' ? v : null;
};
const round = (v: number) => Math.round(v * 1000) / 1000;
function check(metric: string, value: number | null, min?: number | null, max?: number | null): Check[] {
  if (value === null || !Number.isFinite(value)) return [];
  const target = min != null && max != null ? `${min}..${max}` : min != null ? `>= ${min}` : `<= ${max}`;
  return [{ metric, value: round(value), target, status: min != null && value < min ? 'low' : max != null && value > max ? 'high' : 'pass' }];
}
const range = (t: Target, cls: string) => (t as any)[cls] ?? [t.min, t.max];

export function evaluate(m: Metrics, scenario = 'default', proxy = 'mid'): Check[] {
  const out: Check[] = [];
  for (const t of T) {
    if (t.ratio || (t.items && (t.items === 'on') !== !!m.items) || (t.class && t.class !== m.classId)) continue;
    if (t.when && !t.when.includes(scenario) && !t.when.includes(`${scenario}:${proxy}`)) continue;
    let path = t.path;
    if (t.role) {
      const fam = ITEMS.find((i) => i.role === t.role)?.family;
      path = fam && `itemStats.${fam}.${t.stat}`;
    }
    const [lo, hi] = range(t, m.classId ?? '');
    if (path) out.push(...check(t.id, pick(m, path), lo, hi));
  }
  for (const [id, r] of Object.entries(m.routes)) out.push(...check(`route ${id}`, r.share, ROUTE_SHARE[0], ROUTE_SHARE[1]));
  return out;
}

export const ratioChecks = (a: Metrics, b: Metrics): Check[] =>
  T.filter((t) => t.ratio).flatMap((t) => { const x = pick(a, t.ratio!), y = pick(b, t.ratio!); return x !== null && y ? check(t.id, x / y, t.min, t.max) : []; });

function md(head: string[], rows: (string | number | null)[][]) {
  const all = [head, ...rows].map((r) => r.map((c) => (c === null ? '-' : String(c))));
  const w = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  const line = (r: string[]) => `| ${r.map((c, i) => c.padEnd(w[i])).join(' | ')} |`;
  return [line(all[0]), `|${w.map((n) => '-'.repeat(n + 2)).join('|')}|`, ...all.slice(1).map(line)].join('\n');
}

export const checkTable = (c: Check[]) => `${c.filter((x) => x.status === 'pass').length}/${c.length} targets met\n\n${md(['metric', 'value', 'target', 'status'], c.map((x) => [x.metric, x.value, x.target, x.status]))}`;

const PAIRED = ['completion.winnerTime.median', 'spread.firstToSecond.median', 'spread.firstToLast.median', 'spread.firstToLastPct.median', 'spread.atWin.median',
  'action.cleanOvertakes.median', 'action.leadChanges.mean', 'action.leadersAfterThird.median', 'action.midwayLeaderWins', 'correlation.skill', 'correlation.grid', 'correlation.frontVsBack',
  'respawns.perRacer', 'subject.winRate', 'subject.place', 'subject.time', 'subject.company'];

export function pairedTable(a: Metrics, b: Metrics, na: string, nb: string): string {
  return md(['metric', na, nb, `${na}/${nb}`], PAIRED.flatMap((p) => {
    const x = pick(a, p), y = pick(b, p);
    return x === null && y === null ? [] : [[p, x, y, x !== null && y !== null && y > 0 && !p.startsWith('correlation') ? round(x / y) : null]];
  }));
}

export function sweepTable(runs: { name: string; m: Metrics; checks: Check[] }[]): string {
  const ids = [...new Set(runs.flatMap((r) => r.checks.map((c) => c.metric)))];
  const rows: (string | number)[][] = ids.map((id) => {
    const cells = runs.map((r) => r.checks.find((c) => c.metric === id));
    return [id, cells.find(Boolean)!.target, ...cells.map((c) => (!c ? '-' : c.status === 'pass' ? `${c.value}` : `${c.value} ${c.status === 'low' ? 'LOW' : 'HIGH'}`))];
  });
  rows.push(['met', '', ...runs.map((r) => `${r.checks.filter((c) => c.status === 'pass').length}/${r.checks.length}`)]);
  return md(['metric', 'target', ...runs.map((r) => r.name)], rows);
}
