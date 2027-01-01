import { expect, it } from 'vitest';
import { compileTrack } from '../../../src/sim/track';
import { provingSpec } from '../../../src/sim/track/fixtures/proving';
import { exportTrack } from './export';

it('exports centrelines, sections and branches', () => {
  const t = compileTrack(provingSpec), e = exportTrack(t, 20);
  expect(e.centreline.length).toBeCloseTo(t.data.length / 20, -1);
  expect(e.start.bearingDeg).toBe(0);
  expect(e.sections.length).toBe(t.data.sections.length);
  expect(e.branches.map((b) => b.id)).toEqual(['cut', 'ledge']);
  expect(e.kinds.some((k) => k.kind === 'glide')).toBe(true);
});
