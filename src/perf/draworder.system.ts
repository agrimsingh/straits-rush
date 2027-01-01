import type * as THREE from 'three';
import type { GameSystem } from '../core/world-types';
import { DrawOrder } from './stall/order';

/** On by default only on paravirtual GPUs, and never in captures. `?draworder=0` turns it off, `?draworder=1` forces it. */
export function drawOrderWanted(raw: URLSearchParams, manual: boolean, renderer: string) {
  const v = raw.get('draworder');
  if (v === '0' || manual || raw.has('capture')) return false;
  return v === '1' || /paravirtual/i.test(renderer);
}

/** Alternates the order of opaque draws between frames to ease the pipeline-state stall. See stall/order.ts. */
export default (): GameSystem => {
  let d: DrawOrder | null = null;
  return {
    id: 'perf-draw-order', order: 996, inSandbox: false,
    init(ctx) {
      const r = ctx.renderer as THREE.WebGLRenderer | undefined;
      if (!(r as { isWebGLRenderer?: boolean } | undefined)?.isWebGLRenderer || !r || !(r as { renderLists?: unknown }).renderLists) return;
      const gl = r.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (!drawOrderWanted(ctx.params.raw, !!ctx.params.manual, String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''))) return;
      const render = ctx.services.get<{ env?: { capture?: boolean } }>('render');
      d = new DrawOrder(r, ctx.scene, () => !render?.env?.capture);
      ctx.services.provide('perfDrawOrder', d);
    },
    dispose() { d?.dispose(); d = null; },
  };
};
