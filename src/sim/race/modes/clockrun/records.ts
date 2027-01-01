import { isNum, isObj, isTime, loadJson, modeNow, saveJson, type ModeStore } from '../storage';
import { MODES_TUNING } from '../tuning';
import { echoTime, tryDecodeEcho, type Echo } from './echo';
import { goalsOf, type ClockGoals } from './goals';

const C = MODES_TUNING.clock;

/** One saved run. Superset of the UI's TrialRecord. */
export interface RunRecord {
  time: number;
  lapTimes: number[];
  bestLap: number;
  splits: number[];
  racerId: string;
  kartId: string;
  date: number;
  assisted: boolean;
  version: string;
  handling: string;
  hasEcho: boolean;
  /** Set on read when handling has changed since the run. */
  earlierHandling?: boolean;
}

export interface RecordTable {
  version: string;
  laps: number;
  top: RunRecord[];
  bestLap: number | null;
  /** Best time of each lap or sector, from any run. */
  bestSectors: number[];
  runs: number;
  pacerBeaten: boolean;
}

export interface RecordKey { trackId: string; classId: string; assisted?: boolean; laps?: number }
export interface RunInput { time: number; lapTimes: number[]; splits: number[]; racerId: string; kartId: string; handling: string; echo: string | null; beatPacer?: boolean }
export interface RunOutcome {
  /** 1-based rank in the table, 0 when outside the top five. */
  rank: number;
  personalBest: boolean;
  bestLap: boolean;
  /** Best time and record before this run. */
  previous: RunRecord | null;
  difference: number | null;
  firstPacerWin: boolean;
}

const slug = (k: RecordKey) => `${encodeURIComponent(k.trackId)}|L${k.laps ?? 1}|${encodeURIComponent(k.classId)}|${k.assisted ? 'a' : 'n'}`;
const blank = (version: string, laps = 1): RecordTable => ({ version, laps, top: [], bestLap: null, bestSectors: [], runs: 0, pacerBeaten: false });

const times = (v: unknown): number[] => (Array.isArray(v) && v.every((x) => isNum(x) && x >= 0) ? v : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function cleanRun(r: unknown, version: string, assisted: boolean): RunRecord | null {
  if (!isObj(r) || !isTime(r.time)) return null;
  let lapTimes = times(r.lapTimes).filter(isTime);
  if (!lapTimes.length) lapTimes = [r.time];
  return { time: r.time, lapTimes, bestLap: Math.min(...lapTimes), splits: times(r.splits), racerId: str(r.racerId), kartId: str(r.kartId), date: isNum(r.date) ? r.date : 0, assisted, version, handling: str(r.handling), hasEcho: r.hasEcho === true };
}

/** A stored table with malformed entries dropped and missing fields rebuilt. */
function cleanTable(t: unknown, k: RecordKey): RecordTable | null {
  if (!isObj(t) || !Array.isArray(t.top) || typeof t.version !== 'string') return null;
  const top = t.top.map((r) => cleanRun(r, t.version, !!k.assisted)).filter((r): r is RunRecord => !!r).sort((a, b) => a.time - b.time).slice(0, C.top);
  const bestSectors = Array.isArray(t.bestSectors) && t.bestSectors.every(isTime) ? [...t.bestSectors] : [];
  for (const r of top) r.lapTimes.forEach((l, i) => (bestSectors[i] = Math.min(bestSectors[i] ?? Infinity, l)));
  const lap = Math.min(isTime(t.bestLap) ? t.bestLap : Infinity, ...top.map((r) => r.bestLap));
  return { version: t.version, laps: isTime(t.laps) ? t.laps : (k.laps ?? 1), top, bestLap: Number.isFinite(lap) ? lap : null, bestSectors, runs: Math.max(top.length, isNum(t.runs) ? Math.floor(t.runs) : 0), pacerBeaten: t.pacerBeaten === true };
}

export class ClockRecords {
  /** Known current track versions, for listings made outside a race. */
  versions = new Map<string, string>();
  /** Default lap count per track, used by `list`. */
  laps = new Map<string, number>();
  /** Current handling fingerprint per speed class. Classes not seen yet are never flagged. */
  handlings = new Map<string, string>();
  constructor(readonly store: ModeStore) {}

  /** Moves a table from another track version to the archive. */
  private open(k: RecordKey, version?: string): RecordTable | null {
    const id = slug(k);
    const t = cleanTable(loadJson<unknown>(this.store, `rec|${id}`), k);
    if (version !== undefined) this.versions.set(k.trackId, version);
    const want = version ?? this.versions.get(k.trackId);
    if (!t) return null;
    if (want === undefined || t.version === want) return t;
    const stamp = `arc|${id}|${String(modeNow()).padStart(14, '0')}|${encodeURIComponent(t.version)}`;
    saveJson(this.store, stamp, t);
    const echo = this.store.get(`echo|${id}`);
    if (echo) this.store.set(`e${stamp}`, echo);
    this.store.remove(`rec|${id}`); this.store.remove(`echo|${id}`);
    const old = this.store.keys(`arc|${id}|`).filter((a) => a !== stamp);
    for (const a of old.slice(0, Math.max(0, old.length + 1 - C.keepArchives))) { this.store.remove(a); this.store.remove(`e${a}`); }
    return null;
  }

  table(k: RecordKey, version?: string): RecordTable {
    const t = this.open(k, version) ?? blank(version ?? this.versions.get(k.trackId) ?? '');
    const now = this.handlings.get(k.classId);
    if (now) for (const r of t.top) if (r.handling && r.handling !== now) r.earlierHandling = true;
    return t;
  }

  /** UI-facing listing. */
  list(trackId: string, speedClass: string = 'standard', assisted: boolean | undefined = false): RunRecord[] {
    return this.table({ trackId, classId: speedClass, assisted, laps: this.laps.get(trackId) }).top;
  }
  bestLap(trackId: string, speedClass = 'standard', assisted = false): number | null { return this.table({ trackId, classId: speedClass, assisted, laps: this.laps.get(trackId) }).bestLap; }

  echo(k: RecordKey, version?: string): Echo | null {
    const t = this.open(k, version);
    return t?.top[0]?.hasEcho ? tryDecodeEcho(this.store.get(`echo|${slug(k)}`)) : null;
  }

  archives(k: RecordKey): RecordTable[] {
    return this.store.keys(`arc|${slug(k)}|`).map((a) => cleanTable(loadJson<unknown>(this.store, a), k)).filter((t): t is RecordTable => !!t);
  }

  add(k: RecordKey, version: string, run: RunInput): RunOutcome {
    const t = this.open(k, version) ?? blank(version, k.laps);
    const id = slug(k);
    const previous = t.top[0] ?? null;
    const laps = run.lapTimes.length ? run.lapTimes : [run.time];
    const fastest = Math.min(...laps);
    const rec: RunRecord = { time: run.time, lapTimes: [...laps], bestLap: fastest, splits: [...run.splits], racerId: run.racerId, kartId: run.kartId, date: modeNow(), assisted: !!k.assisted, version, handling: run.handling, hasEcho: false };
    t.top = [...t.top, rec].sort((a, b) => a.time - b.time).slice(0, C.top);
    const rank = t.top.indexOf(rec) + 1;
    if (rank === 1) {
      for (const r of t.top) r.hasEcho = false;
      if (run.echo) { this.store.set(`echo|${id}`, run.echo); rec.hasEcho = true; } else this.store.remove(`echo|${id}`);
    }
    const bestLap = t.bestLap === null || fastest < t.bestLap;
    if (bestLap) t.bestLap = fastest;
    laps.forEach((l, i) => (t.bestSectors[i] = Math.min(t.bestSectors[i] ?? Infinity, l)));
    t.runs++;
    const firstPacerWin = !!run.beatPacer && !t.pacerBeaten;
    if (run.beatPacer) t.pacerBeaten = true;
    saveJson(this.store, `rec|${id}`, t);
    return { rank, personalBest: rank === 1, bestLap, previous, difference: previous ? run.time - previous.time : null, firstPacerWin };
  }

  private pacerKey(k: RecordKey, version: string, handling: string) { return `pacer|${slug({ ...k, assisted: false })}|${encodeURIComponent(`${version}~${handling}`)}`; }
  pacer(k: RecordKey, version: string, handling: string): Echo | null { return tryDecodeEcho(this.store.get(this.pacerKey(k, version, handling))); }
  savePacer(k: RecordKey, version: string, handling: string, echo: string): void {
    for (const old of this.store.keys(`pacer|${slug({ ...k, assisted: false })}|`)) this.store.remove(old);
    this.store.set(this.pacerKey(k, version, handling), echo);
  }

  /** Target times from the pacer last built for a course, for menus. */
  goals(trackId: string, speedClass = 'standard'): ClockGoals | null {
    const v = this.versions.get(trackId), tail = v === undefined ? '' : `|${encodeURIComponent(`${v}~`)}`;
    for (const key of this.store.keys(`pacer|${slug({ trackId, classId: speedClass, laps: this.laps.get(trackId) })}|`)) {
      if (tail && !key.includes(tail)) continue;
      const e = tryDecodeEcho(this.store.get(key));
      if (e && echoTime(e) > 0) return goalsOf(e);
    }
    return null;
  }

  clear(trackId?: string): void {
    const t = trackId === undefined ? '' : `${encodeURIComponent(trackId)}|`;
    for (const p of ['rec|', 'echo|', 'arc|', 'earc|']) for (const key of this.store.keys(p + t)) this.store.remove(key);
  }
}
