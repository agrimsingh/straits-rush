import { afterAll, describe, expect, it } from 'vitest';
import { gpCup } from './content';
import type { CupBookLike, CupSessionLike } from './cupBook';
import type { RaceResult } from './raceView';
import { Records, type CupRecord } from './records';
import { Series, useCupRules } from './series';
import { memoryStore } from './storage';

function fakeBook() {
  let st: any = null, rec: Record<string, CupRecord> = {}, imports = 0;
  const b: CupBookLike & { imports: () => number } = {
    imports: () => imports,
    saved: () => { if (!st) return null; const table = gpCup.standings(st); return { state: JSON.parse(JSON.stringify(st)), savedAt: 0, round: st.results.length, rounds: st.cup.trackIds.length, trackId: st.cup.trackIds[st.results.length], table, player: table.find((r: any) => r.member.human) }; },
    abandon: () => { st = null; },
    restart: (s) => { st = null; return gpCup.restartCup(s); },
    commit: (s, r) => b.settle(gpCup.recordCupResult(s, r)),
    settle: (s) => { const done = gpCup.isCupDone(s), table = gpCup.standings(s); st = done ? null : s; if (done) { const m = table.find((r: any) => r.member.human); rec[`${s.cup.id}|${s.classId}`] = { place: m.rank, points: m.points, crests: m.crests }; } return { state: s, table, done }; },
    trophy: (c, k) => rec[`${c}|${k}`] ?? null,
    importTrophies: (t) => { imports++; Object.assign(rec, t); },
    clear: () => { st = null; rec = {}; },
  };
  return b;
}
const result = (s: Series): RaceResult => {
  const rows = [...s.grid].reverse().map((g, i) => ({ index: s.grid.indexOf(g), place: i + 1, name: g.racerId, racerId: g.racerId, kartId: g.kartId, color: '#fff', isPlayer: g.isPlayer, time: 100 + i, estimated: i > 3, gap: i, lapTimes: [], bestLap: 0, points: 0, out: false }));
  return { trackId: s.trackId, mode: 'gp', speedClass: s.speedClass, laps: 1, rows, player: rows.find((r) => r.isPlayer)! };
};

describe('saved cups', () => {
  it('imports earlier trophies once and clears them', () => {
    const kv = memoryStore(), b = fakeBook();
    new Records(kv).addTrophy('c', 'standard', { place: 1, points: 40, crests: 2 });
    const r = new Records(kv); r.cupBook = () => b;
    expect(r.trophy('c', 'standard')?.crests).toBe(2);
    const again = new Records(kv); again.cupBook = () => b;
    again.trophy('c', 'standard');
    expect(b.imports()).toBe(1);
    again.clear();
    expect(again.trophy('c', 'standard')).toBeNull();
  });
});

describe.skipIf(!gpCup)('saved cups with gameplay rules', () => {
  afterAll(() => useCupRules(null));
  it('saves an early finish, resumes and completes', () => {
    useCupRules(gpCup);
    const b = fakeBook(), cup = { id: 'rain_tree', name: 'Cup', color: '#fff', trackIds: ['a', 'b'] };
    const s = new Series(cup, 'standard', [{ racerId: 'mika', kartId: 'quayside', isPlayer: true }], 5);
    s.book = b;
    const session: CupSessionLike = { state: (s as any).ext, table: [], commit: null, book: b };
    s.apply(result(s), session);
    expect(session.commit?.state.results).toHaveLength(1);
    expect(s.kept).toBe(true);
    const back = Series.restore(b.saved()!, cup, b)!;
    expect(back.round).toBe(1);
    expect(back.table.map((t) => [t.key, t.points])).toEqual(s.table.map((t) => [t.key, t.points]));
    expect(back.results[0].player?.place).toBe(1);
    const given = { rows: back.grid.map((_, i) => ({ racer: i, place: i + 1, time: 90 + i, estimated: false })) };
    const shown = result(back);
    back.apply(shown, null, given);
    expect(shown.rows[0].index).toBe(0);
    expect(back.done).toBe(true);
    expect(b.trophy('rain_tree', 'standard')?.points).toBe(back.player!.points);
  });
});
