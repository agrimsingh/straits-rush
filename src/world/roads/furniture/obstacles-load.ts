import type { City } from '../kit/city';
import { loadCity } from '../sim/data';
import { packObstacles, unpackObstacles, type Obstacles, type PackedObstacles } from './obstacles';
import { builtPlan, planOf } from './plan';

const here = (c: City) => unpackObstacles(packObstacles(planOf(c)));

function inWorker(): Promise<PackedObstacles> {
  return new Promise((done, fail) => {
    const w = new Worker(new URL('./obstacles.worker.ts', import.meta.url), { type: 'module' });
    const end = () => { clearTimeout(timer); w.terminate(); };
    const stop = (why: string) => { end(); fail(new Error(why)); };
    const timer = setTimeout(() => stop('timed out'), 30000);
    w.onmessage = (e: MessageEvent<PackedObstacles | string>) => { if (typeof e.data === 'string') stop(e.data); else { end(); done(e.data); } };
    w.onerror = (e) => stop(e.message);
    w.postMessage(new URL(`${import.meta.env?.BASE_URL ?? '/'}__cursor/assets/`, location.href).href);
  });
}

const cache = new WeakMap<City, Promise<Obstacles>>();
const canFork = () => typeof Worker !== 'undefined' && typeof document !== 'undefined' && !import.meta.env?.SSR;

/** Obstacles of the furniture plan, built off the main thread where a worker is available. */
export function loadObstacles(c: City): Promise<Obstacles> {
  let p = cache.get(c);
  if (!p) {
    p = (async () => {
      if (builtPlan(c) || !canFork() || (await loadCity().catch(() => null)) !== c) return here(c);
      try { return unpackObstacles(await inWorker()); } catch (err) { console.warn('[roads] furniture obstacles built on the main thread:', String(err)); return here(c); }
    })();
    cache.set(c, p);
  }
  return p;
}
