import type * as THREE from 'three';
import type { GameSystem } from '../core/world-types';
import { DepthPrepass } from './prepass/prepass';

/** Depth prepass for trackside and landmarks in the main view. `?prepass=0` turns it off, `?prepass=tracks` or `?prepass=landmarks` keeps one layer. */
export default (): GameSystem => {
  let p: DepthPrepass | null = null;
  const apply = (level: number) => { if (p) p.carrier.visible = level >= 1; };
  return {
    id: 'perf-prepass',
    order: 980,
    inSandbox: false,
    init(ctx) {
      const q = ctx.params.raw.get('prepass') ?? '1', r = ctx.renderer as THREE.WebGLRenderer | undefined;
      if (q === '0' || !(r as { isWebGLRenderer?: boolean } | undefined)?.isWebGLRenderer || !r || r.capabilities.logarithmicDepthBuffer) return;
      p = new DepthPrepass({ tracks: q !== 'landmarks', landmarks: q !== 'tracks' });
      p.held = () => !!ctx.services.get<{ pacing?: boolean }>('firstDraws')?.pacing;
      apply(ctx.quality.level);
      ctx.scene.add(p.carrier);
      ctx.services.provide('perfPrepass', p);
    },
    onQuality(q) { apply(q.level); },
    dispose() { p?.dispose(); p = null; },
  };
};
