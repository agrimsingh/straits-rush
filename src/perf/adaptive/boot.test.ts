import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../core/events';
import { parseParams } from '../../core/params';
import { QUALITY_PRESETS, type QualitySettings, type QualityTier } from '../../core/quality';
import type { WorldContext } from '../../core/world-types';
import { bootQuality } from '../../safeguards/bootQuality';
import adaptive from '../adaptive.system';
import { isCinematic } from '../budgets';
import { SAFARI_CAP } from './classify';
import type { AdaptiveService } from './index';
import { createProbeContext, readDevice } from './probe';
import { RELOAD_DELAY_MS } from './reload';
import { takePreselection } from './select';
import { CACHE_KEY, cacheKey, loadCache, saveCache, savePrefs, UI_SETTINGS_KEY } from './settings';

const SAFARI = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', vendor: 'Apple Computer, Inc.', maxTouchPoints: 0, hardwareConcurrency: 8 };
const CHROME_MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', vendor: 'Google Inc.', maxTouchPoints: 0, hardwareConcurrency: 12, deviceMemory: 8, userAgentData: { mobile: false, platform: 'macOS' } };
const CHROME_WIN = { ...CHROME_MAC, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', maxTouchPoints: 10, userAgentData: { mobile: false, platform: 'Windows' } };
const FIREFOX = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:160.0) Gecko/20100101 Firefox/160.0', vendor: '', maxTouchPoints: 0, hardwareConcurrency: 8 };
const ANDROID = { ...CHROME_MAC, userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5, userAgentData: { mobile: true, platform: 'Android' } };
const ANDROID_DESKTOP = { ...ANDROID, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36', userAgentData: { mobile: false, platform: 'Android' } };

const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const reload = vi.fn(), lost = vi.fn();

/** Just enough WebGL to read the device; the probe itself fails on it. */
const fakeGl = (renderer: string) => ({
  RENDERER: 1, VENDOR: 2, MAX_TEXTURE_SIZE: 3,
  getExtension: (n: string) => (n === 'WEBGL_lose_context' ? { loseContext: lost } : null),
  getParameter: (k: number) => (k === 1 ? renderer : k === 2 ? '' : 16384),
}) as unknown as WebGL2RenderingContext;

function browser(nav: object, gl: WebGL2RenderingContext | null | (() => never)) {
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('document', { hidden: false, createElement: () => ({ getContext: () => (typeof gl === 'function' ? gl() : gl) }) });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('screen', { width: 1280, height: 720 }); vi.stubGlobal('OffscreenCanvas', undefined);
  vi.stubGlobal('localStorage', store); vi.stubGlobal('location', { reload });
});
afterEach(() => { takePreselection(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); mem.clear(); reload.mockClear(); lost.mockClear(); });

/** Boots the way the engine does: quality first, then the controller. */
function boot(query = '', gl: unknown = {}) {
  const params = parseParams(`gputimer=0&menu=1&${query}`);
  const quality = bootQuality(params), early: QualitySettings = structuredClone(quality);
  const svc = new Map<string, any>([['pipeline', { render() {}, resize() {}, setRenderScale() {} }]]);
  const events = new EventBus<any>();
  const set = vi.fn((t: QualityTier) => { Object.assign(quality, structuredClone(QUALITY_PRESETS[t])); events.emit('quality:changed', { tier: t }); });
  const ctx: any = {
    params, quality, events, views: [{}], race: null, renderer: { getContext: () => gl }, game: { paused: false }, setQuality: set,
    services: { get: (k: string) => svc.get(k), provide: (k: string, v: unknown) => svc.set(k, v) },
  };
  adaptive().init!(ctx as WorldContext);
  const pick = (q: string) => { mem.set(UI_SETTINGS_KEY, JSON.stringify({ quality: q })); events.emit('ui:settings', { key: 'quality', settings: { quality: q } }); };
  return { early, quality, set, pick, a: svc.get('perfAdaptive') as AdaptiveService };
}

describe('readDevice', () => {
  const read = (nav: object) => { browser(nav, null); const { mobile, webkit } = readDevice(fakeGl('gpu')); return { mobile, webkit }; };
  it('recognises WebKit and mobile devices', () => {
    expect(read(SAFARI)).toEqual({ mobile: false, webkit: true });
    expect(read({ ...SAFARI, maxTouchPoints: 5 })).toEqual({ mobile: true, webkit: true });
    expect(read({ ...SAFARI, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0 Mobile/15E148 Safari/604.1' })).toEqual({ mobile: true, webkit: true });
    expect(read(ANDROID)).toEqual({ mobile: true, webkit: false });
    expect(read(ANDROID_DESKTOP)).toEqual({ mobile: true, webkit: false });
    for (const nav of [CHROME_MAC, CHROME_WIN, FIREFOX]) expect(read(nav)).toEqual({ mobile: false, webkit: false });
  });
});

describe('bootQuality', () => {
  it('picks the capped tier before the renderer exists and hands it to the controller', () => {
    browser(SAFARI, fakeGl('Apple GPU'));
    const { early, set, a } = boot();
    expect(early).toEqual(QUALITY_PRESETS[SAFARI_CAP]);
    expect(set).not.toHaveBeenCalled();
    expect(a.getState()).toMatchObject({ tier: SAFARI_CAP, mode: 'auto', source: 'detected' });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(loadCache(store, cacheKey({ renderer: 'Apple GPU', cores: 8 }), Date.now())?.cap).toBe(SAFARI_CAP);
  });

  it('caps phones and 4 GB desktops and leaves capable desktops alone', () => {
    browser(ANDROID, fakeGl('Adreno (TM) 830'));
    expect(bootQuality(parseParams('')).tier).toBe('low');
    browser({ ...CHROME_WIN, deviceMemory: 4 }, fakeGl('NVIDIA GeForce RTX 4090'));
    expect(bootQuality(parseParams('')).tier).toBe('low');
    browser(CHROME_WIN, fakeGl('NVIDIA GeForce RTX 4090'));
    expect(bootQuality(parseParams('')).tier).toBe('ultra');
  });

  it('honours a higher tier the player saved', () => {
    browser(SAFARI, fakeGl('Apple GPU'));
    mem.set(UI_SETTINGS_KEY, JSON.stringify({ quality: 'high' }));
    const { early, set, a } = boot();
    expect(early.tier).toBe('high');
    expect(set).not.toHaveBeenCalled();
    expect(a.getState()).toMatchObject({ tier: 'high', mode: 'manual', source: 'saved' });
    expect(bootQuality(parseParams('quality=ultra')).tier).toBe('ultra');
  });

  it('keeps saved and requested cinematic', () => {
    browser(SAFARI, fakeGl('Apple GPU'));
    savePrefs(store, { cinematic: true });
    const { early, quality, a } = boot();
    expect(early.tier).toBe('ultra');
    expect(isCinematic(quality)).toBe(true);
    expect(a.getState()).toMatchObject({ tier: 'ultra', cinematic: true, mode: 'manual' });
    expect(mem.has(CACHE_KEY)).toBe(false);
    mem.clear();
    expect(isCinematic(boot('quality=cinematic').quality)).toBe(true);
  });

  it('stays on medium in capture and automated sessions', () => {
    browser(SAFARI, fakeGl('Apple GPU'));
    expect(bootQuality(parseParams('capture=1')).tier).toBe('medium');
    browser({ ...SAFARI, webdriver: true }, fakeGl('Apple GPU'));
    expect(bootQuality(parseParams('')).tier).toBe('medium');
    expect(lost).not.toHaveBeenCalled();
    expect(mem.size).toBe(0);
  });

  it('falls back to medium when no probe context can be made', () => {
    for (const gl of [null, (): never => { throw new Error('blocked'); }]) {
      browser(SAFARI, gl);
      const { early, set, a } = boot('', fakeGl('Apple GPU'));
      expect(early.tier).toBe('medium');
      expect(set).not.toHaveBeenCalled();
      expect(a.getState().tier).toBe('medium');
    }
    expect(mem.has(CACHE_KEY)).toBe(false);
  });

  it('lets the controller retry when reading the probe context throws', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    browser(SAFARI, { getExtension() { throw new Error('lost'); } } as unknown as WebGL2RenderingContext);
    const { early, a } = boot('', fakeGl('Apple GPU'));
    expect(early.tier).toBe('medium');
    expect(a.getState().tier).toBe(SAFARI_CAP);
  });

  it('tries a canvas when OffscreenCanvas throws', () => {
    const gl = fakeGl('gpu');
    browser(SAFARI, gl);
    vi.stubGlobal('OffscreenCanvas', class { getContext() { throw new Error('no webgl'); } });
    expect(createProbeContext()).toBe(gl);
  });
});

describe('raising quality after booting on low', () => {
  beforeEach(() => browser(CHROME_WIN, fakeGl('Intel(R) UHD Graphics 620')));

  it.each(['medium', 'cinematic'])('reloads into %s from the home screen', (q) => {
    const { early, set, pick, a } = boot();
    expect(early.tier).toBe('low');
    expect(a.getState().reloads).toBe(true);
    if (q === 'cinematic') a.setCinematic(true); else pick(q);
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(set).not.toHaveBeenCalled();
    expect(bootQuality(parseParams('menu=1')).tier).toBe(q === 'cinematic' ? 'ultra' : q);
  });

  it('reloads back into a higher automatic tier', () => {
    saveCache(store, { key: cacheKey({ renderer: 'Intel(R) UHD Graphics 620', cores: 12, memoryGB: 8 }), at: Date.now(), tier: 'medium', detected: 'medium', score: 1 });
    mem.set(UI_SETTINGS_KEY, JSON.stringify({ quality: 'low' }));
    const { pick } = boot('', fakeGl('Intel(R) UHD Graphics 620'));
    pick('auto');
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the tier stays low', () => {
    const { set, pick, a } = boot();
    pick('low'); pick('auto');
    expect(a.getState().reloading).toBe(false);
    vi.advanceTimersByTime(RELOAD_DELAY_MS * 2);
    expect(reload).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('still switches live where a reload is not allowed', () => {
    const { set, pick } = boot('quality=low');
    pick('high');
    expect(set).toHaveBeenCalledWith('high');
  });
});
