import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { contextLoss } from '../../core/contextLoss';
import type { QualityTier } from '../../core/quality';
import { beforeLaunch, launchFailed, launchHooks } from '../../safeguards/launch';
import { NOTICE_S, NoticeClock, noticeCopy, watchLaunches } from './recovery';

const rec = vi.hoisted(() => ({ tier: null as QualityTier | null, retry: vi.fn() }));
vi.mock('../../safeguards/recovery', () => ({ retryTier: () => rec.tier, retryLower: rec.retry }));

beforeEach(() => { vi.useFakeTimers(); rec.tier = 'medium'; });
afterEach(() => { vi.useRealTimers(); rec.retry.mockClear(); launchHooks.length = 0; contextLoss.lost = false; });

it('names both tiers and points to Settings', () => {
  const c = noticeCopy({ from: 'high', to: 'medium', reason: 'crash' });
  expect(c.body).toMatch(/didn’t finish loading.*from High to Medium/);
  expect(c.hint).toMatch(/Settings/);
  expect(c.drop).toEqual({ from: 'High', to: 'Medium' });
  const lost = noticeCopy({ from: 'ultra', to: 'high', reason: 'context-lost' }), retry = noticeCopy({ from: 'medium', to: 'low', reason: 'retry' });
  expect(lost.body).toMatch(/graphics stopped.*from Ultra to High/);
  expect(retry.body).toMatch(/from Medium to Low/);
  expect(new Set([c.kicker, lost.kicker, retry.kicker]).size).toBe(3);
});

it('suggests closing tabs when already on Low', () => {
  for (const reason of ['crash', 'context-lost', 'retry'] as const) {
    const c = noticeCopy({ from: 'low', to: 'low', reason });
    expect(c.body).toMatch(/already on Low.*closing other tabs/);
    expect(c.drop).toBeNull();
  }
  expect(noticeCopy({ from: 'low', to: 'low', reason: 'crash' }).body).toMatch(/last race didn’t finish/);
});

it('waits on the title screen and counts down only on the home screen', () => {
  const k = new NoticeClock();
  k.tick(100); expect(k.visible).toBe(false);
  k.screen('title'); k.tick(100); expect(k.visible).toBe(true);
  k.screen('home'); expect(k.left).toBe(NOTICE_S);
  k.screen('settings'); k.tick(100); expect(k.visible).toBe(false); expect(k.done).toBe(false);
  k.screen('home'); k.held = true; k.tick(100); expect(k.visible).toBe(true);
  k.held = false; k.tick(NOTICE_S); expect(k.done).toBe(true);
  const l = new NoticeClock();
  l.screen('home'); l.screen('loading'); l.screen('home');
  expect(l.visible).toBe(false);
});

const fail = async () => { launchFailed({} as any, {}, new Error('no')); await vi.runAllTimersAsync(); };

it('offers a lower retry after a failed launch', async () => {
  let yes = false;
  const ui = { top: 'home', confirm: vi.fn(async () => yes) }, launched = vi.fn();
  const stop = watchLaunches(ui, launched);
  await beforeLaunch({} as any, {}, false);
  expect(launched).toHaveBeenCalledTimes(1);
  await fail();
  expect(ui.confirm).toHaveBeenCalledWith(expect.objectContaining({ confirm: 'Retry on lower quality', body: expect.stringContaining('Medium') }));
  expect(rec.retry).not.toHaveBeenCalled();
  yes = true; await fail();
  expect(rec.retry).toHaveBeenCalledTimes(1);
  stop();
  expect(launchHooks).toHaveLength(0);
});

it('stays quiet without a lower tier or behind an error screen', async () => {
  const ui = { top: 'home', confirm: vi.fn(async () => true) };
  watchLaunches(ui, () => {});
  rec.tier = null; await fail();
  rec.tier = 'low'; contextLoss.lost = true; await fail();
  contextLoss.lost = false; ui.top = 'loading'; await fail();
  expect(ui.confirm).not.toHaveBeenCalled();
});
