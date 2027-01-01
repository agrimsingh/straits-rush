import { afterEach, expect, it, vi } from 'vitest';
import { EventBus } from '../../core/events';
import { parseParams } from '../../core/params';
import { QUALITY_PRESETS, type QualityTier } from '../../core/quality';
import type { WorldContext } from '../../core/world-types';
import adaptive from '../adaptive.system';
import { DynResController } from './controller';
import type { AdaptiveService } from './index';
import type * as Select from './select';
import { CACHE_VERSION, loadCache } from './settings';

const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
vi.mock('./select', async (orig) => ({
  ...(await orig<typeof Select>()),
  browserStorage: () => store,
  isAutomated: () => false,
  selectStartupQuality: () => ({ tier: 'medium', source: 'detected', mode: 'auto', active: true, gate: null, cache: { v: CACHE_VERSION, key: 'k', at: Date.now(), tier: 'medium', detected: 'medium', score: 1 } }),
}));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); mem.clear(); });

it.each([true, false])('keeps the running tier after a step-down and saves it for the next visit (racing: %s)', (racing) => {
  let cb: (t: number) => void = () => {};
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { cb = f; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); vi.stubGlobal('document', { hidden: false });
  const svc = new Map<string, any>([['pipeline', { render() {}, resize() {}, setRenderScale() {} }]]);
  const events = new EventBus();
  const set = vi.fn((t: QualityTier) => { ctx.quality = { ...QUALITY_PRESETS[t] }; events.emit('quality:changed', { tier: t }); });
  const ctx: any = {
    params: parseParams(racing ? 'gputimer=0' : 'gputimer=0&menu=0'), quality: { ...QUALITY_PRESETS.medium }, events, views: [{}], race: racing ? {} : null,
    renderer: { getContext: () => ({}) }, game: { paused: false }, setQuality: set,
    services: { get: (k: string) => svc.get(k), provide: (k: string, v: unknown) => svc.set(k, v) },
  };
  const sys = adaptive();
  sys.init!(ctx as WorldContext);
  if (racing) events.emit('race:loaded', { trackId: 't', mode: 'race' });
  vi.spyOn(DynResController.prototype, 'push').mockImplementation(function (this: DynResController) { this.dropRequested = true; return false; });
  for (let i = 1; i < 5; i++) { sys.update!({} as any, ctx); cb(i * 50); }
  const a = svc.get('perfAdaptive') as AdaptiveService;
  expect(a.getState()).toMatchObject({ tier: 'medium', autoTier: 'medium', droppedFrom: 'medium', pendingTier: 'low' });
  expect(loadCache(store, 'k', Date.now())?.tier).toBe('low');
  if (racing) { sys.onRaceEnd!({} as any, ctx); ctx.race = null; events.emit('race:unloaded', { trackId: 't' }); events.emit('race:loaded', { trackId: 't', mode: 'race' }); }
  a.setQuality('auto');
  expect(set).not.toHaveBeenCalled();
  sys.dispose!(ctx);
});
