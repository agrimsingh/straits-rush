import type * as THREE from 'three';
import type { GameSystem } from '../core/world-types';
import { OcclusionCuller } from './occlusion/culler';
import { idleStats, landmarkSources, occlusionBlock, occlusionWanted, type LandmarkLike } from './occlusion/index';

interface RenderLike {
  env?: { capture?: boolean };
  pipeline?: { ctx: { camera: THREE.Camera }; post?: { render(dt: number): void } | null };
}

/**
 * Occlusion culling of landmarks in the main view. On by default only on paravirtual GPUs; `?occlusion=1` forces it and `?occlusion=0` disables it.
 * Captures and fixed cameras keep every draw. Set `mesh.userData.noOcclusion` to exempt a mesh.
 */
export default (): GameSystem => {
  let c: OcclusionCuller | null = null, undo: (() => void)[] = [], tick = 0;
  return {
    id: 'perf-occlusion',
    order: 990,
    inSandbox: false,
    init(ctx) {
      const r = ctx.renderer;
      let why = occlusionBlock(ctx.params);
      const render = ctx.services.get<RenderLike>('render'), pipe = render?.pipeline, post = pipe?.post;
      if (!why && (!(r as { isWebGLRenderer?: boolean })?.isWebGLRenderer || !pipe || !post)) why = 'unsupported';
      if (!why && r.capabilities.logarithmicDepthBuffer) why = 'unsupported';
      if (!why) {
        const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (!occlusionWanted(ctx.params.raw, String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''))) why = 'gpu';
      }
      if (why || !pipe || !post) { ctx.services.provide('perfOcclusion', { stats: () => idleStats(why), setEnabled() {}, reset() {} }); return; }

      // Only the scene pass drawn by the post pipeline is the main view.
      let inMain = false;
      const draw = post.render;
      const wrapped = function (this: unknown, dt: number) { inMain = true; try { draw.call(this, dt); } finally { inMain = false; } };
      post.render = wrapped;
      undo.push(() => { if (post.render === wrapped) post.render = draw; });
      const forced = ctx.params.raw.get('occlusion') === '1', bench = ctx.params.raw.get('perf') === 'bench';
      const game = ctx.game as { manual?: boolean; camOverride?: unknown };
      const live = () => forced || bench || (!game.manual && !game.camOverride);
      const culler = (c = new OcclusionCuller({
        renderer: r, scene: ctx.scene,
        camera: () => (inMain && !render?.env?.capture && (ctx.views?.length ?? 1) <= 1 && live() ? pipe.ctx.camera : null),
      }));
      ctx.services.provide('perfOcclusion', {
        stats: () => ({ ...culler.stats, enabled: culler.stats.enabled && culler.enabled }),
        setEnabled(on) { if (on !== culler.enabled) { culler.enabled = on; culler.reset(); culler.stats.culled = 0; } },
        reset: () => culler.reset(),
      });
      undo.push(ctx.events.on('quality:changed', () => culler.reset()));
      // Queries do not survive a lost context.
      const lost = () => { culler.dispose(); culler.stats.reason = 'context lost'; };
      r.domElement.addEventListener('webglcontextlost', lost);
      undo.push(() => r.domElement.removeEventListener('webglcontextlost', lost));
      if (ctx.params.raw.has('occlusiondebug')) (window as unknown as { __occlusion: unknown }).__occlusion = culler;
    },
    lateUpdate(_f, ctx) {
      if (!c || !c.enabled || tick++ % 10) return;
      c.sync(landmarkSources(ctx.services.get<{ instances: Map<string, LandmarkLike> }>('landmarks')?.instances));
    },
    onRaceStart() { c?.reset(); tick = 0; },
    onCity() { c?.reset(); },
    dispose() { for (const f of undo) f(); undo = []; c?.dispose(); c = null; },
  };
};
