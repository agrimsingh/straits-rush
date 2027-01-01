/** Cup championship scoring. */
import type { CupInfo } from './catalog';
import type { CupBookLike, CupCommitLike, CupMemberLike, CupRowLike, CupSessionLike, SavedCupLike } from './cupBook';
import type { ResultRow, RaceResult } from './raceView';

export interface Standing { key: string; name: string; racerId: string; kartId: string; color: string; isPlayer: boolean; points: number; gained: number; finishes: number[]; totalTime: number; rank: number; prevRank: number }

/** Gaps below the maximum for 3, 2 and 1 crests. */
export function ratingGaps(n: number, given?: [number, number, number]): [number, number, number] {
  if (given) return given;
  const t: Record<number, [number, number, number]> = { 1: [0, 0, 0], 2: [0, 3, 5], 3: [0, 3, 6], 4: [3, 6, 10], 5: [3, 7, 12] };
  return t[n] ?? [Math.round(n * 0.7), Math.round(n * 1.5), Math.round(n * 2.4)];
}
export function crestsFor(points: number, rank: number, n: number, given?: [number, number, number]): number {
  if (rank !== 1) return 0;
  const lost = 15 * n - points, g = ratingGaps(n, given);
  return lost <= g[0] ? 3 : lost <= g[1] ? 2 : lost <= g[2] ? 1 : 0;
}

function cmp(a: Standing, b: Standing) {
  if (a.points !== b.points) return b.points - a.points;
  for (let p = 1; p <= 12; p++) { const d = b.finishes.filter((f) => f === p).length - a.finishes.filter((f) => f === p).length; if (d) return d; }
  const l = (a.finishes.at(-1) ?? 99) - (b.finishes.at(-1) ?? 99);
  return l || a.totalTime - b.totalTime;
}

/** Optional authoritative cup rules (the gameplay cup module). */
let rules: any = null;
export const useCupRules = (m: any) => { rules = m; };

export class Series {
  private ext: any = null;
  /** Where this run is kept between sessions. Null for runs that are not saved. */
  book: CupBookLike | null = null;
  private look: (m: CupMemberLike) => { name: string; color: string } = (m) => ({ name: m.name, color: '#0FA3A0' });
  round = 0;
  table: Standing[] = [];
  results: RaceResult[] = [];
  /** Grid for the next race, pole first. */
  grid: { key: string; racerId: string; kartId: string; isPlayer: boolean }[];
  constructor(readonly cup: CupInfo, readonly speedClass: string, grid: { racerId: string; kartId: string; isPlayer: boolean }[], seed?: number) {
    this.grid = grid.map((g, i) => ({ ...g, key: g.isPlayer ? 'p' : `a${i}` }));
    if (rules && seed !== undefined) try {
      const def = rules.makeCup(cup.id, cup.trackIds, { ...cup.source, trackIds: [...cup.trackIds], name: cup.name, color: cup.color, ...(cup.ratingGaps ? { crestGaps: cup.ratingGaps } : {}) });
      this.adopt(rules.startCup(def, grid.filter((g) => g.isPlayer), { classId: speedClass, seed }));
    } catch (e) { console.warn('[ui] cup rules', e); }
  }
  /** Rebuild a series from a saved cup. Null when the cup rules are missing or the save is unusable. */
  static restore(saved: SavedCupLike, cup: CupInfo | undefined, book: CupBookLike | null, look?: Series['look']): Series | null {
    const st = saved?.state;
    if (!rules || !st?.cup || !Array.isArray(saved.table)) return null;
    try {
      const def = st.cup;
      const s = new Series({ ...cup, id: def.id, name: def.name || cup?.name || def.id, color: def.color || cup?.color || '#0FA3A0', trackIds: [...def.trackIds], ratingGaps: def.crestGaps, source: def }, st.classId, []);
      if (look) s.look = look;
      s.book = book;
      s.results = st.results.map((r: any): RaceResult => {
        const rows = r.finishes.map((f: any, i: number): ResultRow => {
          const m: CupMemberLike = rules.memberOf(st, f.member);
          return { index: i, place: f.place, ...s.look(m), racerId: m.racerId, kartId: m.kartId, isPlayer: m.human, time: f.time, estimated: !!f.estimated, gap: f.time - r.finishes[0].time, lapTimes: [], bestLap: 0, points: f.points, out: false };
        });
        return { trackId: r.trackId, mode: 'gp', speedClass: st.classId, laps: 0, rows, player: rows.find((x: ResultRow) => x.isPlayer) ?? null };
      });
      s.table = s.rows(saved.table);
      s.adopt(st);
      s.round = saved.round ?? st.results.length;
      return s;
    } catch (e) { console.warn('[ui] saved cup', e); return null; }
  }
  /** True when leaving now keeps this run for later. */
  get kept() {
    if (!this.book || !this.ext || !this.round || this.done) return false;
    try { const o = this.book.saved()?.state; return !!o && o.seed === this.ext.seed && o.cup.id === this.ext.cup.id && o.classId === this.ext.classId; } catch { return false; }
  }
  get external() { return !!this.ext; }
  private rows(table: CupRowLike[], seen: Record<string, ResultRow> = {}): Standing[] {
    return table.map((t) => {
      const r = seen[t.member.id], m = t.member;
      return { key: m.id, ...(r ? { name: r.name, color: r.color } : this.look(m)), racerId: r?.racerId ?? m.racerId, kartId: r?.kartId ?? m.kartId, isPlayer: m.human, points: t.points, gained: t.gained, finishes: [...t.places], totalTime: t.time, rank: t.rank, prevRank: t.places.length > 1 ? t.prevRank : t.rank };
    });
  }
  /** Advance the external state once and persist it, preferring what gameplay already recorded. */
  private advance(res: RaceResult, session?: CupSessionLike | null, given?: any): CupCommitLike {
    const before = this.ext;
    const live = session && session.state?.seed === before.seed && session.state?.cup?.id === before.cup.id ? session : null;
    const book = live ? live.book : this.book;
    let c: CupCommitLike | null = live?.commit ?? null;
    if (!c && given?.rows && (book || rules.recordCupResult)) c = book ? book.commit(before, given) : this.local(rules.recordCupResult(before, given));
    if (!c) {
      const st = rules.recordCupSlots(before, res.rows.map((r) => ({ kart: r.index, place: r.place, time: r.time, estimated: r.estimated })));
      c = book ? book.settle(st) : this.local(st);
    }
    // The race may still be running behind the results; stop it from recording a second outcome.
    if (live && !live.commit) Object.assign(live, { state: c.state, table: c.table, commit: c, ...('contest' in c ? { contest: (c as any).contest } : {}) });
    return c;
  }
  private local(st: any): CupCommitLike { return { state: st, table: rules.standings(st), done: st.results.length >= st.cup.trackIds.length }; }
  private adopt(st: any) {
    this.ext = st;
    this.grid = st.grid.map((id: string) => { const m = rules.memberOf(st, id); return { key: id, racerId: m.racerId, kartId: m.kartId, isPlayer: m.human }; });
  }
  /** Extra config for the next race when external rules apply. */
  nextConfig(extra: Record<string, any>): Record<string, any> | null { return this.ext ? (rules.nextCupRace(this.ext, undefined, extra)?.config ?? null) : null; }
  get rounds() { return this.cup.trackIds.length; }
  get done() { return this.round >= this.rounds; }
  get trackId() { return this.cup.trackIds[Math.min(this.round, this.rounds - 1)]; }
  get player() { return this.table.find((s) => s.isPlayer) ?? null; }
  get crests() { const p = this.player; if (p && this.ext) return rules.crestsFor(this.ext.cup, p.rank, p.points, this.ext.points); return p ? crestsFor(p.points, p.rank, this.rounds, this.cup.ratingGaps) : 0; }

  private match(row: ResultRow, used: Set<string>) {
    const free = this.grid.filter((g) => !used.has(g.key));
    const g = row.isPlayer ? free.find((x) => x.isPlayer) : (free.find((x) => !x.isPlayer && x.racerId === row.racerId && x.kartId === row.kartId) ?? free.find((x) => !x.isPlayer && x.racerId === row.racerId) ?? free.find((x) => !x.isPlayer && this.grid.indexOf(x) === row.index) ?? free.find((x) => !x.isPlayer));
    return g ?? { key: `x${row.index}`, racerId: row.racerId, kartId: row.kartId, isPlayer: row.isPlayer };
  }
  /** `session` and `given` are gameplay's cup session and race result, when present. */
  apply(res: RaceResult, session?: CupSessionLike | null, given?: any) {
    if (this.done) return;
    if (this.ext) try {
      const rows: Record<string, ResultRow> = {};
      for (const r of res.rows) rows[this.grid[r.index]?.key ?? ''] = r;
      const c = this.advance(res, session, given), st = c.state;
      // Show the same order and times that were recorded.
      const fin: any[] = st.results[st.results.length - 1].finishes;
      if (fin.every((f) => rows[f.member])) {
        res.rows = fin.map((f) => Object.assign(rows[f.member], { place: f.place, time: f.time, estimated: !!f.estimated, points: f.points, gap: f.time - fin[0].time }));
      }
      this.table = this.rows(c.table, rows);
      this.adopt(st); this.results.push(res); this.round++;
      return;
    } catch (e) { console.warn('[ui] cup rules', e); this.ext = null; this.book = null; }
    const used = new Set<string>();
    for (const s of this.table) { s.prevRank = s.rank; s.gained = 0; }
    const next: Series['grid'] = [];
    for (const row of res.rows) {
      const g = this.match(row, used); used.add(g.key); next.push(g);
      let s = this.table.find((x) => x.key === g.key);
      if (!s) { s = { key: g.key, name: row.name, racerId: row.racerId, kartId: row.kartId, color: row.color, isPlayer: row.isPlayer, points: 0, gained: 0, finishes: [], totalTime: 0, rank: row.place, prevRank: row.place }; this.table.push(s); }
      s.points += row.points; s.gained = row.points; s.finishes.push(row.place); s.totalTime += row.time;
    }
    this.table.sort(cmp).forEach((s, i) => (s.rank = i + 1));
    this.grid = next; this.results.push(res); this.round++;
  }
  reset() { if (this.ext) { this.round = 0; this.table = []; this.results = []; this.adopt(this.book ? this.book.restart(this.ext) : rules.restartCup(this.ext)); return; } this.round = 0; this.table = []; this.results = []; this.grid.sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer)); }
  static tieNote(s: Standing, table: Standing[]): string {
    const o = table.find((x) => x !== s && x.points === s.points && x.rank === s.rank + 1);
    if (!o) return '';
    for (let p = 1; p <= 12; p++) if (s.finishes.filter((f) => f === p).length !== o.finishes.filter((f) => f === p).length) return p === 1 ? 'More wins' : `More P${p} finishes`;
    return s.finishes.at(-1) !== o.finishes.at(-1) ? 'Better last race' : 'Lower total time';
  }
}
