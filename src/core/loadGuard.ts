/**
 * Recovery for loads the player cannot do without: roads, ground and karts.
 * Off unless the app turns it on for live play, so captures, tools and tests keep their old behaviour.
 */
import type { GameParams } from './params';

export type EssentialLoad = 'roads' | 'graphics';
export interface LoadFailure { what: EssentialLoad; message: string; /** Still being retried. */ passing?: boolean }

const OFF = ['0', 'false', 'off', 'no'];

type GateParams = Pick<GameParams, 'manual' | 'cam' | 'view' | 'sandbox' | 'raw' | 'mode' | 'hud' | 'only' | 'without'>;

/** Live play only. `?loadGuard=0` turns it off and `?loadGuard=1` forces it on. */
export function wantsLoadGuard(p: GateParams): boolean {
  const q = p.raw, f = q.get('loadGuard');
  if (f !== null) return !OFF.includes(f);
  if (p.manual || p.cam || p.view || p.sandbox !== undefined || !p.hud || p.mode === 'spectate') return false;
  if (['manual', 'capture', 'cam', 'perf', 'standalone'].some((k) => q.has(k))) return false;
  if (q.get('quality') === 'cinematic' || q.has('cinematic')) return false;
  return !p.only && !p.without.size;
}

export const loadGuard = {
  on: false,
  /** Waits before each retry. */
  delays: [1000, 2000, 3000] as readonly number[],
  failures: [] as LoadFailure[],
  listener: null as ((f: LoadFailure) => void) | null,
  cleared: null as (() => void) | null,
};

export function enableLoadGuard(listener: (f: LoadFailure) => void, delays?: readonly number[], cleared?: () => void) {
  loadGuard.on = true; loadGuard.listener = listener; loadGuard.failures = []; loadGuard.cleared = cleared ?? null;
  if (delays) loadGuard.delays = delays;
}
export function disableLoadGuard() { loadGuard.on = false; loadGuard.listener = loadGuard.cleared = null; loadGuard.failures = []; }

const line = (err: unknown) => String((err as Error)?.message ?? err).split('\n')[0];

/** Record that an essential load failed for good. */
export function reportLoadFailure(what: EssentialLoad, err: unknown, passing = false) {
  if (!loadGuard.on) return;
  const f: LoadFailure = { what, message: line(err) };
  if (passing) f.passing = true;
  loadGuard.failures.push(f);
  loadGuard.listener?.(f);
}

/** Withdraw passing failures once their loads have succeeded. */
export function clearPassingFailures() {
  if (!loadGuard.on || !loadGuard.failures.some((f) => f.passing)) return;
  loadGuard.failures = loadGuard.failures.filter((f) => !f.passing);
  if (!loadGuard.failures.length) loadGuard.cleared?.();
}

/** Run `fn`, trying again after each delay while the guard is on. Rethrows the last error. */
export async function retryLoad<T>(label: string, fn: (attempt: number) => Promise<T>, again?: (err: unknown) => boolean, most = Infinity): Promise<T> {
  const delays = loadGuard.on ? loadGuard.delays.slice(0, most) : [];
  for (let i = 0; ; i++) {
    try { return await fn(i); } catch (err) {
      if (i >= delays.length || (again && !again(err))) throw err;
      console.warn(`[load] ${label} failed, retrying in ${delays[i]} ms: ${line(err)}`);
      await new Promise<void>((r) => setTimeout(r, delays[i]));
    }
  }
}

/** URL of a module that failed to load, when the browser names it. */
export function failedModuleUrl(err: unknown): string | null {
  return /(https?:\/\/[^\s'"]+?\.(?:m?js|ts)(?:\?[^\s'"]*)?)/.exec(String((err as Error)?.message ?? err))?.[1] ?? null;
}

/** Whether `url` is the chunk built from the module called `name`, in dev or in a production build. */
export function isChunkOf(url: string, name: string): boolean {
  const file = url.split('?')[0].split('/').pop() ?? '';
  return file === `${name}.ts` || file.startsWith(`${name}-`);
}

/**
 * Retry a dynamic import of the module called `label`. Browsers remember a failed module, so a retry asks for the same
 * file under a fresh query. `valid` rejects the result when the named file was only a dependency.
 */
export function retryImport<T>(label: string, load: () => Promise<T>, valid: (m: T) => boolean, most?: number): Promise<T> {
  if (!loadGuard.on) return load();
  let url: string | null = null, first: unknown;
  return retryLoad(label, async (i) => {
    try { return await load(); } catch (err) {
      if (!i) { url = failedModuleUrl(err); first = err; if (url && !isChunkOf(url, label)) url = null; }
      if (!i || !url) throw err;
    }
    const m = (await import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}retry=${i}`)) as T;
    if (!valid(m)) throw first;
    return m;
  }, undefined, most);
}

/** Drop a cached load that failed, so the next caller tries again. */
export function forgetFailure<K, V>(cache: Map<K, Promise<V>>, key: K, p: Promise<V>): Promise<V> {
  if (loadGuard.on) p.then((v) => { if (!v && cache.get(key) === p) cache.delete(key); }, () => { if (cache.get(key) === p) cache.delete(key); });
  return p;
}
