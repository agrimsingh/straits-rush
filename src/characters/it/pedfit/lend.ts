/** The bodies and textures the fitted pedestrians have loaded, lent to other layers that draw the same people. */
import type * as THREE from 'three';
import type { Geometry, Manifest } from './format';

export interface Lent { man: Manifest; geo: Geometry; map: THREE.Texture; mask: THREE.Texture }
export const lent = new WeakMap<object, Lent>();

/** Lends them until the texture is disposed. */
export function lend(ctx: object, l: Lent) {
  lent.set(ctx, l);
  l.map.addEventListener('dispose', () => { if (lent.get(ctx) === l) lent.delete(ctx); });
}
