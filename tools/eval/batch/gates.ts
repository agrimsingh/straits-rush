/** Pass/fail gates and regression comparison between two summaries. */
import type { Gates, TrackSummary } from './aggregate';
import type { Summary } from './output';
import { r3 } from './model';

/** Shorthand flags: name -> [metric, direction]. */
export const GATE_FLAGS: Record<string, [string, 'min' | 'max']> = {
  'fail-under': ['finish-rate', 'min'],
  'min-finish-rate': ['finish-rate', 'min'],
  'max-dnf-rate': ['dnf-rate', 'max'],
  'max-stuck': ['stuck', 'max'],
  'max-falls': ['falls', 'max'],
  'max-respawns': ['respawns', 'max'],
  'max-wall-hits': ['wall-hits', 'max'],
  'max-backslides': ['backslides', 'max'],
  'max-crashes': ['crashes', 'max'],
  'min-overtakes': ['overtakes', 'min'],
};
export const METRICS = ['races', 'crashes', 'finish-rate', 'dnf-rate', 'timeout-rate', 'stuck', 'falls', 'respawns', 'wall-hits', 'hits', 'bumps', 'backslides', 'slow-loss', 'lap', 'race', 'winner-time', 'overtakes', 'spread', 'correlation', 'item-uses'];

export interface Gate { metric: string; op: '<' | '<=' | '>' | '>='; value: number; source: string }
export interface GateResult { track: string; gate: string; actual: number | null; pass: boolean }

function value(metric: string, v: string) {
  const pct = v.trim().endsWith('%');
  let n = Number(pct ? v.trim().slice(0, -1) : v) / (pct ? 100 : 1);
  if (!v.trim() || !Number.isFinite(n)) throw new Error(`gate value '${v}' is not a number`);
  // Rates given as a percentage without the sign.
  if (metric.endsWith('-rate') && n > 1 && n <= 100 && !pct) n /= 100;
  return n;
}

export function parseGates(args: Record<string, any>): Gate[] {
  const out: Gate[] = [];
  for (const [flag, [metric, dir]] of Object.entries(GATE_FLAGS)) if (args[flag] !== undefined) out.push({ metric, op: dir === 'min' ? '>=' : '<=', value: value(metric, String(args[flag])), source: `--${flag}` });
  if (args.gate !== undefined) for (const g of String(args.gate).split(',')) {
    const m = /^\s*([a-z-]+)\s*(<=|>=|<|>)\s*(.+)$/.exec(g);
    if (!m || !METRICS.includes(m[1])) throw new Error(`bad --gate '${g}'. Use metric<=value with one of: ${METRICS.join(', ')}`);
    out.push({ metric: m[1], op: m[2] as Gate['op'], value: value(m[1], m[3]), source: '--gate' });
  }
  return out;
}

export function checkGates(gates: Gate[], tracks: { id: string; metrics: Gates }[]): GateResult[] {
  return tracks.flatMap((t) => gates.map((g) => {
    const v = t.metrics[g.metric] ?? null;
    const pass = v !== null && (g.op === '<' ? v < g.value : g.op === '<=' ? v <= g.value : g.op === '>' ? v > g.value : v >= g.value);
    return { track: t.id, gate: `${g.metric} ${g.op} ${g.value}`, actual: v, pass };
  }));
}

// ---------------- compare ----------------

/** worse: +1 when higher is worse, -1 when lower is worse, 0 informational. abs: smallest change that matters. */
interface Rule { worse: -1 | 0 | 1; abs: number; rel?: number }
const RULES: Record<string, Rule> = {
  races: { worse: 0, abs: 0 },
  crashes: { worse: 1, abs: 0.5 },
  'finish-rate': { worse: -1, abs: 0.02, rel: 0 },
  'timeout-rate': { worse: 1, abs: 0.02, rel: 0 },
  stuck: { worse: 1, abs: 0.1 },
  falls: { worse: 1, abs: 0.1 },
  respawns: { worse: 1, abs: 0.15 },
  'wall-hits': { worse: 1, abs: 0.5 },
  backslides: { worse: 1, abs: 0.5 },
  'slow-loss': { worse: 1, abs: 0.75 },
  overtakes: { worse: -1, abs: 1 },
  spread: { worse: 1, abs: 1 },
  correlation: { worse: 1, abs: 0.15, rel: 0 },
  hits: { worse: 0, abs: 0.5 },
  bumps: { worse: 0, abs: 1 },
  lap: { worse: 0, abs: 0.1 },
  race: { worse: 0, abs: 0.3 },
  'item-uses': { worse: 0, abs: 1 },
};
const SD: Record<string, [string, (t: any) => any]> = {
  stuck: ['perRace', (t) => t.incidents?.stuck], falls: ['perRace', (t) => t.incidents?.fall], respawns: ['perRace', (t) => t.incidents?.respawn],
  'wall-hits': ['perRace', (t) => t.incidents?.wallHit], backslides: ['perRace', (t) => t.incidents?.backslide],
  overtakes: ['mean', (t) => t.overtakes?.dist], spread: ['mean', (t) => t.spread?.gap], correlation: ['mean', (t) => t.spread?.correlationDist],
};

export interface Change { track: string; metric: string; a: number | null; b: number | null; delta: number | null; rel: number | null; verdict: 'regression' | 'improvement' | 'changed' | 'same' }
export interface Comparison { regressions: number; improvements: number; warnings: string[]; changes: Change[] }

export function compare(A: Summary, B: Summary, tolerance = 0.1): Comparison {
  for (const [n, s] of [['A', A], ['B', B]] as const) if (!s || !Array.isArray(s.tracks)) throw new Error(`${n} is not a batch summary.json`);
  const changes: Change[] = [], warnings: string[] = [];
  for (const k of ['seed', 'races', 'karts', 'config', 'run'] as const) {
    if (JSON.stringify(A.settings?.[k]) !== JSON.stringify(B.settings?.[k])) warnings.push(`setting '${k}' differs: ${JSON.stringify(A.settings?.[k])} -> ${JSON.stringify(B.settings?.[k])}`);
  }
  const add = (track: string, metric: string, a: number | null | undefined, b: number | null | undefined, r: Rule, noise = 0) => {
    a ??= null; b ??= null;
    if (a === null || b === null) { if (a !== b) changes.push({ track, metric, a, b, delta: null, rel: null, verdict: 'changed' }); return; }
    const d = b - a, rel = a ? d / Math.abs(a) : null;
    const big = Math.abs(d) >= Math.max(r.abs, Math.abs(a) * (r.rel ?? tolerance), noise) && d !== 0;
    const verdict = !big ? 'same' : r.worse === 0 ? 'changed' : d * r.worse > 0 ? 'regression' : 'improvement';
    changes.push({ track, metric, a, b, delta: r3(d), rel: rel === null ? null : r3(rel), verdict });
  };
  const byId = new Map(B.tracks.map((t) => [t.id, t]));
  for (const a of A.tracks) {
    const b = byId.get(a.id);
    if (!b) { warnings.push(`track '${a.id}' is missing from B`); continue; }
    for (const [m, r] of Object.entries(RULES)) {
      let noise = 0;
      const [key, get] = SD[m] ?? [];
      const da = get?.(a), db = get?.(b);
      if (da && db && a.completed > 2 && b.completed > 2 && da[key!] !== undefined) noise = 2 * Math.hypot(da.sd / Math.sqrt(da.n ?? a.completed), db.sd / Math.sqrt(db.n ?? b.completed));
      if (m === 'finish-rate' || m === 'timeout-rate') {
        const na = a.races * (m === 'finish-rate' ? Math.max(1, a.karts) : 1), nb = b.races * (m === 'finish-rate' ? Math.max(1, b.karts) : 1);
        const p = a.metrics[m] ?? 0, q = b.metrics[m] ?? 0;
        if (na && nb) noise = 2 * Math.sqrt((p * (1 - p)) / na + (q * (1 - q)) / nb);
      }
      add(a.id, m, a.metrics[m], b.metrics[m], r, noise);
    }
    if (a.overtakes && b.overtakes && a.overtakes.source !== b.overtakes.source) warnings.push(`${a.id}: overtake source changed (${a.overtakes.source} -> ${b.overtakes.source})`);
    for (const sa of (a as TrackSummary).shortcuts ?? []) {
      const sb = b.shortcuts?.find((s) => s.id === sa.id);
      if (!sb) { warnings.push(`${a.id}: shortcut '${sa.id}' is missing from B`); continue; }
      add(a.id, `shortcut ${sa.id} usage`, sa.usage, sb.usage, { worse: 0, abs: 0.05 });
      add(a.id, `shortcut ${sa.id} payoff`, sa.payoff, sb.payoff, { worse: 0, abs: 0.5 });
    }
  }
  for (const b of B.tracks) if (!A.tracks.some((a) => a.id === b.id)) warnings.push(`track '${b.id}' is missing from A`);
  if (!A.tracks.some((a) => byId.has(a.id))) warnings.push('no tracks in common');
  for (const ia of A.items?.items ?? []) {
    const ib = B.items?.items.find((i) => i.id === ia.id);
    if (!ib) { warnings.push(`item '${ia.id}' is missing from B`); continue; }
    const noise = ia.gainSamples > 1 && ib.gainSamples > 1 ? 2 * Math.hypot((ia.gainSd ?? 0) / Math.sqrt(ia.gainSamples), (ib.gainSd ?? 0) / Math.sqrt(ib.gainSamples)) : 0;
    add('*', `item ${ia.id} gain`, ia.gain, ib.gain, { worse: 0, abs: 0.2 }, noise);
  }
  return { regressions: changes.filter((c) => c.verdict === 'regression').length, improvements: changes.filter((c) => c.verdict === 'improvement').length, warnings, changes };
}
