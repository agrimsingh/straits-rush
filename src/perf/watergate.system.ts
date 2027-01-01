import type * as THREE from 'three';
import type { GameSystem } from '../core/world-types';
import { WaterGateDriver, gateBlock, idleGateStats, type WaterLike } from './watergate';

interface RenderLike {
  env?: { capture?: boolean };
  pipeline?: { ctx: { camera: THREE.Camera }; systems?: ({ name: string } & WaterLike)[]; post?: unknown };
}

/** Rests the water reflection while water covers a negligible share of the screen. Off unless `?watergate=1`. */
export default (): GameSystem => {
  let d: WaterGateDriver | null = null, undo: (() => void)[] = [];
  return {
    id: 'perf-water-gate',
    order: 995,
    inSandbox: false,
    init(ctx) {
      const r = ctx.renderer, q = ctx.params.raw;
      let why = gateBlock(ctx.params);
      const render = ctx.services.get<RenderLike>('render'), pipe = render?.pipeline, water = pipe?.systems?.find((s) => s.name === 'water');
      if (!why && (!(r as { isWebGLRenderer?: boolean })?.isWebGLRenderer || !pipe?.post || !water || r.capabilities.logarithmicDepthBuffer)) why = 'unsupported';
      if (why || !pipe || !water) { ctx.services.provide('perfWaterGate', { stats: () => idleGateStats(why), setEnabled() {}, reset() {} }); return; }
      const live = () => !render?.env?.capture && (ctx.views?.length ?? 1) <= 1;
      const g = (d = new WaterGateDriver({ renderer: r, scene: ctx.scene, water, camera: () => (live() ? pipe.ctx.camera : null) }));
      ctx.services.provide('perfWaterGate', { stats: () => ({ ...g.stats }), setEnabled(on) { if (on !== g.enabled) { g.enabled = on; g.reset(); } }, reset: () => g.reset() });
      undo.push(ctx.events.on('quality:changed', () => g.reset()));
      const lost = () => g.dispose('context lost');
      r.domElement.addEventListener('webglcontextlost', lost);
      undo.push(() => r.domElement.removeEventListener('webglcontextlost', lost));
      if (q.has('watergatedebug')) (window as unknown as { __watergate: unknown }).__watergate = g;
    },
    onRaceStart() { d?.reset(); },
    onCity() { d?.reset(); },
    dispose() { for (const f of undo) f(); undo = []; d?.dispose(); d = null; },
  };
};
