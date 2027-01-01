import { describe, expect, it } from 'vitest';
import { forkRng } from '../race/rng';
import { ITEMS, itemDef } from './catalog';
import { Roller, place12, rollColumn, type RollQuery } from './odds';
import { resolveRules } from './system';
import { ODDS, defaultItemTuning } from './tuning';
import type { ItemId, ItemRules } from './types';

const T = defaultItemTuning();
const make = (r: Partial<ItemRules> = {}, live: (id: ItemId) => number = () => 0, field = 12) => new Roller(T, resolveRules(r), live, field);
const q = (o: Partial<RollQuery> = {}): RollQuery => ({ place: 6, field: 12, gap: 2.5, time: 60, held: null, opening: false, camping: false, coinsFull: false, weakStreak: 0, ...o });
const at = (place: number, o: Partial<RollQuery> = {}) => q({ place, gap: (place - 1) * 0.5, ...o });
const sum = (o: Partial<Record<ItemId, number>>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('odds', () => {
  it('sums to 100 in every column of every table', () => {
    for (const t of [ODDS.core, ODDS.full]) for (let c = 0; c < 12; c++) expect(Object.values(t).reduce((a, r) => a + r[c], 0)).toBe(100);
    expect(sum(ODDS.movement)).toBe(100);
    expect(Object.keys(ODDS.full).sort()).toEqual(ITEMS.map((d) => d.id).sort());
    expect(Object.keys(ODDS.core).sort()).toEqual(ITEMS.filter((d) => d.set === 'core').map((d) => d.id).sort());
    for (const r of [{}, { extras: false }, { movementOnly: true }, { allow: ['sky_toll', 'guli_tin'] as ItemId[] }])
      for (let c = 1; c <= 12; c++) expect(sum(make(r).column(c))).toBeCloseTo(1, 9);
  });

  it('scales fields and shifts by gap', () => {
    expect(place12(4, 4)).toBe(12);
    expect(place12(3, 6)).toBe(5);
    expect(rollColumn(T, 1, at(6, { gap: 12 }))).toBe(8);
    expect(rollColumn(T, 0, at(6, { gap: 12 }))).toBe(6);
    expect(rollColumn(T, 1, at(2, { gap: 0 }))).toBe(2);
    expect(rollColumn(T, 1, at(9, { gap: 0.2 }))).toBe(8);
    expect(rollColumn(T, 1, at(1))).toBe(1);
    expect(rollColumn(T, 1, at(12, { opening: true }))).toBe(8);
    expect(rollColumn(T, 1, at(10, { camping: true }))).toBe(4);
  });

  it('applies gates, caps, cooldowns and race limits', () => {
    const r = make();
    expect(r.oddsFor(at(6, { time: 10 })).sky_toll).toBeUndefined();
    expect(r.oddsFor(at(10, { time: 10 })).showtime).toBeUndefined();
    expect(r.oddsFor(at(6)).sky_toll).toBeGreaterThan(0);
    expect(r.oddsFor(at(2, { gap: 12 })).sky_toll).toBeUndefined();
    expect(make({}, (id) => (id === 'sky_toll' ? 1 : 0)).oddsFor(at(6)).sky_toll).toBeUndefined();
    r.spent('sky_toll', 50);
    expect(r.oddsFor(at(6)).sky_toll).toBeUndefined();
    expect(r.oddsFor(at(6, { time: 100 })).sky_toll).toBeGreaterThan(0);
    expect(r.oddsFor(at(6, { time: 100 })).sky_toll!).toBeGreaterThan(make().oddsFor(at(6, { time: 30 })).sky_toll!);
    expect(r.oddsFor(at(6, { time: 100, lead: 4 })).sky_toll!).toBeGreaterThan(r.oddsFor(at(6, { time: 100, lead: 0.5 })).sky_toll!);
  });

  it('applies pair and starvation rules', () => {
    const r = make();
    expect(r.oddsFor(at(10, { held: 'showtime' })).showtime).toBeUndefined();
    expect(r.oddsFor(at(5, { held: 'durian_x3' })).kite_x3).toBeUndefined();
    expect(r.oddsFor(at(2, { held: 'homing_kite' })).homing_kite).toBeGreaterThan(0);
    for (const id of Object.keys(r.oddsFor(at(1, { held: 'guli_tin' })))) expect(ODDS.defensive).toContain(id);
    expect(r.oddsFor(at(1, { weakStreak: 2 })).guli_tin).toBeUndefined();
    expect(r.oddsFor(at(2, { coinsFull: true })).guli_tin).toBeUndefined();
  });

  it('honours restricted and movement-only rules', () => {
    expect(Object.keys(make({ movementOnly: true }).column(1)).every((id) => id in ODDS.movement)).toBe(true);
    expect(Object.keys(make({ extras: false }).column(1))).not.toContain('guli_tin');
    const only = make({ extras: false, allow: ['tow_line'] });
    expect(only.roll(at(12), forkRng(1, 'x'))).toBe('tow_line');
    expect(make({ allow: [] }).roll(at(3), forkRng(1, 'x'))).toBeNull();
  });

  it('keeps every one of 200k rolls valid', () => {
    const rng = forkRng(9, 'ctx');
    const rolls = forkRng(9, 'roll');
    const live: Partial<Record<ItemId, number>> = {};
    const rollers = [make({}, (id) => live[id] ?? 0), make({ extras: false }, (id) => live[id] ?? 0)];
    let bad = 0;
    for (let i = 0; i < 200_000; i++) {
      const which = i & 1;
      const field = 2 + rng.int(11);
      const place = 1 + rng.int(field);
      const pool = rollers[which].ids;
      const query = q({
        place, field, gap: place === 1 ? 0 : rng.range(0, 15), time: rng.range(0, 200),
        held: rng.chance(0.4) ? rng.pick(pool) : null, opening: rng.chance(0.1), camping: rng.chance(0.05),
        coinsFull: rng.chance(0.2), weakStreak: rng.int(3),
      });
      live.showtime = rng.int(7); live.sky_toll = rng.int(2); live.ice_kacang = rng.int(4); live.kite_x3 = rng.int(3); live.tow_line = rng.int(4);
      const id = rollers[which].roll(query, rolls);
      if (!id || !pool.includes(id)) { bad++; continue; }
      if (which && itemDef(id).set !== 'core') bad++;
      const L = ODDS.limits[id];
      if (L) {
        const cap = which ? (L.coreMaxLive ?? L.maxLive) : L.maxLive;
        if (query.time < (L.from ?? 0) || (cap && (live[id] ?? 0) >= cap)) bad++;
        const p = place12(place, field);
        if (L.placeFrom && (p < L.placeFrom || p > L.placeTo!)) bad++;
      }
      if (query.held === id && !ODDS.doubles.includes(id)) bad++;
    }
    expect(bad).toBe(0);
    expect(rollers[0].fallbacks + rollers[1].fallbacks).toBe(0);
  }, 20000);
});
