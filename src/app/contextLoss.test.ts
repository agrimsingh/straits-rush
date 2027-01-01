import { afterEach, expect, it, vi } from 'vitest';
import { contextLoss } from '../core/contextLoss';
import { disableLoadGuard, enableLoadGuard, type LoadFailure } from '../core/loadGuard';
import { parseParams } from '../core/params';
import { guardContext, wantsContextGuard, wantsRelease } from './contextLoss';

afterEach(() => { disableLoadGuard(); contextLoss.guarded = contextLoss.lost = contextLoss.canRelease = false; });

it('guards live play only', () => {
  expect(wantsContextGuard(parseParams(''), false)).toBe(true);
  expect(wantsContextGuard(parseParams(''), true)).toBe(false);
  for (const q of ['manual=1', 'capture=1', 'sandbox=a', 'loadGuard=0']) expect(wantsContextGuard(parseParams(q), false), q).toBe(false);
  expect(wantsContextGuard(parseParams('manual=1&loadGuard=1'), true)).toBe(true);
});

it('allows releasing CPU copies in automated live runs too', () => {
  for (const q of ['', 'track=marina-night&autoplay=1&quality=medium&seed=1', 'perf=bench&menu=0', 'manual=1&release=1', 'manual=1&loadGuard=1']) expect(wantsRelease(parseParams(q)), q).toBe(true);
  for (const q of ['manual=1', 'capture=1', 'cam=0,0,0,1,1,1', 'view=x', 'sandbox=a', 'release=0']) expect(wantsRelease(parseParams(q)), q).toBe(false);
  guardContext({ params: parseParams(''), pause: vi.fn() }, new EventTarget(), true);
  expect(contextLoss).toMatchObject({ guarded: false, canRelease: true });
});

it('pauses once and stays lost after a restore', () => {
  const seen: LoadFailure[] = [];
  enableLoadGuard((f) => seen.push(f));
  const app = { params: parseParams(''), ctx: { events: { emit: vi.fn() } }, pause: vi.fn() };
  const canvas = new EventTarget();
  guardContext(app, canvas, false);
  expect(contextLoss.guarded).toBe(true);
  for (const t of ['webglcontextlost', 'webglcontextrestored', 'webglcontextlost']) canvas.dispatchEvent(new Event(t));
  expect(contextLoss.lost).toBe(true);
  expect(seen).toEqual([{ what: 'graphics', message: 'WebGL context lost' }]);
  expect(app.pause).toHaveBeenCalledTimes(1);
  expect(app.ctx.events.emit).toHaveBeenCalledWith('gl:lost', { message: 'WebGL context lost' });
});
