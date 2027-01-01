import { expect, it } from 'vitest';
import { defineTrack, trackOf } from '../../../src/sim/track';
import { runBatch } from './batch';
import { reportSvg } from './svg';

it('reports a batch', () => {
  const def = defineTrack({ id: 'b', name: 'b', inCity: false, main: [[0, 0], [0, -300], [250, -300], [250, 100]], branches: [{ id: 'c', kind: 'skill', from: 200, to: 400 }] });
  const r = runBatch(def, { laps: 2, heat: 2, ai: false, shortcutTrials: 1 });
  expect(r.completed).toBe(2);
  expect(r.shortcuts[0].entered).toBe(1);
  expect(reportSvg(trackOf(def)!.data, r)).toContain('<svg');
});
