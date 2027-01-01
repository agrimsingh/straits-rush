// Saved cup progress and trophies.
import type { RaceConfig } from '../../sim';
import { CLASS_IDS } from '../classes';
import { isNum, isObj, loadJson, localStore, saveJson, type ModeStore } from '../modes/storage';
import type { RaceResult } from '../types';
import {
  contest, creditCup, isCupDone, loadCup, nextCupRace, recordCupResult, restartCup, serializeCup, standings, startCup, trophyFor,
  type CupContest, type CupDef, type CupOptions, type CupPlayer, type CupRecord, type CupRecords, type CupState, type StandingRow, type Trophy,
} from './index';

const ACTIVE = 'active', RECORDS = 'records';

export interface SavedCup {
  state: CupState;
  /** Milliseconds since the epoch, 0 when unknown. */
  savedAt: number;
  /** 0-based index of the race to resume with. */
  round: number;
  rounds: number;
  trackId: string;
  table: StandingRow[];
  player: StandingRow | null;
}

export interface CupTrophy extends CupRecord { cupId: string; classId: string; place: number; trophy: Trophy | null }

export interface CupCommit {
  state: CupState;
  table: StandingRow[];
  contest: CupContest;
  done: boolean;
  /** True when a finished cup improved the record for its class. */
  improved: boolean;
}

const same = (a: CupState, b: CupState) => a.seed === b.seed && a.cup.id === b.cup.id && a.classId === b.classId;

/** One cup in progress plus the best result per cup and class. */
export class CupBook {
  constructor(readonly store: ModeStore, private now: () => number = () => 0) {}

  /** The unfinished cup, if any. With `available`, saves naming a missing track are ignored. */
  saved(available?: Iterable<string>): SavedCup | null {
    const raw = loadJson<{ at?: number; state?: unknown }>(this.store, ACTIVE);
    const state = isObj(raw) && raw.state ? loadCup(JSON.stringify(raw.state)) : null;
    if (!state || isCupDone(state)) return null;
    if (available) { const have = new Set(available); if (!state.cup.trackIds.every((t) => have.has(t))) return null; }
    const table = standings(state);
    return { state, savedAt: isNum(raw!.at) ? raw!.at : 0, round: state.results.length, rounds: state.cup.trackIds.length, trackId: state.cup.trackIds[state.results.length], table, player: table.find((r) => r.member.human) ?? null };
  }

  /** Keep `state` for resuming. A cup without results leaves an older save in place. */
  save(state: CupState): void {
    if (isCupDone(state)) this.abandon();
    else if (state.results.length) saveJson(this.store, ACTIVE, { at: this.now(), state });
  }

  abandon(): void { this.store.remove(ACTIVE); }

  start(cup: CupDef, players: readonly CupPlayer[], o?: CupOptions): CupState { return startCup(cup, players, o); }
  restart(state: CupState, seed?: number): CupState { this.abandon(); return restartCup(state, seed); }

  /** Arguments for starting the saved cup's next race. */
  resume(extra?: RaceConfig, available?: Iterable<string>): { state: CupState; track: string; config: RaceConfig } | null {
    const s = this.saved(available)?.state, n = s && nextCupRace(s, undefined, extra);
    return s && n ? { state: s, ...n } : null;
  }

  /** Record a race on `state` and persist. Repeating the same result is harmless. */
  commit(state: CupState, result: RaceResult): CupCommit {
    const have = this.saved()?.state;
    const next = have && same(have, state) && have.results.length > state.results.length ? have : recordCupResult(state, result);
    return this.settle(next);
  }

  /** Persist an already advanced state: save it, or credit trophies when it is over. */
  settle(next: CupState): CupCommit {
    const done = isCupDone(next);
    let improved = false;
    if (done) {
      const before = this.records(), after = creditCup(before, next);
      improved = after[next.cup.id]?.[next.classId] !== before[next.cup.id]?.[next.classId];
      if (after !== before) saveJson(this.store, RECORDS, after);
    }
    this.save(next);
    return { state: next, table: standings(next), contest: contest(next), done, improved };
  }

  records(): CupRecords {
    const raw = loadJson<unknown>(this.store, RECORDS), out: CupRecords = {};
    if (!isObj(raw)) return out;
    for (const [cup, by] of Object.entries(raw)) {
      if (!isObj(by)) continue;
      for (const [cls, r] of Object.entries(by))
        if (isObj(r) && isNum(r.rank) && r.rank >= 1 && isNum(r.crests) && isNum(r.points))
          (out[cup] ??= {})[cls] = { rank: r.rank, crests: r.crests, points: r.points, trackIds: Array.isArray(r.trackIds) ? r.trackIds : [] };
    }
    return out;
  }

  /** Best result for a cup in one class, or in the fastest class with a result. */
  trophy(cupId: string, classId?: string): CupTrophy | null {
    const by = this.records()[cupId] ?? {};
    const cls = classId ?? [...CLASS_IDS].reverse().find((c) => by[c]);
    const r = cls ? by[cls] : undefined;
    return r ? { ...r, cupId, classId: cls!, place: r.rank, trophy: trophyFor(r.rank) } : null;
  }

  /** Adopt trophies kept elsewhere, keyed `cupId|classId`. Better records win. */
  importTrophies(table: Record<string, { place: number; points: number; crests: number }>): void {
    const all = this.records();
    let changed = false;
    for (const [k, r] of Object.entries(isObj(table) ? table : {})) {
      const [cup, cls] = k.split('|');
      if (!cup || !cls || !isObj(r) || !isNum(r.place) || !isNum(r.points)) continue;
      const rec: CupRecord = { rank: r.place, crests: isNum(r.crests) ? r.crests : 0, points: r.points, trackIds: [] }, o = all[cup]?.[cls];
      if (!o || rec.rank < o.rank || (rec.rank === o.rank && (rec.crests > o.crests || (rec.crests === o.crests && rec.points > o.points)))) { (all[cup] ??= {})[cls] = rec; changed = true; }
    }
    if (changed) saveJson(this.store, RECORDS, all);
  }

  clear(): void { this.store.remove(ACTIVE); this.store.remove(RECORDS); }
}

let shared: CupBook | null = null;
/** The app's cup book. Null outside the app, so headless runs never persist. */
export const getCupBook = (): CupBook | null => shared;
export const setCupBook = (b: CupBook | null): void => void (shared = b);
export const browserCupBook = (): CupBook => new CupBook(localStore(undefined, 'straitsrush.cups.'), () => Date.now());

/** Cup state carried by a race config from `nextCupRace`. */
export function carriedCup(options: Record<string, any>): CupState | null {
  const c = options.cup;
  const s = c?.state ? loadCup(typeof c.state === 'string' ? c.state : serializeCup(c.state)) : null;
  return s && s.results.length === c.race && !isCupDone(s) ? s : null;
}
