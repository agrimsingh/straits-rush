import type * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { addLights, env } from '../../render/lighting/shared';
import { loadPbr } from '../../render/materials/pbr/store';
import type { ViewOptions } from './view';

export function viewOptions(ctx: WorldContext): ViewOptions {
  const r = ctx.services.get<{ env?: { night: number; baseExposure: number } }>('render');
  void loadPbr(ctx.renderer);
  const ext = ctx.materials.extend?.bind(ctx.materials);
  return {
    level: ctx.quality.level, shadows: ctx.quality.shadows, anisotropy: Math.min(8, ctx.quality.anisotropy || 4),
    extend: ext ? (m: THREE.Material) => ext(m, { role: 'edge:props', wettable: 0.5, porosity: 0.3, macro: 0 }) : undefined,
    addLights: r ? addLights : undefined,
    env: r ? () => ({ night: env.night, exposure: env.baseExposure }) : () => ({ night: ctx.env.night, exposure: Number(ctx.env.exposure) || 1 }),
  };
}
