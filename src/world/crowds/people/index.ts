import type { CrowdRendererFactory } from '../shared/contract';
import type { Generated } from './generate';
import { buildRenderer } from './renderer';
import { dineGroups } from '../../../characters/it/dinegroup';
import { preloadTrialFans, withTrialFans } from '../../../characters/trial';

let pending: Promise<Generated> | null = null;

function load(): Promise<Generated> {
  return (pending ??= new Promise<Generated>((done, fail) => {
    const fallback = () => void import('./generate').then((m) => done(m.generate()), fail);
    let w: Worker;
    try { w = new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' }); } catch { fallback(); return; }
    w.onmessage = (e: MessageEvent<Generated>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { console.warn('[crowds] generation worker failed', e.message); w.terminate(); fallback(); };
  }));
}

/** Instanced, GPU-skinned pedestrians driven by a CrowdBuffer. */
export const createCrowdRenderer: CrowdRendererFactory = async (ctx, opts) => {
  preloadTrialFans(ctx);
  const gen = await load(), cap = opts?.capacity ?? 2048;
  return withTrialFans(ctx, buildRenderer(ctx, gen, cap, dineGroups(ctx, gen.anim, cap)), cap);
};
