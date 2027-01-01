import { describe, expect, it } from 'vitest';
import { createFallbackController } from '../../fallback/controller';
import { greybox } from '../../fallback/greybox';
import { createRace } from '../../registry';
import { memoryStore } from '../modes/storage';
import { finishRace, raceOf } from '../race';
import type { RaceResult } from '../types';
import { CupBook, contest, makeCup, nextCupRace, recordCupRace, restartCup, startCup, type CupState } from './index';

const p1 = { racerId: 'mika', kartId: 'quayside' };
const cup = makeCup('rain_tree', ['a', 'b', 'c']);
const order = (s: CupState, first: string) => [first, ...s.members.map((m) => m.id).filter((id) => id !== first)];
const result = (s: CupState, first = 'p1'): RaceResult => ({
  courseId: s.cup.trackIds[s.results.length], classId: 'standard', mode: 'island_series',
  rows: order(s, first).map((member, i) => ({ member, place: i + 1, racer: s.grid.indexOf(member), character: '', kart: '', name: '', controller: 'ai', time: 100 + i, estimated: false, bestLap: 0, lapTimes: [], points: 0 })),
});

describe('cup book', () => {
  it('saves, resumes and credits trophies', () => {
    const store = memoryStore();
    let book = new CupBook(store, () => 42);
    let s = book.start(cup, [p1], { classId: 'casual', seed: 3 });
    expect(book.saved()).toBeNull();
    const c = book.commit(s, result(s));
    expect(book.commit(s, result(s)).state.results).toHaveLength(1);
    book = new CupBook(store);
    expect(book.saved()).toMatchObject({ round: 1, rounds: 3, trackId: 'b', savedAt: 42 });
    expect(book.saved()!.player!.points).toBe(15);
    expect(book.saved(['a'])).toBeNull();
    const r = book.resume()!;
    expect(r.track).toBe('b');
    expect(r.state).toEqual(c.state);
    s = book.commit(r.state, result(r.state)).state;
    const end = book.commit(s, result(s));
    expect(end).toMatchObject({ done: true, improved: true });
    expect(book.saved()).toBeNull();
    expect(book.trophy('rain_tree', 'relaxed')).toMatchObject({ trophy: 'gold', crests: 3, place: 1, points: 45 });
    expect(book.trophy('rain_tree')!.classId).toBe('casual');
    expect(book.trophy('rain_tree', 'standard')).toBeNull();
    expect(book.settle(end.state).improved).toBe(false);
    book.importTrophies({ 'rain_tree|expert': { place: 2, points: 30, crests: 0 }, 'rain_tree|casual': { place: 5, points: 20, crests: 0 } });
    expect(book.trophy('rain_tree')!.trophy).toBe('silver');
    expect(book.trophy('rain_tree', 'casual')!.rank).toBe(1);
  });

  it('survives damaged saves', () => {
    const book = new CupBook(memoryStore({ active: '{"state":{"v":1}}', records: '{"x":{"casual":{"rank":"no"}},"y":3}' }));
    expect(book.saved()).toBeNull();
    expect(book.records()).toEqual({});
  });

  it('measures the title race', () => {
    let s = startCup(cup, [p1]);
    const go = () => (s = recordCupRace(s, order(s, 'p1').map((member, i) => ({ member, place: i + 1, time: 1 }))));
    go(); go();
    expect(contest(s)).toMatchObject({ racesLeft: 1, remaining: 15, lead: 6, decided: false });
    expect(contest(s).alive).toHaveLength(5);
    go();
    expect(contest(s)).toMatchObject({ alive: ['p1'], decided: true });
  });

  it('autosaves from a running cup race', () => {
    const book = new CupBook(memoryStore());
    const run = (s: CupState) => {
      const sim = createRace({ track: greybox, controller: createFallbackController(), config: nextCupRace(s, undefined, { skipCountdown: true, options: { cupBook: book } })!.config });
      sim.step(10);
      finishRace(raceOf(sim)!);
      sim.step(2);
      return sim;
    };
    const sim = run(startCup(makeCup('rain_tree', ['greybox', 'greybox']), [p1], { size: 4 }));
    expect(sim.services.cup.commit.table).toHaveLength(4);
    const saved = book.saved()!.state;
    run(restartCup(saved));
    expect(book.saved()!.state.seed).toBe(saved.seed + 1);
    run(book.saved()!.state);
    expect(book.saved()).toBeNull();
    expect(book.trophy('rain_tree', 'standard')).not.toBeNull();
  });
});
