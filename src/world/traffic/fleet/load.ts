/** Runs fleet generation off the main thread when a worker is available. */
import type { Generated } from './generate';

const WORKER_LIMIT_MS = 30000;
let pending: Promise<Generated | null> | null = null;

const slice = () => new Promise<void>((r) => setTimeout(r, 0));

/** Resolves null when no worker could produce the fleet. */
function inWorker(): Promise<Generated | null> | null {
  if (typeof Worker === 'undefined') return null;
  let w: Worker;
  try { w = new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
  return new Promise((done) => {
    const end = (g: Generated | null, why?: string) => {
      clearTimeout(timer); w.terminate();
      if (!g) console.warn('[traffic-fleet] generation worker failed, building on the main thread', why);
      done(g);
    };
    const timer = setTimeout(() => end(null, 'timed out'), WORKER_LIMIT_MS);
    w.onmessage = (e: MessageEvent<Generated | { error: string }>) => ('error' in e.data ? end(null, e.data.error) : end(e.data));
    w.onerror = (e) => { e.preventDefault?.(); end(null, e.message); };
    w.onmessageerror = () => end(null, 'unreadable message');
  });
}

async function here(): Promise<Generated> {
  const { generate } = await import('./generate');
  const it = generate();
  let mark = performance.now();
  for (;;) {
    const s = it.next();
    if (s.done) return s.value;
    if (performance.now() - mark > 12) { await slice(); mark = performance.now(); }
  }
}

/** Begin generating ahead of need. Without workers this waits for `loadFleet`. */
export function prepareFleet() { pending ??= inWorker(); }

/** Generated data owned by the caller. */
export async function loadFleet(): Promise<Generated> {
  const job = pending ?? inWorker();
  pending = null;
  return (await job) ?? here();
}
