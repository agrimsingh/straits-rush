// Runs that other folders add to the shared floodlit circuit. Light enough for any system file to import.
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { BLEND, RUNS, SYSTEM, weight, type RunDef, type Span } from './gate';
import type { RunHooks } from './hooks';

/** One registered run. `s1 < s0` (or `s1` past the lap length) crosses the start line. */
export interface RunEntry extends RunDef {
  /** Unique name, normally the folder name, e.g. 'fixtures-home'. */
  id: string;
  /** Track id. Default 'marina-night'. */
  track?: string;
  /** Exclusion owner, root name and crowd id prefix. Default `lookdev-trial-<id>`. */
  owner?: string;
  /** Name of the debug object on `window`. Default `__<id>` with dashes as underscores. */
  debug?: string;
  /** Game system that registered the run. */
  system?: string;
  /** Build while the race loads even when the camera starts far away. */
  eager?: boolean;
  /** Metres from the camera beyond which the run is hidden. */
  cull?: number;
  /** Placement and marking hooks, loaded only when the run is built. */
  hooks?: RunHooks | (() => Promise<RunHooks | { default: RunHooks }>);
}

export const BUILTIN = 'fixtures';
const registered = new Map<string, RunEntry>();

export const ownerOf = (e: RunEntry) => e.owner ?? `lookdev-trial-${e.id}`;
export const debugOf = (e: RunEntry) => e.debug ?? `__${e.id.replace(/[^A-Za-z0-9]/g, '_')}`;
export const trackIdOf = (e: RunEntry) => e.track ?? 'marina-night';

/** Add a run. Returns a function that withdraws it. Register before the race starts. */
export function registerRun(e: RunEntry): () => void {
  registered.set(e.id, e);
  return () => { if (registered.get(e.id) === e) registered.delete(e.id); };
}

/**
 * System for a run kept in its own folder:
 * `export default fixturesRun({ id: 'fixtures-home', s0: 4350, s1: 300, hooks: () => import('./hooks') });`
 */
export function fixturesRun(...runs: RunEntry[]): () => GameSystem {
  return () => {
    const id = `lookdev-trial-${runs[0].id}`;
    const off = runs.map((r) => registerRun({ system: id, ...r }));
    return { id, order: 30.5, inSandbox: false, dispose() { off.forEach((f) => f()); } };
  };
}

/** Runs for a track: the built-in ones first. `?fixtures=<id>,<id>` keeps only those; `?<id>=0` drops one. */
export function runsFor(track: string, ctx?: Pick<WorldContext, 'params'>): RunEntry[] {
  const own = (RUNS as unknown as Record<string, RunDef | RunDef[] | undefined>)[track];
  const list: RunEntry[] = (own ? (Array.isArray(own) ? own : [own]) : []).map((r, i) => ({
    id: i ? `${BUILTIN}-${r.s0}` : BUILTIN, track, owner: i ? `${SYSTEM}:${r.s0}` : SYSTEM, debug: i ? `__fixtures_${r.s0}` : '__fixtures', system: SYSTEM, eager: true, cull: Infinity, ...r,
  }));
  for (const e of registered.values()) if (trackIdOf(e) === track) list.push(e);
  if (!ctx) return list;
  const only = (ctx.params.raw.get('fixtures') ?? '').split(',').filter((v) => v && v !== '1');
  return list.filter((e) => ctx.params.raw.get(e.id) !== '0' && !(e.system && ctx.params.without?.has(e.system)) && (!only.length || only.includes(e.id) || (e.system === SYSTEM && only.includes(BUILTIN))));
}

// ---- spans on a closed lap. `lap` 0 means an open route.

/** Split a span that crosses the start line into pieces inside [0, lap]. */
export function pieces(r: Span, lap: number): Span[] {
  if (!lap) return [{ s0: r.s0, s1: r.s1 }];
  let a = r.s0, b = r.s1;
  if (b < a) b += lap;
  if (b - a >= lap) return [{ s0: 0, s1: lap }];
  while (a < 0) { a += lap; b += lap; }
  while (a >= lap) { a -= lap; b -= lap; }
  return b <= lap ? [{ s0: a, s1: b }] : [{ s0: a, s1: lap }, { s0: 0, s1: b - lap }].filter((p) => p.s1 - p.s0 > 1);
}

/** Metres along the route from s to the span; 0 inside. */
export function gap(r: Span, s: number, lap: number) {
  const d = (x: number) => Math.max(0, r.s0 - x, x - r.s1);
  return lap ? Math.min(d(s), d(s - lap), d(s + lap)) : d(s);
}

export const covers = (r: Span, s: number) => s >= r.s0 && s <= r.s1;

/** Exposure weight of one span, reaching across the start line. */
export function spanWeight(r: Span, s: number, outside: number, lap: number) {
  const w = weight(r, s, outside);
  if (!lap || w >= 1) return w;
  return Math.max(w, s < BLEND ? weight(r, s + lap, outside) : 0, s > lap - BLEND ? weight(r, s - lap, outside) : 0);
}

/** Whether another span continues from the start and from the end of `r`. */
export function joins(r: Span, all: Span[], lap: number, slack = 3): [boolean, boolean] {
  const near = (a: number, b: number) => { const d = Math.abs(a - b); return (lap ? Math.min(d, lap - d) : d) <= slack; };
  const others = all.filter((o) => o !== r && (o.s0 !== r.s0 || o.s1 !== r.s1));
  return [others.some((o) => near(o.s1, r.s0)), others.some((o) => near(o.s0, r.s1))];
}
