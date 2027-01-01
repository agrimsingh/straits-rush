import { describe, expect, it } from 'vitest';
import { CLASS_IDS, classDef } from '../classes';
import type { CupState } from './index';
import { assembleCups, contenders, creditCup, crestThresholds, crestsFor, isCupDone, loadCup, makeCup, nextCupRace, recordCupRace, recordCupSlots, rolesFor, serializeCup, standings, startCup } from './index';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `any-${i}`);
const six = ['flyer_lights', 'canopy_afterglow', 'bumboat_bend', 'five_foot_dash', 'canning_climb', 'skyline_leap'];
const p1 = { racerId: 'mika', kartId: 'quayside' };
const race = (s: CupState, order: string[]) => recordCupRace(s, order.map((member, i) => ({ member, place: i + 1, time: 100 + i })));

describe('classes and assembly', () => {
  it('has four ascending classes', () => {
    expect(CLASS_IDS).toEqual(['relaxed', 'casual', 'standard', 'expert']);
    CLASS_IDS.slice(1).forEach((c, i) => expect(classDef(c).scale).toBeGreaterThan(classDef(CLASS_IDS[i]).scale));
  });
  it('assembles any track ids', () => {
    const sizes = (n: number) => assembleCups(ids(n)).map((c) => c.trackIds.length);
    expect(sizes(2)).toEqual([]);
    expect(sizes(3)).toEqual([3]);
    expect(sizes(5)).toEqual([5]);
    expect(sizes(6)).toEqual([3, 3]);
    expect(sizes(7)).toEqual([4, 3]);
    expect(sizes(30)).toHaveLength(8);
    expect(new Set(assembleCups(ids(30)).map((c) => c.id)).size).toBe(8);
    expect(assembleCups(ids(1), { minSize: 1 })[0].id).toBe('rain_tree');
  });
  it('uses authored layouts', () => {
    expect(assembleCups([...six.slice(0, 4)].reverse())[0].trackIds).toEqual(['bumboat_bend', 'canopy_afterglow', 'five_foot_dash', 'flyer_lights']);
    const five = ['marina-night', 'supertree-loop', 'river-run', 'chinatown-sprint', 'skyline-glide'].map((id, i) => ({ id, order: i + 1, cup: i % 3 ? undefined : 'rain_tree' }));
    expect(assembleCups(five)).toEqual([makeCup('rain_tree', ['river-run', 'supertree-loop', 'chinatown-sprint', 'marina-night', 'skyline-glide'])]);
    const c = assembleCups(six.map((x) => x.replace('_', '-')));
    expect(c.map((x) => x.id)).toEqual(['rain_tree', 'monsoon']);
    expect(c[1].trackIds).toEqual(['canopy-afterglow', 'flyer-lights', 'skyline-leap']);
    const extra = assembleCups([...six, 'bonus']);
    expect(extra.flatMap((x) => x.trackIds)).toHaveLength(7);
  });
  it('honours track-declared cups', () => {
    const c = assembleCups([...ids(6).map((id, i) => ({ id, cup: i < 3 ? 'anchor' : 'firefly' })), { id: 'city', layout: 'open' }]);
    expect(c.map((x) => x.id)).toEqual(['firefly', 'anchor']);
  });
});

describe('cup', () => {
  const cup = makeCup('rain_tree', ids(4));
  it('keeps members and contenders, and reorders the grid', () => {
    let s = startCup(cup, [p1, { racerId: 'vela', kartId: 'quayside' }], { seed: 5 });
    expect(s.grid.slice(-2)).toEqual(['p2', 'p1']);
    expect(new Set(s.members.map((m) => m.racerId)).size).toBe(12);
    expect(contenders(s)).toHaveLength(2);
    expect(rolesFor(10).filter((r) => r === 'midfield')).toHaveLength(3);
    expect(startCup(cup, [p1], { seed: 5 })).toEqual(startCup(cup, [p1], { seed: 5 }));
    const next = nextCupRace(s)!;
    expect(next.config.racers![11]).toMatchObject({ racerId: 'mika', kind: 'player' });
    expect(next.config.options!.field[11]).toMatchObject({ member: 'p1', coins: 5 });
    const before = contenders(s);
    s = recordCupSlots(s, s.grid.map((_, k) => ({ kart: k, place: 12 - k, time: 100 })));
    expect(nextCupRace(s)!.config.racers![0].racerId).toBe('mika');
    expect(contenders(s)).toEqual(before);
    expect(loadCup(serializeCup(s))).toEqual(s);
    expect(loadCup('{"v":1}')).toBeNull();
    expect(() => recordCupRace(s, [])).toThrow();
  });

  it('breaks ties by countback, then latest finish', () => {
    let s = startCup(makeCup('anchor', ids(2)), [p1], { size: 4, points: [10, 9, 8, 5] });
    s = race(s, ['p1', 'ai1', 'ai2', 'ai3']);
    s = race(s, ['ai3', 'ai1', 'ai2', 'p1']);
    expect(standings(s).map((r) => r.points)).toEqual([18, 16, 15, 15]);
    expect(standings(s)[2].tieBreak).toEqual({ by: 'recent' });
    let t = startCup(makeCup('anchor', ids(2)), [p1], { size: 3, points: [10, 7, 4] });
    t = race(race(t, ['p1', 'ai1', 'ai2']), ['ai2', 'ai1', 'p1']);
    expect(standings(t)[0]).toMatchObject({ points: 14, prevRank: 3 });
    expect(standings(t)[0].tieBreak).toEqual({ by: 'recent' });
    const v = startCup(makeCup('anchor', ids(2)), [p1], { size: 4, points: [10, 8, 6, 2] });
    const w = race(race(v, ['ai3', 'ai1', 'p1', 'ai2']), ['p1', 'ai1', 'ai2', 'ai3']);
    const row = standings(w).find((r) => r.member.id === 'p1')!;
    expect(row.tieBreak).toEqual({ by: 'countback', place: 1 });
  });

  it('awards trophies and crests and credits slower classes', () => {
    expect(crestThresholds(makeCup('x', ids(3)))).toEqual([45, 42, 39]);
    expect(crestThresholds(cup)).toEqual([57, 54, 50]);
    expect(crestThresholds(makeCup('x', ids(5)))).toEqual([72, 68, 63]);
    expect(crestsFor(cup, 1, 57)).toBe(3);
    expect(crestsFor(cup, 2, 57)).toBe(0);
    let s = startCup(cup, [p1], { classId: 'casual' });
    const order = ['p1', ...s.grid.filter((g) => g !== 'p1')];
    for (let i = 0; i < 4; i++) s = race(s, order);
    expect(isCupDone(s) && nextCupRace(s) === null).toBe(true);
    expect(standings(s).slice(0, 4).map((r) => r.trophy)).toEqual(['gold', 'silver', 'bronze', null]);
    expect(Object.keys(creditCup({}, s).rain_tree)).toEqual(['relaxed', 'casual']);
  });
});
