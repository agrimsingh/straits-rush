import { expect, it } from 'vitest';
import { KeptCaptures } from './probe-keep';
import type { Conditions } from './probe-keep';

const C: Conditions = { hours: 10, weather: 'clear', quality: 'medium', light: [0.5, 0.2] };

it('keeps the most recent captures within budget', () => {
  const freed: string[] = [], k = new KeptCaptures<string>(10, (v) => freed.push(v));
  expect(k.park('a', 4, 'a', C)).toBe(true);
  k.park('b', 4, 'b', C);
  expect(k.take('a', C)).toBe('a');
  k.park('a', 4, 'a', C); k.park('c', 4, 'c', C);
  expect(freed).toEqual(['b']);
  expect(k.mb).toBe(8);
  expect(k.park('big', 11, 'big', C)).toBe(false);
  k.park('a', 4, 'a2', C);
  expect(freed).toEqual(['b', 'a']);
  k.clear();
  expect(freed).toEqual(['b', 'a', 'c', 'a2']);
  expect(k.size).toBe(0);
});

it('drops captures once time, weather, tier or light changes', () => {
  const freed: number[] = [], k = new KeptCaptures<number>(10, (v) => freed.push(v));
  const others: Conditions[] = [{ ...C, hours: 11 }, { ...C, weather: 'rain' }, { ...C, quality: 'high' }, { ...C, light: [0.5, 0.5] }];
  others.forEach((o, i) => { k.park('a', 1, i, C); expect(k.take('a', o)).toBeUndefined(); });
  expect(freed).toEqual([0, 1, 2, 3]);
  k.park('a', 1, 9, { ...C, hours: 23.95 });
  k.prune({ ...C, hours: 0.05 });
  expect(k.size).toBe(1);
  k.prune(C);
  expect(freed.at(-1)).toBe(9);
});
