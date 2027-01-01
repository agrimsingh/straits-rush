import { expect, it, vi } from 'vitest';
import { SettleProgress, StartProgress } from './startProgress';

it('advances through steps and keeps creeping inside one', async () => {
  let now = 0;
  const g = new StartProgress(1000, 2000, undefined, () => now);
  g.begin();
  expect(await g.run('a', 0.4, () => 1)).toBe(1);
  g.enter('b', 0.8);
  const v = g.value; expect(v).toBeCloseTo(0.4);
  now = 3000; expect(g.value).toBeGreaterThan(v); expect(g.value).toBeLessThan(0.8);
  g.end(); expect(g.value).toBe(1);
});

it('stops waiting for a stuck step and delivers its late result', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const g = new StartProgress(20, 40);
  g.begin();
  let finish!: (v: number) => void;
  const late = vi.fn();
  expect(await g.run('stuck', 0.5, () => new Promise<number>((r) => (finish = r)), { late })).toBeUndefined();
  expect(g.timedOut).toEqual(['stuck']);
  finish(7); await Promise.resolve(); await Promise.resolve();
  expect(late).toHaveBeenCalledWith(7);
  await expect(g.run('bad', 0.6, () => Promise.reject(new Error('x')))).rejects.toThrow('x');
});

it('moves with time through the loading wait and reaches 1 only at the end', () => {
  let now = 0;
  const g = new SettleProgress(() => now);
  g.begin(12000);
  let last = g.value;
  expect(last).toBe(0);
  for (now = 100; now <= 30000; now += 100) { const v = g.value; expect(v).toBeGreaterThan(last); expect(v).toBeLessThan(1); last = v; }
  g.end(); expect(g.value).toBe(1);
  g.begin(12000); expect(g.value).toBe(0);
});

it('follows programs done against programs waiting during the ramp', () => {
  const run = (done: number) => {
    let now = 0;
    const c = { done: 50, waiting: 40 }, g = new SettleProgress(() => now);
    g.begin(12000, 12000);
    now = 6000;
    const before = g.value;
    g.ramp(12000, () => c);
    expect(g.value).toBeCloseTo(before);
    c.done += done; c.waiting -= done; now += 1000;
    return g.value;
  };
  expect(run(30)).toBeGreaterThan(run(10) + 0.15);
});

it('keeps moving forward when the ramp stalls, finds more work or overruns', () => {
  let now = 0;
  const c = { done: 0, waiting: 20 }, g = new SettleProgress(() => now);
  g.begin(12000, 12000);
  now = 12000; g.ramp(12000, () => c);
  c.done = 10; c.waiting = 10;
  let last = g.value;
  c.waiting = 200;
  for (let i = 0; i < 300; i++) {
    now += 100;
    if (i === 200) c.waiting = 0;
    const v = g.value; expect(v).toBeGreaterThan(last); expect(v).toBeLessThan(1); last = v;
  }
});
