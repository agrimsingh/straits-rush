import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventBus } from '../../core/events';
import { parseParams } from '../../core/params';
import { QUALITY_PRESETS, type QualityTier } from '../../core/quality';
import type { WorldContext } from '../../core/world-types';
import adaptive from '../adaptive.system';
import type { AdaptiveService } from './index';
import { mayReload, RELOAD_DELAY_MS } from './reload';
import type * as Select from './select';
import { loadPrefs, saveCache, savePrefs, UI_SETTINGS_KEY } from './settings';

const mem = new Map<string, string>();
let full = false, automated = false;
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('quota'); mem.set(k, v); }, removeItem: (k: string) => void mem.delete(k) };
vi.mock('./probe', async (orig) => ({ ...(await orig<object>()), readDevice: () => ({ renderer: 'gpu', vendor: 'v' }) }));
vi.mock('./select', async (orig) => ({ ...(await orig<typeof Select>()), browserStorage: () => store, isAutomated: () => automated }));

const reload = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('location', { reload });
  saveCache(store, { key: 'gpu|0|0', at: Date.now(), tier: 'high', detected: 'high', score: 1 });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); mem.clear(); reload.mockClear(); full = automated = false; });

function boot(query = '', raced = true) {
  mem.set(UI_SETTINGS_KEY, JSON.stringify({ quality: 'medium' }));
  const svc = new Map<string, any>([['pipeline', { render() {}, resize() {}, setRenderScale() {} }]]);
  const events = new EventBus<any>();
  const set = vi.fn((t: QualityTier) => { ctx.quality = { ...QUALITY_PRESETS[t] }; events.emit('quality:changed', { tier: t }); });
  const ctx: any = {
    params: parseParams(`gputimer=0&menu=1&${query}`), quality: { ...QUALITY_PRESETS.medium }, events, views: [{}], race: null,
    renderer: { getContext: () => ({}) }, game: { paused: false }, setQuality: set,
    services: { get: (k: string) => svc.get(k), provide: (k: string, v: unknown) => svc.set(k, v) },
  };
  const sys = adaptive();
  sys.init!(ctx as WorldContext);
  if (raced) { events.emit('race:loaded', {}); events.emit('race:unloaded', {}); }
  set.mockClear();
  const pick = (quality: string) => { mem.set(UI_SETTINGS_KEY, JSON.stringify({ quality })); events.emit('ui:settings', { key: 'quality', settings: { quality } }); };
  return { a: svc.get('perfAdaptive') as AdaptiveService, set, pick, ctx };
}

it('saves the pick and reloads once the player stops stepping', () => {
  const { a, set, pick } = boot();
  pick('high');
  vi.advanceTimersByTime(RELOAD_DELAY_MS - 100);
  pick('low');
  expect(a.getState()).toMatchObject({ tier: 'medium', choice: 'low', reloading: true });
  vi.advanceTimersByTime(RELOAD_DELAY_MS - 100);
  expect(reload).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(set).not.toHaveBeenCalled();
  expect(loadPrefs(store).quality).toBe('low');
});

it('does nothing when the player returns to the running tier', () => {
  const { a, set, pick } = boot();
  pick('low'); pick('medium');
  a.setCinematic(true);
  expect(a.getState().cinematic).toBe(true);
  pick('medium'); a.setQuality('medium', false);
  expect(a.getState()).toMatchObject({ cinematic: false, reloading: false });
  vi.advanceTimersByTime(RELOAD_DELAY_MS * 2);
  expect(reload).not.toHaveBeenCalled();
  expect(set).not.toHaveBeenCalled();
});

it.each(['auto', 'cinematic'])('reloads into %s', (c) => {
  const { a, set, pick } = boot();
  if (c === 'auto') pick(c); else a.setCinematic(true);
  vi.advanceTimersByTime(RELOAD_DELAY_MS);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(set).not.toHaveBeenCalled();
});

it('switches live before the city loads, with ?quality= and without storage', () => {
  const early = boot('', false);
  early.pick('low');
  expect(early.set).toHaveBeenCalledWith('low');
  const url = boot('quality=medium');
  url.pick('low');
  expect(url.set).toHaveBeenCalledWith('low');
  const blocked = boot();
  full = true;
  blocked.a.setQuality('low');
  expect(blocked.set).toHaveBeenCalledWith('low');
  vi.advanceTimersByTime(RELOAD_DELAY_MS * 2);
  expect(reload).not.toHaveBeenCalled();
});

it('applies live when storage lost the pick', () => {
  const { set, pick } = boot();
  pick('low');
  mem.delete(UI_SETTINGS_KEY); savePrefs(store, { quality: 'medium' });
  vi.advanceTimersByTime(RELOAD_DELAY_MS);
  expect(reload).not.toHaveBeenCalled();
  expect(set).toHaveBeenCalledWith('low');
});

it('never reloads automation, captures or test routes', () => {
  expect(mayReload(parseParams(''), true, false, store)).toBe(true);
  expect(mayReload(parseParams(''), true, true, store)).toBe(false);
  expect(mayReload(parseParams(''), false, false, store)).toBe(false);
  expect(mayReload(parseParams(''), true, false, null)).toBe(false);
  for (const q of ['capture=1', 'manual=1', 'quality=low', 'quality=cinematic', 'screen=settings', 'demo=1', 'menu=0']) expect(mayReload(parseParams(q), true, false, store)).toBe(false);
});
