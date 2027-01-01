/** Interleaved cost of a crowd with and without baked characters. Debug only. */
import type { WorldContext } from '../../core/world-types';
import { budgetTier } from '../../perf/budgets';
import { CLIP, CrowdBuffer, type CrowdRenderFrame, type CrowdRendererFactory } from '../../world/crowds/shared/contract';
import { createCrowdRenderer } from '../../world/crowds/people';
import { compareRenderers } from '../../world/crowds/people/compare';
import { hash32 } from '../../world/crowds/people/looks';
import type { PeopleRenderer } from '../../world/crowds/people/renderer';
import type { CharLayer } from '../runtime/layer';

export async function benchCrowd(ctx: WorldContext, set: string, n = 300, rounds = 11, match = 'any') {
  const buf = new CrowdBuffer(n), cam = ctx.camera, g = ctx.world.groundHeight(0, 0) || 0;
  let s = 12345; const rnd = () => ((s = hash32(s)) / 4294967296);
  for (let k = 0; k < n; k++) {
    const i = buf.add(k + 1, hash32(k * 31 + 5)), d = 2.5 + 60 * rnd() ** 1.6;
    buf.x[i] = (rnd() * 2 - 1) * (2 + d * 0.45); buf.y[i] = g; buf.z[i] = -d; buf.heading[i] = rnd() * 6.28;
    buf.style[i] = [0, 0, 1, 3, 5, 9, 2, 13][k % 8]!;
    const walk = rnd() < 0.7;
    buf.setClip(i, walk ? CLIP.walk : CLIP.stand, true);
    if (walk) { buf.speed[i] = 1.3; buf.travel[i] = rnd() * 5; }
  }
  const frame: CrowdRenderFrame = { time: 1, dt: 1 / 60, camera: cam, budget: 1, rain: 0, indoor: 0 };
  const raw = ctx.params.raw, keep = [raw.get('charset'), raw.get('charmatch')] as const;
  const w = globalThis as { __characters?: CharLayer };
  let layer: CharLayer | undefined, oldMB = 0, stats: unknown;
  const make = (name: string): CrowdRendererFactory => async (c, o) => {
    raw.set('charset', name); raw.set('charmatch', match); w.__characters = undefined;
    const r = (await createCrowdRenderer(c, o)) as PeopleRenderer;
    await new Promise((ok) => setTimeout(ok, 50));
    const got = (w as { __characters?: CharLayer }).__characters; if (got) { layer = got; await got.ready; await got.preload(); await new Promise((ok) => setTimeout(ok, 0)); }
    oldMB = r.debug.detail().gpuMB!;
    const dispose = r.dispose.bind(r);
    r.dispose = () => { if (name === set) stats = layer?.stats(); dispose(); };
    return r;
  };
  cam.position.set(0, g + 1.7, 0); cam.lookAt(0, g + 1.2, -10); cam.fov = 60; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const out = await compareRenderers(ctx, buf, frame, { old: make('0'), baked: make(set) }, rounds);
  (['charset', 'charmatch'] as const).forEach((k, i) => { if (keep[i] === null) raw.delete(k); else raw.set(k, keep[i]!); });
  return { tier: budgetTier(ctx.quality), figures: n, crowdGpuMB: +oldMB.toFixed(1), ...out, layer: stats };
}
