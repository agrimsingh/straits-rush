import { withIndoor } from '../it/indoor';
import { withPedfit } from '../it/pedfit';
import type { NearLayerFactory } from '../shared/seam';
import { DEFAULT_SET, stage } from './config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Baked characters near the camera. null leaves every figure to the instanced renderer. */
export const createNearLayer: NearLayerFactory = async (host) => {
  const hook = stage.hook;
  const q = host.ctx.params?.raw?.get('charset');
  // Debug sandboxes opt in explicitly.
  const name = hook?.set ?? (q ?? (host.ctx.params?.sandbox ? null : DEFAULT_SET));
  if (!name || name === '0' || name === 'off' || name === 'none') return null;
  const wait = !!hook || !!host.ctx.params?.manual;
  const start = async () => {
    try {
      // Fetch the manifest while the layer's code loads.
      const early = import('./loader').then((m) => m.loadSet(name)).catch(() => null);
      const { createLayer } = await import('./layer');
      const layer = createLayer(host, name, hook, early);
      if (wait) { await layer.ready; if (!layer.set) { layer.dispose(); return null; } }
      // People are given their character before play starts, so hold startup briefly for the set.
      else if (host.ctx.track) void host.ctx.track(Promise.race([layer.ready, sleep(2500)]));
      host.bank.lapBags = true;
      return layer;
    } catch { return null; }
  };
  const p = !hook && q == null && !host.ctx.params?.sandbox ? withIndoor(host, withPedfit(host, start)) : start();
  return host.ctx.track ? host.ctx.track(p) : p;
};
