import type * as THREE from 'three';
import { loadPbr } from '../../../render/materials/pbr/store';
import type { Quality } from '../kit/layer';
import { prefetchDecals, waitForDecals } from '../wear/atlas';
import { buildMacro, TIERS } from './textures';

/** Starts the work `createMaterials` will wait for, so it overlaps loading the city. */
export function prefetchMaterials(quality: Quality, renderer: THREE.WebGLRenderer | null | undefined) {
  if (typeof document === 'undefined' || !renderer) return;
  const tier = TIERS[quality] ?? TIERS.high;
  buildMacro(tier.macro, tier.level >= 2).catch(() => {});
  if (!/[?&](pbr=0|without=[^&]*render-pbr)/.test(location.search)) void loadPbr(renderer);
  if (quality !== 'low' && waitForDecals()) prefetchDecals();
}
