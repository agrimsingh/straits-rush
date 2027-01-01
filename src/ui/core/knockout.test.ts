import { describe, expect, it } from 'vitest';
import { cutsText, knockoutCuts, knockoutOutcome } from './knockout';
import type { RaceResult } from './raceView';

const t = (layout: 'circuit' | 'sprint', length: number) => ({ layout, length, def: {} as any });

describe('knockout', () => {
  it('predicts the format', () => {
    expect(knockoutCuts(t('circuit', 1600))).toEqual([9, 6, 3]);
    expect(knockoutCuts(t('sprint', 4480))).toEqual([8, 3]);
    expect(cutsText([8, 3])).toContain('top 8 and 3');
  });
  it('derives awards when results open early', () => {
    const res = { rows: [{ index: 1, place: 1, out: false }, { index: 0, place: 2, out: true }] } as unknown as RaceResult;
    expect(knockoutOutcome({ services: {}, data: {} }, res)).toBeNull();
    const sim = { data: {}, services: { knockout: { gates: [{ seats: 1 }], finalists: 1, racers: [{ arrivals: [], outAt: 0 }, { arrivals: [1], outAt: -1 }] } } };
    const o = knockoutOutcome(sim, res)!;
    expect(o.awards[0]).toMatchObject({ trophy: 'gold', crests: 3 });
    expect(o.awards[1]).toMatchObject({ trophy: null, outAt: 0 });
  });
});
