import { expect, it } from 'vitest';
import { anchored, type Key } from './anchor';

it('adds the blind difference to the frozen anchor score', () => {
  const key: Key = { anchor: '', round: '', pairs: { '01': { shot: 'x', current: 'B' }, '02': { shot: 'y', current: 'A' } } };
  const base = { shots: { x: { geometry: 4, realism: 4 }, y: { geometry: 5, realism: 3 } } };
  const r = anchored(key, { pairs: { '01': { A: [6, 6], B: [6.5, 7], noteB: 'n' }, '02': { A: [2, 2], B: [2, 2.25] } } }, base, { x: 'g', y: 'h' });
  expect(r.shots.x).toMatchObject({ geometry: 4.5, realism: 5, note: 'n' });
  expect(r.shots.y.realism).toBe(2.75);
  expect(r.mean).toMatchObject({ dRealism: 0.375, better: 1, worse: 1 });
  expect(r.areas.h.dRealism).toBe(-0.25);
  expect(() => anchored(key, { pairs: {} }, base)).toThrow();
});
