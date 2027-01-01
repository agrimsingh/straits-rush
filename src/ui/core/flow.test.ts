import { afterEach, expect, it, vi } from 'vitest';
import { greybox } from '../../sim/fallback/greybox';
import { Catalog } from './catalog';
import { GameFlow } from './flow';

afterEach(() => { vi.useRealTimers(); });

async function launch(extra: Record<string, unknown>) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
  let finish!: () => void;
  const game: any = { start: async () => ({}), setInput() {}, pause() {}, stop() {}, rampMs: 12000, settle: () => new Promise<void>((r) => (finish = r)), ...extra };
  const toast = vi.fn();
  const ui: any = { ctx: { game, race: null }, settings: { value: {} }, reset() {}, has: () => true, sfx() {}, toast };
  const flow = new GameFlow(new Catalog([{ ...greybox, id: 't', stub: false } as any]), () => ui);
  const done = flow.launch({ mode: 'race', trackId: 't' });
  await vi.advanceTimersByTimeAsync(200);
  expect(toast).not.toHaveBeenCalled();
  return { flow, game, done, finish };
}

it('maps settle progress onto the loading bar and only moves forward', async () => {
  const { flow, game, done, finish } = await launch({ settleProgress: 0 });
  expect(flow.loading).toBe(0.6);
  game.settleProgress = 0.5; await vi.advanceTimersByTimeAsync(100);
  expect(flow.loading).toBeCloseTo(0.8);
  game.settleProgress = 0.25; await vi.advanceTimersByTimeAsync(100);
  expect(flow.loading).toBeCloseTo(0.8);
  game.settleProgress = 1; await vi.advanceTimersByTimeAsync(100);
  expect(flow.loading).toBeLessThan(1);
  finish(); await vi.advanceTimersByTimeAsync(1000); await done;
  expect(flow.loading).toBe(1);
});

it('keeps the bar moving without settle progress', async () => {
  const { flow, done } = await launch({});
  let last = flow.loading;
  for (let i = 0; i < 25; i++) {
    await vi.advanceTimersByTimeAsync(1000);
    expect(flow.loading).toBeGreaterThan(last); expect(flow.loading).toBeLessThan(1);
    last = flow.loading;
  }
  await vi.advanceTimersByTimeAsync(2000); await done;
  expect(flow.loading).toBe(1);
});
