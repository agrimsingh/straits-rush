import { expect, it } from 'vitest';
import { FROM, hands, LATE, passed, TO } from './clock';
import { Handover } from './handover';

it('changes over across the stretch where neither crowd drew', () => {
  expect(FROM).toBeLessThan(0.45); expect(TO).toBeGreaterThan(0.6);
  expect(passed(0)).toBe(0); expect(passed(0.78)).toBe(1);
  expect(passed(0.58)).toBeGreaterThan(0.3); expect(passed(0.58)).toBeLessThan(0.8);
  expect(passed(0.58, LATE)).toBe(0); expect(passed(0.68, LATE)).toBeCloseTo(0.5);
  expect(hands(0, false)).toBe(true); expect(hands(0, true)).toBe(false); expect(hands(0.6, false)).toBe(false);
});

it('lets everyone through soon after the last turn', () => {
  const h = new Handover();
  let share = 0.5, t = 0;
  for (; t < 40; t += 1 / 30) {
    share = Math.min(1, share + 0.05);
    h.begin(share, 0, 0, 1 / 30, () => true);
    for (let i = 0; i < 300; i++) h.weight(i, 0, (i % 20) - 10, 0, Math.floor(i / 20) + 2, false, true);
    h.end();
    if (h.done) break;
  }
  expect(h.done).toBe(true);
});

it('hands the crowd over party by party', () => {
  const h = new Handover(), seen = () => true;
  const run = (share: number, dt = 1 / 30) => {
    h.begin(share, 0, 0, dt, seen);
    const w = Array.from({ length: 200 }, (_, i) => h.weight(i, 0, 10 + (i % 10) * 3, 0, Math.floor(i / 10) * 3 - 30, true, true));
    h.end();
    return w;
  };
  const half = run(0.5), n = half.filter((w) => w === 1).length;
  expect(n).toBeGreaterThan(70); expect(n).toBeLessThan(130);
  // While the hour creeps on, only a few people dissolve at once.
  let most = 0, share = 0.5;
  for (let f = 0; f < 1500; f++) {
    share = Math.min(1, share + 0.002);
    const w = run(share);
    most = Math.max(most, w.filter((v) => v > 0 && v < 1).length);
  }
  expect(most).toBeGreaterThan(0); expect(most).toBeLessThanOrEqual(4);
  expect(run(1).every((w) => w === 1)).toBe(true);
  expect(h.done).toBe(true);
});

it('keeps companions on the same side', () => {
  const h = new Handover();
  h.begin(0.5, 0, 0, 0, () => true);
  for (let i = 0; i < 50; i++) {
    expect(h.weight(i * 2, i + 1, i * 5, 0, 0, false, true)).toBe(h.weight(i * 2 + 1, i + 1, i * 5 + 1, 0, 0, false, true));
    expect(h.weight(1000 + i * 2, 0, i * 10, 0, 50, true, true)).toBe(h.weight(1001 + i * 2, 0, i * 10 + 1, 0, 50, true, true));
  }
});
