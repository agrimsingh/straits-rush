import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextLoss } from '../core/contextLoss';
import { EventBus } from '../core/events';
import { parseParams } from '../core/params';
import { QUALITY_PRESETS, type QualityTier } from '../core/quality';
import adaptive from '../perf/adaptive.system';
import type { AdaptiveService } from '../perf/adaptive/index';
import { RELOAD_DELAY_MS } from '../perf/adaptive/reload';
import { selectStartupQuality, type Selection } from '../perf/adaptive/select';
import { loadCache, raised, saveCache, savePrefs, UI_SETTINGS_KEY, type KeyValueStore } from '../perf/adaptive/settings';
import { beforeLaunch, launchFailed, launchHooks, launchStarted } from './launch';
import { applyRecovery, CEILING_KEY, CEILING_TTL_MS, clearRecovery, installRecovery, MARKER_KEY, PROVEN_MS, recoveryNotice, resetRecovery, retryLower, retryTier, wantsRecovery } from './recovery';

vi.mock('../perf/adaptive/probe', async (orig) => ({ ...(await orig<object>()), readDevice: () => ({ renderer: 'gpu', vendor: 'v' }), createProbeContext: () => ({}), releaseContext: () => {} }));

let mem: Map<string, string>, store: KeyValueStore, win: EventTarget;
const reload = vi.fn();
const params = (q = '') => parseParams(`gputimer=0&menu=1&${q}`);
const select = (q = '') => selectStartupQuality(params(q), 'medium', { store, webdriver: false });
const crash = (tier: QualityTier, at = Date.now()) => mem.set(MARKER_KEY, JSON.stringify({ tier, at }));
const marker = () => JSON.parse(mem.get(MARKER_KEY) ?? 'null');
const ceiling = () => JSON.parse(mem.get(CEILING_KEY) ?? 'null');
const cache = (tier: QualityTier) => saveCache(store, { key: 'gpu|0|0', at: Date.now(), tier, detected: tier, score: 1, cap: 'ultra' });
const saved = (quality: string) => mem.set(UI_SETTINGS_KEY, JSON.stringify({ quality }));
const fire = (type: string, persisted = false) => win.dispatchEvent(Object.assign(new Event(type), { persisted }));

beforeEach(() => {
  vi.useFakeTimers();
  mem = new Map();
  store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
  win = new EventTarget();
  vi.stubGlobal('localStorage', store);
  vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('innerWidth', 1280); vi.stubGlobal('innerHeight', 720); vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('location', { reload });
  cache('high');
});
afterEach(() => { resetRecovery(); contextLoss.lost = false; vi.useRealTimers(); vi.unstubAllGlobals(); reload.mockClear(); });

/** A new page load over the same storage. */
function boot(q = '', withSystem = false) {
  resetRecovery(); contextLoss.lost = false;
  win = new EventTarget();
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
  const app: any = { params: params(q), paused: false };
  installRecovery(app);
  const svc = new Map<string, any>([['pipeline', { render() {}, resize() {}, setRenderScale() {} }]]);
  const events = new EventBus<any>();
  const ctx: any = app.ctx = {
    params: app.params, quality: { ...QUALITY_PRESETS[select(q).tier] }, events, views: [{}], race: null,
    renderer: { getContext: () => ({}) }, game: app,
    setQuality: (t: QualityTier) => { ctx.quality = { ...QUALITY_PRESETS[t] }; events.emit('quality:changed', { tier: t }); },
    services: { get: (k: string) => svc.get(k), provide: (k: string, v: unknown) => svc.set(k, v) },
  };
  if (withSystem) adaptive().init!(ctx);
  const quit = () => { if (ctx.race) { ctx.race = null; events.emit('race:unloaded', {}); } };
  const launch = async () => { await beforeLaunch(ctx, {}, false); quit(); ctx.race = {}; events.emit('race:loaded', {}); };
  const race = async () => { await launch(); launchStarted(ctx, {}); };
  const pick = (quality: string, key = 'quality') => { saved(quality); events.emit('ui:settings', { key, settings: { quality } }); };
  return { app, ctx, events, launch, race, quit, pick, a: svc.get('perfAdaptive') as AdaptiveService };
}

describe('applyRecovery', () => {
  it('leaves a clean start alone', () => {
    const sel: Selection = { tier: 'high', source: 'cache', mode: 'auto', active: true, gate: null };
    expect(applyRecovery(sel, store, Date.now())).toBe(sel);
    expect(recoveryNotice()).toBeNull();
  });
  it('lowers auto once per page and reports it on that visit only', () => {
    crash('high');
    const sel = select();
    expect(sel).toMatchObject({ tier: 'medium', mode: 'auto', cache: { tier: 'medium' } });
    expect(raised(sel.cache!, Date.now())).toBeNull();
    expect(select().tier).toBe('medium');
    expect(recoveryNotice()).toEqual({ from: 'high', to: 'medium', reason: 'crash' });
    expect(marker()).toBeNull();
    expect(loadCache(store, 'gpu|0|0', Date.now())!.tier).toBe('high');
    resetRecovery();
    expect(select().tier).toBe('medium');
    expect(recoveryNotice()).toBeNull();
    resetRecovery();
    vi.advanceTimersByTime(CEILING_TTL_MS + 1);
    expect(select().tier).toBe('high');
    expect(ceiling()).toBeNull();
  });
  it('ignores a tab the browser discarded in the background', () => {
    vi.stubGlobal('document', { hidden: false, wasDiscarded: true });
    crash('high');
    expect(select().tier).toBe('high');
    expect(recoveryNotice()).toBeNull();
    expect(marker()).toBeNull();
  });
  it('reports a crash on the lowest tier', () => {
    cache('low'); crash('low');
    expect(select().tier).toBe('low');
    expect(recoveryNotice()).toEqual({ from: 'low', to: 'low', reason: 'crash' });
  });
  it('lowers saved tiers and leaves cinematic', () => {
    saved('ultra'); crash('ultra');
    expect(select()).toMatchObject({ tier: 'high', mode: 'manual', source: 'saved' });
    resetRecovery(); clearRecovery();
    savePrefs(store, { cinematic: true }); crash('ultra');
    expect(select()).toMatchObject({ tier: 'high', mode: 'manual', cinematic: false });
  });
  it('ignores URL overrides and keeps the marker for later', () => {
    crash('high');
    expect(select('quality=ultra').tier).toBe('ultra');
    expect(select('quality=cinematic').cinematic).toBe(true);
    expect(marker()).not.toBeNull();
  });
  it('forgets the ceiling when cleared', () => {
    crash('high'); select(); clearRecovery();
    expect(select().tier).toBe('high');
    resetRecovery();
    expect(select().tier).toBe('high');
  });
  it('tolerates broken and blocked storage', () => {
    mem.set(MARKER_KEY, '{oops'); mem.set(CEILING_KEY, '{"tier":"nope"}');
    expect(select().tier).toBe('high');
    const no = () => { throw new Error('blocked'); };
    const bad = { getItem: no, setItem: no, removeItem: no };
    const sel: Selection = { tier: 'high', source: 'cache', mode: 'auto', active: true, gate: null };
    expect(applyRecovery(sel, bad, Date.now())).toBe(sel);
    expect(applyRecovery(sel, null, Date.now())).toBe(sel);
    vi.stubGlobal('localStorage', bad);
    vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
    vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
    installRecovery({ params: params(), ctx: { quality: { tier: 'high' }, events: new EventBus() } } as any);
    expect(retryTier()).toBeNull();
  });
});

describe('launch marker', () => {
  it('holds through loading and pauses and clears after 30 s of play', async () => {
    const g = boot();
    await g.launch();
    expect(marker()).toMatchObject({ tier: 'high', at: Date.now() });
    vi.advanceTimersByTime(PROVEN_MS * 2);
    launchStarted(g.ctx, {});
    vi.advanceTimersByTime(PROVEN_MS - 1000);
    g.app.paused = true;
    vi.advanceTimersByTime(PROVEN_MS);
    expect(marker()).not.toBeNull();
    g.app.paused = false;
    vi.advanceTimersByTime(1500);
    expect(marker()).toBeNull();
  });
  it('survives the unload of the previous race and clears on quitting or failure', async () => {
    const g = boot();
    await g.race();
    await beforeLaunch(g.ctx, {}, true);
    g.quit();
    expect(marker()).not.toBeNull();
    launchFailed(g.ctx, {}, new Error('x'));
    expect(marker()).toBeNull();
    await g.race(); g.quit();
    expect(marker()).toBeNull();
  });
  it('clears on pagehide and returns after a bfcache restore', async () => {
    const g = boot();
    await g.race();
    fire('pagehide', true);
    expect(marker()).toBeNull();
    fire('pageshow', true);
    expect(marker()).not.toBeNull();
    vi.advanceTimersByTime(PROVEN_MS + 500);
    expect(marker()).toBeNull();
  });
  it('does not consume its own marker on a later selection', async () => {
    const g = boot();
    await g.launch();
    expect(select().tier).toBe('high');
    expect(marker()).not.toBeNull();
  });
});

describe('context loss and retry', () => {
  it('answers before gl:lost and lowers once', async () => {
    const g = boot();
    await g.launch();
    contextLoss.lost = true;
    expect(retryTier()).toBe('medium');
    g.events.emit('gl:lost', { message: '' });
    g.quit(); launchFailed(g.ctx, {}, new Error('x'));
    fire('pagehide');
    expect(boot().ctx.quality.tier).toBe('medium');
    expect(recoveryNotice()).toEqual({ from: 'high', to: 'medium', reason: 'context-lost' });
  });
  it('records a loss outside a race, even before the world exists', () => {
    boot();
    fire('webglcontextlost'); vi.advanceTimersByTime(10);
    expect(ceiling()).toBeNull();
    contextLoss.lost = true;
    fire('webglcontextlost'); vi.advanceTimersByTime(10);
    expect(ceiling()).toMatchObject({ tier: 'medium', reason: 'context-lost' });
    mem.delete(CEILING_KEY); resetRecovery(); contextLoss.lost = false;
    installRecovery({ params: params() } as any);
    select();
    contextLoss.lost = true;
    fire('webglcontextlost'); vi.advanceTimersByTime(10);
    expect(ceiling()).toMatchObject({ tier: 'medium', reason: 'context-lost' });
  });
  it('records gl:lost during a race', async () => {
    const g = boot();
    await g.race();
    vi.advanceTimersByTime(PROVEN_MS + 500);
    g.events.emit('gl:lost', { message: '' });
    expect(ceiling()).toMatchObject({ tier: 'medium', reason: 'context-lost' });
  });
  it('retries one tier lower', async () => {
    const g = boot();
    await g.launch();
    contextLoss.lost = true;
    retryLower();
    expect(reload).toHaveBeenCalledTimes(1);
    fire('pagehide');
    expect(boot().ctx.quality.tier).toBe('medium');
    expect(recoveryNotice()).toEqual({ from: 'high', to: 'medium', reason: 'retry' });
  });
  it('offers no retry on low or when off', () => {
    cache('low'); boot();
    expect(retryTier()).toBeNull();
    boot('quality=high');
    expect(retryTier()).toBeNull();
    expect(launchHooks).toHaveLength(0);
  });
  it('stays off in capture and automated sessions', () => {
    expect(wantsRecovery(params(), false)).toBe(true);
    expect(wantsRecovery(params(), true)).toBe(false);
    expect(wantsRecovery(params('autoq=1'), true)).toBe(true);
    expect(wantsRecovery(params('capture=1&autoq=1'), false)).toBe(false);
    expect(wantsRecovery(parseParams('menu=0'), false)).toBe(false);
  });
});

describe('settings', () => {
  it('keeps a lowered saved tier until the player picks one', async () => {
    saved('high'); crash('high');
    const g = boot('', true);
    expect(g.a.getState().tier).toBe('medium');
    g.pick('high', '*');
    expect(g.a.getState().tier).toBe('medium');
    await g.race(); g.quit();
    g.pick('ultra');
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(ceiling()).toBeNull();
    expect(boot().ctx.quality.tier).toBe('ultra');
  });
  it('keeps out of cinematic until the player picks it again', async () => {
    saved('auto'); savePrefs(store, { cinematic: true }); crash('ultra');
    const g = boot('', true);
    g.pick('auto', '*');
    expect(g.a.getState()).toMatchObject({ tier: 'high', cinematic: false });
    await g.race(); g.quit();
    g.a.setCinematic!(true);
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(select().cinematic).toBe(true);
  });
  it('returns to the detected tier when auto is picked again', async () => {
    crash('high');
    const g = boot('', true);
    expect(g.a.getState()).toMatchObject({ tier: 'medium', autoTier: 'medium', mode: 'auto' });
    await g.race(); g.quit();
    g.pick('medium'); g.pick('auto');
    expect(g.a.getState()).toMatchObject({ autoTier: 'high', reloading: true });
    vi.advanceTimersByTime(RELOAD_DELAY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
