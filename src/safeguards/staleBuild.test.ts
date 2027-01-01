import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseParams } from '../core/params';
import type { GameOptions, WorldContext } from '../core/world-types';
import { buildIdPlugin } from '../../scripts/build-id.mjs';
import { fetchBuildId, STALE, STALE_KEY, StaleGuard, wantsStaleGuard, type StaleEnv } from './staleBuild';
import { looksLikeChunkError, suspectStale, watchChunkErrors } from './staleWatch';

const ctx = {} as WorldContext, opts = {} as GameOptions;

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
}

function make(over: Partial<StaleEnv> = {}) {
  const s = { deployed: 'a' as string | null };
  const env: StaleEnv = { id: 'a', fetchId: vi.fn(async () => s.deployed), store: memory(), online: () => true, notice: vi.fn(() => () => {}), reload: vi.fn(), now: () => Date.now(), ...over };
  const g = new StaleGuard(env);
  return { s, env, g, launch: () => g.hooks.before!(ctx, opts, false) as Promise<boolean> };
}

describe('stale build gate', () => {
  it('runs in production live play only, unless forced', () => {
    expect(wantsStaleGuard(parseParams(''), true, false)).toBe(true);
    expect(wantsStaleGuard(parseParams(''), false, false)).toBe(false);
    expect(wantsStaleGuard(parseParams(''), true, true)).toBe(false);
    for (const q of ['capture=1', 'manual=1', 'perf=bench', 'cam=0,0,0,1,1,1', 'sandbox=a', 'staleBuild=0']) expect(wantsStaleGuard(parseParams(q), true, false), q).toBe(false);
    expect(wantsStaleGuard(parseParams('staleBuild=1&menu=1'), false, true)).toBe(true);
  });
});

describe('stale build guard', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('lets a launch through on the current build', async () => {
    const t = make();
    expect(await t.launch()).toBe(true);
    expect(t.env.notice).not.toHaveBeenCalled();
  });

  it('abandons a launch on a stale build and reloads once', async () => {
    const t = make(); t.s.deployed = 'b';
    expect(await t.launch()).toBe(false);
    expect(await t.launch()).toBe(false);
    expect(t.env.notice).toHaveBeenCalledTimes(1);
    expect(t.env.reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(STALE.noticeMs);
    expect(t.env.reload).toHaveBeenCalledTimes(1);
  });

  it('does not reload again when the reload brought the old build back', async () => {
    const store = memory(), t = make({ store }); t.s.deployed = 'b';
    await t.launch();
    const again = make({ store }); again.s.deployed = 'b';
    expect(await again.launch()).toBe(true);
    again.s.deployed = 'c';
    expect(await again.launch()).toBe(true);
    again.g.hooks.started!(ctx, opts);
    await vi.advanceTimersByTimeAsync(STALE.cooldownMs);
    again.s.deployed = 'b';
    expect(await again.launch()).toBe(true);
    again.s.deployed = 'c';
    expect(await again.launch()).toBe(false);
    expect(store.getItem(STALE_KEY)).toContain('"c"');
  });

  it('never blocks a launch offline, on errors or without storage', async () => {
    const off = make({ online: () => false }); off.s.deployed = 'b';
    expect(await off.launch()).toBe(true);
    expect(off.env.fetchId).not.toHaveBeenCalled();
    expect(await make({ fetchId: () => Promise.reject(new Error('x')) }).launch()).toBe(true);
    expect(await make({ fetchId: () => { throw new Error('x'); } }).launch()).toBe(true);
    expect(await make({ fetchId: async () => null }).launch()).toBe(true);
    expect(await make({ store: null, fetchId: async () => 'b' }).launch()).toBe(true);
    expect(await make({ store: { ...memory(), setItem: () => { throw new Error('full'); } }, fetchId: async () => 'b' }).launch()).toBe(true);
  });

  it('gives up waiting after the timeout and acts on a late answer', async () => {
    const t = make({ fetchId: () => new Promise((r) => setTimeout(() => r('b'), 3000)) });
    const p = t.launch();
    await vi.advanceTimersByTimeAsync(STALE.launchMs);
    expect(await p).toBe(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(t.env.notice).toHaveBeenCalledTimes(1);
  });

  it('confirms staleness after errors and throttles checks', async () => {
    const t = make();
    t.g.suspect(false);
    expect(t.env.fetchId).not.toHaveBeenCalled();
    t.g.suspect(true); t.g.suspect(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.env.fetchId).toHaveBeenCalledTimes(1);
    expect(t.env.notice).not.toHaveBeenCalled();
    t.s.deployed = 'b';
    t.g.suspect(true); t.g.suspect(true);
    await vi.advanceTimersByTimeAsync(STALE.gapMs - 1);
    expect(t.env.fetchId).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(STALE.noticeMs + 1);
    expect(t.env.fetchId).toHaveBeenCalledTimes(2);
    expect(t.env.reload).toHaveBeenCalledTimes(1);
  });

  it('watches a launch until it has started', async () => {
    const t = make();
    await t.launch();
    t.g.hooks.started!(ctx, opts);
    t.s.deployed = 'b';
    await vi.advanceTimersByTimeAsync(STALE.pollMs * 2);
    expect(t.env.fetchId).toHaveBeenCalledTimes(1);
    t.s.deployed = 'a';
    await t.launch();
    t.s.deployed = 'b';
    await vi.advanceTimersByTimeAsync(STALE.pollMs);
    expect(t.env.notice).toHaveBeenCalledTimes(1);
  });

  it('never reloads once a race is running', async () => {
    const t = make();
    await t.launch();
    t.g.suspect(true);
    await vi.advanceTimersByTimeAsync(0);
    t.g.suspect(true); // delayed
    t.s.deployed = 'b';
    t.g.hooks.started!(ctx, opts);
    t.g.suspect(true);
    await vi.advanceTimersByTimeAsync(STALE.gapMs * 2);
    expect(t.env.fetchId).toHaveBeenCalledTimes(2);
    expect(t.env.notice).not.toHaveBeenCalled();
    expect(await t.launch()).toBe(false);

    const slow = make({ fetchId: () => new Promise((r) => setTimeout(() => r('b'), 3000)) });
    const p = slow.launch();
    await vi.advanceTimersByTimeAsync(STALE.launchMs);
    await p;
    slow.g.hooks.started!(ctx, opts);
    await vi.advanceTimersByTimeAsync(5000);
    expect(slow.env.notice).not.toHaveBeenCalled();
  });

  it('checks after a failed launch', async () => {
    const t = make();
    await t.launch();
    t.s.deployed = 'b';
    t.g.hooks.failed!(ctx, opts, new Error('x'));
    await vi.advanceTimersByTimeAsync(0);
    expect(t.env.notice).toHaveBeenCalledTimes(1);
  });
});

describe('stale build signals', () => {
  const answer = (body: string, status = 200) => (async () => new Response(body, { status })) as unknown as typeof fetch;
  const sig = new AbortController().signal;

  it('reads only a well-formed id', async () => {
    expect(await fetchBuildId('/build.json', sig, answer('{"id":"x"}'))).toBe('x');
    expect(await fetchBuildId('/build.json', sig, answer('', 404))).toBeNull();
    expect(await fetchBuildId('/build.json', sig, answer('{"id":3}'))).toBeNull();
    await expect(fetchBuildId('/build.json', sig, answer('<html>'))).rejects.toThrow();
  });

  it('recognises import errors of each browser', () => {
    for (const m of ['Importing a module script failed.', 'Failed to fetch dynamically imported module: https://x/assets/a.js', 'error loading dynamically imported module', 'Unable to preload CSS for /assets/a.css', 'tile workers could not start: worker crashed']) expect(looksLikeChunkError(new TypeError(m)), m).toBe(true);
    expect(looksLikeChunkError(new Error('unknown track'))).toBe(false);
    expect(() => suspectStale(new Error('x'))).not.toThrow();
  });

  it('reports chunk and worker errors without swallowing them', () => {
    class W extends EventTarget { constructor(public url: string | URL) { super(); } }
    const win = Object.assign(new EventTarget(), { Worker: W }) as unknown as Window & typeof globalThis;
    const fn = vi.fn(), off = watchChunkErrors(win, fn);
    const e = new Event('vite:preloadError', { cancelable: true });
    win.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    new win.Worker('/assets/w.js').dispatchEvent(new Event('error'));
    expect(fn).toHaveBeenCalledTimes(2);
    off();
    expect(win.Worker).toBe(W);
  });

  it('stamps the same id into the page and build.json', () => {
    const run = (names: string[]) => {
      const bundle: Record<string, { type: string; source: string }> = { 'index.html': { type: 'asset', source: '<head></head>' } };
      for (const n of names) bundle[n] = { type: 'chunk', source: '' };
      let out = '';
      (buildIdPlugin().generateBundle as unknown as { handler: (o: unknown, b: unknown) => void }).handler.call({ emitFile: (f: { source: string }) => { out = f.source; } }, {}, bundle);
      const id = JSON.parse(out).id as string;
      expect(bundle['index.html']!.source).toContain(`content="${id}"`);
      return id;
    };
    expect(run(['a.js', 'b.js'])).toBe(run(['b.js', 'a.js']));
    expect(run(['a.js'])).not.toBe(run(['c.js']));
  });
});
