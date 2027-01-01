/** Time-trial records and cup trophies. */
import { tierFor, type ClockGoals, type GoalTier } from '../../sim/race/modes/clockrun/goals';
import type { UiRecords } from '../api';
import type { CupBookLike } from './cupBook';
import { load, save, type KV } from './storage';

export interface TrialRecord { time: number; lapTimes: number[]; bestLap: number; racerId: string; kartId: string; date: number; assisted?: boolean; version?: string; hasEcho?: boolean }
export type { ClockGoals, GoalTier };
export const GOAL_TIERS: GoalTier[] = ['gold', 'silver', 'bronze'];
export const asTier = (t: unknown): GoalTier | null => GOAL_TIERS.find((x) => x === t) ?? null;
export const asGoals = (g: any): ClockGoals | null => (g && GOAL_TIERS.every((t) => Number.isFinite(g[t]) && g[t] > 0) ? g : null);
/** Best target a time beats. */
export const goalTier = (g: ClockGoals, time: number | undefined): GoalTier | null => (time === undefined ? null : tierFor(g, time));
export interface CupRecord { place: number; points: number; crests: number }
export interface TrialOutcome { rank: number; personalBest: boolean; bestLap: boolean; previous: TrialRecord | null; difference?: number | null; firstPacerWin?: boolean; /** Per-lap deltas against the echo raced. */ lapDeltas?: (number | null)[]; /** Target tier earned in this run. */ tier?: GoalTier | null; goals?: ClockGoals | null }

type TrialTable = Record<string, TrialRecord[]>;
const fastest = (l: number[]) => (l.length ? Math.min(...l) : Infinity);

export class Records {
  external: () => UiRecords | undefined = () => undefined;
  versionOf: (trackId: string) => string = () => '0';
  private trials: TrialTable;
  private cups: Record<string, CupRecord>;
  private flags: Record<string, any>;
  constructor(private kv?: KV) {
    this.trials = load('trials', {}, kv); this.cups = load('cups', {}, kv); this.flags = load('progress', {}, kv);
  }
  private key(t: string, c: string, a = false) { return `${t}|${c}|${a ? 'a' : ''}`; }
  list(trackId: string, speedClass = 'standard', assisted = false): TrialRecord[] {
    const ext = this.external();
    if (ext) try { return ext.list(trackId, speedClass, assisted) ?? []; } catch { /* local */ }
    return this.local(trackId, speedClass, assisted);
  }
  private local(t: string, c: string, a: boolean) { const v = this.versionOf(t); return (this.trials[this.key(t, c, a)] ?? []).filter((r) => (r.version ?? '0') === v); }
  best(trackId: string, speedClass = 'standard', assisted = false): TrialRecord | null { return this.list(trackId, speedClass, assisted)[0] ?? null; }
  /** Clock Run target times, known once gameplay has built a pacer for the course. */
  goals(trackId: string, speedClass = 'standard'): ClockGoals | null {
    try { return asGoals((this.external() as (UiRecords & { goals?(t: string, c: string): unknown }) | undefined)?.goals?.(trackId, speedClass)); } catch { return null; }
  }
  bestLap(trackId: string, speedClass = 'standard', assisted = false): number | null {
    const b = fastest(this.list(trackId, speedClass, assisted).map((r) => r.bestLap).filter(Number.isFinite));
    return Number.isFinite(b) ? b : null;
  }
  /** Insert a run; rank is 1-based, or 0 when it missed the top five. */
  add(trackId: string, speedClass: string, run: Omit<TrialRecord, 'bestLap' | 'date'> & { date?: number }): TrialOutcome {
    const a = !!run.assisted, cur = this.local(trackId, speedClass, a);
    const rec: TrialRecord = { ...run, bestLap: fastest(run.lapTimes), date: run.date ?? Date.now(), version: this.versionOf(trackId) };
    const previous = cur[0] ?? null, prevLap = fastest(cur.map((r) => r.bestLap));
    const next = [...cur, rec].sort((x, y) => x.time - y.time).slice(0, 5);
    this.trials[this.key(trackId, speedClass, a)] = next;
    save('trials', this.trials, this.kv);
    return { rank: next.indexOf(rec) + 1, personalBest: next[0] === rec, bestLap: rec.bestLap < prevLap, previous };
  }
  /** Gameplay's cup storage. When present it owns trophies. */
  cupBook: () => CupBookLike | undefined = () => undefined;
  private book(): CupBookLike | undefined {
    const b = this.cupBook();
    if (b && Object.keys(this.cups).length) try {
      // Hand over trophies kept here before gameplay stored them. Emptying the table makes this happen once.
      b.importTrophies(this.cups); this.cups = {}; save('cups', {}, this.kv);
    } catch (e) { console.warn('[ui] trophies', e); return undefined; }
    return b;
  }
  trophy(cupId: string, speedClass: string): CupRecord | null {
    const b = this.book();
    if (b) try { const t = b.trophy(cupId, speedClass); return t ? { place: t.place, points: t.points, crests: t.crests } : null; } catch { /* local */ }
    return this.cups[`${cupId}|${speedClass}`] ?? null;
  }
  /** `classes` slowest first: a result also credits slower classes. */
  addTrophy(cupId: string, speedClass: string, r: CupRecord, classes: string[] = [speedClass]) {
    const upto = classes.indexOf(speedClass), list = upto < 0 ? [speedClass] : classes.slice(0, upto + 1);
    const b = this.book();
    if (b) try { b.importTrophies(Object.fromEntries(list.map((c) => [`${cupId}|${c}`, r]))); return; } catch { /* local */ }
    for (const c of list) {
      const k = `${cupId}|${c}`, o = this.cups[k];
      if (!o || r.place < o.place || (r.place === o.place && (r.crests > o.crests || r.points > o.points))) this.cups[k] = r;
    }
    save('cups', this.cups, this.kv);
  }
  /** Free-form persistent progress (discoveries, seen tips). */
  flag<T = any>(k: string, d: T): T { return (this.flags[k] ?? d) as T; }
  setFlag(k: string, v: unknown) { this.flags[k] = v; save('progress', this.flags, this.kv); }
  clear() { this.trials = {}; this.cups = {}; this.flags = {}; save('trials', {}, this.kv); save('cups', {}, this.kv); save('progress', {}, this.kv); this.external()?.clear?.(); this.cupBook()?.clear(); }
}
