/** The bodies and textures the fitted pedestrians have loaded, lent to other layers that draw the same people. */
import { crowdSave, freeMesh } from '../../../perf/mem/crowds/free';
import type * as THREE from 'three';
import type { Geometry, Manifest } from './format';

export interface Lent { man: Manifest; geo: Geometry; map: THREE.Texture; mask: THREE.Texture; /** Decodes the geometry again once it was let go. */ again?: () => Promise<Geometry> }
export const lent = new WeakMap<object, Lent>();

/** Lends them until the texture is disposed. */
export function lend(ctx: object, l: Lent) {
  if (l.again && crowdSave()) freeMesh(l.geo, 'pedfit');
  lent.set(ctx, l);
  l.map.addEventListener('dispose', () => { if (lent.get(ctx) === l) lent.delete(ctx); });
}
