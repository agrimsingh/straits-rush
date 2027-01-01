import { describe, expect, it } from 'vitest';
import { createRace, tracks } from '../../sim/registry';
import { greybox } from '../../sim/fallback/greybox';
import { fallbackAi, fallbackItems, fallbackRace } from '../../sim/fallback/hooks';
import { createFallbackController } from '../../sim/fallback/controller';
import type { TrackDef } from '../../sim/trackTypes';
import { Catalog } from './catalog';
import { fmtTime, ordinal } from './dom';
import { neighbour } from './nav';
import { buildResult, RaceReader } from './raceView';
import { asTier, goalTier, Records } from './records';
import { crestsFor, Series } from './series';
import { SettingsStore } from './settings';
import { memoryStore } from './storage';

const defs = (n: number): TrackDef[] => Array.from({ length: n }, (_, i) => ({ ...greybox, id: `t${i}`, stub: false }));

describe('ui core', () => {
  it('formats', () => { expect(fmtTime(83.456)).toBe('1:23.456'); expect(fmtTime(59.9999)).toBe('1:00.000'); expect([1, 2, 3, 11, 12, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '11th', '12th', '22nd']); });
  it('builds cups by track count', () => {
    expect(new Catalog(defs(4)).cups.map((c) => c.trackIds.length)).toEqual([4]);
    expect(new Catalog(defs(6)).cups.map((c) => c.trackIds.length)).toEqual([3, 3]);
    expect(new Catalog([greybox]).tracks).toHaveLength(1);
    expect(new Catalog([]).mode('race').available).toBe(false);
    expect(new Catalog([...tracks.values()]).tracks.length).toBeGreaterThan(0);
  });
  it('navigates', () => {
    const r = (x: number, y: number) => ({ x, y, w: 100, h: 40 });
    expect(neighbour(r(0, 0), [r(120, 0), r(0, 60)], 'down')).toBe(1);
    expect(neighbour(r(0, 0), [r(120, 0)], 'up')).toBe(-1);
  });
  it('persists', () => {
    const kv = memoryStore(); const s = new SettingsStore(kv); s.set('volume.music', 0.2);
    expect(new SettingsStore(kv).value.volume).toMatchObject({ music: 0.2, master: 0.8 });
    const rec = new Records(kv); const run = { lapTimes: [50, 50], racerId: 'a', kartId: 'b' };
    expect(rec.add('t', 'standard', { ...run, time: 100 }).personalBest).toBe(true);
    expect(rec.add('t', 'standard', { ...run, time: 110 }).rank).toBe(2);
  });
  it('reads Clock Run goals when gameplay knows them', () => {
    const rec = new Records(memoryStore()), g = { expert: 100, gold: 102, silver: 108, bronze: 118, laps: [108] };
    expect(rec.goals('t')).toBeNull();
    const ext = { list: () => [], goals: (t: string) => (t === 't' ? g : t === 'bad' ? { gold: NaN } : null) };
    rec.external = () => ext;
    expect(rec.goals('t')).toBe(g); expect(rec.goals('bad')).toBeNull(); expect(rec.goals('x')).toBeNull();
    expect([goalTier(g, 101), goalTier(g, 105), goalTier(g, 110), goalTier(g, 120), asTier('wood')]).toEqual(['gold', 'silver', 'bronze', null, null]);
  });
  it('reads a race and scores a cup', () => {
    const cat = new Catalog(defs(3));
    const sim = createRace({ track: 'greybox', controller: createFallbackController(), hooks: [fallbackRace, fallbackAi, fallbackItems], config: { skipCountdown: true, kartCount: 4, options: { autoplay: true } } });
    for (let i = 0; i < 600; i++) sim.step();
    const rd = new RaceReader(sim, 0, cat);
    expect(rd.view.clock).toBeGreaterThan(4);
    const res = buildResult(rd);
    const s = new Series(cat.cups[0], 'casual', sim.karts.map((k, i) => ({ racerId: k.racerId, kartId: k.kartId, isPlayer: i === 0 })));
    s.apply(res); s.apply(res); s.apply(res);
    expect(s.done).toBe(true); expect(s.table[0].points).toBe(45);
    expect(crestsFor(57, 1, 4)).toBe(3); expect(crestsFor(49, 1, 4)).toBe(0);
  });
});
